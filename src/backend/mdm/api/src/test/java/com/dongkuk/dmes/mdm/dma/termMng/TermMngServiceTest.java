package com.dongkuk.dmes.mdm.dma.termMng;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.mdm.common.embedding.TermEmbeddingRepository;
import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import com.dongkuk.dmes.mdm.dma.support.TermRecommendationCache;
import com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendCandidate;
import com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendRequest;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermDeleteRequest;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermRow;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSaveRequest;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSaveResult;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSearchRequest;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSearchResult;
import com.dongkuk.dmes.mdm.dma.termMng.service.TermMngService;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * TSK-04-02 design.md §3.2 — I6(중복 거부), I7(정의 필수), I8(약어 중복 경고), I12(인코더 비활성),
 * I18(경계값), I19(롤백 시 캐시 갱신 안 됨). {@code @Transactional} 을 붙이지 않는다 — I19 가 캐시 갱신을
 * 커밋 후로 미루므로, 클래스 트랜잭션이 있으면 커밋 콜백 자체가 일어나지 않아 저장 직후 캐시를 확인하는
 * 케이스가 항상 거짓 실패한다. 대신 {@code @BeforeEach} 가 테이블을 지우고 캐시를 리셋한다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK)
@ActiveProfiles("local")
class TermMngServiceTest extends AbstractMdmSharedDbTest {

    @Autowired
    TermMngService service;
    @Autowired
    MdmTermRepository termRepository;
    @Autowired
    TermEmbeddingRepository embeddingRepository;
    @Autowired
    TermRecommendationCache cache;
    @Autowired
    PlatformTransactionManager transactionManager;

    @BeforeEach
    void cleanUp() {
        termRepository.deleteAll();
        cache.reloadAll();
    }

    private static TermSaveRequest req(String termName, int senseNo, String definition) {
        TermSaveRequest r = new TermSaveRequest();
        r.setTermName(termName);
        r.setSenseNo(senseNo);
        r.setDefinition(definition);
        return r;
    }

    // ── 첫 조회 상한(화면 성능 가이드 R1) ──

    @Test
    void 조건_없는_조회에_limit_이_오면_TERM_ID_앞쪽만_주고_전체_건수와_잘림을_알린다() {
        Long first = service.save(req("코일", 1, "코일 정의")).getTermId();
        Long second = service.save(req("두께", 1, "두께 정의")).getTermId();
        service.save(req("폭", 1, "폭 정의"));
        TermSearchRequest q = new TermSearchRequest();
        q.setLimit(2);

        TermSearchResult result = service.search(q);

        assertEquals(List.of(first, second), result.getList().stream().map(TermRow::getTermId).toList());
        assertEquals(3, result.getTotalCount());
        assertTrue(result.isTruncated());
    }

    @Test
    void limit_이_없거나_조건이_있으면_상한_없이_전부_주고_잘림은_false() {
        service.save(req("코일", 1, "코일 정의"));
        service.save(req("코일", 2, "코일 정의2"));
        service.save(req("두께", 1, "두께 정의"));
        TermSearchRequest withKeyword = new TermSearchRequest();
        withKeyword.setKeyword("코일");
        withKeyword.setLimit(1);
        TermSearchRequest whitespaceOnly = new TermSearchRequest();
        whitespaceOnly.setKeyword("  ");
        whitespaceOnly.setLimit(1);

        TermSearchResult noLimit = service.search(new TermSearchRequest());
        TermSearchResult keyword = service.search(withKeyword);
        TermSearchResult blank = service.search(whitespaceOnly);

        assertEquals(3, noLimit.getList().size());
        assertEquals(3, noLimit.getTotalCount());
        assertFalse(noLimit.isTruncated());
        assertEquals(2, keyword.getList().size());
        assertEquals(2, keyword.getTotalCount());
        assertFalse(keyword.isTruncated());
        // 공백만 든 검색어는 조건 없음과 같다 — 상한이 걸린다
        assertEquals(1, blank.getList().size());
        assertEquals(3, blank.getTotalCount());
        assertTrue(blank.isTruncated());
    }

    // ── I6 ──

    @Test
    void I6_같은_표기_의미번호_중복_저장은_거부한다() {
        service.save(req("구름", 1, "하늘의 물방울 집합"));
        BusinessException ex = assertThrows(BusinessException.class,
                () -> service.save(req("구름", 1, "다른 정의")));
        assertTrue(ex.getMessage().contains("이미"), ex.getMessage());
    }

    @Test
    void 조회한_뒤_바뀌거나_지워진_용어는_옛_지문으로_저장하지_못한다() {
        Long id = service.save(req("수", 1, "세는 값")).getTermId();
        String opened = service.search(new TermSearchRequest()).getList().get(0).getRev();
        TermSaveRequest alias = new TermSaveRequest();
        alias.setAliasOf(id);
        alias.setTermName("갯수");
        service.save(alias);

        TermSaveRequest stale = req("수", 1, "고친 정의");
        stale.setTermId(id);
        stale.setBaseRev(opened);
        BusinessException ex = assertThrows(BusinessException.class, () -> service.save(stale));
        assertTrue(ex.getMessage().contains("변경되거나 삭제"), ex.getMessage());
        TermRow kept = service.search(new TermSearchRequest()).getList().get(0);
        assertEquals(List.of("갯수"), kept.getAliases());

        stale.setBaseRev(kept.getRev());
        stale.setAliases("갯수,개수");
        service.save(stale);
        TermRow saved = service.search(new TermSearchRequest()).getList().get(0);
        assertEquals(List.of("갯수", "개수"), saved.getAliases());

        // 지문이 없는 저장(용어 대상 등록)은 비교하지 않는다
        stale.setBaseRev(null);
        service.save(stale);

        TermDeleteRequest del = new TermDeleteRequest();
        del.setTermId(id);
        service.delete(del);
        stale.setBaseRev(saved.getRev());
        assertThrows(BusinessException.class, () -> service.save(stale));
        assertEquals(0, service.search(new TermSearchRequest()).getTotalCount());
    }

    @Test
    void 저장_응답에는_전체_용어_목록을_싣지_않는다() throws Exception {
        service.save(req("코일", 1, "코일 정의"));
        TermSaveResult saved = service.save(req("두께", 1, "두께 정의"));

        assertNotNull(saved.getTermId());
        // JSON 으로 직렬화한 응답에 list 필드가 없다 — 화면이 현재 조건으로 다시 조회한다.
        String json = new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsString(saved);
        assertTrue(!json.contains("\"list\""), json);
    }

    @Test
    void I6_같은_표기라도_의미번호가_다르면_저장된다() {
        service.save(req("배", 1, "과일"));
        TermSaveResult second = service.save(req("배", 2, "탈것"));
        assertNotNull(second.getTermId());
    }

    @Test
    void I6_자기_자신을_수정할_때는_중복으로_보지_않는다() {
        TermSaveResult saved = service.save(req("눈", 1, "겨울에 내리는 것"));
        TermSaveRequest update = req("눈", 1, "겨울에 내리는 흰 것");
        update.setTermId(saved.getTermId());
        TermSaveResult updated = service.save(update);
        assertEquals(saved.getTermId(), updated.getTermId());
    }

    // ── I7 ──

    @Test
    void I7_정의가_없으면_저장을_거부한다() {
        assertThrows(BusinessException.class, () -> service.save(req("허공", 1, "")));
        assertThrows(BusinessException.class, () -> service.save(req("허공2", 1, null)));
    }

    /**
     * D-006·D-009·D-010 회귀 — synonyms/aliases/systems 는 콤마 구분 문자열로 받아야 한다(배열이 아니다).
     * 실측(curl)으로 배열을 params 에 직접 실으면 OASIS 가 "Generic type" 오류로 죽는 것을 확인했다
     * (design.md Build 이탈 참고). 이 테스트는 서비스가 콤마 문자열을 올바르게 배열로 분해해 저장하는지만
     * 확인한다 — OASIS 바인딩 자체는 이 단위 테스트가 거치지 않으므로 e2e 가 실제 HTTP 경로를 커버한다.
     */
    @Test
    void 콤마_구분_문자열이_배열로_분해되어_저장된다() {
        TermSaveRequest request = req("콤마파싱", 1, "정의");
        request.setSynonyms(" 배치(ERP) , 뱃치(MES) ");
        request.setAliases("코일ID,COIL_ID");
        request.setSystems("MES, ERP");
        TermSaveResult result = service.save(request);

        TermRow row = service.search(new TermSearchRequest()).getList().stream()
                .filter(r -> "콤마파싱".equals(r.getTermName()))
                .findFirst().orElseThrow();
        assertEquals(List.of("배치(ERP)", "뱃치(MES)"), row.getSynonyms());
        assertEquals(List.of("코일ID", "COIL_ID"), row.getAliases());
        assertEquals(List.of("MES", "ERP"), row.getSystems());
    }

    // ── I8 ──

    @Test
    void I8_영문약어_중복은_저장을_막지_않고_경고만_낸다() {
        TermSaveRequest first = req("코일", 1, "감아 놓은 강판");
        first.setEngAbbr("COIL");
        service.save(first);

        TermSaveRequest second = req("코일", 2, "다른 의미의 코일");
        second.setEngAbbr("COIL");
        TermSaveResult result = service.save(second);

        assertTrue(result.getWarnings().contains("ENG_ABBR_DUP"), result.getWarnings().toString());
        assertTrue(termRepository.findByTermNameAndSenseNo("코일", 2).isPresent(), "경고여도 저장은 성공해야 한다");
    }

    @Test
    void I8_대소문자만_다른_영문약어도_중복으로_경고한다() {
        TermSaveRequest first = req("코일", 1, "감아 놓은 강판");
        first.setEngAbbr("coil");
        service.save(first);

        TermSaveRequest second = req("코일", 2, "다른 의미의 코일");
        second.setEngAbbr("COIL");
        TermSaveResult result = service.save(second);

        assertTrue(result.getWarnings().contains("ENG_ABBR_DUP"), result.getWarnings().toString());
        assertTrue(termRepository.findByTermNameAndSenseNo("코일", 2).isPresent(), "경고여도 저장은 성공해야 한다");
    }

    @Test
    void I8_약어가_없으면_경고가_없다() {
        TermSaveResult result = service.save(req("무약어", 1, "정의"));
        assertTrue(result.getWarnings().isEmpty());
    }

    // ── 결정 4·8 (2026-12-17) — 동의어 겹침 경고 · [동의어로 등록] ──

    @Test
    void 동의어가_다른_용어의_표기와_같으면_저장하고_약어를_붙여_경고한다() {
        TermSaveRequest shape = req("형태", 1, "겉모양");
        shape.setEngAbbr("SHP");
        service.save(shape);

        TermSaveRequest type = req("유형", 1, "같은 성질의 묶음");
        type.setSynonyms("형태(ERP)");
        TermSaveResult result = service.save(type);

        assertTrue(termRepository.findByTermNameAndSenseNo("유형", 1).isPresent(), "경고여도 저장은 성공해야 한다");
        assertEquals(List.of("SYNONYM_CLASH"), result.getWarnings());
        assertEquals(List.of("「형태(ERP)」은(는) 용어 「형태」(SHP)에도 등록되어 있습니다. 같은 뜻이면 한쪽을 삭제하세요."),
                result.getSynonymWarnings());
    }

    @Test
    void 별칭으로_등록하면_새_용어없이_대상_별칭에_더해지고_1차_추천에_정확히_잡힌다() {
        TermSaveRequest worker = req("근로자", 1, "근로를 제공하는 사람");
        worker.setAliases("노동자");
        Long workerId = service.save(worker).getTermId();
        long before = termRepository.count();

        TermSaveRequest add = new TermSaveRequest();
        add.setAliasOf(workerId);
        add.setTermName("작업자");
        TermSaveResult result = service.save(add);

        assertEquals(workerId, result.getTermId());
        assertEquals(before, termRepository.count(), "새 용어는 만들지 않는다");
        assertEquals("[\"노동자\",\"작업자\"]", termRepository.findById(workerId).orElseThrow().getAliases());

        RecommendRequest reco = new RecommendRequest();
        reco.setTermName("작업자");
        @SuppressWarnings("unchecked")
        List<com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendCandidate> candidates =
                (List<com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendCandidate>) (List<?>) service.recommend(reco).get("candidates");
        assertTrue(candidates.stream().anyMatch(c -> workerId.equals(c.getTermId()) && c.getScore() == 1.0d),
                candidates.toString());
    }

    // ── I12 ──

    @Test
    void I12_인코더_비활성_상태에서_저장해도_성공하고_EMBEDDING이_NULL로_남는다() {
        TermSaveResult saved = service.save(req("임베딩없음", 1, "정의"));
        assertTrue(embeddingRepository.findEmbedding(saved.getTermId()).isEmpty());
    }

    @Test
    void I12_인코더_비활성이면_recommend의_2차_결과가_빈배열이고_stage2Enabled는_false다() {
        RecommendRequest req = new RecommendRequest();
        req.setTermName("아무거나");
        req.setDefinition("정의");
        Map<String, Object> result = service.recommend(req);
        assertEquals(Boolean.FALSE, result.get("stage2Enabled"));
        @SuppressWarnings("unchecked")
        List<Object> candidates = (List<Object>) result.get("candidates");
        boolean hasStage2 = candidates.stream()
                .anyMatch(c -> "2".equals(((com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendCandidate) c).getStage()));
        assertFalse(hasStage2);
    }

    // ── I18 경계값 ──

    @Test
    void I18_표기가_2자_미만이면_1차_추천이_비어있다() {
        service.save(req("가나다", 1, "정의"));
        RecommendRequest req = new RecommendRequest();
        req.setTermName("가"); // 1자
        Map<String, Object> result = service.recommend(req);
        @SuppressWarnings("unchecked")
        List<Object> candidates = (List<Object>) result.get("candidates");
        assertTrue(candidates.isEmpty());
    }

    @Test
    void I18_정확히_일치하면_점수1_0이고_동의어_접미사를_뗀_이름으로도_매치된다() {
        TermSaveRequest batch = req("배치", 1, "ERP 용어");
        batch.setSystems("ERP");
        service.save(batch);

        TermSaveRequest existing = req("일괄처리", 2, "이미 등록된 용어");
        existing.setSynonyms("배치(ERP)");
        service.save(existing);

        // 지금 새로 등록 중인(termId 없음) 용어의 표기가 "배치" — "일괄처리"의 동의어 "배치(ERP)"
        // 접미사를 뗀 이름과 정확히 일치해야 한다.
        RecommendRequest req = new RecommendRequest();
        req.setTermName("배치");
        Map<String, Object> result = service.recommend(req);
        @SuppressWarnings("unchecked")
        List<com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendCandidate> candidates =
                (List<com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendCandidate> ) (List<?>) result.get("candidates");
        boolean matched = candidates.stream()
                .anyMatch(c -> "일괄처리".equals(c.getTermName()) && c.getScore() == 1.0d);
        assertTrue(matched, candidates.toString());
    }

    @Test
    void I18_편집중인_자기_자신은_후보에서_제외된다() {
        TermSaveResult saved = service.save(req("자기제외", 1, "정의"));
        RecommendRequest req = new RecommendRequest();
        req.setTermId(saved.getTermId());
        req.setTermName("자기제외");
        Map<String, Object> result = service.recommend(req);
        @SuppressWarnings("unchecked")
        List<com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendCandidate> candidates =
                (List<com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendCandidate>) (List<?>) result.get("candidates");
        assertTrue(candidates.stream().noneMatch(c -> c.getTermId().equals(saved.getTermId())));
    }

    @Test
    void I18_편집거리_점수_0_5_경계값_포함_그_아래는_제외된다() {
        // "ABCD" 기준 — "ABXY"(distance=2, maxLen=4 → score=0.5, 포함) vs "AXYZ"(distance=3 → score=0.25, 제외).
        service.save(req("ABXY", 1, "경계값 포함 후보"));
        service.save(req("AXYZ", 1, "경계값 제외 후보"));

        RecommendRequest req = new RecommendRequest();
        req.setTermName("ABCD");
        Map<String, Object> result = service.recommend(req);
        @SuppressWarnings("unchecked")
        List<com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendCandidate> candidates =
                (List<com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendCandidate>) (List<?>) result.get("candidates");

        assertTrue(candidates.stream().anyMatch(c -> "ABXY".equals(c.getTermName())), candidates.toString());
        assertTrue(candidates.stream().noneMatch(c -> "AXYZ".equals(c.getTermName())), candidates.toString());
    }

    @Test
    void I18_한_글자_비교대상은_포함_가점을_받지_않는다() {
        // "명령문" 질의 — "명"(1자)은 질의에 포함되지만 포함 가점 없이 편집 거리 점수(1 − 2/3 = 0.33)라 빠진다.
        // "명령문서" 는 질의를 포함하므로 0.7 + 0.2 × 3/4 = 0.85 로 남는다.
        service.save(req("명", 1, "이름"));
        service.save(req("명령문서", 1, "명령을 적은 문서"));

        List<com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendCandidate> candidates = stage1("명령문");

        assertTrue(candidates.stream().noneMatch(c -> "명".equals(c.getTermName())), candidates.toString());
        assertTrue(candidates.stream().anyMatch(c -> "명령문서".equals(c.getTermName())), candidates.toString());
    }

    @Test
    void I18_한_글자_비교대상은_정확히_같을_때만_후보다() {
        // "명령" ↔ "명": 편집 거리로는 1 − 1/2 = 0.5 라 컷오프에 걸리지만, 한 글자 쪽은 정확 일치만 인정한다.
        service.save(req("명", 1, "이름"));

        assertTrue(stage1("명령").stream().noneMatch(c -> "명".equals(c.getTermName())));
    }

    @Test
    void I18_포함_점수는_길이가_비슷할수록_높다() {
        // 0.7 + 0.2 × 짧은쪽/긴쪽 — "코일센터"(2/4 → 0.8), "코일번호이력"(2/6 → 0.7667)
        service.save(req("코일센터", 1, "코일 보관 센터"));
        service.save(req("코일번호이력", 1, "코일 번호 이력"));

        List<com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendCandidate> candidates = stage1("코일");

        assertEquals(0.8d, score(candidates, "코일센터"), 1e-9, candidates.toString());
        assertEquals(0.7d + 0.2d * 2 / 6, score(candidates, "코일번호이력"), 1e-9, candidates.toString());
    }

    @SuppressWarnings("unchecked")
    private List<com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendCandidate> stage1(String termName) {
        RecommendRequest req = new RecommendRequest();
        req.setTermName(termName);
        Map<String, Object> result = service.recommend(req);
        return ((List<com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendCandidate>) (List<?>) result.get("candidates"))
                .stream().filter(c -> "1".equals(c.getStage())).toList();
    }

    private static double score(List<com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendCandidate> candidates, String name) {
        return candidates.stream().filter(c -> name.equals(c.getTermName())).findFirst()
                .orElseThrow(() -> new AssertionError(name + " 없음: " + candidates)).getScore();
    }

    // ── I19 ──

    @Test
    void I19_저장_직후_트랜잭션이_없으면_캐시가_즉시_갱신된다() {
        TermSaveResult saved = service.save(req("즉시캐시", 1, "정의"));
        assertNotNull(cache.get(saved.getTermId()));
        assertEquals("즉시캐시", cache.get(saved.getTermId()).termName());
    }

    @Test
    void I19_트랜잭션이_롤백되면_DB에도_캐시에도_남지_않는다() {
        TermSaveRequest req = req("롤백용어", 1, "정의");
        TransactionTemplate tx = new TransactionTemplate(transactionManager);

        assertThrows(RuntimeException.class, () -> tx.execute(status -> {
            service.save(req);
            throw new RuntimeException("강제 롤백");
        }));

        assertTrue(termRepository.findByTermNameAndSenseNo("롤백용어", 1).isEmpty(), "DB 에 남아있으면 안 된다");
        boolean cached = cache.values().stream().anyMatch(c -> "롤백용어".equals(c.termName()));
        assertFalse(cached, "롤백된 저장이 캐시에 유령 항목을 남겼다 — afterCommit 이 아니라 즉시 갱신하는 변이를 의심하라");
    }

    // ── delete ──

    @Test
    void 삭제_후_DB에도_캐시에도_남지_않는다() {
        TermSaveResult saved = service.save(req("삭제대상", 1, "정의"));
        assertNotNull(cache.get(saved.getTermId()), "저장 직후에는 캐시에 있어야 한다");

        TermDeleteRequest del = new TermDeleteRequest();
        del.setTermId(saved.getTermId());
        service.delete(del);

        assertTrue(termRepository.findById(saved.getTermId()).isEmpty());
        assertNull(cache.get(saved.getTermId()), "삭제 후에도 캐시에 남아있다 — cache.remove 호출 누락을 의심하라");
    }

    // ── I18 상위 5건 + 동점 처리 ──

    @Test
    void I18_상위_5건만_반환하고_동점이면_termId_오름차순이다() {
        List<Long> ids = new ArrayList<>();
        for (int i = 1; i <= 7; i++) {
            TermSaveResult saved = service.save(req("동일점수", i, "정의" + i));
            ids.add(saved.getTermId());
        }

        RecommendRequest req = new RecommendRequest();
        req.setTermName("동일점수"); // 7건 모두와 정확히 일치 — 전부 score=1.0 동점.
        Map<String, Object> result = service.recommend(req);
        @SuppressWarnings("unchecked")
        List<RecommendCandidate> candidates = (List<RecommendCandidate>) (List<?>) result.get("candidates");

        assertEquals(5, candidates.size(), "상위 5건만 반환해야 한다: " + candidates);
        List<Long> expectedTop5 = ids.subList(0, 5); // termId 오름차순(가장 먼저 등록된 5건).
        List<Long> actualIds = candidates.stream().map(RecommendCandidate::getTermId).toList();
        assertEquals(expectedTop5, actualIds, "동점이면 termId 오름차순이어야 한다");
    }

    // ── 칸 길이(ORA-12899 예방) ──

    @Test
    void 정의는_4000바이트까지_통과하고_4001바이트와_한글_1334자는_거절한다() {
        assertNotNull(service.save(req("길이검사1", 1, "a".repeat(4000))).getTermId());
        BusinessException over = assertThrows(BusinessException.class, () -> service.save(req("길이검사2", 1, "a".repeat(4001))));
        assertTrue(over.getMessage().contains("정의") && over.getMessage().contains("4000바이트"), over.getMessage());
        assertNotNull(service.save(req("길이검사3", 1, "가".repeat(1333))).getTermId());
        assertThrows(BusinessException.class, () -> service.save(req("길이검사4", 1, "가".repeat(1334))));
    }

    @Test
    void 표기_맥락_영문명은_4000바이트_영문_약어는_50자를_넘으면_거절한다() {
        assertNotNull(service.save(req("가".repeat(101), 1, "정의")).getTermId(), "100자 상한은 걸지 않는다");
        BusinessException name = assertThrows(BusinessException.class, () -> service.save(req("가".repeat(1334), 1, "정의")));
        assertTrue(name.getMessage().contains("표기"), name.getMessage());
        TermSaveRequest ctx = req("길이검사8", 1, "정의");
        ctx.setContext("a".repeat(4001));
        assertTrue(assertThrows(BusinessException.class, () -> service.save(ctx)).getMessage().contains("맥락"));
        TermSaveRequest eng = req("길이검사9", 1, "정의");
        eng.setEngName("a".repeat(4001));
        assertTrue(assertThrows(BusinessException.class, () -> service.save(eng)).getMessage().contains("영문명"));
        TermSaveRequest abbr = req("길이검사5", 1, "정의");
        abbr.setEngAbbr("A".repeat(51));
        assertTrue(assertThrows(BusinessException.class, () -> service.save(abbr)).getMessage().contains("영문 약어"));
        assertEquals(1, termRepository.count(), "거절된 저장은 아무것도 쓰지 않는다(위에서 통과한 101자 표기 1건만 있다)");
    }

    @Test
    void 동의어는_직렬화한_JSON_바이트가_4000을_넘으면_거절한다() {
        TermSaveRequest r = req("길이검사6", 1, "정의");
        r.setSynonyms("a".repeat(3996)); // ["…"] = 4000바이트
        assertNotNull(service.save(r).getTermId());
        TermSaveRequest over = req("길이검사7", 1, "정의");
        over.setSynonyms("a".repeat(3997));
        assertTrue(assertThrows(BusinessException.class, () -> service.save(over)).getMessage().contains("동의어"));
    }
}
