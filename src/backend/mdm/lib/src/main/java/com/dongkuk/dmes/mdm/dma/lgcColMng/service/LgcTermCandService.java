package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import com.dongkuk.dmes.mdm.common.support.MdmJsonLists;
import com.dongkuk.dmes.mdm.dma.termMng.service.CompoundTermGraph;
import static com.dongkuk.dmes.mdm.common.support.MdmErrors.invalid;

import com.dongkuk.dmes.mdm.common.security.MdmStdAdminGuard;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcCandRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcCandSearchRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColBatchRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcCompoundRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcRefUploadRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcTermLookupRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.infer.LgcInferService;
import com.dongkuk.dmes.mdm.dma.lgcColMng.infer.LgcInferStartRequest;
import com.dongkuk.dmes.mdm.dma.naming.TermDictionary;
import com.dongkuk.dmes.mdm.dma.naming.TermEntry;
import com.dongkuk.dmes.mdm.dma.support.TermDictionaryLoader;
import com.dongkuk.dmes.mdm.dma.support.TermSurfaces;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSaveRequest;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSaveResult;
import com.dongkuk.dmes.mdm.dma.termMng.service.TermMngService;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 기존 컬럼 관리({@code lgcColMng}) 「② 용어 대상·내용 유추」 탭 OASIS 진입 서비스(설계 §8, 기능설계서 §4·§6.2, P2).
 *
 * <p>BPMN {@code services/dma/lgcColMng.bpmn} 의 용어 대상 분기({@code cand*}·{@code refUpload}·{@code compound*}·{@code infer*})와 1:1 이다.
 * 읽기({@code candSearch}·{@code candView}·{@code compoundSuggest}·{@code inferStatus}·{@code termLookup})와 확인 저장({@code candSave}·
 * {@code candHint}, 담당자도 — 기능설계서 B-102·§7.3)은 서버 역할 검사가 없다. 나머지 쓰기는 표준 관리자만이다({@link MdmStdAdminGuard}).
 *
 * <p>용어 사전은 용어 관리 경로로만 바꾼다 — 별칭 {@link TermMngService#aliasOf}, 동의어 {@link TermMngService#synonymOf}, 새 용어·합성어
 * {@link TermMngService#save}, 별칭 빼기 {@link TermMngService#removeAlias}. 등록·반려·되돌리기 뒤에는 그 대상에 걸린 기존 컬럼만 다시
 * 분해한다({@link LgcCandCollector#resplit}).
 *
 * <p>LLM 유추는 {@link LgcInferService} 실행기가 OASIS 동작 밖에서 돈다(설계 §9.2). 여기서는 넣기·상태·멈춤만 넘긴다.
 *
 * <p><b>{@code @Transactional} 을 붙이지 않는다</b>(OASIS 이름 바인딩). 트랜잭션은 OASIS 가 동작 단위로 건다. {@code candRegister} 만 대상마다
 * 새 트랜잭션(REQUIRES_NEW)을 열어 한 대상 실패가 다른 대상을 되돌리지 않게 한다({@code mapSaveBatch} 와 같다).
 */
@Service("lgcTermCandService")
public class LgcTermCandService {

    private static final Logger log = LoggerFactory.getLogger(LgcTermCandService.class);
    private static final ObjectMapper JSON = new ObjectMapper();

    static final int DEFAULT_PAGE_SIZE = 200;
    /** 한 쪽 최대 행 수 — 화면 쪽 크기 고르기(100~2,000)와 같다. 넘으면 MDM021. */
    static final int MAX_PAGE_SIZE = 2000;
    static final int DEFAULT_COLLECT_CHUNK = 1000;
    static final int MAX_COLLECT_CHUNK = 5000;
    static final int SOURCE_LIMIT = 20;
    /** 근거 표 — (기존 컬럼명, 설명) 묶음 최대 수(단서 계산 {@link #CLUE_GROUP_LIMIT} 과 같게)와 읽는 걸린 행 최대 수. */
    static final int SOURCE_GROUP_LIMIT = 200;
    static final int SOURCE_GROUP_ROWS = 2000;
    /** 단서(옛 약어·주변 말) 계산 — 대상마다 행 많은 (기존 컬럼명, 설명) 묶음 수. 목록과 상세가 같은 값을 쓴다. */
    static final int CLUE_GROUP_LIMIT = 200;
    static final int MAX_REF_ROWS = 5000;
    static final double DEFAULT_MIN_RATIO = 0.7d;
    static final int DEFAULT_MIN_ROWS = 3;
    static final int DEFAULT_LOOKUP_LIMIT = 20;
    static final int MAX_LOOKUP_LIMIT = 50;
    /** 등록 전 상태 — 확정 값 저장·보류를 받는다. */
    static final Set<String> EDITABLE = Set.of(LgcCandRules.NEW, LgcCandRules.INFERRED, LgcCandRules.CONFIRMED, LgcCandRules.HOLD);

    private final LgcTermCandStore store;
    private final LgcCandCollector collector;
    private final LgcColWriter writer;
    private final TermMngService termMngService;
    private final MdmTermRepository termRepository;
    private final LgcTokenSimilarity tokenSimilarity;
    private final LgcInferService inferService;
    private final MdmStdAdminGuard guard;
    private final TransactionTemplate itemTx;

    public LgcTermCandService(LgcTermCandStore store, LgcCandCollector collector, LgcColWriter writer, TermMngService termMngService,
                              MdmTermRepository termRepository, LgcTokenSimilarity tokenSimilarity, LgcInferService inferService,
                              MdmStdAdminGuard guard, PlatformTransactionManager transactionManager) {
        this.store = store;
        this.collector = collector;
        this.writer = writer;
        this.termMngService = termMngService;
        this.termRepository = termRepository;
        this.tokenSimilarity = tokenSimilarity;
        this.inferService = inferService;
        this.guard = guard;
        this.itemTx = new TransactionTemplate(transactionManager);
        this.itemTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    // ── action: candCollect ───────────────────────────────────────────

    /**
     * 이미 분해한 행에서 용어 대상을 모은다(뒤늦게 모으기, 설계 §8.1 ①). 대상 = 정방향 분해에 숫자 아닌 모르는 낱말이 있고 걸린 대상이 하나도
     * 없는 행, 행 ID 순 {@code chunkSize}(기본 1,000, 최대 5,000)행. 화면이 {@code done} 까지 반복 호출한다. {@code restart} 면 열린 대상의
     * 연결을 모두 지우고 처음부터 다시 잇는다(대상 행·값은 남는다). 이미 이은 행은 다시 보지 않으므로 몇 번 불러도 같다.
     */
    public Map<String, Object> candCollect(LgcColBatchRequest request) {
        guard.requireStdAdmin();
        Integer size = request == null ? null : request.getChunkSize();
        int chunk = size == null || size <= 0 ? DEFAULT_COLLECT_CHUNK : Math.min(size, MAX_COLLECT_CHUNK);
        int cleared = 0;
        if (request != null && Boolean.TRUE.equals(request.getRestart())) {
            cleared = store.deleteAllOpenLinks();
        }
        List<LgcTermCandStore.RowSplit> rows = store.pendingCollect(chunk);
        LgcCandCollector.Collected c = collector.link(rows);
        int remaining = store.pendingCollectCount();
        // 안전 — 낱말을 하나도 잇지 못한 묶음이면(분해 결과 모양이 어긋난 행) 더 돌지 않는다
        boolean stuck = !rows.isEmpty() && c.linked() == 0;
        boolean done = remaining == 0 || stuck;
        // 마지막 호출에서만 빈 대상 정리 — 처음부터(restart) 다시 이을 때 아직 잇지 않은 행의 대상을 지우지 않게
        int orphans = done ? collector.deleteOrphans() : 0;
        log.info("[lgcColMng] candCollect — rows={} linked={} newCands={} remaining={} cleared={} stuck={} orphansRemoved={}", rows.size(),
                c.linked(), c.newCands(), remaining, cleared, stuck, orphans);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("processed", rows.size());
        out.put("linked", c.linked());
        out.put("newCands", c.newCands());
        out.put("remaining", stuck ? 0 : remaining);
        out.put("stuck", stuck ? remaining : 0);
        out.put("orphansRemoved", orphans);
        out.put("done", done);
        return out;
    }

    // ── action: candAdd ───────────────────────────────────────────────

    /**
     * 사람이 고른 낱말을 용어 대상으로 넣는다([용어 대상으로]). 이미 있는 대상은 그대로 두고, {@code lgcColIds} 가 오면 그 행에 잇는다.
     * {@code added} = 새로 만든 대상 수, {@code linked} = 새로 이은 연결 수.
     */
    public Map<String, Object> candAdd(LgcCandRequest request) {
        guard.requireStdAdmin();
        List<String> words = request == null || request.getWords() == null ? List.of()
                : request.getWords().stream().map(LgcCandRules::wordOf).filter(Objects::nonNull).distinct().toList();
        if (words.isEmpty()) {
            throw invalid("용어 대상으로 넣을 낱말을 주세요");
        }
        LgcTermCandStore.Ensured e = store.ensureCands(words);
        List<Long> rowIds = LgcCandRules.longs(request.getLgcColIds());
        List<LgcTermCandStore.Link> links = new ArrayList<>();
        for (String w : words) {
            Long candId = e.ids().get(w.toUpperCase(java.util.Locale.ROOT));
            rowIds.forEach(id -> links.add(new LgcTermCandStore.Link(candId, id, 0)));
        }
        int linked = store.insertLinks(links);
        store.markManual(e.ids().values()); // 사람이 넣은 대상 — 빈 대상 정리가 지우지 않는다
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("added", e.created());
        out.put("linked", linked);
        out.put("candIds", words.stream().map(w -> e.ids().get(w.toUpperCase(java.util.Locale.ROOT))).toList());
        return out;
    }

    // ── action: candSearch ────────────────────────────────────────────

    /**
     * 용어 대상 목록 한 쪽(기본 200, 걸린 행 많은 순) — 상태·검색어 조건, 상태별 수, 진행(남은 한글 낱말·용어 대기 행). 행마다 유추 값·확정
     * 값의 요약과 막는 검사 코드({@code checkCodes})를 싣는다. 옛 약어 단서 첫째({@code abbrHint}·{@code abbrHintRows}·종류
     * {@code abbrHintKind} = ALIGNED·MATCHES_TERM·LEFTOVER)와 주변 말({@code wordContext})도 싣는다({@link LgcCandClues}, 이 쪽 대상만
     * 한 번에 읽음). 검색어가 있으면 그 낱말을 새로 등록해야 하는지의 판정({@code keywordInfo}, {@link #keywordInfo})과
     * 그 말이 든 등록 용어({@code terms}, 전체·등록 끝 조건의 첫 쪽만, 최대 {@value #DEFAULT_LOOKUP_LIMIT}건 — 화면은 수정 불가 행)를 함께 싣는다.
     */
    public Map<String, Object> candSearch(LgcCandSearchRequest request) {
        LgcCandSearchRequest req = request == null ? new LgcCandSearchRequest() : request;
        String stat = LgcColReader.code(req.getStat());
        if (stat != null && !LgcCandRules.STATS.contains(stat)) {
            throw invalid("상태 조건이 올바르지 않습니다: " + stat);
        }
        String keyword = req.getKeyword() == null || req.getKeyword().isBlank() ? null : req.getKeyword().trim();
        if (req.getPageSize() != null && req.getPageSize() > MAX_PAGE_SIZE) {
            throw invalid("한 쪽 행 수는 " + MAX_PAGE_SIZE + " 이하입니다: " + req.getPageSize());
        }
        int pageSize = req.getPageSize() == null || req.getPageSize() <= 0 ? DEFAULT_PAGE_SIZE : req.getPageSize();
        int page = req.getPage() == null || req.getPage() < 1 ? 1 : req.getPage();

        List<LgcTermCandStore.HintCand> hintCands = keyword == null ? List.of() : store.hintCands(keyword);
        TermDictionary dict = hintCands.isEmpty() ? null : TermDictionaryLoader.load(termRepository);
        List<Long> hintIds = hintMatched(hintCands, keyword, dict);
        List<Map<String, Object>> raw = store.page(stat, keyword, hintIds, (page - 1) * pageSize, pageSize);
        if (dict == null && !raw.isEmpty()) {
            dict = TermDictionaryLoader.load(termRepository);
        }
        Map<String, Long> candAbbrs = raw.isEmpty() ? Map.of() : store.openCandAbbrs();
        List<LgcCandRules.Peer> peers = raw.isEmpty() ? List.of() : store.confirmedPeers();
        // 옛 약어·주변 말 — 이 쪽 대상만 한 번에 읽는다
        Map<Long, List<LgcCandClues.Row>> clues = raw.isEmpty() ? Map.of()
                : store.clueRows(raw.stream().map(r -> (Long) r.get("candId")).toList(), CLUE_GROUP_LIMIT);
        Map<Long, String> abbrById = termAbbrs(dict);
        Map<String, java.util.Set<String>> owners = LgcCandClues.abbrOwners(dict);
        List<Map<String, Object>> rows = new ArrayList<>(raw.size());
        for (Map<String, Object> r : raw) {
            Map<String, Object> ai = asMap(parseJson((String) r.get("aiJson")));
            Map<String, Object> fix = asMap(parseJson((String) r.get("fixJson")));
            Map<String, Object> m = new LinkedHashMap<>();
            long candId = (Long) r.get("candId");
            m.put("candId", candId);
            m.put("word", r.get("word"));
            m.put("stat", r.get("stat"));
            m.put("srcColCnt", r.get("srcColCnt"));
            m.put("srcRowCnt", r.get("srcRowCnt"));
            m.put("srcDescCnt", r.get("srcDescCnt"));
            m.put("aiTermName", ai == null ? null : ai.get("termName"));
            m.put("aiAbbr", ai == null ? null : ai.get("engAbbr"));
            m.put("aiAction", ai == null ? null : ai.get("action"));
            m.put("aiConfidence", ai == null ? null : ai.get("confidence"));
            m.put("fixAction", fix == null ? null : fix.get("action"));
            m.put("fixTermName", fix == null ? null : fix.get("termName"));
            m.put("fixAbbr", fix == null ? null : fix.get("engAbbr"));
            m.put("termId", r.get("termId"));
            m.put("inferErr", r.get("inferErr"));
            m.put("memo", r.get("memo"));
            m.put("hint", r.get("hint"));
            m.put("hasHint", r.get("hint") != null);
            List<LgcCandClues.Row> cr = clues.getOrDefault(candId, List.of());
            String word = (String) r.get("word");
            List<LgcCandClues.AbbrHint> top = LgcCandClues.abbrHints(cr, word, wordAbbr(word, (Number) r.get("termId"), dict, abbrById), 1, owners);
            String manualAbbr = (String) r.get("oldAbbr");
            m.put("oldAbbr", manualAbbr);
            if (manualAbbr != null) {
                // 사람이 정한 옛 약어가 계산 값보다 앞선다(2026-12-22)
                m.put("abbrHint", manualAbbr);
                m.put("abbrHintRows", null);
                m.put("abbrHintKind", "MANUAL");
            } else {
                m.put("abbrHint", top.isEmpty() ? null : top.get(0).abbr());
                m.put("abbrHintRows", top.isEmpty() ? null : top.get(0).rows());
                m.put("abbrHintKind", top.isEmpty() ? null : top.get(0).kind().name());
            }
            m.put("wordContext", LgcCandClues.context(cr, (String) r.get("word")));
            m.put("checkCodes", EDITABLE.contains((String) r.get("stat")) ? failedCodes((String) r.get("word"), effective(fix, ai), dict, candAbbrs, candId, peers)
                    : List.of());
            rows.add(m);
        }
        Map<String, Integer> counts = store.statCounts(keyword, hintIds);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rows", rows);
        out.put("totalCount", stat == null ? counts.get("ALL") : counts.getOrDefault(stat, 0));
        out.put("page", page);
        out.put("pageSize", pageSize);
        out.put("counts", counts);
        out.put("progress", store.progress());
        out.put("keywordInfo", keyword == null ? null : keywordInfo(keyword, dict));
        out.put("terms", keyword == null || page > 1 || !(stat == null || "REGISTERED".equals(stat)) ? List.of()
                : withTermDetail(store.termLookup(keyword, DEFAULT_LOOKUP_LIMIT)));
        return out;
    }

    /** 찾은 등록 용어에 용어 관리 상세와 같은 항목을 붙인다 — 화면 오른쪽 읽기 전용 상세(2026-12-23). */
    private List<Map<String, Object>> withTermDetail(List<Map<String, Object>> rows) {
        if (rows.isEmpty()) {
            return rows;
        }
        Map<Long, com.dongkuk.dmes.mdm.entity.MdmTerm> terms = new HashMap<>();
        termRepository.findAllById(rows.stream().map(r -> (Long) r.get("termId")).toList()).forEach(t -> terms.put(t.getTermId(), t));
        Map<Long, List<Long>> partIds = new HashMap<>();
        terms.values().forEach(t -> partIds.put(t.getTermId(), CompoundTermGraph.readIds(t.getPartTermIds())));
        Map<Long, String> partNames = new HashMap<>();
        List<Long> allParts = partIds.values().stream().flatMap(List::stream).distinct().toList();
        if (!allParts.isEmpty()) {
            termRepository.findAllById(allParts).forEach(t -> partNames.put(t.getTermId(),
                    t.getEngAbbr() == null || t.getEngAbbr().isBlank() ? t.getTermName() : t.getTermName() + " (" + t.getEngAbbr() + ")"));
        }
        for (Map<String, Object> r : rows) {
            com.dongkuk.dmes.mdm.entity.MdmTerm t = terms.get((Long) r.get("termId"));
            if (t == null) {
                continue;
            }
            r.put("senseNo", t.getSenseNo());
            r.put("definition", t.getDefinition());
            r.put("context", t.getContext());
            r.put("systems", MdmJsonLists.readStrings(t.getSystems(), "SYSTEMS"));
            r.put("synonyms", MdmJsonLists.readStrings(t.getSynonyms(), "SYNONYMS"));
            r.put("aliases", MdmJsonLists.readStrings(t.getAliases(), "ALIASES"));
            r.put("stdBasis", t.getStdBasis());
            r.put("partNames", partIds.get(t.getTermId()).stream().map(id -> partNames.getOrDefault(id, "#" + id)).toList());
        }
        return rows;
    }

    /**
     * 찾은 낱말의 등록 판정(2026-12-22) — 용어 대상은 사전에 없는 낱말만 모으므로, 이미 등록된 낱말(「시험」)을 찾으면 목록이 비어 등록해야
     * 하는지 알 수 없었다. {@code verdict}:
     * <ul>
     *   <li>{@code TERM} — 같은 용어명·약어·별칭·동의어가 용어 사전에 있다. {@code terms[{termId, termName, abbr, sameBy, systems[]}]}</li>
     *   <li>{@code CAND} — 사전에는 없고 같은 낱말이 용어 대상에 있다(상태 조건과 상관없음). {@code candId}·{@code candStat}</li>
     *   <li>{@code COVERED} — 둘 다 없지만 등록된 용어로 모두 잘린다(시험결과 = 시험 + 결과). {@code parts}</li>
     *   <li>{@code NEW} — 새로 등록해야 한다. {@code parts} 에 사전에 있는 조각과 없는 조각</li>
     * </ul>
     */
    private Map<String, Object> keywordInfo(String keyword, TermDictionary loaded) {
        String word = LgcCandRules.wordOf(keyword);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("word", word);
        List<Map<String, Object>> terms = store.sameTerms(word, KEYWORD_TERMS);
        if (!terms.isEmpty()) {
            terms.forEach(t -> t.put("systems", parseJson((String) t.get("systems")) instanceof List<?> l ? l : List.of()));
            out.put("verdict", "TERM");
            out.put("terms", terms);
            return out;
        }
        java.util.Optional<LgcTermCandStore.Cand> cand = store.findByWord(word);
        if (cand.isPresent()) {
            out.put("verdict", "CAND");
            out.put("candId", cand.get().candId());
            out.put("candStat", cand.get().stat());
            return out;
        }
        TermDictionary dict = loaded == null ? TermDictionaryLoader.load(termRepository) : loaded;
        List<String> pieces = java.util.Arrays.stream(word.split("\\s+")).flatMap(w -> suggestParts(w, dict).stream()).toList();
        List<Map<String, Object>> parts = partPreview(pieces, dict);
        boolean covered = parts.stream().anyMatch(p -> "TERM".equals(p.get("kind")))
                && parts.stream().allMatch(p -> "TERM".equals(p.get("kind")) || "NUMBER".equals(p.get("kind")));
        out.put("verdict", covered ? "COVERED" : "NEW");
        out.put("parts", parts);
        return out;
    }

    /**
     * 목록 「옛 약어」(계산 값 첫째)에 찾기 글 조각이 있는 대상 ID(2026-12-22) — 컬럼명 어딘가에 조각이 있다는 것만으로 찾으면 같은 컬럼의 다른
     * 낱말이 섞인다(CNT → L2·사용 등 93건). 목록에 보이는 값과 같은 계산({@link LgcCandClues#abbrHints})을 쓴다.
     */
    private List<Long> hintMatched(List<LgcTermCandStore.HintCand> cands, String keyword, TermDictionary dict) {
        if (cands.isEmpty()) {
            return List.of();
        }
        Map<Long, List<LgcCandClues.Row>> clues = store.clueRows(cands.stream().map(LgcTermCandStore.HintCand::candId).toList(), CLUE_GROUP_LIMIT);
        Map<Long, String> abbrById = termAbbrs(dict);
        Map<String, java.util.Set<String>> owners = LgcCandClues.abbrOwners(dict);
        String piece = "_" + keyword.toUpperCase(java.util.Locale.ROOT) + "_";
        List<Long> out = new ArrayList<>();
        for (LgcTermCandStore.HintCand c : cands) {
            List<LgcCandClues.AbbrHint> top = LgcCandClues.abbrHints(clues.getOrDefault(c.candId(), List.of()), c.word(),
                    wordAbbr(c.word(), c.termId(), dict, abbrById), 1, owners);
            if (!top.isEmpty() && ("_" + top.get(0).abbr().toUpperCase(java.util.Locale.ROOT) + "_").contains(piece)) {
                out.add(c.candId());
            }
        }
        return out;
    }

    // ── action: candView ──────────────────────────────────────────────

    /**
     * 용어 대상 상세(기능설계서 §4.2) — 대상·유추 값·확정 값, 걸린 기존 컬럼(최대 20)과 수, KURE 비슷한 용어 5개({@code kure}, 인코더가 꺼지면 빈
     * 목록이고 {@code kureEnabled=false}),
     * 참고 사전의 같은 단어·유의어, 자동 검사(확정 값, 없으면 유추 값 기준). 옛 약어 단서({@code abbrHints} = {@code [{abbr, rows,
     * samples, kind}]}, 최대 5)·주변 말({@code wordContext})과 근거 표 묶음마다 낱말 자리({@code wordAt})·그 행 낱말 단서 조각 자리
     * ({@code hintAt}·{@code hintKind})를 싣는다.
     */
    public Map<String, Object> candView(LgcCandRequest request) {
        LgcTermCandStore.Cand cand = requireCand(request == null ? null : request.getCandId());
        Map<String, Object> ai = asMap(parseJson(cand.aiJson()));
        Map<String, Object> fix = asMap(parseJson(cand.fixJson()));
        Map<String, Object> out = new LinkedHashMap<>();
        Map<String, Object> c = new LinkedHashMap<>();
        c.put("candId", cand.candId());
        c.put("word", cand.word());
        c.put("stat", cand.stat());
        c.put("prevStat", cand.prevStat());
        c.put("termId", cand.termId());
        c.put("inferErr", cand.inferErr());
        c.put("memo", cand.memo());
        c.put("hint", cand.hint());
        String manualAbbr = store.oldAbbrOf(cand.candId());
        c.put("oldAbbr", manualAbbr);
        // 사람이 합치거나 자른 낱말 — 화면 [합치기 취소] 를 켠다(2026-12-22)
        c.put("manual", store.isManual(cand.candId()));
        if (cand.termId() != null) {
            termRepository.findById(cand.termId()).ifPresent(t -> {
                c.put("termName", t.getTermName());
                c.put("termAbbr", t.getEngAbbr());
            });
        }
        out.put("cand", c);
        out.put("ai", withRepTermName(ai));
        out.put("fix", withRepTermName(fix));
        out.put("sources", store.sources(cand.candId(), SOURCE_LIMIT));
        TermDictionary dict = TermDictionaryLoader.load(termRepository);
        String wAbbr = c.get("termAbbr") instanceof String a && !a.isBlank() ? a : wordAbbr(cand.word(), null, dict, Map.of());
        List<LgcCandClues.Row> clues = store.clueRows(List.of(cand.candId()), CLUE_GROUP_LIMIT).getOrDefault(cand.candId(), List.of());
        Map<String, java.util.Set<String>> owners = LgcCandClues.abbrOwners(dict);
        out.put("abbrHints", LgcCandClues.withManual(LgcCandClues.abbrHints(clues, cand.word(), wAbbr, LgcCandClues.MAX_HINTS, owners), clues,
                manualAbbr).stream()
                .map(LgcCandClues.AbbrHint::toMap).toList());
        out.put("wordContext", LgcCandClues.context(clues, cand.word()));
        out.put("sourceGroups", markManual(withClues(store.sourceGroups(cand.candId(), SOURCE_GROUP_LIMIT, SOURCE_GROUP_ROWS), clues, cand.word(),
                wAbbr, owners), manualAbbr));
        out.putAll(store.sourceCounts(cand.candId()));
        List<LgcCandRules.Peer> peers = store.confirmedPeers();
        Map<String, Object> kure = kure(cand.word(), cand.candId(), peers);
        Map<String, Object> refKure = refKure(cand.word());
        out.put("kure", kure.get("rows"));
        out.put("kureEnabled", kure.get("encoderEnabled"));
        out.put("kureModel", kure.get("model"));
        out.put("kureGuide", kure.get("scoreGuide"));
        out.put("refKure", refKure.get("rows"));
        out.put("refKureReady", refKure.get("ready"));
        out.put("refKureTotal", refKure.get("total"));
        out.put("refs", store.refsMatching(cand.word()));
        boolean split = LgcCandRules.SPLIT.equals(cand.stat());
        out.put("checks", split ? List.of()
                : LgcCandRules.checks(cand.word(), effective(fix, ai), dict, store.openCandAbbrs(), cand.candId(), cand.termId(), peers));
        out.put("suggestParts", split && fix != null && fix.get("parts") instanceof List<?> l ? l.stream().map(String::valueOf).toList()
                : aiSplitParts(cand.word(), ai, dict));
        return out;
    }

    /**
     * 근거 표 묶음에 단서 칸을 더한다 — {@code wordAt}(설명 안 낱말 자리 [시작, 끝), 분해 토큰 자리 없으면 처음 나온 자리, 못 찾으면 null),
     * {@code hintAt}(그 행 컬럼명에서 낱말 단서 조각 자리 — {@code _} 로 나눈 빈 아닌 조각 순번, 0부터)·{@code hintKind}(ALIGNED·MATCHES_TERM·
     * LEFTOVER, 없으면 null). 단서 계산 밖 묶음이면 빈 목록·null.
     */
    static List<Map<String, Object>> withClues(List<Map<String, Object>> groups, List<LgcCandClues.Row> clues, String word, String wordAbbr) {
        return withClues(groups, clues, word, wordAbbr, Map.of());
    }

    /** {@link #withClues(List, List, String, String)} 에 사전 약어 주인({@link LgcCandClues#abbrOwners})을 더한 것. */
    static List<Map<String, Object>> withClues(List<Map<String, Object>> groups, List<LgcCandClues.Row> clues, String word, String wordAbbr,
            Map<String, java.util.Set<String>> owners) {
        Map<String, LgcCandClues.Row> byKey = new HashMap<>();
        for (LgcCandClues.Row r : clues) {
            byKey.putIfAbsent(LgcTermCandStore.clueKey(r.columnName(), r.desc(), r.align()), r);
        }
        for (Map<String, Object> g : groups) {
            String col = (String) g.get("columnName");
            String cmt = (String) g.get("comment");
            Object key = g.remove("groupKey");
            LgcCandClues.Row r = byKey.get(key == null ? LgcTermCandStore.clueKey(col, cmt, null) : key.toString());
            int[] at = r == null ? LgcCandClues.wordSpan(cmt, List.of(), 0, word) : LgcCandClues.wordSpan(cmt, r.tokens(), r.wordSeq(), word);
            g.put("wordAt", at == null ? null : List.of(at[0], at[1]));
            LgcCandClues.RowClue rc = r == null ? null : LgcCandClues.clue(r, word, wordAbbr, owners);
            g.put("hintAt", rc == null ? List.of() : rc.at());
            g.put("hintKind", rc == null || rc.kind() == null ? null : rc.kind().name());
            // 직접 맞추기 창(2026-12-23) — 낱말마다 조각 자리, 사람이 맞춘 묶음인가
            g.put("parts", r == null ? List.of() : LgcCandClues.alignParts(r, owners).stream().map(LgcCandClues.AlignPart::toMap).toList());
            g.put("aligned", r != null && r.align() != null);
        }
        return groups;
    }

    /** 사람이 정한 옛 약어가 컬럼명에 있는 묶음은 그 조각을 낱말 자리로 표시한다({@code hintKind = MANUAL}, 2026-12-23). */
    static List<Map<String, Object>> markManual(List<Map<String, Object>> groups, String manualAbbr) {
        for (Map<String, Object> g : groups) {
            List<Integer> at = LgcCandClues.manualAt((String) g.get("columnName"), manualAbbr);
            if (!at.isEmpty() && !Boolean.TRUE.equals(g.get("aligned"))) { // 그 행을 직접 맞춘 값이 낱말 전체 옛 약어보다 앞선다
                g.put("hintAt", at);
                g.put("hintKind", LgcCandClues.HintKind.MANUAL.name());
            }
        }
        return groups;
    }

    /** 사전 용어 ID → 약어. 사전이 없으면 빈 지도. */
    static Map<Long, String> termAbbrs(TermDictionary dict) {
        Map<Long, String> out = new HashMap<>();
        if (dict != null) {
            for (TermEntry t : dict.all()) {
                if (t.termId() != null && t.engAbbr() != null) {
                    out.putIfAbsent(t.termId(), t.engAbbr());
                }
            }
        }
        return out;
    }

    /**
     * 낱말이 이미 용어일 때 그 약어 — 대상에 걸린 용어(등록 대상), 없으면 사전이 낱말을 푸는 용어(표면형, 영문 낱말은 약어·영문명). 아니면 null.
     * 저장된 분해가 등록 전 것이어도 옛 약어 단서가 「등록 약어와 같음」을 알 수 있게 한다.
     */
    static String wordAbbr(String word, Number termId, TermDictionary dict, Map<Long, String> abbrById) {
        if (termId != null && abbrById.get(termId.longValue()) != null) {
            return abbrById.get(termId.longValue());
        }
        if (dict == null || word == null || word.isBlank()) {
            return null;
        }
        String w = word.trim();
        List<com.dongkuk.dmes.mdm.dma.naming.TermCandidate> hits = dict.candidates(w);
        TermEntry t = !hits.isEmpty() ? hits.get(0).term() : w.matches("[A-Za-z]+") ? dict.byLatinWord(w) : null;
        return t == null ? null : t.engAbbr();
    }

    // ── action: candSplit(2026-12-21) ──────────────────────────────────

    /**
     * 붙여 쓴 덩어리 나누기 — 조각을 사람이 정한다(「수지/구분/전면/1」). 조각을 이은 글자가 낱말과 같아야 한다(빈칸·대소문자 무시, MDM021).
     * 숫자만 조각은 무시한다. 사전에 있는 조각(용어명·별칭·동의어, 영문은 약어·영문명)은 그대로 두고, 나머지 조각은 용어 대상으로 만들어(있으면
     * 그대로) 덩어리 대상의 걸린 행에 잇는다. 덩어리 대상은 나눔({@code SPLIT})이 되고 확정 값 {@code {action: SPLIT, parts, prevFix}} 이 분해
     * 규칙이 된다. 걸린 행만 다시 분해한다. {@code dryRun} 이면 쓰지 않고 조각 미리 보기만 돌려준다(조각이 없으면 제안 조각).
     * 권한은 확인 저장과 같다(담당자도). 되돌리기는 {@code candRelease}(편집).
     */
    public Map<String, Object> candSplit(LgcCandRequest request) {
        LgcCandRequest req = request == null ? new LgcCandRequest() : request;
        LgcTermCandStore.Cand cand = requireCand(req.getCandId());
        TermDictionary dict = TermDictionaryLoader.load(termRepository);
        boolean dry = Boolean.TRUE.equals(req.getDryRun());
        List<String> parts = dry && (req.getParts() == null || req.getParts().isEmpty()) ? suggestParts(cand.word(), dict)
                : LgcCandRules.splitParts(cand.word(), req.getParts());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("candId", cand.candId());
        out.put("word", cand.word());
        if (dry) {
            out.put("parts", partPreview(parts, dict));
            return out;
        }
        if (!EDITABLE.contains(cand.stat())) {
            throw invalid("등록 끝·반려·나눔 대상은 나눌 수 없습니다. 먼저 되돌리세요: " + cand.word());
        }
        out.putAll(doSplit(cand, parts, dict));
        return out;
    }

    /**
     * 나누기 본체 — 나눔 표시·조각 대상 만들기·걸린 행 다시 분해·조각 잇기. {@code candSplit} 과 나누기 조치 등록({@code candRegister})이 같이 쓴다.
     *
     * @return {@code stat, parts(미리 보기), newCands, linked, resplit}
     */
    private Map<String, Object> doSplit(LgcTermCandStore.Cand cand, List<String> parts, TermDictionary dict) {
        Map<String, Object> out = new LinkedHashMap<>();
        List<Map<String, Object>> preview = partPreview(parts, dict);
        Map<String, Object> fix = new LinkedHashMap<>();
        fix.put("action", LgcCandRules.SPLIT_ACTION);
        fix.put("parts", parts);
        fix.put("prevFix", parseJson(cand.fixJson()));
        fix.put("at", Instant.now().toString());
        if (store.markSplit(cand.candId(), toJson(fix)) == 0) {
            throw invalid("나눌 수 없는 상태입니다: " + cand.word());
        }
        List<Long> rows = store.linkedRowIds(List.of(cand.candId()));
        List<String> want = preview.stream().filter(p -> "CAND".equals(p.get("kind")) || "NEW".equals(p.get("kind")))
                .map(p -> (String) p.get("part")).toList();
        LgcTermCandStore.Ensured e = want.isEmpty() ? new LgcTermCandStore.Ensured(Map.of(), 0) : store.ensureCands(want);
        List<Long> manual = new ArrayList<>(e.ids().values());
        manual.add(cand.candId()); // 사람이 손댄 덩어리 — 되돌린 뒤 걸린 행이 없어도 지우지 않는다
        store.markManual(manual);
        LgcCandCollector.Resplit r = collector.resplit(rows);
        List<LgcTermCandStore.Link> links = new ArrayList<>();
        e.ids().values().forEach(id -> rows.forEach(row -> links.add(new LgcTermCandStore.Link(id, row, 0))));
        int linked = store.insertLinks(links);
        log.info("[lgcColMng] candSplit — cand={} parts={} newCands={} rows={} linked={}", cand.candId(), parts, e.created(), rows.size(),
                linked);
        out.put("stat", LgcCandRules.SPLIT);
        out.put("parts", partPreview(parts, dict));
        out.put("newCands", e.created());
        out.put("linked", linked);
        out.put("resplit", r.rows());
        return out;
    }

    // ── action: candRename(2026-12-21) ─────────────────────────────────

    /** 낱말 바꾸기 미리 보기 덩어리 최대 수. */
    static final int RENAME_PREVIEW_LIMIT = 30;

    /**
     * 용어 대상 낱말 바꾸기 — 잘못 자른 낱말(「누」)을 바른 낱말(「누계량」, 둘이면 「누계/량」)로 바꾸고 붙여 쓴 덩어리를 다시 자른다.
     * <ul>
     *   <li>새 낱말은 걸린 행 다듬은 설명에 있어야 하고, 하나는 지금 낱말을 품거나 설명 안에서 겹쳐야 한다({@link LgcCandRules#renameWords}, MDM021).</li>
     *   <li>사전에 있는 말은 그대로 둔다. 나머지는 용어 대상으로 만들고(있으면 그대로) 사람이 넣은 대상({@code MANUAL_YN = 'Y'})으로 둔다 —
     *       이관 분해가 이 낱말을 추가 낱말로 최장 일치에 넣는다(약어 {@code ***}, 용어 대기 유지). 반려·나눔·등록 끝 대상인 말은 막는다.</li>
     *   <li>걸린 행 중 다듬은 설명에 새 낱말이 든 행만 다시 분해하고 다시 잇는다({@link LgcCandCollector#moveToWords}). 옛 대상은 그 행에서 빠진다.</li>
     *   <li>값 옮기기(2026-12-22, 「용자」 → 사용자) — 옛 대상의 유추 값·확정 값·힌트·메모·상태(유추됨·확인함·보류)를 새 낱말 대상 하나로 옮긴다
     *       ({@link LgcCandRules#carryPlan}: 옛 낱말을 품은 새 낱말, 없으면 하나뿐인 새 낱말). 새 대상에 유추 값·확정 값이 이미 있으면 그 값을
     *       두고 옮기지 않는다({@code newKept}). 칸마다 섞지 않는다. 나누기 값은 옮기지 않는다.</li>
     *   <li>옛 대상에 남은 행이 없으면 — 값을 옮겼으면 지운다. 옮기지 않았으면 사람이 손대지 않은 대상(확정 값·힌트·메모 없음, 사람이 넣지
     *       않음)만 지운다. 남은 행이 있으면(일부 바꾸기) 값은 새 대상에 복사하고 옛 대상은 그대로 둔다.</li>
     * </ul>
     * 결과 {@code carried, carriedTo, carriedFields, newKept, oldRemoved, oldLeft, carryNote}(안내 글). 미리 보기는 {@code carry, carryTo,
     * carryFields, newKept, oldLeft, oldRemove, carryNote} 로 같은 판단을 쓰지 않고 돌려준다.
     * {@code dryRun} 이면 쓰지 않고 덩어리마다 지금 자름·바꾼 뒤 자름({@code chunks[{chunk, rows, before, after, afterUnknown}]})을 돌려준다.
     * 낱말 검사가 걸리면 막지 않고 {@code problem} 에 적는다. 권한은 확인 저장과 같다(담당자도).
     */
    public Map<String, Object> candRename(LgcCandRequest request) {
        LgcCandRequest req = request == null ? new LgcCandRequest() : request;
        LgcTermCandStore.Cand cand = requireCand(req.getCandId());
        boolean dry = Boolean.TRUE.equals(req.getDryRun());
        if (!dry && !EDITABLE.contains(cand.stat())) {
            throw invalid("등록 끝·반려·나눔 대상은 낱말을 바꿀 수 없습니다. 먼저 되돌리세요: " + cand.word());
        }
        List<LgcTermCandStore.LinkedRow> linked = store.linkedRows(cand.candId());
        List<String> cmts = linked.stream().map(LgcTermCandStore.LinkedRow::cleanCmt).filter(Objects::nonNull).toList();
        TermDictionary dict = TermDictionaryLoader.load(termRepository);
        List<String> words;
        String problem = null;
        try {
            words = LgcCandRules.renameWords(cand.word(), req.getNewWords(), cmts);
        } catch (RuntimeException e) {
            if (!dry) {
                throw e;
            }
            words = List.of();
            problem = e.getMessage();
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("candId", cand.candId());
        out.put("word", cand.word());
        out.put("newWords", words);
        LgcCandRules.CarryPlan plan = LgcCandRules.carryPlan(cand.word(), words.stream().filter(w -> dict.candidates(w).isEmpty()).toList(),
                cand.aiJson(), cand.fixJson(), cand.hint(), cand.memo(), splitValue(cand));
        if (dry) {
            out.put("problem", problem);
            out.put("parts", partPreview(words, dict));
            out.put("chunks", renamePreview(cand.word(), words, cmts, dict));
            // 값 옮기기·옛 낱말 지우기 미리 보기(2026-12-22) — 남을 행 수는 바꾸기가 옮길 행({@link LgcCandCollector#rowsWithWords})으로 센다
            int left = words.isEmpty() ? linked.size() : linked.size() - LgcCandCollector.rowsWithWords(linked, words).size();
            boolean newKept = false;
            if (plan.willCarry()) {
                java.util.Optional<LgcTermCandStore.Cand> t = store.findByWord(plan.target());
                newKept = t.isPresent() && (t.get().aiJson() != null || t.get().fixJson() != null);
            }
            boolean carry = plan.willCarry() && !newKept && !words.isEmpty();
            boolean remove = left == 0 && !words.isEmpty() && (carry || untouched(cand));
            out.put("carry", carry);
            out.put("carryTo", plan.target());
            out.put("carryFields", plan.fields());
            out.put("newKept", newKept);
            out.put("oldLeft", left);
            out.put("oldRemove", remove);
            out.put("carryNote", words.isEmpty() ? null : LgcCandRules.carryNote(cand.word(), plan, carry, newKept, remove, left, false));
            return out;
        }
        List<String> want = new ArrayList<>();
        for (String w : words) {
            if (!dict.candidates(w).isEmpty()) {
                continue; // 사전에 있는 말 — 분해가 이미 찾는다
            }
            java.util.Optional<LgcTermCandStore.Cand> c = store.findByWord(w);
            if (c.isPresent() && !EDITABLE.contains(c.get().stat())) {
                throw invalid("「" + w + "」 는 " + c.get().stat() + " 상태인 용어 대상입니다. 먼저 되돌리세요");
            }
            want.add(w);
        }
        LgcTermCandStore.Ensured e = want.isEmpty() ? new LgcTermCandStore.Ensured(Map.of(), 0) : store.ensureCands(want);
        List<Long> newIds = want.stream().map(w -> e.ids().get(w.toUpperCase(java.util.Locale.ROOT))).filter(Objects::nonNull).toList();
        store.markManual(newIds); // 사람이 정한 낱말 — 이관 분해의 추가 낱말이 되고 빈 대상 정리가 지우지 않는다
        LgcCandCollector.Moved m = collector.moveToWords(cand.candId(), words);
        Set<Long> moved = Set.copyOf(m.rows());
        int linkedRows = newIds.isEmpty() ? 0 : (int) store.linkedRowIds(newIds).stream().filter(moved::contains).count();
        // 값 옮기기(2026-12-22) — 옛 대상의 유추 값·확정 값·힌트·메모·상태를 새 낱말 대상 하나로. 새 대상에 유추 값·확정 값이 있으면 그 값을 둔다
        Long carryTo = plan.target() == null ? null : e.ids().get(plan.target().toUpperCase(java.util.Locale.ROOT));
        boolean carried = plan.willCarry() && carryTo != null && store.carryFrom(cand.candId(), carryTo) > 0;
        boolean newKept = plan.willCarry() && carryTo != null && !carried;
        // 옛 대상에 남은 행이 없으면 — 값을 옮겼으면 지우고, 아니면 손대지 않은 대상만 지운다(새 대상이 값을 둔 경우 옛 값은 남긴다)
        boolean removed = m.oldLeft() == 0
                && (carried ? store.deleteCarried(cand.candId()) > 0 : store.deleteIfUntouched(cand.candId()) > 0);
        log.info("[lgcColMng] candRename — cand={} {} -> {} created={} linked={} resplit={} oldRemoved={} oldLeft={} carried={}->{} newKept={}",
                cand.candId(), cand.word(), words, e.created(), linkedRows, m.resplit().rows(), removed, m.oldLeft(), carried, carryTo, newKept);
        out.put("created", e.created());
        out.put("linked", linkedRows);
        out.put("resplit", m.resplit().rows());
        out.put("oldRemoved", removed);
        out.put("oldLeft", m.oldLeft());
        out.put("candIds", newIds);
        out.put("carried", carried);
        out.put("carriedTo", carried ? carryTo : null);
        out.put("carriedFields", carried ? plan.fields() : List.of());
        out.put("newKept", newKept);
        out.put("carryNote", LgcCandRules.carryNote(cand.word(), plan, carried, newKept, removed, m.oldLeft(), true));
        return out;
    }

    /** 유추 값·확정 값이 나누기 조치인지 — 낱말 바꾸기가 그 값은 옮기지 않는다(조각을 이은 글자가 새 낱말과 다르다). */
    private static boolean splitValue(LgcTermCandStore.Cand c) {
        Map<String, Object> fix = asMap(parseJson(c.fixJson()));
        Map<String, Object> ai = asMap(parseJson(c.aiJson()));
        return fix != null && LgcCandRules.SPLIT_ACTION.equals(fix.get("action")) || ai != null && LgcCandRules.SPLIT_ACTION.equals(ai.get("action"));
    }

    /** {@link LgcTermCandStore#deleteIfUntouched} 와 같은 조건(걸린 행 빼고) — 확정 값·힌트·메모 없음, 사람이 넣지 않음. 미리 보기용. */
    private boolean untouched(LgcTermCandStore.Cand c) {
        return c.fixJson() == null && c.hint() == null && c.memo() == null && !store.isManual(c.candId());
    }

    /**
     * 낱말 바꾸기 미리 보기 — 걸린 설명에서 지금 낱말이 든 덩어리(행 많은 순 최대 {@value #RENAME_PREVIEW_LIMIT})마다 지금 자름(사전 + 사람이 넣은
     * 열린 대상)과 바꾼 뒤 자름(새 낱말을 더함). {@code afterUnknown} = 바꾼 뒤에도 사전·대상으로 덮지 못한 조각(숫자 뺌).
     */
    private List<Map<String, Object>> renamePreview(String word, List<String> words, List<String> cmts, TermDictionary dict) {
        String oldKey = word.replaceAll("\\s+", "").toUpperCase(java.util.Locale.ROOT);
        Map<String, String> surfaces = new LinkedHashMap<>();
        Map<String, Integer> rows = new LinkedHashMap<>();
        for (String cmt : cmts) {
            Set<String> seen = new java.util.HashSet<>();
            for (String chunk : com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer.chunks(cmt)) {
                String k = chunk.toUpperCase(java.util.Locale.ROOT);
                if (k.contains(oldKey) && seen.add(k)) {
                    surfaces.putIfAbsent(k, chunk);
                    rows.merge(k, 1, Integer::sum);
                }
            }
        }
        Map<String, com.dongkuk.dmes.mdm.dma.naming.ComposeOptions.ExtraWord> current = collector.manualWords();
        Map<String, com.dongkuk.dmes.mdm.dma.naming.ComposeOptions.ExtraWord> next = new LinkedHashMap<>(current);
        words.stream().filter(w -> dict.candidates(w).isEmpty())
                .forEach(w -> next.putIfAbsent(w, new com.dongkuk.dmes.mdm.dma.naming.ComposeOptions.ExtraWord(null, null)));
        var composer = new com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer(dict);
        var before = new com.dongkuk.dmes.mdm.dma.naming.ComposeOptions(false, current);
        var after = new com.dongkuk.dmes.mdm.dma.naming.ComposeOptions(false, next);
        List<Map<String, Object>> out = new ArrayList<>();
        rows.entrySet().stream().sorted((a, b) -> Integer.compare(b.getValue(), a.getValue())).limit(RENAME_PREVIEW_LIMIT).forEach(en -> {
            String chunk = surfaces.get(en.getKey());
            var a = composer.chunkPieces(chunk, after);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("chunk", chunk);
            m.put("rows", en.getValue());
            m.put("before", composer.chunkPieces(chunk, before).stream().map(com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer.ChunkPiece::surface).toList());
            m.put("after", a.stream().map(com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer.ChunkPiece::surface).toList());
            m.put("afterUnknown", a.stream().filter(p -> !p.covered() && !p.digits())
                    .map(com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer.ChunkPiece::surface).toList());
            out.add(m);
        });
        return out;
    }

    // ── action: wordCut(2026-12-21) ────────────────────────────────────

    /** 낱말로 자르기 미리 보기 설명 최대 수. */
    static final int WORD_CUT_SAMPLE = 20;

    /**
     * 낱말로 한 번에 자르기 — 모든 다듬은 설명에서 낱말(「주문」)을 잘라 낸다(주문량 → 주문|량, 주문환산폭 → 주문|환산|폭).
     * <ul>
     *   <li>사전 용어(용어명·별칭·동의어, 영문자만이면 약어·영문명)면 대상을 만들지 않는다 — 이관 분해가 이미 그 자리에서 자른다.</li>
     *   <li>사전에 없으면 사람이 넣은 용어 대상({@code MANUAL_YN = 'Y'})으로 만든다(있으면 표시만) — 이관 분해의 추가 낱말이 되어 그 자리에서
     *       자른다(약어 {@code ***}, 용어 대기 유지). 반려·나눔·등록 끝 대상인 말은 막는다(MDM021).</li>
     *   <li>다듬은 설명에 낱말이 든 모든 행(미처리·용어 대기·분해 끝, 보류·제외·확정 뺌)을 다시 분해하고 다시 잇는다. 남은 조각(량·환산)은
     *       모르는 낱말로 모인다. 그 뒤 걸린 행이 없어진 손대지 않은 자동 대상(옛 덩어리 「주문량」)을 지운다({@code orphansRemoved}).</li>
     * </ul>
     * {@code dryRun} 이면 쓰지 않고 행 수와 설명 미리 보기(최대 {@value #WORD_CUT_SAMPLE}, {@code before}·{@code after} 토큰)만 돌려준다.
     * 권한은 낱말 바꾸기와 같다(확인 저장, 담당자도).
     */
    public Map<String, Object> wordCut(LgcCandRequest request) {
        LgcCandRequest req = request == null ? new LgcCandRequest() : request;
        String word = req.getWord() == null ? "" : req.getWord().replaceAll("\\s+", "");
        if (word.isEmpty()) {
            throw invalid("자를 낱말을 주세요");
        }
        if (LgcCandRules.digitsOnly(word) || com.dongkuk.dmes.mdm.common.naming.NamingRules.hasSlot(word)) {
            throw invalid("숫자만인 말·숫자 자리({N})는 자를 낱말로 쓸 수 없습니다: " + word);
        }
        if (word.length() > LgcCandRules.WORD_MAX) {
            throw invalid("낱말은 " + LgcCandRules.WORD_MAX + "자까지입니다: " + word);
        }
        boolean dry = Boolean.TRUE.equals(req.getDryRun());
        if (Boolean.TRUE.equals(req.getUndo())) {
            return wordUncut(word, dry);
        }
        TermDictionary dict = TermDictionaryLoader.load(termRepository);
        boolean term = !dict.candidates(word).isEmpty() || (word.matches("[A-Za-z]+") && dict.byLatinWord(word) != null);
        java.util.Optional<LgcTermCandStore.Cand> existing = term ? java.util.Optional.empty() : store.findByWord(word);
        List<Long> rows = store.wordCutRowIds(word);
        Map<String, com.dongkuk.dmes.mdm.dma.naming.ComposeOptions.ExtraWord> current = collector.manualWords();
        Map<String, com.dongkuk.dmes.mdm.dma.naming.ComposeOptions.ExtraWord> next = new LinkedHashMap<>(current);
        if (!term) {
            next.putIfAbsent(word, new com.dongkuk.dmes.mdm.dma.naming.ComposeOptions.ExtraWord(existing.map(LgcTermCandStore.Cand::candId)
                    .orElse(null), null));
        }
        var composer = new com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer(dict);
        List<String> drop = store.rejectedWords();
        Map<String, List<String>> splits = store.splitRules();
        List<Map<String, Object>> sample = new ArrayList<>();
        for (String cmt : store.wordCutSample(word, WORD_CUT_SAMPLE)) {
            LgcSplitResult before = LgcColMngService.compose(composer, cmt, null, drop, splits, current);
            LgcSplitResult after = LgcColMngService.compose(composer, cmt, null, drop, splits, next);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("cleanCmt", cmt);
            m.put("before", surfacesOf(before));
            m.put("after", surfacesOf(after));
            m.put("afterPhys", after.phys());
            sample.add(m);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("word", word);
        out.put("term", term);
        out.put("candId", existing.map(LgcTermCandStore.Cand::candId).orElse(null));
        out.put("rows", rows.size());
        out.put("sample", sample);
        if (dry) {
            out.put("resplit", 0);
            out.put("newCands", 0);
            return out;
        }
        if (rows.isEmpty()) {
            throw invalid("다듬은 설명에 「" + word + "」 가 든 행이 없습니다(보류·제외·이름 확정 행 뺌)");
        }
        if (existing.isPresent() && !EDITABLE.contains(existing.get().stat())) {
            throw invalid("「" + word + "」 는 " + existing.get().stat() + " 상태인 용어 대상입니다. 먼저 되돌리세요");
        }
        Long candId = null;
        int created = 0;
        if (!term) {
            LgcTermCandStore.Ensured e = store.ensureCands(List.of(word));
            candId = e.ids().get(word.toUpperCase(java.util.Locale.ROOT));
            created = e.created();
            store.markManual(List.of(candId)); // 이관 분해의 추가 낱말 — 모든 설명에서 이 자리를 자른다
        }
        LgcCandCollector.Resplit r = collector.resplit(rows);
        int orphans = collector.deleteOrphans(); // 옛 덩어리 자동 대상(주문량) — 걸린 행이 없고 손대지 않았으면 지운다
        log.info("[lgcColMng] wordCut — word={} term={} cand={} rows={} resplit={} newCands={} orphansRemoved={}", word, term, candId,
                rows.size(), r.rows(), r.newCands(), orphans);
        out.put("orphansRemoved", orphans);
        out.put("candId", candId);
        out.put("created", created);
        out.put("resplit", r.rows());
        out.put("newCands", r.newCands());
        return out;
    }

    /**
     * 합치기·자르기 취소(2026-12-22, {@code wordCut} + {@code undo}) — 사람이 넣은 낱말 대상({@code MANUAL_YN = 'Y'}, 낱말 합치기·낱말로 자르기·
     * 낱말 바꾸기가 만든 말)의 표시를 떼고, 그 낱말이 든 행과 걸린 행을 다시 분해한다. 「상하차」 를 풀면 다시 「상」 + 「하차」 로 자른다.
     * 걸린 행이 없어진 대상은 지운다. 등록 끝·나눔·반려 대상, 사람이 넣지 않은 대상은 막는다(MDM021). {@code dryRun} 이면 미리 보기만.
     */
    private Map<String, Object> wordUncut(String word, boolean dry) {
        LgcTermCandStore.Cand cand = store.findByWord(word)
                .orElseThrow(() -> invalid("「" + word + "」 는 용어 대상이 아닙니다"));
        if (!store.isManual(cand.candId())) {
            throw invalid("「" + word + "」 는 합치거나 자른 낱말이 아닙니다(설명 분해가 모은 낱말)");
        }
        // 나눔(SPLIT)도 바로 푼다 — 잘못 자른 낱말을 나눠 둔 경우(「사용유무」 → 「용유무」 → 용 / 유무, 2026-12-22)
        boolean split = LgcCandRules.SPLIT.equals(cand.stat());
        if (!EDITABLE.contains(cand.stat()) && !split) {
            throw invalid("「" + word + "」 는 " + cand.stat() + " 상태인 용어 대상입니다. 먼저 되돌리세요");
        }
        TermDictionary dict = TermDictionaryLoader.load(termRepository);
        Map<String, com.dongkuk.dmes.mdm.dma.naming.ComposeOptions.ExtraWord> current = collector.manualWords();
        Map<String, com.dongkuk.dmes.mdm.dma.naming.ComposeOptions.ExtraWord> next = new LinkedHashMap<>(current);
        next.keySet().removeIf(k -> k.equalsIgnoreCase(word));
        var composer = new com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer(dict);
        List<String> drop = store.rejectedWords();
        Map<String, List<String>> splits = store.splitRules();
        Map<String, List<String>> nextSplits = new LinkedHashMap<>(splits);
        nextSplits.keySet().removeIf(k -> k.equalsIgnoreCase(word));
        List<Map<String, Object>> sample = new ArrayList<>();
        for (String cmt : store.wordCutSample(word, WORD_CUT_SAMPLE)) {
            LgcSplitResult before = LgcColMngService.compose(composer, cmt, null, drop, splits, current);
            LgcSplitResult after = LgcColMngService.compose(composer, cmt, null, drop, nextSplits, next);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("cleanCmt", cmt);
            m.put("before", surfacesOf(before));
            m.put("after", surfacesOf(after));
            m.put("afterPhys", after.phys());
            sample.add(m);
        }
        java.util.LinkedHashSet<Long> rows = new java.util.LinkedHashSet<>(store.wordCutRowIds(word));
        rows.addAll(store.linkedRowIds(List.of(cand.candId())));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("word", word);
        out.put("undo", true);
        out.put("candId", cand.candId());
        out.put("stat", cand.stat());
        out.put("rows", rows.size());
        out.put("sample", sample);
        if (dry) {
            out.put("resplit", 0);
            return out;
        }
        List<String> splitParts = new ArrayList<>();
        if (split) {
            Map<String, Object> f = asMap(parseJson(cand.fixJson()));
            if (f != null && f.get("parts") instanceof List<?> ps) {
                ps.forEach(x -> splitParts.add(String.valueOf(x)));
            }
            Object prev = f == null ? null : f.get("prevFix");
            store.restoreFixOfSplit(cand.candId(), prev == null ? null : toJson(prev));
            store.restorePrev(List.of(cand.candId()), List.of(LgcCandRules.SPLIT));
        }
        store.unmarkManual(cand.candId());
        LgcCandCollector.Resplit r = rows.isEmpty() ? new LgcCandCollector.Resplit(0, 0, 0, 0) : collector.resplit(new ArrayList<>(rows));
        int orphans = collector.deleteOrphans();
        boolean removed = store.find(cand.candId()).isPresent() && store.activeLinkCount(cand.candId()) == 0
                && store.deleteCand(cand.candId()) > 0;
        // 나눔 조각으로 생긴 대상(「용」) — 걸린 행이 없고 손대지 않았으면(유추 전) 같이 지운다
        for (String part : splitParts) {
            store.findByWord(part).filter(p -> LgcCandRules.NEW.equals(p.stat()) && p.fixJson() == null && store.activeLinkCount(p.candId()) == 0)
                    .ifPresent(p -> store.deleteCand(p.candId()));
        }
        log.info("[lgcColMng] wordUncut — word={} cand={} rows={} resplit={} newCands={} removed={}", word, cand.candId(), rows.size(),
                r.rows(), r.newCands(), removed);
        out.put("resplit", r.rows());
        out.put("newCands", r.newCands());
        out.put("orphansRemoved", orphans);
        out.put("removed", removed || store.find(cand.candId()).isEmpty());
        return out;
    }

    /** 분해 결과 토큰 표기(화면 미리 보기). */
    @SuppressWarnings("unchecked")
    private static List<String> surfacesOf(LgcSplitResult r) {
        Object tokens = r.json().get("tokens");
        if (!(tokens instanceof List<?> l)) {
            return List.of();
        }
        return l.stream().filter(Map.class::isInstance).map(t -> String.valueOf(((Map<String, Object>) t).get("surface"))).toList();
    }

    /**
     * 나누기 창 처음 조각 — LLM 이 나누기({@code SPLIT})를 제안했고 조각을 이은 글자가 낱말과 같으면 그 조각, 아니면 사전 최장 일치 제안 조각.
     */
    private List<String> aiSplitParts(String word, Map<String, Object> ai, TermDictionary dict) {
        if (ai != null && LgcCandRules.SPLIT_ACTION.equals(ai.get("action"))) {
            List<String> parts = LgcCandRules.partWords(ai.get("parts"));
            if (LgcCandRules.partsJoin(word, parts)) {
                return parts;
            }
        }
        return suggestParts(word, dict);
    }

    /** 제안 조각 — 사전 최장 일치로 자른 조각(숫자 조각 포함). 자를 수 없으면 낱말 하나. */
    private List<String> suggestParts(String word, TermDictionary dict) {
        List<String> out = new com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer(dict).chunkPieces(word).stream()
                .map(com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer.ChunkPiece::surface).toList();
        return out.isEmpty() ? List.of(word) : out;
    }

    /**
     * 조각 미리 보기 — {@code kind}: {@code NUMBER}(숫자, 무시)·{@code TERM}(사전에 있음, 용어명·약어)·{@code CAND}(이미 용어 대상)·
     * {@code NEW}(새 용어 대상).
     */
    private List<Map<String, Object>> partPreview(List<String> parts, TermDictionary dict) {
        List<Map<String, Object>> out = new ArrayList<>(parts.size());
        for (String part : parts) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("part", part);
            if (LgcCandRules.digitsOnly(part)) {
                m.put("kind", "NUMBER");
                out.add(m);
                continue;
            }
            List<com.dongkuk.dmes.mdm.dma.naming.TermCandidate> hits = dict.candidates(part);
            com.dongkuk.dmes.mdm.dma.naming.TermEntry term = !hits.isEmpty() ? hits.get(0).term()
                    : part.matches("[A-Za-z]+") ? dict.byLatinWord(part) : null;
            if (term != null) {
                m.put("kind", "TERM");
                m.put("termId", term.termId());
                m.put("termName", term.termName());
                m.put("engAbbr", term.engAbbr());
            } else {
                java.util.Optional<LgcTermCandStore.Cand> c = store.findByWord(part);
                m.put("kind", c.isPresent() ? "CAND" : "NEW");
                c.ifPresent(x -> {
                    m.put("candId", x.candId());
                    m.put("candStat", x.stat());
                });
            }
            out.add(m);
        }
        return out;
    }

    /**
     * 대표 용어 이름 붙이기 — {@code repTermId} 가 있으면 화면 표시용 {@code repTermName}(「용어명 (약어)」)을 사본에 넣는다. KURE 후보 밖에서 고른
     * 용어도 다시 열었을 때 이름으로 보이게 한다. 사전에 없는 ID 면 그대로 둔다.
     */
    private Map<String, Object> withRepTermName(Map<String, Object> m) {
        Long id = m == null ? null : LgcCandRules.toLong(m.get("repTermId"));
        Long repCand = m == null ? null : LgcCandRules.toLong(m.get("repCandId"));
        if (id == null && repCand != null) {
            // 대표가 확인함 대상(등록 전) — 「용어명 (약어) · 확인함」
            Map<String, Object> out = new LinkedHashMap<>(m);
            store.find(repCand).ifPresent(c -> {
                Map<String, Object> f = asMap(parseJson(c.fixJson()));
                LgcCandRules.Peer p = f == null ? null : LgcCandRules.peerOf(c.candId(), c.word(), f);
                out.put("repCandName", p == null || p.termName() == null ? c.word() : p.label());
                out.put("repCandStat", c.stat());
            });
            return out;
        }
        if (id == null) {
            return m;
        }
        Map<String, Object> out = new LinkedHashMap<>(m);
        termRepository.findById(id).ifPresent(t -> out.put("repTermName",
                t.getEngAbbr() == null || t.getEngAbbr().isBlank() ? t.getTermName() : t.getTermName() + " (" + t.getEngAbbr() + ")"));
        return out;
    }

    /** KURE 비슷한 용어 {@value #KURE_TOP}개 — {@link LgcTokenSimilarity}(용어 관리 2차 의미 추천과 같은 계산). 인코더가 꺼지면 빈 목록. */
    private Map<String, Object> kure(String word, long selfCandId, List<LgcCandRules.Peer> peers) {
        Map<String, Object> out = withSame(kureMixed(word, selfCandId, peers), store.sameTerms(word, KURE_TOP));
        return out;
    }

    /** 같은 말 표시 — NAME 용어명, ABBR 약어, ALIAS 별칭, SYNONYM 동의어. */
    private static final Map<String, String> SAME_LABEL = Map.of("NAME", "같은 용어명", "ABBR", "같은 약어", "ALIAS", "별칭", "SYNONYM", "동의어");

    /**
     * 같은 말인 등록 용어를 KURE 맨 위에 둔다(2026-12-22 「이미 용어관리에 등록된 용어를 조회하면 KURE 에서는 나와야지」) — 점수가 낮아 상위 {@value #KURE_TOP}개에
     * 못 들어도 넣는다. 이미 있으면 그 행을 위로 올리고 {@code sameBy}·{@code reason} 을 붙인다. 행 수는 같은 말 수가 {@value #KURE_TOP}개를 넘지 않는 한 {@value #KURE_TOP}개까지.
     */
    static Map<String, Object> withSame(Map<String, Object> out, List<Map<String, Object>> same) {
        if (same.isEmpty()) {
            return out;
        }
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = new ArrayList<>((List<Map<String, Object>>) out.get("rows"));
        List<Map<String, Object>> head = new ArrayList<>();
        for (Map<String, Object> s : same) {
            Object id = s.get("termId");
            Map<String, Object> hit = null;
            for (java.util.Iterator<Map<String, Object>> it = rows.iterator(); it.hasNext(); ) {
                Map<String, Object> r = it.next();
                if (r.get("termId") != null && String.valueOf(r.get("termId")).equals(String.valueOf(id))) {
                    hit = new LinkedHashMap<>(r);
                    it.remove();
                    break;
                }
            }
            if (hit == null) {
                hit = new LinkedHashMap<>();
                hit.put("termId", id);
                hit.put("termName", s.get("termName"));
                hit.put("abbr", s.get("abbr"));
                hit.put("score", null);
            }
            hit.put("sameBy", s.get("sameBy"));
            hit.put("reason", SAME_LABEL.getOrDefault(String.valueOf(s.get("sameBy")), "같은 말"));
            head.add(hit);
        }
        head.addAll(rows);
        int max = Math.max(KURE_TOP, same.size());
        Map<String, Object> o = new LinkedHashMap<>(out);
        o.put("rows", head.size() > max ? new ArrayList<>(head.subList(0, max)) : head);
        return o;
    }

    /** KURE 사전 용어 + 확인함 대상 섞어 점수 상위 {@value #KURE_TOP}개. */
    private Map<String, Object> kureMixed(String word, long selfCandId, List<LgcCandRules.Peer> peers) {
        Map<String, Object> out = kure(word);
        // 확인함 대상(등록 전 용어)도 용어처럼 — 같은 점수 계산으로 섞는다(2026-12-22). 자기 자신·같은 낱말은 뺀다
        List<LgcCandRules.Peer> others = peers.stream().filter(p -> p.candId() != selfCandId && !p.word().equals(word)).toList();
        List<Map<String, Object>> prov = tokenSimilarity.scorePeers(word, others, KURE_TOP);
        if (prov.isEmpty()) {
            return out;
        }
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = new ArrayList<>((List<Map<String, Object>>) out.get("rows"));
        for (Map<String, Object> p : prov) {
            Map<String, Object> k = new LinkedHashMap<>();
            k.put("termId", null);
            k.put("candId", p.get("candId"));
            k.put("provisional", true);
            k.put("termName", p.get("termName"));
            k.put("abbr", p.get("abbr"));
            k.put("score", p.get("score"));
            k.put("word", p.get("word"));
            rows.add(k);
        }
        rows.sort(Comparator.comparing((Map<String, Object> m) -> m.get("score") instanceof Number n ? -n.doubleValue() : 0.0));
        out.put("rows", rows.size() > KURE_TOP ? new ArrayList<>(rows.subList(0, KURE_TOP)) : rows);
        return out;
    }

    /** 참고 사전 KURE 행 수. */
    static final int KURE_REF_TOP = 10;

    /**
     * 참고 사전(제미나이) 단어 중 낱말과 뜻이 가까운 것(2026-12-22) — KURE 와 같은 계산, 점수 상위 {@value #KURE_REF_TOP}개.
     * 참고만이라 KURE 비슷한 용어와 섞지 않고 참고사항에 따로 둔다. 벡터가 다 준비되지 않았으면 {@code ready} < {@code total}.
     */
    private Map<String, Object> refKure(String word) {
        return tokenSimilarity.scoreRefs(word, store.refWords(), KURE_REF_TOP);
    }

    /** KURE 비슷한 용어 수(화면은 5줄 높이, 나머지는 스크롤). */
    static final int KURE_TOP = 10;
    /** 낱말 찾기 판정에 싣는 같은 말 용어 최대 수. */
    static final int KEYWORD_TERMS = 5;

    private Map<String, Object> kure(String word) {
        Map<String, Object> token = new LinkedHashMap<>();
        token.put("seq", 1);
        token.put("surface", word);
        Map<String, Object> scored = tokenSimilarity.score(List.of(token));
        List<Map<String, Object>> rows = new ArrayList<>();
        if (scored.get("tokens") instanceof List<?> l && !l.isEmpty() && l.get(0) instanceof Map<?, ?> t
                && t.get("candidates") instanceof List<?> cands) {
            for (Object o : cands) {
                if (o instanceof Map<?, ?> m) {
                    Map<String, Object> k = new LinkedHashMap<>();
                    k.put("termId", m.get("termId"));
                    k.put("termName", m.get("termName"));
                    k.put("abbr", m.get("abbr"));
                    k.put("score", m.get("score"));
                    rows.add(k);
                }
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rows", rows);
        out.put("encoderEnabled", scored.get("encoderEnabled"));
        out.put("model", scored.get("model"));
        out.put("scoreGuide", scored.get("scoreGuide"));
        return out;
    }

    // ── action: candSave ──────────────────────────────────────────────

    /** 대상에 걸린 행과 다듬은 설명에 그 낱말이 든 행(미처리·용어 대기·분해 끝) — 확인함 가안 약어가 바뀔 때 다시 분해할 행. */
    private List<Long> wordRows(List<LgcTermCandStore.Cand> cands) {
        java.util.LinkedHashSet<Long> rows = new java.util.LinkedHashSet<>();
        List<LgcTermCandStore.Cand> all = new ArrayList<>(cands);
        // 이 대상을 대표로 둔 확인함 별칭·동의어(repCandId) — 대표 약어가 바뀌면 그 낱말 행도 다시 분해한다
        all.addAll(store.dependents(cands.stream().map(LgcTermCandStore.Cand::candId).toList()));
        for (LgcTermCandStore.Cand c : all) {
            rows.addAll(store.linkedRowIds(List.of(c.candId())));
            rows.addAll(store.wordCutRowIds(c.word()));
        }
        return new ArrayList<>(rows);
    }

    /**
     * 확정 값 저장 → 확인함(기능설계서 B-102·B-103). 담당자도 한다(역할 검사 없음, §7.3). {@code accept} 면 유추 값을 그대로 확정 값으로 쓴다
     * (별칭·동의어 목록 포함).
     * 유추 값과 다른 칸은 {@code edited}(「사람 수정」)에 남는다. 등록 끝·반려 대상은 막는다. 검사가 걸려도 저장은 한다(등록에서 막는다).
     */
    public Map<String, Object> candSave(LgcCandRequest request) {
        LgcCandRequest req = request == null ? new LgcCandRequest() : request;
        LgcTermCandStore.Cand cand = requireCand(req.getCandId());
        if (!EDITABLE.contains(cand.stat())) {
            throw invalid("등록 끝·반려한 용어 대상은 확정 값을 바꿀 수 없습니다. 먼저 되돌리세요: " + cand.word());
        }
        Map<String, Object> ai = asMap(parseJson(cand.aiJson()));
        Map<String, Object> raw;
        if (Boolean.TRUE.equals(req.getAccept())) {
            if (ai == null) {
                throw invalid("유추 값이 없습니다: " + cand.word());
            }
            raw = ai;
        } else {
            raw = req.getFix();
        }
        Map<String, Object> fix = LgcCandRules.normalizeFix(raw);
        if (LgcCandRules.SPLIT_ACTION.equals(fix.get("action"))) {
            LgcCandRules.splitParts(cand.word(), LgcCandRules.partWords(fix.get("parts"))); // 2개 이상·이은 글자 = 낱말(MDM021)
        }
        fix.put("edited", LgcCandRules.editedFields(fix, ai));
        fix.put("accepted", Boolean.TRUE.equals(req.getAccept()));
        fix.put("at", Instant.now().toString());
        store.saveFix(cand.candId(), toJson(fix));
        // 확인함 값은 분해 추가 낱말(가안 약어)이라 걸린 행·낱말이 든 행을 바로 다시 분해한다(2026-12-22)
        LgcCandCollector.Resplit rs = collector.resplit(wordRows(List.of(cand)));
        TermDictionary dict = TermDictionaryLoader.load(termRepository);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("resplit", rs.rows());
        out.put("candId", cand.candId());
        out.put("stat", LgcCandRules.CONFIRMED);
        out.put("fix", fix);
        out.put("checks", LgcCandRules.checks(cand.word(), fix, dict, store.openCandAbbrs(), cand.candId(), null, store.confirmedPeers()));
        return out;
    }

    // ── action: candHint ──────────────────────────────────────────────

    /**
     * 사람 힌트 저장(기능설계서 B-110) — 다음 유추에 「담당자 힌트」로 넣는다. 담당자도 한다(역할 검사 없음, {@code candSave} 와 같다). 앞뒤 빈칸을
     * 떼고, 비면 지운다. 1,000자 넘으면 막는다. 등록 전 대상만 바뀐다 — {@code changed} = 바뀐 수, {@code skipped} = 등록 끝·반려라
     * 뺀 수.
     */
    public Map<String, Object> candHint(LgcCandRequest request) {
        List<Long> ids = requireIds(request);
        if ("oldAbbr".equals(request.getTarget())) {
            String v = oldAbbrOf(request.getOldAbbr());
            int n = store.saveOldAbbr(ids, v);
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("changed", n);
            out.put("skipped", ids.size() - n);
            out.put("oldAbbr", v);
            return out;
        }
        if ("align".equals(request.getTarget())) {
            return saveAlign(ids.get(0), request);
        }
        String hint = LgcInferService.hintOf(request.getHint());
        int n = store.saveHint(ids, hint);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("changed", n);
        out.put("skipped", ids.size() - n);
        out.put("hint", hint);
        return out;
    }

    /**
     * 직접 맞추기(2026-12-23, {@code candHint} {@code target=align}) — 근거 한 행의 설명을 사람이 낱말로 나누고 낱말마다 컬럼명 조각을 정한다
     * ({@code align = [{surface, at}]}). {@code sameRows} 면 컬럼명과 설명이 같은 행 모두, 아니면 고른 행만 바꾼다. {@code align} 이 비면 지워 자동으로
     * 돌아간다. 저장한 행은 바로 다시 분해하고 다시 잇는다 — 새 낱말은 용어 대상이 된다. 용어 대상 상태(등록 끝 포함)와 등록된 용어의 약어는
     * 바꾸지 않는다. 옛 낱말 대상은 걸린 행이 없어져도 지우지 않는다({@code left} = 이 대상에 남은 행).
     */
    private Map<String, Object> saveAlign(long candId, LgcCandRequest request) {
        List<Long> picked = request.getLgcColIds() == null ? List.of()
                : request.getLgcColIds().stream().filter(java.util.Objects::nonNull).distinct().toList();
        List<LgcColWriter.EditTarget> rows = picked.isEmpty() ? List.of() : writer.editTargets(picked);
        if (rows.isEmpty()) {
            throw invalid("직접 맞출 기존 컬럼 행을 고르세요");
        }
        LgcColWriter.EditTarget base = rows.get(0);
        if (base.cleanCmt() == null) {
            throw invalid("다듬은 설명이 없는 행은 직접 맞출 수 없습니다: " + base.columnName());
        }
        if (rows.stream().anyMatch(r -> !base.columnName().equals(r.columnName()) || !base.cleanCmt().equals(r.cleanCmt()))) {
            throw invalid("컬럼명과 설명이 같은 행만 함께 맞출 수 있습니다");
        }
        String json = null;
        if (request.getAlign() != null && !request.getAlign().isEmpty()) {
            List<LgcAlign.Part> parts = new ArrayList<>();
            for (Map<String, Object> m : request.getAlign()) {
                List<Integer> at = m.get("at") instanceof List<?> l
                        ? l.stream().filter(Number.class::isInstance).map(n -> ((Number) n).intValue()).toList() : List.of();
                parts.add(new LgcAlign.Part(m.get("surface") == null ? "" : m.get("surface").toString().trim(), at));
            }
            String problem = LgcAlign.problem(parts, base.cleanCmt(), base.columnName());
            if (problem != null) {
                throw invalid(problem + ": " + base.columnName() + " 「" + base.cleanCmt() + "」");
            }
            json = LgcAlign.toJson(parts);
            if (json.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > LgcAlign.MAX_BYTES) {
                throw invalid("설명이 너무 길어 직접 맞춤을 저장할 수 없습니다");
            }
        }
        List<Long> target = Boolean.TRUE.equals(request.getSameRows()) ? writer.sameRowIds(base.columnName(), base.cleanCmt())
                : rows.stream().map(LgcColWriter.EditTarget::lgcColId).toList();
        int n = writer.saveManualAlign(target, json);
        LgcCandCollector.Resplit r = collector.resplit(target);
        log.info("[lgcColMng] align — cand={} column={} rows={} clear={} newCands={}", candId, base.columnName(), n, json == null, r.newCands());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("changed", n);
        out.put("resplit", r.rows());
        out.put("newCands", r.newCands());
        out.put("left", store.activeLinkCount(candId));
        return out;
    }

    /** 사람 옛 약어 다듬기 — 앞뒤 빈칸 떼고 대문자, 비면 null. 영문 대문자·숫자·{@code _} 만, 60자까지. */
    static String oldAbbrOf(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String v = raw.trim().toUpperCase(java.util.Locale.ROOT);
        if (v.length() > 60 || !v.matches("[A-Z0-9_]+")) {
            throw invalid("옛 약어는 영문 대문자·숫자·_ 로 60자까지 입력하세요: " + raw);
        }
        return v;
    }

    // ── action: termLookup ────────────────────────────────────────────

    /**
     * 사전 용어 찾기 — 확정 값 「대표 용어」를 KURE 후보 밖에서 고를 때. 용어명·약어·영문명·별칭·동의어에 검색어가 든 용어(대소문자 무시),
     * {@code limit} 기본 {@value #DEFAULT_LOOKUP_LIMIT}·최대 {@value #MAX_LOOKUP_LIMIT}건. 검색어가 비면 빈 목록. 읽기라 역할 검사 없음.
     *
     * @return {@code {rows: [{termId, termName, engAbbr, engName}]}}
     */
    public Map<String, Object> termLookup(LgcTermLookupRequest request) {
        String keyword = request == null || request.getKeyword() == null || request.getKeyword().isBlank() ? null
                : request.getKeyword().trim();
        Integer lim = request == null ? null : request.getLimit();
        int limit = lim == null || lim <= 0 ? DEFAULT_LOOKUP_LIMIT : Math.min(lim, MAX_LOOKUP_LIMIT);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rows", keyword == null ? List.of() : store.termLookup(keyword, limit));
        return out;
    }

    // ── action: candHold·candReject·candRelease ───────────────────────

    /** 보류 — 등록 전 대상만. 사유는 메모. 그 전 상태는 되돌리기 때 쓴다. */
    public Map<String, Object> candHold(LgcCandRequest request) {
        guard.requireStdAdmin();
        List<Long> ids = requireIds(request);
        List<LgcTermCandStore.Cand> confirmed = ids.stream().map(store::find).flatMap(java.util.Optional::stream)
                .filter(c -> LgcCandRules.CONFIRMED.equals(c.stat())).toList();
        int n = store.moveStat(ids, List.of(LgcCandRules.NEW, LgcCandRules.INFERRED, LgcCandRules.CONFIRMED), LgcCandRules.HOLD,
                request.getMemo() == null || request.getMemo().isBlank() ? null : request.getMemo().trim(), true);
        // 확인함을 보류하면 가안 약어가 빠진다 — 그 낱말이 든 행을 다시 분해한다(2026-12-22)
        int resplit = confirmed.isEmpty() ? 0 : collector.resplit(wordRows(confirmed)).rows();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("changed", n);
        out.put("resplit", resplit);
        return out;
    }

    /**
     * 반려(용어 아님, 조치 {@code NOT_TERM}) — 등록 끝이 아닌 대상. 반려한 낱말은 분해 입력에서 빠진다. 걸린 기존 컬럼만 다시 분해한다.
     */
    public Map<String, Object> candReject(LgcCandRequest request) {
        guard.requireStdAdmin();
        List<Long> ids = requireIds(request);
        List<LgcTermCandStore.Cand> deps = store.dependents(ids);
        int n = store.moveStat(ids, EDITABLE, LgcCandRules.REJECTED, null, false);
        java.util.LinkedHashSet<Long> rejRows = new java.util.LinkedHashSet<>(store.linkedRowIds(ids));
        if (!deps.isEmpty()) {
            rejRows.addAll(wordRows(deps)); // 대표를 잃은 확인함 별칭·동의어 — 가안 약어가 빠진다
        }
        LgcCandCollector.Resplit r = n == 0 ? new LgcCandCollector.Resplit(0, 0, 0, 0) : collector.resplit(new ArrayList<>(rejRows));
        log.info("[lgcColMng] candReject — cands={} rejected={} resplit={}", ids.size(), n, r.rows());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("changed", n);
        out.put("resplit", r.rows());
        return out;
    }

    /**
     * 되돌리기 — 보류·반려·나눔 대상을 그 전 상태로. 반려·나눔을 풀면 걸린 기존 컬럼을 다시 분해한다(낱말이 다시 용어 대상이 된다).
     * 나눔을 풀면 확정 값을 나누기 전 값으로 돌리고, 다시 분해 뒤 빈 대상을 정리한다({@code orphansRemoved}).
     */
    public Map<String, Object> candRelease(LgcCandRequest request) {
        guard.requireStdAdmin();
        List<Long> ids = requireIds(request);
        List<LgcTermCandStore.Cand> cands = ids.stream().map(store::find).flatMap(java.util.Optional::stream).toList();
        List<Long> resplitCands = cands.stream().filter(c -> LgcCandRules.REJECTED.equals(c.stat()) || LgcCandRules.SPLIT.equals(c.stat()))
                .map(LgcTermCandStore.Cand::candId).toList();
        List<LgcTermCandStore.Cand> splits = cands.stream().filter(c -> LgcCandRules.SPLIT.equals(c.stat())).toList();
        for (LgcTermCandStore.Cand c : splits) {
            Object prev = asMap(parseJson(c.fixJson())) == null ? null : asMap(parseJson(c.fixJson())).get("prevFix");
            store.restoreFixOfSplit(c.candId(), prev == null ? null : toJson(prev));
        }
        int n = store.restorePrev(ids, List.of(LgcCandRules.HOLD, LgcCandRules.REJECTED, LgcCandRules.SPLIT));
        // 보류를 풀어 확인함으로 돌아가면 가안 약어가 다시 들어간다 — 그 낱말이 든 행도 다시 분해한다(2026-12-22)
        List<LgcTermCandStore.Cand> heldBack = cands.stream().filter(c -> LgcCandRules.HOLD.equals(c.stat())).toList();
        java.util.LinkedHashSet<Long> rows = new java.util.LinkedHashSet<>(resplitCands.isEmpty() ? List.of() : store.linkedRowIds(resplitCands));
        rows.addAll(wordRows(heldBack));
        LgcCandCollector.Resplit r = rows.isEmpty() ? new LgcCandCollector.Resplit(0, 0, 0, 0) : collector.resplit(new ArrayList<>(rows));
        int orphans = splits.isEmpty() ? 0 : collector.deleteOrphans();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("changed", n);
        out.put("resplit", r.rows());
        out.put("orphansRemoved", orphans);
        return out;
    }

    // ── action: candDelete(2026-12-22) ─────────────────────────────────

    /**
     * 용어 대상 삭제 — 고른 대상마다 걸린 행(제외 행 뺌)이 없고 등록 끝·나눔이 아니면 지운다({@link LgcCandRules#deleteBlock}). 제외 행에 걸린
     * 연결도 같이 지운다. 지울 수 없는 대상은 건너뛰고 까닭을 적는다(「걸린 행 n」·「등록 끝」·「나눔」·「없음」). 유추 값·확정 값·힌트·메모도
     * 같이 없어진다. 표준 관리자만.
     *
     * @return {@code deleted[{candId, word}], skipped[{candId, word, reason}], deletedCount, skippedCount}
     */
    public Map<String, Object> candDelete(LgcCandRequest request) {
        guard.requireStdAdmin();
        List<Long> ids = requireIds(request);
        List<Map<String, Object>> deleted = new ArrayList<>();
        List<Map<String, Object>> skipped = new ArrayList<>();
        for (Long id : ids) {
            java.util.Optional<LgcTermCandStore.Cand> c = store.find(id);
            String word = c.map(LgcTermCandStore.Cand::word).orElse(null);
            String reason = c.isEmpty() ? "없음" : LgcCandRules.deleteBlock(c.get().stat(), store.activeLinkCount(id));
            if (reason == null && store.deleteCand(id) == 0) {
                reason = "지우지 못함(상태가 바뀜)";
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("candId", id);
            m.put("word", word);
            if (reason == null) {
                deleted.add(m);
            } else {
                m.put("reason", reason);
                skipped.add(m);
            }
        }
        log.info("[lgcColMng] candDelete — cands={} deleted={} skipped={}", ids.size(), deleted.size(), skipped.size());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("deleted", deleted);
        out.put("skipped", skipped);
        out.put("deletedCount", deleted.size());
        out.put("skippedCount", skipped.size());
        return out;
    }

    // ── action: candRegister ──────────────────────────────────────────

    /**
     * 확인함 대상을 용어 사전에 등록(설계 §8.1 ⑦) — 대상마다 새 트랜잭션. 조치별로 용어 관리 경로를 부른다: 별칭 {@code aliasOf}, 동의어
     * {@code synonymOf}, 새 용어·합성어 {@code save}, 용어 아님은 반려. 막는 검사(XV-103~107)가 걸리면 그 대상만 실패한다. 등록 끝이 되면
     * 걸린 기존 컬럼만 다시 분해한다.
     *
     * <ul>
     *   <li>새 용어: 의미 번호는 확정 값 {@code senseNo}, 없으면 1. 확정 값 별칭·동의어를 같이 넣는다. 낱말이 용어명과 다르면 낱말도 넣는다 —
     *       한글이 든 낱말은 별칭, 아니면(영문·옛 시스템 말) 동의어(다시 분해가 그 낱말을 찾게, {@link LgcCandRules#registerLists}).</li>
     *   <li>새 용어·합성어의 용어명이 낱말을 품은 더 긴 말이면(「재」 → 재처리, 2026-12-21) 낱말 바꾸기처럼 한다 — 낱말을 별칭·동의어로 넣지 않고,
     *       걸린 행 중 다듬은 설명에 용어명(또는 확정 값 별칭·동의어)이 든 행만 다시 분해한다({@link LgcCandCollector#moveToWords}). 낱말에 남은 행이
     *       있으면(다른 뜻, 포장재의 재) 낱말 대상은 유추 전으로 되돌린다(확정 값·유추 값·힌트를 지움). 남은 행이 없으면 등록 끝이다.</li>
     *   <li>합성어: 구성 용어는 구성 약어로 사전에서 찾는다. 정의가 비면 「구성 용어: 시트 + 수」. 별칭·동의어는 새 용어와 같다.</li>
     *   <li>별칭·동의어: 낱말을 대표 용어에 더한 뒤, 확정 값의 다른 별칭·동의어도 하나씩 {@code aliasOf}·{@code synonymOf} 로 더한다. 낱말·대표
     *       용어명과 같은 말은 건너뛴다.</li>
     * </ul>
     */
    public Map<String, Object> candRegister(LgcCandRequest request) {
        guard.requireStdAdmin();
        boolean force = Boolean.TRUE.equals(request.getForce());
        List<Long> ids = registerOrder(requireIds(request));
        List<Map<String, Object>> results = new ArrayList<>(ids.size());
        int ok = 0;
        for (Long id : ids) {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("candId", id);
            try {
                Map<String, Object> done = itemTx.execute(st -> registerOne(id, force));
                r.putAll(done);
                r.put("ok", true);
                ok++;
            } catch (RuntimeException e) {
                r.put("ok", false);
                r.put("termId", null);
                r.put("message", e.getMessage());
                r.put("code", e instanceof DupBlocked ? DUP_CODE : LgcColMngService.errorCode(e));
                r.put("resplit", 0);
            }
            results.add(r);
        }
        log.info("[lgcColMng] candRegister — cands={} ok={} fail={}", ids.size(), ok, ids.size() - ok);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("results", results);
        out.put("okCount", ok);
        out.put("failCount", ids.size() - ok);
        return out;
    }

    /** 등록 결과 코드 — 겹침 검사에 걸려 멈춤([겹쳐도 등록] 으로 다시). */
    static final String DUP_CODE = "DUP";

    /** 겹침 검사(약어·용어명)에 걸려 등록을 멈춘다 — 항목 결과 코드 {@value #DUP_CODE}. */
    static final class DupBlocked extends RuntimeException {

        private static final long serialVersionUID = 1L;

        DupBlocked(String message) {
            super(message);
        }
    }

    /** 등록 순서 — 합성어(구성 용어가 확인함 대상일 수 있음), 별칭·동의어(대표가 확인함 대상일 수 있음)를 차례로 뒤로. 나머지는 준 순서. */
    private List<Long> registerOrder(List<Long> ids) {
        List<Long> first = new ArrayList<>();
        List<Long> compounds = new ArrayList<>();
        List<Long> later = new ArrayList<>();
        for (Long id : ids) {
            Map<String, Object> fix = store.find(id).map(c -> asMap(parseJson(c.fixJson()))).orElse(null);
            Object act = fix == null ? null : fix.get("action");
            (LgcCandRules.ALIAS.equals(act) || LgcCandRules.SYNONYM.equals(act) ? later
                    : LgcCandRules.COMPOUND.equals(act) ? compounds : first).add(id);
        }
        first.addAll(compounds);
        first.addAll(later);
        return first;
    }

    /**
     * 별칭·동의어의 대표 용어 ID — {@code repTermId}, 없으면 대표 확인함 대상({@code repCandId})이 등록해 만든 용어, 없으면 용어명이 같은 사전 용어.
     * 대표 대상이 아직 등록 전이면 멈춘다.
     */
    private Long repTermIdOf(Map<String, Object> fix, TermDictionary dict) {
        Long rep = LgcCandRules.toLong(fix.get("repTermId"));
        if (rep != null) {
            return rep;
        }
        Long repCand = LgcCandRules.toLong(fix.get("repCandId"));
        String termName = (String) fix.get("termName");
        if (repCand == null && termName != null) {
            LgcCandRules.Peer p = LgcCandRules.repPeer(null, termName, store.confirmedPeers());
            repCand = p == null ? null : p.candId();
        }
        if (repCand != null) {
            LgcTermCandStore.Cand rc = store.find(repCand).orElseThrow(() -> invalid("대표 대상이 없습니다: " + fix.get("repCandId")));
            if (!LgcCandRules.REGISTERED.equals(rc.stat()) || rc.termId() == null) {
                throw invalid("대표 대상 「" + rc.word() + "」 을(를) 먼저 등록하세요(지금 " + rc.stat() + ").");
            }
            return rc.termId();
        }
        if (termName != null) {
            TermEntry t = dict.all().stream().filter(e -> termName.equals(e.termName())).findFirst().orElse(null);
            if (t != null) {
                return t.termId();
            }
        }
        throw invalid("대표 용어가 없습니다.");
    }

    private Map<String, Object> registerOne(long candId, boolean force) {
        LgcTermCandStore.Cand cand = requireCand(candId);
        if (!LgcCandRules.CONFIRMED.equals(cand.stat())) {
            throw invalid("확인함 상태인 용어 대상만 등록합니다(지금 " + cand.stat() + "): " + cand.word());
        }
        Map<String, Object> fix = asMap(parseJson(cand.fixJson()));
        if (fix == null) {
            throw invalid("확정 값이 없습니다: " + cand.word());
        }
        fix = LgcCandRules.normalizeFix(fix);
        String action = (String) fix.get("action");
        Map<String, Object> out = new LinkedHashMap<>();
        if (LgcCandRules.SPLIT_ACTION.equals(action)) {
            // 나누기 조치(LLM 제안·사람 확인) — 나누기와 같다. 나눔이 되고 조각이 용어 대상이 된다
            List<String> parts = LgcCandRules.splitParts(cand.word(), LgcCandRules.partWords(fix.get("parts")));
            Map<String, Object> done = doSplit(cand, parts, TermDictionaryLoader.load(termRepository));
            out.put("termId", null);
            out.put("message", "나눔 — " + String.join(" / ", parts));
            out.put("stat", LgcCandRules.SPLIT);
            out.put("newCands", done.get("newCands"));
            out.put("resplit", done.get("resplit"));
            return out;
        }
        if (LgcCandRules.NOT_TERM.equals(action)) {
            store.moveStat(List.of(candId), List.of(LgcCandRules.CONFIRMED), LgcCandRules.REJECTED, null, false);
            out.put("termId", null);
            out.put("message", "반려(용어 아님)");
            out.put("resplit", collector.resplit(store.linkedRowIds(List.of(candId))).rows());
            return out;
        }
        TermDictionary dict = TermDictionaryLoader.load(termRepository);
        if (LgcCandRules.ALIAS.equals(action) || LgcCandRules.SYNONYM.equals(action)) {
            // 대표가 확인함 대상이면 그 대상이 먼저 등록돼 있어야 한다(등록 순서가 별칭·동의어를 뒤로 둔다)
            fix.put("repTermId", repTermIdOf(fix, dict));
            fix.put("repCandId", null);
        }
        List<Map<String, Object>> checks = LgcCandRules.checks(fix, dict, store.openCandAbbrs(), candId, null, store.confirmedPeers());
        if (LgcCandRules.blocked(checks)) {
            throw invalid(LgcCandRules.failMessage(checks));
        }
        if (!force && LgcCandRules.dupBlocked(checks)) {
            throw new DupBlocked(LgcCandRules.dupMessage(checks));
        }
        List<String> fixAliases = castList(fix.get("aliases"));
        List<String> fixSynonyms = castList(fix.get("synonyms"));
        List<String> extraWarnings = new ArrayList<>();
        LgcCandRules.SurfaceLists added;
        TermSaveResult saved;
        // 용어명이 낱말을 품은 더 긴 말(「재」 → 재처리)이면 낱말 바꾸기처럼 — 낱말을 별칭·동의어로 넣지 않고 용어명이 든 행만 옮긴다
        boolean longer = (LgcCandRules.NEW_TERM.equals(action) || LgcCandRules.COMPOUND.equals(action))
                && LgcCandRules.wordInLongerTerm(cand.word(), (String) fix.get("termName"));
        String listWord = longer ? null : cand.word();
        switch (action) {
            case LgcCandRules.ALIAS, LgcCandRules.SYNONYM -> {
                Long rep = (Long) fix.get("repTermId");
                boolean alias = LgcCandRules.ALIAS.equals(action);
                saved = alias ? termMngService.aliasOf(rep, cand.word()) : termMngService.synonymOf(rep, cand.word());
                added = addExtras(rep, cand.word(), dict, fixAliases, fixSynonyms, extraWarnings);
                added = alias ? new LgcCandRules.SurfaceLists(prepend(cand.word(), added.aliases()), added.synonyms())
                        : new LgcCandRules.SurfaceLists(added.aliases(), prepend(cand.word(), added.synonyms()));
            }
            case LgcCandRules.NEW_TERM -> {
                added = LgcCandRules.registerLists(listWord, (String) fix.get("termName"), fixAliases, fixSynonyms);
                saved = termMngService.save(newTermRequest(fix, added));
            }
            default -> {
                added = LgcCandRules.registerLists(listWord, (String) fix.get("termName"), fixAliases, fixSynonyms);
                saved = termMngService.save(compoundRequest((String) fix.get("termName"), partIds(castList(fix.get("partAbbrs")), dict),
                        (String) fix.get("definition"), (Integer) fix.get("senseNo"), added));
            }
        }
        if (!saved.isSaved() || saved.getTermId() == null) {
            throw invalid("용어를 저장하지 못했습니다(영향 확인 필요): " + cand.word());
        }
        // 조각 막기(2026-12-22) — 낱말이 용어명·별칭·동의어의 일부라 별칭에 넣지 않았다는 안내({@code wordFragment}, 등록 결과 창)
        String fragment = added.warnings().isEmpty() ? null : String.join(" ", added.warnings());
        if (fragment != null) {
            extraWarnings.addAll(added.warnings());
            out.put("wordFragment", fragment);
        }
        int resplit;
        String leftText = null;
        if (longer) {
            String termName = (String) fix.get("termName");
            List<String> moveWords = new ArrayList<>();
            moveWords.add(termName);
            moveWords.addAll(added.aliases());
            moveWords.addAll(added.synonyms());
            LgcCandCollector.Moved m = collector.moveToWords(candId, moveWords);
            resplit = m.resplit().rows();
            if (m.oldLeft() > 0) {
                // 다른 뜻으로 쓰인 행이 남았다 — 낱말은 열린 대상(유추 전)으로 남겨 다시 정하게 한다
                store.resetToNew(candId);
                leftText = termName + " 등록 — 「" + cand.word() + "」 는 남은 " + m.oldLeft() + "행에 대상으로 남음";
                out.put("stat", LgcCandRules.NEW);
            } else {
                store.register(candId, saved.getTermId(), null);
                out.put("stat", LgcCandRules.REGISTERED);
            }
            out.put("wordLeft", m.oldLeft());
            out.put("wordInTerm", LgcCandRules.wordInTermMessage(cand.word(), termName));
            extraWarnings.add(0, LgcCandRules.wordInTermMessage(cand.word(), termName));
        } else {
            store.register(candId, saved.getTermId(), null);
            resplit = collector.resplit(store.linkedRowIds(List.of(candId))).rows();
            out.put("stat", LgcCandRules.REGISTERED);
        }
        out.put("termId", saved.getTermId());
        List<String> warnings = new ArrayList<>(saved.getWarnings() == null ? List.of() : saved.getWarnings());
        extraWarnings.forEach(w -> {
            if (!warnings.contains(w)) {
                warnings.add(w);
            }
        });
        String text = warningText(saved);
        out.put("message", leftText == null ? text : text == null ? leftText : leftText + " " + text);
        out.put("warnings", warnings);
        out.put("aliases", added.aliases());
        out.put("synonyms", added.synonyms());
        out.put("resplit", resplit);
        return out;
    }

    /**
     * 별칭·동의어 조치의 덧붙임 — 확정 값의 다른 별칭·동의어를 대표 용어 {@code rep} 에 하나씩 더한다. 낱말·대표 용어명과 같은 말·이미 더한 말은
     * 건너뛴다(용어 관리 경로가 표기와 같은 말을 거부해 대상 전체가 실패하지 않게). 더한 말을 돌려준다.
     */
    private LgcCandRules.SurfaceLists addExtras(Long rep, String word, TermDictionary dict, List<String> aliases, List<String> synonyms,
                                                List<String> warnings) {
        java.util.Set<String> skip = new java.util.HashSet<>();
        skip.add(TermSurfaces.key(word));
        dict.all().stream().filter(t -> t.termId().equals(rep)).findFirst().ifPresent(t -> skip.add(TermSurfaces.key(t.termName())));
        List<String> doneA = new ArrayList<>();
        List<String> doneS = new ArrayList<>();
        for (String a : aliases) {
            if (a.contains(",") || !skip.add(TermSurfaces.key(a))) {
                continue;
            }
            collect(termMngService.aliasOf(rep, a), warnings);
            doneA.add(a);
        }
        for (String s : synonyms) {
            if (s.contains(",") || !skip.add(TermSurfaces.key(s))) {
                continue;
            }
            collect(termMngService.synonymOf(rep, s), warnings);
            doneS.add(s);
        }
        return new LgcCandRules.SurfaceLists(doneA, doneS);
    }

    private static void collect(TermSaveResult r, List<String> warnings) {
        if (r != null && r.getWarnings() != null) {
            r.getWarnings().stream().filter(w -> !warnings.contains(w)).forEach(warnings::add);
        }
    }

    private static List<String> prepend(String word, List<String> list) {
        List<String> out = new ArrayList<>();
        out.add(word);
        out.addAll(list);
        return out;
    }

    private static TermSaveRequest newTermRequest(Map<String, Object> fix, LgcCandRules.SurfaceLists lists) {
        TermSaveRequest r = new TermSaveRequest();
        r.setTermName((String) fix.get("termName"));
        r.setSenseNo(fix.get("senseNo") == null ? 1 : (Integer) fix.get("senseNo"));
        r.setDefinition((String) fix.get("definition"));
        r.setEngName((String) fix.get("engName"));
        r.setEngAbbr((String) fix.get("engAbbr"));
        setLists(r, lists);
        return r;
    }

    private static TermSaveRequest compoundRequest(String termName, List<TermEntry> parts, String definition, Integer senseNo,
                                                   LgcCandRules.SurfaceLists lists) {
        TermSaveRequest r = new TermSaveRequest();
        r.setTermName(termName);
        r.setSenseNo(senseNo == null ? 1 : senseNo);
        r.setDefinition(definition == null || definition.isBlank()
                ? "구성 용어: " + parts.stream().map(TermEntry::termName).collect(Collectors.joining(" + ")) : definition);
        r.setPartIds(parts.stream().map(t -> String.valueOf(t.termId())).collect(Collectors.joining(",")));
        setLists(r, lists);
        return r;
    }

    /** 용어 관리 저장은 별칭·동의어를 쉼표 글로 받는다(TermSaveRequest) — 쉼표가 든 말은 목록 다듬기에서 이미 나뉘었다. */
    private static void setLists(TermSaveRequest r, LgcCandRules.SurfaceLists lists) {
        if (lists == null) {
            return;
        }
        if (!lists.aliases().isEmpty()) {
            r.setAliases(String.join(",", lists.aliases()));
        }
        if (!lists.synonyms().isEmpty()) {
            r.setSynonyms(String.join(",", lists.synonyms()));
        }
    }

    private static List<TermEntry> partIds(List<String> abbrs, TermDictionary dict) {
        List<TermEntry> out = new ArrayList<>();
        for (String a : abbrs) {
            TermEntry t = dict.byAbbr(a);
            if (t == null) {
                throw invalid("구성 용어를 먼저 등록하세요. 사전에 없는 구성 약어: " + a);
            }
            out.add(t);
        }
        return out;
    }

    private static String warningText(TermSaveResult saved) {
        List<String> all = new ArrayList<>(saved.getWarnings() == null ? List.of() : saved.getWarnings());
        if (saved.getSynonymWarnings() != null) {
            all.addAll(saved.getSynonymWarnings());
        }
        return all.isEmpty() ? null : String.join(" ", all);
    }

    // ── action: candAliasQuick·candAliasCancel ────────────────────────

    /**
     * [별칭으로 등록](KURE 행, 설계 §8.1 ③) — 확인 단계 없이 낱말을 용어 {@code termId} 의 별칭으로 더하고 대상을 등록 끝으로 둔다(어느 상태에서든,
     * 등록 끝 빼고). 확정 값에 「별칭·대표 용어」를 남긴다(등록 취소가 본다). 걸린 기존 컬럼을 다시 분해한다.
     */
    public Map<String, Object> candAliasQuick(LgcCandRequest request) {
        guard.requireStdAdmin();
        LgcCandRequest req = request == null ? new LgcCandRequest() : request;
        LgcTermCandStore.Cand cand = requireCand(req.getCandId());
        if (LgcCandRules.REGISTERED.equals(cand.stat())) {
            throw invalid("이미 등록한 용어 대상입니다: " + cand.word());
        }
        if (LgcCandRules.SPLIT.equals(cand.stat())) {
            throw invalid("나눈 덩어리입니다. 먼저 되돌리세요: " + cand.word());
        }
        if (req.getTermId() == null && req.getRepCandId() != null) {
            return aliasToPeer(cand, req.getRepCandId());
        }
        if (req.getTermId() == null) {
            throw invalid("별칭을 더할 용어를 고르세요");
        }
        TermSaveResult saved = termMngService.aliasOf(req.getTermId(), cand.word());
        Map<String, Object> fix = new LinkedHashMap<>();
        fix.put("action", LgcCandRules.ALIAS);
        fix.put("repTermId", req.getTermId());
        fix.put("quick", true);
        fix.put("at", Instant.now().toString());
        store.register(cand.candId(), req.getTermId(), toJson(fix));
        LgcCandCollector.Resplit r = collector.resplit(store.linkedRowIds(List.of(cand.candId())));
        log.info("[lgcColMng] candAliasQuick — candId={} word={} termId={} resplit={}", cand.candId(), cand.word(), req.getTermId(), r.rows());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("candId", cand.candId());
        out.put("termId", req.getTermId());
        out.put("warnings", saved.getWarnings());
        out.put("synonymWarnings", saved.getSynonymWarnings());
        out.put("resplit", r.rows());
        return out;
    }

    /**
     * [별칭으로 등록]의 대표가 확인함 대상(등록 전 용어, 2026-12-22) — 사전은 바꾸지 않는다. 낱말 대상을 확인함(조치 별칭, {@code repCandId})으로
     * 두고 걸린 행·낱말이 든 행을 다시 분해한다(대표 가안 약어로 잘린다). 등록은 [확인함 일괄 등록] 이 대표를 먼저 등록한 뒤 한다.
     */
    private Map<String, Object> aliasToPeer(LgcTermCandStore.Cand cand, long repCandId) {
        if (repCandId == cand.candId()) {
            throw invalid("자기 자신을 대표로 둘 수 없습니다: " + cand.word());
        }
        LgcCandRules.Peer rep = store.confirmedPeers().stream().filter(p -> p.candId() == repCandId && p.repCapable()).findFirst()
                .orElseThrow(() -> invalid("대표는 확인함 새 용어·합성어 대상이어야 합니다: " + repCandId));
        Map<String, Object> fix = new LinkedHashMap<>();
        fix.put("action", LgcCandRules.ALIAS);
        fix.put("termName", rep.termName());
        fix.put("repTermId", null);
        fix.put("repCandId", repCandId);
        fix.put("aliases", List.of());
        fix.put("synonyms", List.of());
        fix.put("quick", true);
        fix.put("at", Instant.now().toString());
        store.saveFix(cand.candId(), toJson(fix));
        LgcCandCollector.Resplit r = collector.resplit(wordRows(List.of(cand)));
        log.info("[lgcColMng] candAliasQuick(peer) — candId={} word={} repCandId={} resplit={}", cand.candId(), cand.word(), repCandId, r.rows());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("candId", cand.candId());
        out.put("termId", null);
        out.put("repCandId", repCandId);
        out.put("stat", LgcCandRules.CONFIRMED);
        out.put("resplit", r.rows());
        return out;
    }

    /**
     * [등록 취소](설계 §8.1 ③) — 별칭으로 등록한 대상만. 그 용어 별칭에서 낱말을 빼고({@link TermMngService#removeAlias}) 대상을 그 전 상태로
     * 되돌린 뒤 걸린 기존 컬럼을 다시 분해한다.
     */
    public Map<String, Object> candAliasCancel(LgcCandRequest request) {
        guard.requireStdAdmin();
        LgcTermCandStore.Cand cand = requireCand(request == null ? null : request.getCandId());
        Map<String, Object> fix = asMap(parseJson(cand.fixJson()));
        if (LgcCandRules.CONFIRMED.equals(cand.stat()) && fix != null && fix.get("repCandId") != null && Boolean.TRUE.equals(fix.get("quick"))) {
            // 확인함 대표에 넣은 별칭(사전은 안 바뀜) — 확정 값을 지우고 열린 대상으로 되돌린다
            store.clearFixToOpen(cand.candId());
            LgcCandCollector.Resplit r = collector.resplit(wordRows(List.of(cand)));
            LgcTermCandStore.Cand after = store.find(cand.candId()).orElse(cand);
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("candId", cand.candId());
            out.put("stat", after.stat());
            out.put("warnings", List.of());
            out.put("resplit", r.rows());
            return out;
        }
        if (!LgcCandRules.REGISTERED.equals(cand.stat()) || cand.termId() == null || fix == null
                || !LgcCandRules.ALIAS.equals(fix.get("action"))) {
            throw invalid("별칭으로 등록한 용어 대상만 등록 취소할 수 있습니다: " + cand.word());
        }
        TermSaveResult removed = termMngService.removeAlias(cand.termId(), cand.word());
        if (Boolean.TRUE.equals(fix.get("quick"))) {
            store.clearFix(cand.candId()); // [별칭으로 등록]이 넣은 값 — 사람 확정 값이 아니다
        }
        store.restorePrev(List.of(cand.candId()), List.of(LgcCandRules.REGISTERED));
        LgcCandCollector.Resplit r = collector.resplit(store.linkedRowIds(List.of(cand.candId())));
        LgcTermCandStore.Cand after = store.find(cand.candId()).orElse(cand);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("candId", cand.candId());
        out.put("stat", after.stat());
        out.put("warnings", removed.getWarnings());
        out.put("resplit", r.rows());
        return out;
    }

    // ── action: refUpload ─────────────────────────────────────────────

    /**
     * 참고 단어 사전 올리기(기능설계서 B-106) — 첫 묶음({@code first})이 그 출처의 행을 지우고, 묶음마다 행을 더한다. 단어가 빈 행은 건너뛴다.
     * 참고 자료일 뿐이다(분해·등록·약어 판단에 쓰지 않음, 설계 §2).
     */
    public Map<String, Object> refUpload(LgcRefUploadRequest request) {
        guard.requireStdAdmin();
        LgcRefUploadRequest req = request == null ? new LgcRefUploadRequest() : request;
        String src = req.getSrcName() == null || req.getSrcName().isBlank() ? null : req.getSrcName().trim();
        if (src == null) {
            throw invalid("참고 사전 출처 이름을 주세요");
        }
        List<Map<String, Object>> rawRows = req.getRows() == null ? List.of() : req.getRows();
        if (rawRows.size() > MAX_REF_ROWS) {
            throw invalid("한 번에 " + MAX_REF_ROWS + "행까지 올릴 수 있습니다: " + rawRows.size());
        }
        int deleted = Boolean.TRUE.equals(req.getFirst()) ? store.deleteRefs(src) : 0;
        List<Map<String, String>> rows = new ArrayList<>();
        int skipped = 0;
        for (Map<String, Object> r : rawRows) {
            Map<String, String> m = LgcCandRules.refRow(r);
            if (m == null) {
                skipped++;
            } else {
                rows.add(m);
            }
        }
        int inserted = store.insertRefs(src, rows);
        boolean last = Boolean.TRUE.equals(req.getLast());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("srcName", src);
        out.put("deleted", deleted);
        out.put("inserted", inserted);
        out.put("skipped", skipped);
        out.put("total", store.countRefs(src));
        out.put("done", last);
        return out;
    }

    // ── action: compoundSuggest·compoundAdd ───────────────────────────

    /** 추천 합성어(설계 §8.2) — 열린 용어 대상 낱말이 걸린 기존 컬럼에서 그때그때 계산한다({@link LgcCandRules#compoundSuggest}). */
    public Map<String, Object> compoundSuggest(LgcCompoundRequest request) {
        double ratio = request == null || request.getMinRatio() == null ? DEFAULT_MIN_RATIO
                : Math.max(0d, Math.min(1d, request.getMinRatio()));
        int minRows = request == null || request.getMinRows() == null || request.getMinRows() < 1 ? DEFAULT_MIN_ROWS : request.getMinRows();
        TermDictionary dict = TermDictionaryLoader.load(termRepository);
        List<Map<String, Object>> rows = LgcCandRules.compoundSuggest(store.openSrcRows(), dict, ratio, minRows);
        for (Map<String, Object> r : rows) {
            store.findByWord((String) r.get("word")).ifPresent(c -> {
                r.put("candId", c.candId());
                r.put("candStat", c.stat());
            });
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rows", rows);
        out.put("minRatio", ratio);
        out.put("minRows", minRows);
        return out;
    }

    /**
     * 합성어 직접 추가(설계 §8.2) — 용어명과 약어 묶음만 넣으면 구성 용어를 약어로 찾아 합성어로 저장한다({@code termMng} 합성어 저장, D-172).
     * 그 낱말이 다른 용어의 별칭이면 거기서 뺀다. 같은 낱말의 용어 대상이 있으면 등록 끝으로 둔다. 다듬은 설명에 그 낱말이 든 행을 다시
     * 분해한다.
     */
    public Map<String, Object> compoundAdd(LgcCompoundRequest request) {
        guard.requireStdAdmin();
        LgcCompoundRequest req = request == null ? new LgcCompoundRequest() : request;
        String termName = req.getTermName() == null || req.getTermName().isBlank() ? null : req.getTermName().trim();
        if (termName == null) {
            throw invalid("합성어 용어명을 주세요");
        }
        List<String> abbrs = LgcCandRules.partAbbrs(req.getAbbrGroup());
        if (abbrs.size() < 2) {
            throw invalid("약어 묶음은 조각이 2개 이상이어야 합니다: " + req.getAbbrGroup());
        }
        TermDictionary dict = TermDictionaryLoader.load(termRepository);
        List<TermEntry> parts = partIds(abbrs, dict);
        String key = TermSurfaces.key(termName);
        List<Map<String, Object>> removedFrom = new ArrayList<>();
        for (TermEntry t : dict.all()) {
            if (TermDictionary.aliasWords(t).stream().anyMatch(a -> TermSurfaces.key(a).equals(key))) {
                termMngService.removeAlias(t.termId(), termName);
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("termId", t.termId());
                m.put("termName", t.termName());
                removedFrom.add(m);
            }
        }
        TermSaveResult saved = termMngService.save(compoundRequest(termName, parts, req.getDefinition(), null, null));
        if (!saved.isSaved() || saved.getTermId() == null) {
            throw invalid("합성어를 저장하지 못했습니다: " + termName);
        }
        Long candId = store.findByWord(termName).filter(c -> !LgcCandRules.REGISTERED.equals(c.stat())).map(c -> {
            Map<String, Object> fix = new LinkedHashMap<>();
            fix.put("action", LgcCandRules.COMPOUND);
            fix.put("termName", termName);
            fix.put("partAbbrs", abbrs);
            fix.put("at", Instant.now().toString());
            store.register(c.candId(), saved.getTermId(), toJson(fix));
            return c.candId();
        }).orElse(null);
        List<Long> rowIds = new ArrayList<>(store.idsContaining(termName));
        if (candId != null) {
            rowIds.addAll(store.linkedRowIds(List.of(candId)));
        }
        LgcCandCollector.Resplit r = collector.resplit(rowIds.stream().distinct().toList());
        log.info("[lgcColMng] compoundAdd — termName={} abbr={} termId={} removedFrom={} resplit={}", termName, String.join("_", abbrs),
                saved.getTermId(), removedFrom.size(), r.rows());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("termId", saved.getTermId());
        out.put("abbr", String.join("_", abbrs));
        out.put("parts", parts.stream().map(t -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("termId", t.termId());
            m.put("termName", t.termName());
            m.put("abbr", t.engAbbr());
            return m;
        }).toList());
        out.put("removedAliasFrom", removedFrom);
        out.put("candId", candId);
        out.put("warnings", saved.getWarnings());
        out.put("resplit", r.rows());
        return out;
    }

    // ── action: inferStart·inferStatus·inferStop ──────────────────────

    /**
     * 유추 시작 — {@link LgcInferService#start} 로 넘긴다(표준 관리자, LLM 꺼짐이면 막음). 넘기기 전에 대상에 걸린 행을 지금 사전으로 다시 분해해
     * 근거를 새로 한다(2026-12-23, {@link LgcCandCollector#refreshLinked}) — 나중에 등록된 용어가 근거에 빠져 엉뚱한 조각을 약어 단서로 주지
     * 않게. 작업자가 새 근거를 읽도록 따로 확정한 뒤 시작한다. 다시 분해하니 걸린 행이 없어진 대상은 유추하지 않고 {@code cleared}(낱말)로 알린다.
     */
    public Map<String, Object> inferStart(LgcInferStartRequest request) {
        guard.requireStdAdmin();
        if (request == null || !Boolean.TRUE.equals(inferService.status().get("enabled"))) {
            return inferService.start(request); // 막는 오류는 시작이 낸다
        }
        boolean all = Boolean.TRUE.equals(request.getAll());
        List<Long> ids = all ? store.newCandIds() : LgcCandRules.longs(request.getCandIds());
        if (ids.isEmpty()) {
            return inferService.start(request);
        }
        List<String> cleared = itemTx.execute(st -> {
            List<Long> gone = collector.refreshLinked(ids);
            List<String> words = gone.stream().map(store::find).flatMap(java.util.Optional::stream).map(LgcTermCandStore.Cand::word).toList();
            if (all) {
                collector.deleteOrphans();
            } else {
                request.setCandIds(ids.stream().filter(id -> !gone.contains(id)).toList());
            }
            return words;
        });
        Map<String, Object> out;
        if (!all && request.getCandIds().isEmpty()) {
            out = new LinkedHashMap<>();
            out.put("queued", 0);
            out.put("skipped", 0);
        } else {
            out = new LinkedHashMap<>(inferService.start(request));
        }
        out.put("cleared", cleared);
        return out;
    }

    /** 유추 진행 — {@link LgcInferService#status}. 읽기라 담당자도 본다. */
    public Map<String, Object> inferStatus(LgcCandRequest request) {
        return inferService.status();
    }

    /** 유추 멈춤 — {@link LgcInferService#stop}(표준 관리자). */
    public Map<String, Object> inferStop(LgcCandRequest request) {
        guard.requireStdAdmin();
        return inferService.stop();
    }

    // ── 공통 ─────────────────────────────────────────────────────────

    private LgcTermCandStore.Cand requireCand(Long candId) {
        if (candId == null) {
            throw invalid("용어 대상을 고르세요");
        }
        return store.find(candId).orElseThrow(() -> invalid("용어 대상을 찾을 수 없습니다: " + candId));
    }

    private static List<Long> requireIds(LgcCandRequest request) {
        List<Long> ids = request == null ? List.of() : LgcCandRules.longs(request.getCandIds());
        if (ids.isEmpty() && request != null && request.getCandId() != null) {
            ids = List.of(request.getCandId());
        }
        if (ids.isEmpty()) {
            throw invalid("용어 대상을 고르세요");
        }
        return ids;
    }

    /** 검사에 쓰는 값 — 확정 값, 없으면 유추 값(다듬어서). 둘 다 없거나 조치가 없으면 null. */
    static Map<String, Object> effective(Map<String, Object> fix, Map<String, Object> ai) {
        Map<String, Object> v = fix != null ? fix : ai;
        if (v == null || v.get("action") == null) {
            return null;
        }
        try {
            return LgcCandRules.normalizeFix(v);
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static List<String> failedCodes(String word, Map<String, Object> v, TermDictionary dict, Map<String, Long> candAbbrs, long candId,
                                            List<LgcCandRules.Peer> peers) {
        if (v == null || dict == null) {
            return List.of();
        }
        return LgcCandRules.checks(word, v, dict, candAbbrs, candId, null, peers).stream().filter(c -> !Boolean.TRUE.equals(c.get("ok")))
                .map(c -> (String) c.get("code")).toList();
    }

    @SuppressWarnings("unchecked")
    private static List<String> castList(Object v) {
        return v instanceof List<?> l ? (List<String>) l : List.of();
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> asMap(Object v) {
        return v instanceof Map<?, ?> m ? (Map<String, Object>) m : null;
    }

    static String toJson(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("JSON 변환 실패", e);
        }
    }

    static Object parseJson(String json) {
        if (json == null || json.isBlank()) {
            return null;
        }
        try {
            return JSON.readValue(json, Object.class);
        } catch (JsonProcessingException e) {
            return null;
        }
    }
}
