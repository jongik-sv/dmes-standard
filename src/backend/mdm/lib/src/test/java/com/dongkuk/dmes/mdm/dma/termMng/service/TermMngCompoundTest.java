package com.dongkuk.dmes.mdm.dma.termMng.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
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
import com.dongkuk.dmes.mdm.common.dictionary.ColumnPhysUsers;
import com.dongkuk.dmes.mdm.common.metarev.MetaRevisionRecorder;
import com.dongkuk.dmes.mdm.common.support.MdmJsonLists;
import com.dongkuk.dmes.mdm.dma.support.TermColumnCascade;
import com.dongkuk.dmes.mdm.dma.support.TermRecommendationCache;
import com.dongkuk.dmes.mdm.dma.support.TermWriter;
import com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendRequest;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermDeleteRequest;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermRow;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSaveRequest;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSaveResult;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSearchRequest;
import com.dongkuk.dmes.mdm.entity.MdmColumn;
import com.dongkuk.dmes.mdm.entity.MdmColumnSystem;
import com.dongkuk.dmes.mdm.entity.MdmTerm;
import com.dongkuk.dmes.mdm.repository.MdmColumnRepository;
import com.dongkuk.dmes.mdm.repository.MdmColumnSystemRepository;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.test.util.ReflectionTestUtils;

/**
 * 합성어(D-172) — 2026-12-17 사용자 결정 10~18.
 *
 * <ul>
 *   <li>10 약어는 구성 용어 약어를 {@code _} 로 이어 서버가 채운다(요청 약어 무시).</li>
 *   <li>11 단일어 약어에 {@code _} 금지(옛 행이 약어를 그대로 두면 받는다).</li>
 *   <li>12 자기 자신·순환 거부. 14 약어가 바뀌면 합성어 약어 연쇄 + 저장 전 확인 목록. 15 구성 용어 삭제 거부.</li>
 *   <li>D-174(결정 14 변경) 용어명·약어가 바뀌면 그 용어(와 연쇄로 바뀐 합성어)를 쓰는 컬럼 이름도 함께 바뀐다. 겹치면 저장을 막는다.</li>
 *   <li>16 구성 후보(이름·옛 약어). 17 같은 구성 합성어 거부. 18 동음이의어 구성 용어는 의미를 고르게 한다.</li>
 * </ul>
 */
class TermMngCompoundTest {

    private final Map<Long, MdmTerm> store = new LinkedHashMap<>();
    /** 컬럼 사전 흉내 — findUsingTermId 는 TERM_IDS 로 찾는다. */
    private final Map<Long, MdmColumn> columnStore = new LinkedHashMap<>();
    private long nextId = 100;
    private MdmTermRepository repo;
    private TermMngService service;
    private MetaRevisionRecorder recorder;
    private ColumnPhysUsers followUps;

    @BeforeEach
    void setUp() {
        repo = mock(MdmTermRepository.class);
        TermEmbeddingRepository embeddings = mock(TermEmbeddingRepository.class);
        TermRecommendationCache cache = mock(TermRecommendationCache.class);
        TermEmbeddingEncoder encoder = mock(TermEmbeddingEncoder.class);
        MdmColumnRepository columns = mock(MdmColumnRepository.class);
        when(encoder.isEnabled()).thenReturn(false);
        when(cache.values()).thenReturn(List.of());
        when(columns.findUsingTermId(anyLong())).thenAnswer(inv -> columnStore.values().stream()
                .filter(c -> MdmJsonLists.readLongs(c.getTermIds()).contains(inv.getArgument(0, Long.class))).toList());
        when(columns.findByPhysNameIn(any())).thenAnswer(inv -> {
            Collection<String> names = inv.getArgument(0);
            return columnStore.values().stream().filter(c -> names.contains(c.getPhysName())).toList();
        });
        when(columns.findByColumnNameIn(any())).thenAnswer(inv -> {
            Collection<String> names = inv.getArgument(0);
            return columnStore.values().stream().filter(c -> names.contains(c.getColumnName())).toList();
        });
        when(columns.save(any(MdmColumn.class))).thenAnswer(inv -> inv.getArgument(0));
        MdmColumnSystemRepository systems = mock(MdmColumnSystemRepository.class);
        when(systems.findByColumnIdIn(any())).thenAnswer(inv -> {
            Collection<Long> ids = inv.getArgument(0);
            return ids.contains(500L) ? List.of(new MdmColumnSystem(500L, "LEGACY", "WORK_NO")) : List.of();
        });
        recorder = mock(MetaRevisionRecorder.class);
        followUps = mock(ColumnPhysUsers.class);
        when(followUps.usersOf(any())).thenReturn(List.of());
        when(repo.findById(any())).thenAnswer(inv -> Optional.ofNullable(store.get(inv.getArgument(0, Long.class))));
        when(repo.findAllById(any())).thenAnswer(inv -> {
            Iterable<Long> ids = inv.getArgument(0);
            List<MdmTerm> out = new ArrayList<>();
            ids.forEach(id -> {
                if (store.containsKey(id)) {
                    out.add(store.get(id));
                }
            });
            return out;
        });
        when(repo.findAll()).thenAnswer(inv -> new ArrayList<>(store.values()));
        when(repo.findAll(any(Specification.class), any(Sort.class))).thenAnswer(inv -> new ArrayList<>(store.values()));
        when(repo.findByPartTermIdsIsNotNull()).thenAnswer(inv ->
                store.values().stream().filter(t -> t.getPartTermIds() != null).toList());
        when(repo.findHomonymNames(any())).thenAnswer(inv -> {
            Collection<String> names = inv.getArgument(0);
            Map<String, Long> counts = store.values().stream()
                    .collect(Collectors.groupingBy(MdmTerm::getTermName, Collectors.counting()));
            return names.stream().filter(n -> counts.getOrDefault(n, 0L) > 1).toList();
        });
        when(repo.findByTermNameAndSenseNo(anyString(), anyInt())).thenAnswer(inv -> store.values().stream()
                .filter(t -> t.getTermName().equals(inv.getArgument(0)) && t.getSenseNo() == inv.getArgument(1, Integer.class))
                .findFirst());
        when(repo.findByEngAbbrIgnoreCase(anyString())).thenAnswer(inv -> store.values().stream()
                .filter(t -> inv.getArgument(0, String.class).equalsIgnoreCase(t.getEngAbbr())).toList());
        when(repo.saveAndFlush(any(MdmTerm.class))).thenAnswer(inv -> {
            MdmTerm t = inv.getArgument(0);
            if (t.getTermId() == null) {
                ReflectionTestUtils.setField(t, "termId", nextId++);
            }
            store.put(t.getTermId(), t);
            return t;
        });
        org.mockito.Mockito.doAnswer(inv -> store.remove(inv.getArgument(0, MdmTerm.class).getTermId()))
                .when(repo).delete(any(MdmTerm.class));
        service = new TermMngService(repo, embeddings, cache, encoder, new TermWriter(repo, embeddings, cache, encoder),
                new TermColumnCascade(columns, systems, recorder, List.of(followUps)), TermMngService.NO_MIN_STAGE2_SCORE, 5, 5);

        put(1L, "작업", 1, "WK", null);
        put(2L, "사번", 1, "UID", null);
        put(3L, "작업자", 1, "WRKR", null);
        put(4L, "고객", 1, "CUS", null);
        put(5L, "업체", 1, "CMP", null);
        put(6L, "번호", 1, "NO", null);
        put(7L, "작업", 2, "JOB", null);
        put(8L, "사번", 2, null, null); // 약어 없는 동음이의어
    }

    private MdmTerm put(Long id, String name, int sense, String abbr, String partsJson) {
        MdmTerm t = new MdmTerm(name, sense, name + " 정의");
        ReflectionTestUtils.setField(t, "termId", id);
        t.setEngAbbr(abbr);
        t.setPartTermIds(partsJson);
        store.put(id, t);
        return t;
    }

    private static TermSaveRequest req(Long termId, String name, int sense, String abbr, String partIds) {
        TermSaveRequest r = new TermSaveRequest();
        r.setTermId(termId);
        r.setTermName(name);
        r.setSenseNo(sense);
        r.setDefinition(name + " 정의");
        r.setEngAbbr(abbr);
        r.setPartIds(partIds);
        return r;
    }

    private MdmColumn column(long id, String name, String phys, String termIds) {
        MdmColumn c = new MdmColumn(name, phys, null);
        ReflectionTestUtils.setField(c, "columnId", id);
        c.setTermIds(termIds);
        columnStore.put(id, c);
        return c;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> list(TermSaveResult r, String key) {
        return (List<Map<String, Object>>) r.getImpact().get(key);
    }

    private static TermSaveRequest confirmed(TermSaveRequest r) {
        r.setImpactConfirmed(true);
        return r;
    }

    @Test
    void 합성어_약어는_구성_용어_약어를_이어_서버가_채운다() {
        TermSaveResult r = service.save(req(null, "작업자사번", 1, "아무거나", "1, 2"));
        assertTrue(r.isSaved());
        MdmTerm saved = store.get(r.getTermId());
        assertEquals("WK_UID", saved.getEngAbbr());
        assertEquals("[1,2]", saved.getPartTermIds());
        // 합성어로 된 합성어도 된다(결정 12)
        TermSaveResult nested = service.save(req(null, "작업자사번번호", 1, null, r.getTermId() + ",6"));
        assertEquals("WK_UID_NO", store.get(nested.getTermId()).getEngAbbr());
    }

    @Test
    void 구성_용어는_2개_이상_있는_용어_약어_있음() {
        assertMessage("구성 용어는 2개 이상이어야 합니다.", () -> service.save(req(null, "작업들", 1, null, "1")));
        assertMessage("구성 용어를 찾을 수 없습니다(ID 999).", () -> service.save(req(null, "작업들", 1, null, "1,999")));
        assertMessage("구성 용어 「사번」에 영문 약어가 없습니다.", () -> service.save(req(null, "작업사번2", 1, null, "1,8")));
        assertMessage("구성 용어 ID 형식이 올바르지 않습니다: x", () -> service.save(req(null, "작업들", 1, null, "1,x")));
    }

    @Test
    void 자기_자신과_순환은_거부한다() {
        put(20L, "작업자사번", 1, "WK_UID", "[1,2]");
        put(21L, "작업자사번번호", 1, "WK_UID_NO", "[20,6]");
        assertMessage("자기 자신을 구성 용어로 넣을 수 없습니다.", () -> service.save(req(20L, "작업자사번", 1, null, "20,1")));
        BusinessException e = assertThrows(BusinessException.class,
                () -> service.save(req(20L, "작업자사번", 1, null, "21,1")));
        assertTrue(e.getMessage().contains("「작업자사번번호」은(는) 이미 이 용어를 구성 용어로 사용합니다"), e.getMessage());
    }

    @Test
    void 구성이_같은_합성어는_하나만_두_번째는_동의어로() {
        put(20L, "고객사", 1, "CUS_CMP", "[4,5]");
        BusinessException e = assertThrows(BusinessException.class,
                () -> service.save(req(null, "고객업체", 1, null, "4,5")));
        assertEquals("구성이 같은 합성어 「고객사」(CUS_CMP)이(가) 이미 있습니다. 「고객업체」은(는) 그 용어의 별칭으로 등록하세요.",
                e.getMessage());
        // 순서가 다르면 다른 구성이다
        assertTrue(service.save(req(null, "업체고객", 1, null, "5,4")).isSaved());
        // 자기 자신은 같은 구성으로 치지 않는다(수정 저장)
        assertTrue(service.save(req(20L, "고객사", 1, null, "4,5")).isSaved());
    }

    @Test
    void 단일어_약어에는_밑줄을_넣지_않는다_옛_행은_약어를_그대로_두면_받는다() {
        assertMessage("단일어 약어에는 _ 를 넣을 수 없습니다. 여러 말을 이은 약어는 구성 용어를 지정해 합성어로 등록하세요.",
                () -> service.save(req(null, "사원번호", 1, "EMP_NO", null)));
        put(30L, "사번", 3, "EMP_ID", null); // 옛 사전에서 올린 행
        assertTrue(service.save(req(30L, "사번", 3, "emp_id", null)).isSaved());
        assertMessage("단일어 약어에는 _ 를 넣을 수 없습니다. 여러 말을 이은 약어는 구성 용어를 지정해 합성어로 등록하세요.",
                () -> service.save(req(30L, "사번", 3, "EMP_NO", null)));
    }

    @Test
    void 약어가_바뀌면_합성어_약어와_쓰는_컬럼_이름이_함께_바뀌고_저장_전에_목록을_확인한다() {
        put(20L, "작업자사번", 1, "WK_UID", "[1,2]");
        put(21L, "작업자사번번호", 1, "WK_UID_NO", "[20,6]");
        put(22L, "고객사", 1, "CUS_CMP", "[4,5]");
        column(500L, "작업 번호", "WK_NO", "[1,6]");
        column(501L, "작업자사번번호", "WK_UID_NO", "[21]");
        column(502L, "작업 사번", "WK_EMP", "[1,2]"); // 손으로 고친 물리명
        column(503L, "고객사 번호", "CUS_CMP_NO", "[22,6]"); // 바뀌지 않는 용어만 쓴다
        when(followUps.usersOf(any())).thenReturn(List.of(new ColumnPhysUsers.PhysUser("LAYOUT", "7",
                "작업 실적 전문", List.of("1.000"), List.of("WK_NO"))));

        TermSaveResult first = service.save(req(1L, "작업", 1, "WRK", null));
        assertFalse(first.isSaved());
        assertEquals("WK", store.get(1L).getEngAbbr());
        assertEquals("WK_UID", store.get(20L).getEngAbbr());
        assertEquals(List.of("작업자사번 WK_UID→WRK_UID", "작업자사번번호 WK_UID_NO→WRK_UID_NO"), list(first, "compounds").stream()
                .map(m -> m.get("termName") + " " + m.get("oldAbbr") + "→" + m.get("newAbbr")).toList());
        assertEquals(List.of("작업 번호 WK_NO→작업 번호 WRK_NO", "작업자사번번호 WK_UID_NO→작업자사번번호 WRK_UID_NO"),
                list(first, "columns").stream().map(m -> m.get("columnName") + " " + m.get("physName") + "→"
                        + m.get("newColumnName") + " " + m.get("newPhysName")).toList());
        assertEquals(2, first.getImpact().get("columnTotal"));
        assertEquals(List.of("작업 사번 WK_EMP 물리명이 용어 약어로 다시 만든 값(WK_UID)과 다릅니다"), list(first, "autoFail").stream()
                .map(m -> m.get("columnName") + " " + m.get("physName") + " " + m.get("reason")).toList());
        assertEquals(1, first.getImpact().get("autoFailTotal"));
        assertEquals(List.of("LAYOUT 작업 실적 전문 [WK_NO]"), list(first, "followUps").stream()
                .map(m -> m.get("kind") + " " + m.get("targetName") + " " + m.get("physNames")).toList());
        verify(followUps).usersOf(java.util.Set.of("WK_NO", "WK_UID_NO"));
        verify(repo, never()).saveAndFlush(any(MdmTerm.class));
        assertEquals("WK_NO", columnStore.get(500L).getPhysName(), "확인 전에는 쓰지 않는다");

        TermSaveResult second = service.save(confirmed(req(1L, "작업", 1, "WRK", null)));
        assertTrue(second.isSaved());
        assertTrue(second.getWarnings().contains(TermMngService.WARN_COMPOUND_ABBR_CHANGED));
        assertTrue(second.getWarnings().contains(TermMngService.WARN_COLUMNS_RENAMED));
        assertEquals("WRK", store.get(1L).getEngAbbr());
        assertEquals("WRK_UID", store.get(20L).getEngAbbr());
        assertEquals("WRK_UID_NO", store.get(21L).getEngAbbr());
        assertEquals("CUS_CMP", store.get(22L).getEngAbbr());
        assertEquals("WRK_NO", columnStore.get(500L).getPhysName());
        assertEquals("WRK_UID_NO", columnStore.get(501L).getPhysName());
        assertEquals("WK_EMP", columnStore.get(502L).getPhysName(), "자동 변경 불가는 그대로");
        assertEquals("CUS_CMP_NO", columnStore.get(503L).getPhysName());
        verify(recorder).column("WK_NO", "WRK_NO", true, java.util.Set.of("WORK_NO"));
        verify(recorder).column("WK_UID_NO", "WRK_UID_NO", true, java.util.Set.of());
    }

    @Test
    void 용어명이_바뀌면_쓰는_컬럼_논리명이_바뀐다() {
        column(500L, "작업 번호", "WK_NO", "[1,6]");
        column(504L, "고객번호", "CUS_NO", "[4,6]");
        TermSaveResult first = service.save(req(6L, "넘버", 1, "NO", null));
        assertFalse(first.isSaved(), "약어가 그대로여도 용어명이 바뀌면 확인받는다");
        assertEquals(List.of(), list(first, "compounds"));
        TermSaveResult second = service.save(confirmed(req(6L, "넘버", 1, "NO", null)));
        assertTrue(second.isSaved());
        assertEquals("작업 넘버", columnStore.get(500L).getColumnName());
        assertEquals("고객넘버", columnStore.get(504L).getColumnName());
        assertEquals("WK_NO", columnStore.get(500L).getPhysName());
        verify(recorder).column("WK_NO", "WK_NO", true, java.util.Set.of("WORK_NO"));
    }

    @Test
    void 새_컬럼_이름이_다른_컬럼과_겹치면_저장을_막는다() {
        column(500L, "작업 번호", "WK_NO", "[1,6]");
        column(510L, "직무 번호", "JOB_NO", "[7,6]");
        BusinessException e = assertThrows(BusinessException.class, () -> service.save(req(1L, "작업", 1, "JOB", null)));
        assertTrue(e.getMessage().startsWith("용어를 바꾸면 이 용어를 쓰는 컬럼 이름이 겹치거나 너무 길어져 저장할 수 없습니다."), e.getMessage());
        assertTrue(e.getMessage().contains("「작업 번호」(WK_NO) 새 물리명 JOB_NO 이(가) 컬럼 「직무 번호」(JOB_NO)와 겹칩니다"),
                e.getMessage());
        // 확인하고 보내도 막는다
        assertThrows(BusinessException.class, () -> service.save(confirmed(req(1L, "작업", 1, "JOB", null))));
        assertEquals("WK", store.get(1L).getEngAbbr());
        verify(repo, never()).saveAndFlush(any(MdmTerm.class));

        // 논리명 겹침 — 번호 → 사번 이면 「작업 번호」가 「작업 사번」과 같아진다
        column(511L, "작업 사번", "WK_UID", "[1,2]");
        BusinessException named = assertThrows(BusinessException.class, () -> service.save(req(6L, "사번", 5, "NO", null)));
        assertTrue(named.getMessage().contains("새 논리명 작업 사번 이(가) 컬럼 「작업 사번」(WK_UID)와 겹칩니다"), named.getMessage());
    }

    @Test
    void 새_물리명이_50자를_넘으면_저장을_막는다() {
        column(500L, "작업 번호", "WK_NO", "[1,6]");
        BusinessException e = assertThrows(BusinessException.class,
                () -> service.save(req(1L, "작업", 1, "W".repeat(48), null)));
        assertTrue(e.getMessage().contains("「작업 번호」(WK_NO) 새 물리명 " + "W".repeat(48) + "_NO 이(가) 50자를 넘습니다"),
                e.getMessage());
    }

    @Test
    void 영향이_없으면_확인_없이_저장하고_구성_용어_약어는_비울_수_없다() {
        assertTrue(service.save(req(6L, "번호", 1, "NUM", null)).isSaved());
        assertEquals("NUM", store.get(6L).getEngAbbr());

        put(20L, "작업자사번", 1, "WK_UID", "[1,2]");
        assertMessage("합성어 「작업자사번」의 구성 용어라 영문 약어를 비울 수 없습니다.",
                () -> service.save(req(1L, "작업", 1, null, null)));
    }

    @Test
    void 합성어에_쓰이는_용어는_삭제하지_않는다() {
        put(20L, "작업자사번", 1, "WK_UID", "[1,2]");
        TermDeleteRequest del = new TermDeleteRequest();
        del.setTermId(1L);
        assertMessage("「작업」은(는) 합성어 「작업자사번」의 구성 용어라 삭제할 수 없습니다. 합성어에서 먼저 빼세요.",
                () -> service.delete(del));
        del.setTermId(20L);
        service.delete(del);
        assertNull(store.get(20L));
        del.setTermId(1L);
        service.delete(del);
        assertNull(store.get(1L));
    }

    @Test
    void 구성_후보는_이름과_옛_약어_양쪽에서_찾는다() {
        store.remove(7L); // 동음이의어 없이
        store.remove(8L);
        RecommendRequest r = new RecommendRequest();
        r.setTermName("작업자사번");
        r.setEngAbbr("WK_UID");
        r.setWithCompound(true);
        Map<String, Object> out = service.recommend(r);
        @SuppressWarnings("unchecked")
        Map<String, Object> compound = (Map<String, Object>) out.get("compound");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> suggestions = (List<Map<String, Object>>) compound.get("suggestions");
        assertEquals(List.of("NAME WRKR_UID false", "ABBR WK_UID true"), suggestions.stream()
                .map(s -> s.get("source") + " " + s.get("abbr") + " " + s.get("sameAsAbbr")).toList());
        assertNull(compound.get("derivedAbbr"));
        assertEquals(List.of(), compound.get("problems"));

        // 이름과 약어가 같은 구성을 가리키면 하나로 합친다
        r.setEngAbbr("WRKR_UID");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> merged = (List<Map<String, Object>>) ((Map<String, Object>) service.recommend(r)
                .get("compound")).get("suggestions");
        assertEquals(1, merged.size());
        assertEquals("BOTH", merged.get(0).get("source"));
    }

    @Test
    void 지금_구성의_자동_약어와_같은_구성_합성어와_문제를_알린다() {
        put(20L, "고객사", 1, "CUS_CMP", "[4,5]");
        RecommendRequest r = new RecommendRequest();
        r.setTermName("고객업체");
        r.setPartIds("4,5");
        r.setWithCompound(true);
        @SuppressWarnings("unchecked")
        Map<String, Object> compound = (Map<String, Object>) service.recommend(r).get("compound");
        assertEquals("CUS_CMP", compound.get("derivedAbbr"));
        @SuppressWarnings("unchecked")
        Map<String, Object> same = (Map<String, Object>) compound.get("sameCompound");
        assertEquals(20L, same.get("termId"));

        r.setPartIds("1,8");
        @SuppressWarnings("unchecked")
        Map<String, Object> bad = (Map<String, Object>) service.recommend(r).get("compound");
        assertNull(bad.get("derivedAbbr"));
        assertEquals(List.of("구성 용어 「사번」에 영문 약어가 없습니다."), bad.get("problems"));
    }

    @Test
    void 동음이의어_구성_용어는_의미를_고르게_한다() {
        RecommendRequest r = new RecommendRequest();
        r.setTermName("작업번호");
        r.setWithCompound(true);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> suggestions = (List<Map<String, Object>>) ((Map<String, Object>) service.recommend(r)
                .get("compound")).get("suggestions");
        assertEquals(1, suggestions.size());
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> parts = (List<Map<String, Object>>) suggestions.get(0).get("parts");
        assertNull(parts.get(0).get("termId"));
        assertEquals(Boolean.TRUE, parts.get(0).get("homonym"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> cands = (List<Map<String, Object>>) parts.get(0).get("candidates");
        assertEquals(List.of(1L, 7L), cands.stream().map(m -> m.get("termId")).toList());
        assertEquals(6L, parts.get(1).get("termId"));
        assertNull(suggestions.get(0).get("abbr"));
    }

    @Test
    void 조회_행에_구성_용어를_싣는다() {
        put(20L, "작업자사번", 1, "WK_UID", "[1,2]");
        TermSearchRequest s = new TermSearchRequest();
        s.setKeyword("작업자사번");
        List<TermRow> rows = service.search(s).getList().stream()
                .filter(row -> Objects.equals(row.getTermId(), 20L)).toList();
        assertEquals(List.of(1L, 2L), rows.get(0).getPartIds());
        assertEquals(List.of("작업 1 true", "사번 1 true"), rows.get(0).getParts().stream()
                .map(m -> m.get("termName") + " " + m.get("senseNo") + " " + m.get("homonym")).toList());
        assertFalse(rows.get(0).isHomonym());

        // 행마다 동음이의어 여부 — 작업(1·2)은 참, 작업자는 거짓
        s.setKeyword("작업");
        Map<String, Boolean> homonym = new LinkedHashMap<>();
        service.search(s).getList().forEach(row -> homonym.put(row.getTermName() + row.getSenseNo(), row.isHomonym()));
        assertEquals(Boolean.TRUE, homonym.get("작업1"));
        assertEquals(Boolean.TRUE, homonym.get("작업2"));
        assertEquals(Boolean.FALSE, homonym.get("작업자1"));
    }

    private static void assertMessage(String expected, org.junit.jupiter.api.function.Executable call) {
        BusinessException e = assertThrows(BusinessException.class, call);
        assertEquals(expected, e.getMessage());
    }
}
