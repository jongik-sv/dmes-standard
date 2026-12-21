package com.dongkuk.dmes.mdm.dma.termMng.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.mdm.common.embedding.TermEmbeddingEncoder;
import com.dongkuk.dmes.mdm.common.embedding.TermEmbeddingRepository;
import com.dongkuk.dmes.mdm.dma.support.TermRecommendationCache;
import com.dongkuk.dmes.mdm.dma.support.TermRecommendationCache.CachedTerm;
import com.dongkuk.dmes.mdm.dma.support.TermWriter;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSaveRequest;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSaveResult;
import com.dongkuk.dmes.mdm.entity.MdmTerm;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.test.util.ReflectionTestUtils;

/**
 * 동의어·별칭 겹침 경고(결정 4)와 [별칭으로 등록](결정 8) — 2026-12-17, 2026-12-21 동의어 → 별칭.
 *
 * <ul>
 *   <li>저장하는 용어의 동의어·별칭이 다른 용어의 표기·동의어·별칭과 같으면 저장은 하고 {@code synonymWarnings} 로 알린다. 비교는 끝의
 *       {@code (시스템)} 을 떼고 대소문자를 무시한다.</li>
 *   <li>{@code aliasOf} 가 오면 새 용어를 만들지 않고 표기를 그 용어의 별칭 끝에 더한다. 인코딩 입력이 아니라 다시 인코딩하지 않는다.</li>
 * </ul>
 */
class TermMngSynonymTest {

    private static final Long NEW_ID = 7L;

    private MdmTermRepository repo;
    private TermEmbeddingRepository embeddings;
    private TermRecommendationCache cache;
    private TermEmbeddingEncoder encoder;
    private TermMngService service;
    private final List<CachedTerm> cached = new ArrayList<>();
    private final List<MdmTerm> stored = new ArrayList<>();

    @BeforeEach
    void setUp() {
        repo = mock(MdmTermRepository.class);
        embeddings = mock(TermEmbeddingRepository.class);
        cache = mock(TermRecommendationCache.class);
        encoder = mock(TermEmbeddingEncoder.class);
        when(encoder.isEnabled()).thenReturn(true);
        when(encoder.modelId()).thenReturn("m1");
        float[] unit = new float[1024];
        unit[0] = 1f;
        when(encoder.encode(anyString())).thenReturn(unit);
        when(embeddings.updateEmbedding(anyLong(), any(byte[].class), anyString())).thenReturn(1);
        service = new TermMngService(repo, embeddings, cache, encoder, new TermWriter(repo, embeddings, cache, encoder));
        when(cache.values()).thenReturn(cached);
        when(repo.findByTermNameAndSenseNo(anyString(), anyInt())).thenReturn(Optional.empty());
        when(repo.findByEngAbbrIgnoreCase(anyString())).thenReturn(List.of());
        when(repo.findAllById(any())).thenReturn(stored);
        when(repo.saveAndFlush(any(MdmTerm.class))).thenAnswer(inv -> {
            MdmTerm t = inv.getArgument(0);
            if (t.getTermId() == null) {
                ReflectionTestUtils.setField(t, "termId", NEW_ID);
            }
            return t;
        });
    }

    /** 다른 용어 하나 — 캐시 항목과 약어를 읽을 엔티티를 함께 둔다. */
    private MdmTerm other(Long id, String name, String abbr, String... synonyms) {
        return other(id, name, abbr, List.of(synonyms), List.of());
    }

    /** 별칭까지 가진 다른 용어 — 별칭(2026-12-21) = MES 안 같은 단어의 다른 말. */
    private MdmTerm other(Long id, String name, String abbr, List<String> synonyms, List<String> aliases) {
        cached.add(new CachedTerm(id, name, 1, null, synonyms, aliases, List.of(), null));
        MdmTerm t = new MdmTerm(name, 1, "");
        ReflectionTestUtils.setField(t, "termId", id);
        t.setEngAbbr(abbr);
        t.setSynonyms(com.dongkuk.dmes.mdm.common.support.MdmJsonLists.writeStrings(synonyms));
        t.setAliases(com.dongkuk.dmes.mdm.common.support.MdmJsonLists.writeStrings(aliases));
        stored.add(t);
        when(repo.findById(id)).thenReturn(Optional.of(t));
        return t;
    }

    private static TermSaveRequest newTerm(String name, String synonyms) {
        TermSaveRequest r = new TermSaveRequest();
        r.setTermName(name);
        r.setSenseNo(1);
        r.setDefinition("정의 " + name);
        r.setSynonyms(synonyms);
        return r;
    }

    private static TermSaveRequest addAlias(Long target, String name) {
        TermSaveRequest r = new TermSaveRequest();
        r.setAliasOf(target);
        r.setTermName(name);
        return r;
    }

    // ── 결정 4: 동의어·별칭 겹침 경고 ──

    @Test
    void 동의어가_다른_용어의_표기와_같으면_저장하고_경고를_돌려준다() {
        other(20L, "형태", "SHP");

        TermSaveResult result = service.save(newTerm("유형", "형태"));

        verify(repo).saveAndFlush(any(MdmTerm.class));
        assertEquals(NEW_ID, result.getTermId());
        assertEquals(List.of("SYNONYM_CLASH"), result.getWarnings());
        assertEquals(List.of("「형태」은(는) 용어 「형태」(SHP)에도 등록되어 있습니다. 같은 뜻이면 한쪽을 삭제하세요."),
                result.getSynonymWarnings());
    }

    @Test
    void 끝의_시스템_괄호를_떼고_대소문자를_무시해_다른_용어의_동의어와_비교한다() {
        other(21L, "종류", null, "Kind(ERP)", "부류");

        TermSaveResult result = service.save(newTerm("유형", "kind , 타입(MES)"));

        assertEquals(List.of("「kind」은(는) 용어 「종류」의 동의어·별칭에도 등록되어 있습니다. 같은 뜻이면 한쪽을 삭제하세요."),
                result.getSynonymWarnings());
    }

    @Test
    void 수정할_때_자기_자신은_비교하지_않는다() {
        MdmTerm self = other(NEW_ID, "유형", "TYP", "형태");

        TermSaveRequest req = newTerm("유형", "형태");
        req.setTermId(self.getTermId());
        TermSaveResult result = service.save(req);

        assertEquals(List.of(), result.getSynonymWarnings());
        assertEquals(List.of(), result.getWarnings());
    }

    @Test
    void 겹치는_용어가_없으면_경고가_없다() {
        other(22L, "코일", "COIL", "코일재");

        TermSaveResult result = service.save(newTerm("유형", "형태,타입"));

        assertEquals(List.of(), result.getSynonymWarnings());
        assertEquals(List.of(), result.getWarnings());
    }

    @Test
    void 별칭도_다른_용어의_별칭과_비교한다() {
        other(23L, "일자", "DD", List.of(), List.of("날짜"));

        TermSaveRequest req = newTerm("날", null);
        req.setAliases("날짜");
        TermSaveResult result = service.save(req);

        assertEquals(List.of("SYNONYM_CLASH"), result.getWarnings());
        assertEquals(List.of("「날짜」은(는) 용어 「일자」(DD)의 동의어·별칭에도 등록되어 있습니다. 같은 뜻이면 한쪽을 삭제하세요."),
                result.getSynonymWarnings());
    }

    // ── 결정 8: [별칭으로 등록] ──

    @Test
    void 별칭으로_등록하면_대상_용어의_별칭_끝에_표기를_더하고_다시_인코딩하지_않는다() {
        MdmTerm target = other(30L, "근로자", "WRKR", List.of("WORKER"), List.of("노동자"));
        target.setDefinition(null); // 정의 없는 표준 용어도 별칭은 더할 수 있다

        TermSaveResult result = service.save(addAlias(30L, " 작업자 "));

        ArgumentCaptor<MdmTerm> saved = ArgumentCaptor.forClass(MdmTerm.class);
        verify(repo).saveAndFlush(saved.capture());
        assertEquals("[\"노동자\",\"작업자\"]", saved.getValue().getAliases());
        assertEquals("[\"WORKER\"]", saved.getValue().getSynonyms()); // 동의어 칸은 건드리지 않는다
        assertEquals("근로자", saved.getValue().getTermName());
        assertEquals(30L, result.getTermId());
        assertEquals(List.of(), result.getWarnings());
        verify(embeddings, never()).clearEmbedding(anyLong());
        verify(encoder, never()).encode(anyString());
        verify(cache).refresh(30L);
    }

    @Test
    void 이미_그_용어의_별칭이면_쓰지_않고_ALIAS_EXISTS_로_알린다() {
        other(31L, "근로자", null, List.of(), List.of("작업자(MES)"));

        TermSaveResult result = service.save(addAlias(31L, "작업자"));

        verify(repo, never()).saveAndFlush(any(MdmTerm.class));
        assertEquals(31L, result.getTermId());
        assertEquals(List.of("ALIAS_EXISTS"), result.getWarnings());
    }

    @Test
    void 더한_말이_다른_용어에도_있으면_경고를_돌려준다() {
        other(32L, "근로자", null);
        other(33L, "작업원", "WKR", "작업자");

        TermSaveResult result = service.save(addAlias(32L, "작업자"));

        verify(repo).saveAndFlush(any(MdmTerm.class));
        assertEquals(List.of("SYNONYM_CLASH"), result.getWarnings());
        assertEquals(List.of("「작업자」은(는) 용어 「작업원」(WKR)의 동의어·별칭에도 등록되어 있습니다. 같은 뜻이면 한쪽을 삭제하세요."),
                result.getSynonymWarnings());
    }

    @Test
    void 대상_용어의_표기와_같은_말은_거부한다() {
        other(34L, "근로자", null);

        BusinessException e = assertThrows(BusinessException.class, () -> service.save(addAlias(34L, "근로자")));

        assertTrue(e.getMessage().contains("표기와 같아"), e.getMessage());
        verify(repo, never()).saveAndFlush(any(MdmTerm.class));
    }

    @Test
    void 대상_용어가_없거나_표기가_비었거나_쉼표가_있으면_거부한다() {
        when(repo.findById(99L)).thenReturn(Optional.empty());
        other(35L, "근로자", null);

        assertThrows(BusinessException.class, () -> service.save(addAlias(99L, "작업자")));
        assertThrows(BusinessException.class, () -> service.save(addAlias(35L, "  ")));
        assertThrows(BusinessException.class, () -> service.save(addAlias(35L, "작업자,인부")));
        verify(repo, never()).saveAndFlush(any(MdmTerm.class));
    }

    // ── 기존 컬럼 이관 설계 §8.3: 동의어 더하기·별칭 빼기(용어 대상 등록이 부르는 안쪽 호출) ──

    @Test
    void 동의어로_더하면_대상_용어의_동의어_끝에_말을_더하고_별칭은_그대로다() {
        other(40L, "시작", "STRT", List.of("BEGIN"), List.of("개시"));

        TermSaveResult result = service.synonymOf(40L, " Start ");

        ArgumentCaptor<MdmTerm> saved = ArgumentCaptor.forClass(MdmTerm.class);
        verify(repo).saveAndFlush(saved.capture());
        assertEquals("[\"BEGIN\",\"Start\"]", saved.getValue().getSynonyms());
        assertEquals("[\"개시\"]", saved.getValue().getAliases());
        assertEquals(40L, result.getTermId());
        assertEquals(List.of(), result.getWarnings());
        verify(encoder, never()).encode(anyString());
    }

    @Test
    void 이미_그_용어의_동의어면_쓰지_않고_SYNONYM_EXISTS_로_알린다() {
        other(41L, "시작", "STRT", List.of("START(APS)"), List.of());

        TermSaveResult result = service.synonymOf(41L, "start");

        verify(repo, never()).saveAndFlush(any(MdmTerm.class));
        assertEquals(List.of(TermMngService.WARN_SYNONYM_EXISTS), result.getWarnings());
    }

    @Test
    void 동의어가_다른_용어에도_있으면_저장하고_겹침_경고를_돌려준다() {
        other(42L, "시작", "STRT");
        other(43L, "개시", "OPEN", "Start");

        TermSaveResult result = service.synonymOf(42L, "Start");

        verify(repo).saveAndFlush(any(MdmTerm.class));
        assertEquals(List.of("SYNONYM_CLASH"), result.getWarnings());
        assertEquals(1, result.getSynonymWarnings().size());
    }

    @Test
    void 동의어는_표기와_같거나_쉼표가_있거나_용어가_없으면_거부한다() {
        other(44L, "시작", "STRT");
        when(repo.findById(98L)).thenReturn(Optional.empty());

        assertThrows(BusinessException.class, () -> service.synonymOf(44L, "시작"));
        assertThrows(BusinessException.class, () -> service.synonymOf(44L, "Start,Begin"));
        assertThrows(BusinessException.class, () -> service.synonymOf(44L, " "));
        assertThrows(BusinessException.class, () -> service.synonymOf(98L, "Start"));
        assertThrows(BusinessException.class, () -> service.synonymOf(null, "Start"));
        verify(repo, never()).saveAndFlush(any(MdmTerm.class));
    }

    @Test
    void 별칭_빼기는_그_말만_빼고_다른_별칭과_동의어는_남긴다() {
        other(45L, "근로자", "WRKR", List.of("WORKER"), List.of("노동자", "작업자(MES)"));

        TermSaveResult result = service.removeAlias(45L, "작업자");

        ArgumentCaptor<MdmTerm> saved = ArgumentCaptor.forClass(MdmTerm.class);
        verify(repo).saveAndFlush(saved.capture());
        assertEquals("[\"노동자\"]", saved.getValue().getAliases());
        assertEquals("[\"WORKER\"]", saved.getValue().getSynonyms());
        assertEquals(List.of(), result.getWarnings());
    }

    @Test
    void 없는_별칭을_빼면_아무것도_바꾸지_않고_ALIAS_ABSENT_로_알린다() {
        other(46L, "근로자", "WRKR", List.of(), List.of("노동자"));

        TermSaveResult result = service.removeAlias(46L, "작업자");

        verify(repo, never()).saveAndFlush(any(MdmTerm.class));
        assertEquals(List.of(TermMngService.WARN_ALIAS_ABSENT), result.getWarnings());
    }

    @Test
    void 마지막_별칭을_빼면_별칭_칸이_빈다() {
        other(47L, "근로자", "WRKR", List.of(), List.of("작업자"));

        service.removeAlias(47L, "작업자");

        ArgumentCaptor<MdmTerm> saved = ArgumentCaptor.forClass(MdmTerm.class);
        verify(repo).saveAndFlush(saved.capture());
        assertEquals(null, saved.getValue().getAliases());
    }

    @Test
    void aliasOf_는_save_의_aliasOf_경로와_같다() {
        other(48L, "근로자", "WRKR", List.of(), List.of());

        TermSaveResult result = service.aliasOf(48L, "작업자");

        ArgumentCaptor<MdmTerm> saved = ArgumentCaptor.forClass(MdmTerm.class);
        verify(repo).saveAndFlush(saved.capture());
        assertEquals("[\"작업자\"]", saved.getValue().getAliases());
        assertEquals(48L, result.getTermId());
        assertThrows(BusinessException.class, () -> service.aliasOf(null, "작업자"));
    }
}
