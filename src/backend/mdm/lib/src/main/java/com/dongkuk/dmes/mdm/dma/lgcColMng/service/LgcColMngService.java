package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import static com.dongkuk.dmes.mdm.common.support.MdmErrors.invalid;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.cactus.common.ResponseCodeAware;
import com.dongkuk.dmes.mdm.common.naming.NamingRules;
import com.dongkuk.dmes.mdm.common.security.MdmStdAdminGuard;
import com.dongkuk.dmes.mdm.common.support.MdmErrors;
import com.dongkuk.dmes.mdm.contract.common.MdmErrorCode;
import com.dongkuk.dmes.mdm.dma.columnMng.dto.ColumnMngSaveRequest;
import com.dongkuk.dmes.mdm.dma.columnMng.service.ColumnMngService;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColBatchRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColDictSearchRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColEditCleanRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColMapBatchRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColMapSaveRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColSearchRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColStateRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColTablesRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColTargetRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColTargetSearchRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColTokenSimRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColUploadRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColViewRequest;
import com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer;
import com.dongkuk.dmes.mdm.dma.naming.ComposeOptions;
import com.dongkuk.dmes.mdm.dma.naming.NameComposition;
import com.dongkuk.dmes.mdm.dma.naming.NameToken;
import com.dongkuk.dmes.mdm.dma.naming.TokenStatus;
import com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner;
import com.dongkuk.dmes.mdm.dma.support.TermDictionaryLoader;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 기존 컬럼 관리({@code lgcColMng}) 「① 기존 컬럼」 탭 OASIS 진입 서비스(기능설계서 §3·§6.2, 설계 §5~§7, P1).
 *
 * <p>BPMN {@code services/dma/lgcColMng.bpmn} 의 {@code actionGateway} 분기와 1:1 이다. 읽기({@code search}·{@code tables}·
 * {@code view})는 서버 역할 검사가 없다(담당자도 본다, columnMng 와 같다). 쓰기는 모두 표준 관리자만이다({@link MdmStdAdminGuard}).
 *
 * <p><b>{@code @Transactional} 을 붙이지 않는다.</b> 붙이면 CGLIB 프록시가 파라미터 이름을 지워 OASIS 이름 바인딩이 깨진다.
 * 트랜잭션은 OASIS 가 동작 단위로 건다 — 묶음 하나(적재 2,000행·배치 500종)가 한 트랜잭션이다. 이 동작들은 LLM 을 부르지 않는다.
 *
 * <p>컬럼 사전({@code TB_MDM_COLUMN})에는 기존 컬럼 정보를 쓰지 않는다(설계 §2). 사람이 고른 맵핑({@code mapSave})이 새 사전 컬럼을 만들 때만
 * {@link ColumnMngService#save} 를 그대로 불러 논리명·물리명만 넣는다. 기존 → 사전 연결은 맵핑 규칙({@code TB_MDM_COL_MAP_RULE})만 갖는다.
 * 분해({@code split}·{@code editClean})가 끝나면 모르는 낱말을 용어 대상({@code TB_MDM_TERM_CAND})으로 모은다({@link LgcCandCollector}, P2).
 * 반려한 낱말(용어 아님)은 분해 입력에서 뺀다. 용어 대상 동작은 {@code lgcTermCandService} 가 맡는다.
 */
@Service("lgcColMngService")
public class LgcColMngService {

    private static final Logger log = LoggerFactory.getLogger(LgcColMngService.class);
    private static final ObjectMapper JSON = new ObjectMapper();

    static final int DEFAULT_PAGE_SIZE = 200;
    static final int MAX_PAGE_SIZE = 1000;
    static final int DEFAULT_CHUNK = 500;
    static final int MAX_CHUNK = 2000;
    /** 업로드 한 묶음 최대 행 수(화면은 2,000행씩 보낸다, 설계 §13). */
    static final int MAX_UPLOAD_ROWS = 5000;
    static final int DEFAULT_DICT_LIMIT = 50;
    static final int MAX_DICT_LIMIT = 200;
    /** 맵핑을 바꾸지 못하는 행 상태 — 규칙 확정·이관 끝. */
    static final Set<String> MAP_LOCKED = Set.of(LgcColRules.RULED, LgcColRules.MIGRATED);

    private final LgcColReader reader;
    private final LgcColWriter writer;
    private final MdmTermRepository termRepository;
    private final MdmStdAdminGuard guard;
    private final ColumnMngService columnMngService;
    private final LgcTokenSimilarity tokenSimilarity;
    private final LgcCandCollector candCollector;
    /** {@code mapSaveBatch} 항목마다 따로 여는 트랜잭션 — OASIS 동작 트랜잭션과 떼어 한 항목 실패가 다른 항목을 되돌리지 않게 한다. */
    private final TransactionTemplate itemTx;

    public LgcColMngService(LgcColReader reader, LgcColWriter writer, MdmTermRepository termRepository, MdmStdAdminGuard guard,
                            ColumnMngService columnMngService, LgcTokenSimilarity tokenSimilarity,
                            LgcCandCollector candCollector, PlatformTransactionManager transactionManager) {
        this.reader = reader;
        this.writer = writer;
        this.termRepository = termRepository;
        this.guard = guard;
        this.columnMngService = columnMngService;
        this.tokenSimilarity = tokenSimilarity;
        this.candCollector = candCollector;
        this.itemTx = new TransactionTemplate(transactionManager);
        this.itemTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    // ── action: search ────────────────────────────────────────────────

    /**
     * COLUMN_NAME 묶음 한 쪽(기본 200행, 테이블 수 많은 순)과 묶음 상태별 수·행 상태별 수·테이블 묶음 단추 값·마지막 적재 회차.
     * 묶음 상태는 테이블 중 가장 덜 된 상태, 상태가 둘 이상이면 「상태 섞임」이다.
     */
    public Map<String, Object> search(LgcColSearchRequest request) {
        LgcColSearchRequest req = request == null ? new LgcColSearchRequest() : request;
        String procStat = LgcColReader.code(req.getProcStat());
        if (procStat != null && !LgcColRules.MIXED.equals(procStat) && !LgcColRules.STATE_ORDER.contains(procStat)) {
            throw invalid("상태 조건이 올바르지 않습니다: " + procStat);
        }
        int pageSize = req.getPageSize() == null || req.getPageSize() <= 0 ? DEFAULT_PAGE_SIZE
                : Math.min(req.getPageSize(), MAX_PAGE_SIZE);
        int page = req.getPage() == null || req.getPage() < 1 ? 1 : req.getPage();

        LgcColReader.Filter filter = LgcColReader.filter(req);
        List<Map<String, Object>> rows = reader.page(filter, procStat, (page - 1) * pageSize, pageSize);
        Set<String> inDict = reader.existingPhysNames(rows.stream().map(r -> (String) r.get("propPhys")).toList());
        rows.forEach(r -> r.put("dictStat", dictStat((String) r.get("propPhys"), inDict)));
        Map<Long, Map<String, Object>> dict = reader.dictColumns(rows.stream().map(r -> (Long) r.get("mapColId"))
                .filter(Objects::nonNull).toList());
        Map<String, List<LgcColReader.RepSplit>> splits = new HashMap<>();
        if (!rows.isEmpty()) {
            for (LgcColReader.RepSplit sp : reader.repSplits(rows.stream().map(r -> (String) r.get("columnName")).toList())) {
                splits.computeIfAbsent(sp.columnName(), k -> new ArrayList<>()).add(sp);
            }
        }
        for (Map<String, Object> r : rows) {
            Map<String, Object> d = r.get("mapColId") == null ? null : dict.get((Long) r.get("mapColId"));
            r.put("mapColName", d == null ? null : d.get("columnName"));
            r.put("mapColPhys", d == null ? null : d.get("physName"));
            Object split = parseJson(repSplitJson(splits.get((String) r.get("columnName")), (String) r.get("cleanCmt")));
            r.put("unknownWords", unknownWords(split));
            r.put("tokens", tokenMarks(split));
        }
        Map<String, Integer> stateCounts = reader.groupStateCounts(filter);
        int total = procStat == null ? stateCounts.get("ALL") : stateCounts.getOrDefault(procStat, 0);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rows", rows);
        out.put("totalCount", total);
        out.put("page", page);
        out.put("pageSize", pageSize);
        out.put("stateCounts", stateCounts);
        out.put("rowStateCounts", reader.rowStateCounts(filter));
        out.put("srcSystems", reader.srcSystems());
        out.put("tblGroups", reader.tableGroups(LgcColReader.code(req.getSrcSys())));
        out.put("lastLoads", reader.lastLoads());
        return out;
    }

    /**
     * G-007 사전 — 대표 물리명이 사전에 있으면 EXISTS, 가안({@code ***} 자리)이면 BLOCKED(등록 불가), 아니면 NEW(새로 만듦). 분해 전이면 null.
     * 묶음의 {@code placeholder} 는 어느 행이든 가안이 있는지라 대표 물리명과 다를 수 있다 — 여기서는 대표 물리명만 본다.
     */
    static String dictStat(String phys, Set<String> inDict) {
        if (phys == null || phys.isBlank()) {
            return null;
        }
        if (phys.contains(NamingRules.PLACEHOLDER)) {
            return "BLOCKED";
        }
        return inDict.contains(phys) ? "EXISTS" : "NEW";
    }

    // ── action: tables ────────────────────────────────────────────────

    /**
     * 고른 COLUMN_NAME 을 쓰는 테이블 행. 행마다 대표 설명·대표 타입과 다른지({@code descDiff}·{@code typeDiff})와 제외 후보를 싣는다.
     * {@code filter} 로 거르고, 거르기 전 건수({@code counts})를 같이 준다.
     */
    public Map<String, Object> tables(LgcColTablesRequest request) {
        String columnName = requireColumnName(request == null ? null : request.getColumnName());
        String f = LgcColReader.code(request.getFilter());
        if (f != null && !List.of("DESC_DIFF", "TYPE_DIFF", "EXCL_CAND").contains(f)) {
            throw invalid("필터는 ALL·DESC_DIFF·TYPE_DIFF·EXCL_CAND 중 하나입니다: " + f);
        }
        List<Map<String, Object>> rows = reader.rowsOf(columnName, false);
        String repDesc = mode(rows.stream().map(LgcColMngService::descKey).toList());
        String repType = mode(rows.stream().map(r -> (String) r.get("typeText")).toList());
        int descDiff = 0;
        int typeDiff = 0;
        int exclCand = 0;
        for (Map<String, Object> r : rows) {
            // 설명·타입이 비면(NULL·빈칸) 다름 표시를 하지 않는다(2026-12-21 사용자 「설명이 NULL이면 아무런 답변도 달지마」)
            boolean dd = diffFrom(descKey(r), repDesc);
            boolean td = diffFrom((String) r.get("typeText"), repType);
            r.put("descDiff", dd);
            r.put("typeDiff", td);
            descDiff += dd ? 1 : 0;
            typeDiff += td ? 1 : 0;
            exclCand += Boolean.TRUE.equals(r.get("exclCand")) ? 1 : 0;
        }
        Map<String, Integer> counts = new LinkedHashMap<>();
        counts.put("ALL", rows.size());
        counts.put("DESC_DIFF", descDiff);
        counts.put("TYPE_DIFF", typeDiff);
        counts.put("EXCL_CAND", exclCand);
        List<Map<String, Object>> shown = f == null ? rows : rows.stream().filter(r -> switch (f) {
            case "DESC_DIFF" -> Boolean.TRUE.equals(r.get("descDiff"));
            case "TYPE_DIFF" -> Boolean.TRUE.equals(r.get("typeDiff"));
            default -> Boolean.TRUE.equals(r.get("exclCand"));
        }).toList();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("columnName", columnName);
        out.put("repDesc", repDesc);
        out.put("repType", repType);
        out.put("counts", counts);
        out.put("rows", shown);
        return out;
    }

    // ── action: view ──────────────────────────────────────────────────

    /**
     * COLUMN_NAME 하나의 상세 — 설명 종류별 묶음(행 수·다듬은 설명·사람 수정·분해 결과), 대표 설명, 참고사항(참고 사전), 다음 할 일.
     * 없는 COLUMN_NAME 이면 {@code found=false}.
     */
    public Map<String, Object> view(LgcColViewRequest request) {
        String columnName = requireColumnName(request == null ? null : request.getColumnName());
        List<Map<String, Object>> rows = reader.rowsOf(columnName, true);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("columnName", columnName);
        out.put("found", !rows.isEmpty());
        if (rows.isEmpty()) {
            out.put("descs", List.of());
            out.put("refs", List.of());
            return out;
        }
        List<Map<String, Object>> descs = descGroups(rows);
        Map<String, Object> rep = descs.get(0);

        String groupStat = leastDone(rows.stream().map(r -> (String) r.get("procStat")).toList());
        boolean mixed = rows.stream().map(r -> r.get("procStat")).distinct().count() > 1;
        Set<String> words = new LinkedHashSet<>();
        List<String> unknown = new ArrayList<>();
        Object tokens = rep.get("split") instanceof Map<?, ?> m ? m.get("tokens") : null;
        if (tokens instanceof List<?> list) {
            for (Object o : list) {
                if (o instanceof Map<?, ?> t) {
                    words.add((String) t.get("surface"));
                    if ("UNKNOWN".equals(t.get("status")) && !Boolean.TRUE.equals(t.get("numeric"))) {
                        unknown.add((String) t.get("surface"));
                    }
                }
            }
        }
        int tgt = (int) rows.stream().filter(r -> Boolean.TRUE.equals(r.get("regTarget"))).count();
        out.put("regTarget", tgt == 0 ? "N" : tgt == rows.size() ? "Y" : "PART");
        out.put("regName", regName(rows));
        out.put("tableCnt", rows.size());
        out.put("descCnt", descs.stream().filter(d -> d.get("cleanCmt") != null || d.get("comments") != null).count());
        out.put("groupStat", groupStat);
        out.put("mixed", mixed);
        out.put("typeText", mode(rows.stream().map(r -> (String) r.get("typeText")).toList()));
        out.put("rep", rep);
        out.put("descs", descs);
        out.put("refs", reader.refsOf(words));
        out.put("candWords", candWords(descs));
        out.put("nextAction", nextAction(groupStat, unknown));
        String phys = (String) rep.get("propPhys");
        boolean placeholder = Boolean.TRUE.equals(rep.get("placeholder")) || (phys != null && phys.contains(NamingRules.PLACEHOLDER));
        Long dictColId = phys == null || placeholder ? null : reader.dictColIdByPhys(phys);
        out.put("dictStat", dictStat(phys, dictColId == null ? Set.of() : Set.of(phys)));
        Map<String, Object> suggest = new LinkedHashMap<>();
        suggest.put("logical", rep.get("propLogical"));
        suggest.put("phys", phys);
        suggest.put("dictColId", dictColId);
        suggest.put("placeholder", placeholder);
        out.put("suggest", suggest);
        List<Map<String, Object>> maps = maps(rows);
        long mapColCnt = maps.stream().map(m -> m.get("colId")).filter(Objects::nonNull).distinct().count();
        out.put("maps", maps);
        out.put("mappedCnt", maps.stream().filter(m -> m.get("colId") != null).count());
        out.put("mapColCnt", mapColCnt);
        out.put("mapMulti", mapColCnt > 1);
        return out;
    }

    /**
     * 행(테이블)마다 사전 맵핑 — 맵핑이 없는 행도 싣는다({@code colId} 등 null). 같은 COLUMN_NAME 이라도 테이블마다 다른 사전 컬럼일 수 있다.
     * {@code propDiff} 는 맵핑한 사전 물리명이 그 행의 가안 물리명과 다른지(사람이 다른 이름으로 이은 행)다.
     */
    private static List<Map<String, Object>> maps(List<Map<String, Object>> rows) {
        List<Map<String, Object>> out = new ArrayList<>(rows.size());
        for (Map<String, Object> r : rows) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("lgcColId", r.get("lgcColId"));
            m.put("owner", r.get("owner"));
            m.put("tableName", r.get("tableName"));
            m.put("procStat", r.get("procStat"));
            m.put("colId", r.get("colId"));
            m.put("colName", r.get("colName"));
            m.put("colPhys", r.get("colPhys"));
            m.put("mapStat", r.get("mapStat"));
            m.put("propDiff", r.get("colPhys") != null && !Objects.equals(r.get("colPhys"), r.get("propPhys")));
            out.add(m);
        }
        return out;
    }

    /** 설명 종류별 묶음 — 행 수 많은 순, 같으면 다듬은 설명 순. 첫 묶음이 대표다. */
    static List<Map<String, Object>> descGroups(List<Map<String, Object>> rows) {
        Map<String, List<Map<String, Object>>> byDesc = new LinkedHashMap<>();
        for (Map<String, Object> r : rows) {
            byDesc.computeIfAbsent(Objects.requireNonNullElse(descKey(r), ""), k -> new ArrayList<>()).add(r);
        }
        List<Map<String, Object>> descs = new ArrayList<>();
        for (List<Map<String, Object>> group : byDesc.values()) {
            descs.add(descGroup(group));
        }
        descs.sort(Comparator.comparing((Map<String, Object> d) -> -((Integer) d.get("rowCnt")))
                .thenComparing(d -> Objects.requireNonNullElse((String) d.get("cleanCmt"), "")));
        return descs;
    }

    private static Map<String, Object> descGroup(List<Map<String, Object>> group) {
        Map<String, Object> first = group.get(0);
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("cleanCmt", first.get("cleanCmt"));
        d.put("descKey", descKey(first));
        d.put("comments", mode(group.stream().map(r -> (String) r.get("comments")).toList()));
        d.put("cleanEdited", group.stream().anyMatch(r -> Boolean.TRUE.equals(r.get("cleanEdited"))));
        d.put("cleanRules", parseJson((String) first.get("cleanRules")));
        d.put("rowCnt", group.size());
        d.put("lgcColIds", group.stream().map(r -> r.get("lgcColId")).toList());
        d.put("tables", group.stream().map(r -> r.get("owner") + "." + r.get("tableName")).toList());
        d.put("procStat", leastDone(group.stream().map(r -> (String) r.get("procStat")).toList()));
        Map<String, Object> withSplit = group.stream().filter(r -> r.get("splitJson") != null).findFirst().orElse(first);
        d.put("propLogical", withSplit.get("propLogical"));
        d.put("propPhys", withSplit.get("propPhys"));
        d.put("placeholder", withSplit.get("placeholder"));
        d.put("split", parseJson((String) withSplit.get("splitJson")));
        return d;
    }

    /**
     * 상세 설명 묶음의 분해 낱말 중 용어 대상이 있는 낱말 — {@code [{word, candId, candStat}]}(낱말 첫 등장 순). 분해 칩에서 「용어 대상」 표시와
     * 대상 탭 이동에 쓴다.
     */
    private List<Map<String, Object>> candWords(List<Map<String, Object>> descs) {
        Map<String, Map<String, Object>> tokens = new LinkedHashMap<>();
        for (Map<String, Object> d : descs) {
            if (d.get("split") instanceof Map<?, ?> m && m.get("tokens") instanceof List<?> list) {
                for (Object o : list) {
                    if (o instanceof Map<?, ?> t && t.get("surface") != null && !Boolean.TRUE.equals(t.get("numeric"))) {
                        String w = t.get("surface").toString();
                        Map<String, Object> tm = new LinkedHashMap<>();
                        tm.put("surface", w);
                        tokens.putIfAbsent(w.toUpperCase(Locale.ROOT), tm);
                    }
                }
            }
        }
        List<Map<String, Object>> list = new ArrayList<>(tokens.values());
        candCollector.markCands(list);
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> t : list) {
            if (t.get("candId") != null) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("word", t.get("surface"));
                m.put("candId", t.get("candId"));
                m.put("candStat", t.get("candStat"));
                out.add(m);
            }
        }
        return out;
    }

    /** D-006 다음 할 일 한 줄. */
    static String nextAction(String groupStat, List<String> unknown) {
        return switch (groupStat == null ? "" : groupStat) {
            case LgcColRules.NEW -> "설명 다듬기와 용어 대조를 실행하세요.";
            case LgcColRules.TERM_WAIT -> unknown.isEmpty() ? "모르는 낱말을 용어로 등록한 뒤 다시 분해하세요."
                    : "용어 대상 " + String.join("·", unknown) + " 등록 뒤 다시 분해하세요.";
            case LgcColRules.SPLIT -> "컬럼 사전 대응에서 이름을 확정하세요.";
            case LgcColRules.NAMED -> "변환 규칙을 정하세요.";
            case LgcColRules.RULED -> "시험 이관을 실행하세요.";
            case LgcColRules.MIGRATED -> "이관이 끝났습니다.";
            case LgcColRules.HOLD -> "메모를 확인한 뒤 되돌리세요.";
            case LgcColRules.EXCLUDED -> "이관하지 않습니다.";
            default -> "";
        };
    }

    // ── action: upload ────────────────────────────────────────────────

    /**
     * 컬럼 목록 엑셀 행 묶음 적재(설계 §5.1·§13, XV-001~003). 첫 묶음은 회차를 만든다. 마지막 묶음({@code last})이면 이번 회차에 나온 OWNER 중
     * 파일에 없던 행을 「제외(원본에 없음)」로 두고 회차를 끝낸다. 응답 건수는 회차 누계다({@code chunk} 는 이번 묶음).
     */
    public Map<String, Object> upload(LgcColUploadRequest request) {
        guard.requireStdAdmin();
        LgcColUploadRequest req = request == null ? new LgcColUploadRequest() : request;
        checkSize(req);
        String srcSys;
        try {
            srcSys = LgcColRules.srcSysName(req.getSrcSys());
        } catch (IllegalArgumentException e) {
            throw invalid(e.getMessage());
        }
        LgcUploadRows.Batch batch = LgcUploadRows.columns(req.getHeaders(), req.getRows());
        Map<String, String> ownerSys = ownerSystems(batch.rows(), srcSys);
        long loadId = writer.openLoad(req.getLoadId(), "COLUMN", req.getFileName());
        LgcColWriter.UpsertCounts c = writer.upsertColumns(loadId, batch.rows(), ownerSys);
        writer.addLoadCounts(loadId, batch.read(), c.newCnt(), c.chgCnt(), batch.skipped(), batch.duplicated() + c.dupCnt(), 0);
        boolean last = Boolean.TRUE.equals(req.getLast());
        int del = 0;
        if (last) {
            del = writer.excludeMissing(loadId);
            writer.finishLoad(loadId, del);
        }
        log.info("[lgcColMng] upload — loadId={} read={} new={} chg={} skip={} dup={} del={} last={}", loadId, batch.read(),
                c.newCnt(), c.chgCnt(), batch.skipped(), batch.duplicated() + c.dupCnt(), del, last);
        Map<String, Object> chunk = new LinkedHashMap<>();
        chunk.put("read", batch.read());
        chunk.put("newCnt", c.newCnt());
        chunk.put("chgCnt", c.chgCnt());
        chunk.put("skipCnt", batch.skipped());
        chunk.put("dupCnt", batch.duplicated() + c.dupCnt());
        return loadResult(loadId, last, chunk);
    }

    /**
     * 이번 묶음 OWNER 마다 쓸 원천 시스템. 적은 이름이 있으면 그 이름이다 — 그 OWNER 가 이미 다른 시스템으로 올라와 있으면 거절한다(키가
     * OWNER·TABLE·COLUMN 이라 두 시스템의 행이 섞인다). 「ETC」 로 올라온 행은 적은 이름으로 바꾼다. 안 적었으면 이미 올라온 값, 없으면 OWNER 규칙.
     */
    private Map<String, String> ownerSystems(List<LgcUploadRows.Row> rows, String srcSys) {
        Set<String> owners = new java.util.TreeSet<>();
        rows.forEach(r -> owners.add(r.key().owner()));
        Map<String, List<String>> known = writer.srcSysByOwner(owners);
        Map<String, String> out = new HashMap<>();
        for (String owner : owners) {
            List<String> have = known.getOrDefault(owner, List.of()).stream().filter(s -> !"ETC".equals(s)).toList();
            if (srcSys == null) {
                out.put(owner, have.isEmpty() ? LgcColRules.srcSysOf(owner) : have.get(0));
                continue;
            }
            have.stream().filter(s -> !s.equals(srcSys)).findFirst().ifPresent(s -> {
                throw invalid("스키마 「" + owner + "」은(는) 이미 원천 시스템 「" + s + "」(으)로 올라와 있습니다. 이름을 「" + s
                        + "」(으)로 바꾸거나 비워 두고 다시 올리세요.");
            });
            out.put(owner, srcSys);
        }
        if (srcSys != null) {
            writer.renameEtc(owners, srcSys);
        }
        return out;
    }

    // ── action: uploadType ────────────────────────────────────────────

    /**
     * 타입 파일 행 묶음으로 타입 칸을 채운다(설계 §13). 기존 컬럼을 못 찾은 행은 건수만 센다. 사람이 넣은 타입({@code MANUAL})은 덮지 않는다.
     * 회차 {@code chgCnt} = 채운 행, {@code missCnt} = 못 찾은 행.
     */
    public Map<String, Object> uploadType(LgcColUploadRequest request) {
        guard.requireStdAdmin();
        LgcColUploadRequest req = request == null ? new LgcColUploadRequest() : request;
        checkSize(req);
        String src = LgcColWriter.typeSrcOf(req.getTypeSrc(), "DB");
        LgcUploadRows.Batch batch = LgcUploadRows.types(req.getHeaders(), req.getRows());
        long loadId = writer.openLoad(req.getLoadId(), "TYPE", req.getFileName());
        LgcColWriter.TypeCounts c = writer.fillTypes(batch.rows(), src);
        writer.addLoadCounts(loadId, batch.read(), 0, c.filled(), batch.skipped(), batch.duplicated(), c.missing());
        boolean last = Boolean.TRUE.equals(req.getLast());
        if (last) {
            writer.finishLoad(loadId, 0);
        }
        Map<String, Object> chunk = new LinkedHashMap<>();
        chunk.put("read", batch.read());
        chunk.put("filled", c.filled());
        chunk.put("missing", c.missing());
        chunk.put("keptManual", c.keptManual());
        chunk.put("skipCnt", batch.skipped());
        chunk.put("dupCnt", batch.duplicated());
        return loadResult(loadId, last, chunk);
    }

    private static void checkSize(LgcColUploadRequest req) {
        if (req.getRows() != null && req.getRows().size() > MAX_UPLOAD_ROWS) {
            throw invalid("한 번에 " + MAX_UPLOAD_ROWS + "행까지 올릴 수 있습니다: " + req.getRows().size());
        }
    }

    private Map<String, Object> loadResult(long loadId, boolean last, Map<String, Object> chunk) {
        Map<String, Object> out = new LinkedHashMap<>(reader.load(loadId));
        out.put("done", last);
        out.put("chunk", chunk);
        return out;
    }

    // ── action: clean ─────────────────────────────────────────────────

    /**
     * 설명 다듬기 배치(설계 §7.1) — 원문 설명 종류 {@code chunkSize}(기본 500)개를 {@link LegacyDescCleaner} 로 다듬어 그 원문의 행 모두에
     * 쓴다. 사람이 고친 행은 건드리지 않는다. 다듬은 값이 바뀐 행은 분해를 다시 하게 표시한다. LLM 은 쓰지 않는다.
     */
    public Map<String, Object> clean(LgcColBatchRequest request) {
        guard.requireStdAdmin();
        int chunk = chunkSize(request);
        if (request != null && Boolean.TRUE.equals(request.getRestart())) {
            writer.markCleanRestart();
        }
        writer.cleanEmptyComments();
        List<String> comments = writer.pendingComments(chunk);
        List<LgcColWriter.Cleaned> cleaned = new ArrayList<>(comments.size());
        for (String c : comments) {
            LegacyDescCleaner.CleanResult r = LegacyDescCleaner.clean(c);
            String value = r == null || r.cleaned() == null || r.cleaned().isBlank() ? null : r.cleaned().trim();
            List<String> rules = r == null || r.appliedRules() == null ? List.of() : r.appliedRules();
            cleaned.add(new LgcColWriter.Cleaned(c, value, rules.isEmpty() ? null : toJson(rules)));
        }
        int rows = writer.applyCleaned(cleaned);
        int remaining = writer.pendingCommentCount();
        log.info("[lgcColMng] clean — processed={} rows={} remaining={}", comments.size(), rows, remaining);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("processed", comments.size());
        out.put("rows", rows);
        out.put("remaining", remaining);
        out.put("done", remaining == 0);
        return out;
    }

    // ── action: split ─────────────────────────────────────────────────

    /**
     * 용어 대조(분해) 배치(설계 §7.2) — 다듬은 설명 종류 {@code chunkSize}(기본 500)개를 {@link ColumnNameComposer#forward} 로 분해해 그 설명의
     * 행 모두에 쓴다. 설명이 없으면(다듬은 결과가 비어도) 기존 컬럼명을 역분해한 가안이다. 모르는 낱말이 있으면 용어 대기, 없으면 분해 끝.
     * 다듬기가 안 끝난 행은 대상이 아니다({@code notCleaned}). 모르는 낱말은 용어 대상으로 모으고 걸린 컬럼을 잇는다({@code newCands} = 새 대상 수,
     * 설계 §8.1 ①). 반려한 낱말은 분해 입력에서 뺀다. 컬럼 사전은 만들지 않는다. LLM 은 쓰지 않는다.
     */
    public Map<String, Object> split(LgcColBatchRequest request) {
        guard.requireStdAdmin();
        if (request != null && (notEmpty(request.getColumnNames()) || notEmpty(request.getLgcColIds())
                || notEmpty(request.getCandIds()))) {
            return splitChecked(request);
        }
        if (request != null && Boolean.TRUE.equals(request.getDryRun())) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("targetRows", writer.splittableRowCount());
            return out;
        }
        int chunk = chunkSize(request);
        if (request != null && Boolean.TRUE.equals(request.getRestart())) {
            writer.markSplitRestart();
        }
        List<LgcColWriter.SplitUnit> units = writer.pendingSplitUnits(chunk);
        int termWaitRows = 0;
        int splitRows = 0;
        int newCands = 0;
        if (!units.isEmpty()) {
            ColumnNameComposer composer = new ColumnNameComposer(TermDictionaryLoader.load(termRepository));
            List<String> drop = candCollector.rejectedWords();
            Map<String, List<String>> splits = candCollector.splitRules();
            Map<String, ComposeOptions.ExtraWord> extras = candCollector.manualWords();
            List<LgcColWriter.SplitApplied> applied = new ArrayList<>(units.size());
            for (LgcColWriter.SplitUnit u : units) {
                LgcSplitResult r = compose(composer, u.cleanCmt(), u.columnName(), drop, splits, extras);
                applied.add(new LgcColWriter.SplitApplied(u, r, toJson(r.json())));
            }
            int[] counts = writer.applySplit(applied);
            for (int i = 0; i < counts.length; i++) {
                if (applied.get(i).result().placeholder()) {
                    termWaitRows += counts[i];
                } else {
                    splitRows += counts[i];
                }
            }
            newCands = candCollector.relinkCleanCmts(units.stream().map(LgcColWriter.SplitUnit::cleanCmt)
                    .filter(Objects::nonNull).distinct().toList()).newCands();
            // 직접 맞춘 행은 설명 단위 분해를 따르지 않는다 — 사람이 나눈 낱말로 다시 쓴다(2026-12-23)
            List<Long> aligned = writer.alignedRowIds(units.stream().map(LgcColWriter.SplitUnit::cleanCmt).filter(Objects::nonNull)
                    .distinct().toList());
            if (!aligned.isEmpty()) {
                newCands += candCollector.resplit(aligned).newCands();
            }
        }
        int remaining = writer.pendingSplitUnitCount();
        int notCleaned = writer.notCleanedForSplit();
        // 마지막 묶음에서만 빈 대상 정리 — 덩어리 대신 조각으로 모아 옛 덩어리 대상이 남는다(사람이 손댄 대상은 남김)
        int orphans = remaining == 0 ? candCollector.deleteOrphans() : 0;
        log.info("[lgcColMng] split — processed={} termWait={} split={} remaining={} notCleaned={} orphansRemoved={}", units.size(),
                termWaitRows, splitRows, remaining, notCleaned, orphans);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("processed", units.size());
        out.put("termWaitRows", termWaitRows);
        out.put("splitRows", splitRows);
        out.put("newCands", newCands);
        out.put("remaining", remaining);
        out.put("notCleaned", notCleaned);
        out.put("orphansRemoved", orphans);
        out.put("done", remaining == 0);
        return out;
    }

    /**
     * 체크한 행만 용어 대조(2026-12-22) — 「기존 컬럼」 목록에서 체크한 컬럼명(목록 한 행)의 행 전체({@code columnNames}, 다른 묶음 동작과 같이
     * {@link #resolveIds})를 한 번에 다시 분해한다. 미처리·용어 대기·분해 끝이고 다듬기가 끝난(또는 사람이 고친) 행만 바꾼다. 나머지는
     * 건너뛴다 — 상태별 수 {@code skipped}(보류·제외·이름 확정 등), 다듬기 전 {@code notCleaned}. 다시 분해는 용어 대상 연결도 그 행만 다시
     * 잇는다({@link LgcCandCollector#resplit}). 그 뒤 빈 대상 정리(전체 배치의 마지막 묶음과 같은 규칙).
     * {@code candIds} 가 오면(2026-12-23, [근거 다시 계산]) 그 용어 대상의 행을 다시 분해하고 빈 대상은 정리하지 않는다. {@code dryRun} 이면 수만 센다.
     *
     * @return {@code checked = true, checkedRows, processed(다시 분해한 행), termWaitRows, splitRows, newCands, skippedRows, skipped,
     *         notCleaned, orphansRemoved, remaining = 0, done = true}
     */
    private Map<String, Object> splitChecked(LgcColBatchRequest req) {
        boolean byCand = notEmpty(req.getCandIds());
        java.util.LinkedHashSet<Long> picked = new java.util.LinkedHashSet<>();
        if (notEmpty(req.getColumnNames()) || notEmpty(req.getLgcColIds())) {
            picked.addAll(resolveIds(req.getLgcColIds(), req.getColumnNames()));
        }
        if (byCand) {
            picked.addAll(candCollector.evidenceRows(req.getCandIds().stream().filter(Objects::nonNull).distinct().toList()));
        }
        List<Long> ids = List.copyOf(picked);
        List<LgcColWriter.SplitCheck> checks = writer.splitChecks(ids);
        List<Long> targets = new ArrayList<>();
        Map<String, Integer> skipped = new LinkedHashMap<>();
        int notCleaned = 0;
        for (LgcColWriter.SplitCheck c : checks) {
            if (!LgcColRules.SPLITTABLE.contains(c.procStat())) {
                skipped.merge(c.procStat(), 1, Integer::sum);
            } else if (!c.cleaned()) {
                notCleaned++;
            } else {
                targets.add(c.lgcColId());
            }
        }
        int skippedRows = skipped.values().stream().mapToInt(Integer::intValue).sum() + notCleaned;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("checked", true);
        out.put("checkedRows", checks.size());
        if (Boolean.TRUE.equals(req.getDryRun())) {
            out.put("targetRows", targets.size());
            out.put("skippedRows", skippedRows);
            out.put("skipped", skipped);
            out.put("notCleaned", notCleaned);
            return out;
        }
        LgcCandCollector.Resplit r = candCollector.resplit(targets);
        // [근거 다시 계산]은 보고 있는 용어 대상을 지우지 않는다 — 걸린 행이 없어지면 화면이 알리고 사람이 지운다
        int orphans = byCand ? 0 : candCollector.deleteOrphans();
        log.info("[lgcColMng] split(checked) — rows={} target={} termWait={} split={} newCands={} skipped={} notCleaned={} orphansRemoved={}",
                checks.size(), targets.size(), r.termWaitRows(), r.splitRows(), r.newCands(), skipped, notCleaned, orphans);
        out.put("processed", r.rows());
        out.put("termWaitRows", r.termWaitRows());
        out.put("splitRows", r.splitRows());
        out.put("newCands", r.newCands());
        out.put("skippedRows", skippedRows);
        out.put("skipped", skipped);
        out.put("notCleaned", notCleaned);
        out.put("orphansRemoved", orphans);
        out.put("remaining", 0);
        out.put("done", true);
        return out;
    }

    private static boolean notEmpty(List<?> list) {
        return list != null && list.stream().anyMatch(Objects::nonNull);
    }

    /** 설명이 있으면 정방향, 없거나 분해 토큰이 없으면 기존 컬럼명 역분해. */
    static LgcSplitResult compose(ColumnNameComposer composer, String cleanCmt, String columnName) {
        return compose(composer, cleanCmt, columnName, List.of());
    }

    /**
     * {@link #compose(ColumnNameComposer, String, String)} 에 반려한 낱말 빼기를 더한 것 — 반려 낱말(용어 아님)은 분해 입력에서 뺀다
     * ({@link LgcCandRules#dropWords}, 설계 §8.1 ⑦). 다 빠지면 역분해다.
     */
    static LgcSplitResult compose(ColumnNameComposer composer, String cleanCmt, String columnName, List<String> drop) {
        return compose(composer, cleanCmt, columnName, drop, java.util.Map.of());
    }

    /**
     * 나눔 규칙을 더한 분해 — 먼저 나눈 덩어리를 조각으로 바꾸고({@link LgcCandRules#applySplits}), 그다음 반려 낱말을 뺀다. 둘 다 분해 입력에만
     * 쓰고 다듬은 설명은 그대로 둔다.
     */
    static LgcSplitResult compose(ColumnNameComposer composer, String cleanCmt, String columnName, List<String> drop,
                                  java.util.Map<String, List<String>> splits) {
        return compose(composer, cleanCmt, columnName, drop, splits, java.util.Map.of());
    }

    /**
     * 추가 낱말을 더한 분해(2026-12-21, 낱말 바꾸기) — 사람이 넣은 열린 용어 대상({@link LgcCandCollector#manualWords})을 사전처럼 최장 일치에
     * 넣는다. 그 낱말 토큰은 {@code CANDIDATE}·약어 {@code ***} 라 행은 용어 대기로 남는다. 자동으로 모은 대상은 넣지 않는다.
     */
    static LgcSplitResult compose(ColumnNameComposer composer, String cleanCmt, String columnName, List<String> drop,
                                  java.util.Map<String, List<String>> splits, java.util.Map<String, ComposeOptions.ExtraWord> extras) {
        String input = LgcCandRules.dropWords(LgcCandRules.applySplits(cleanCmt, splits), drop);
        if (input != null && !input.isBlank()) {
            NameComposition c = composer.forward(input, ComposeOptions.migration(extras == null ? java.util.Map.of() : extras));
            if (!c.tokens().isEmpty()) {
                return LgcSplitResult.of(c);
            }
        }
        return LgcSplitResult.of(composer.reverse(columnName == null ? "" : columnName, ComposeOptions.migration(java.util.Map.of())));
    }

    /**
     * 행 하나의 분해 — 직접 맞춤({@link LgcAlign}, 2026-12-23)이 있으면 사람이 나눈 낱말 그대로, 없으면 {@link #compose} 다. 사람이 나눈 낱말은 더
     * 쪼개지 않는다: 사전 용어면 그 용어, 아니면 통째로 모르는 낱말(용어 대상)이다. 나눔 규칙은 쓰지 않고 반려한 낱말은 뺀다.
     */
    static LgcSplitResult composeRow(ColumnNameComposer composer, LgcColWriter.EditTarget t, List<String> drop,
                                     java.util.Map<String, List<String>> splits, java.util.Map<String, ComposeOptions.ExtraWord> extras) {
        List<LgcAlign.Part> align = LgcAlign.valid(LgcAlign.parse(t.manualAlign()), t.cleanCmt(), t.columnName());
        if (align != null) {
            java.util.Map<String, ComposeOptions.ExtraWord> words = new LinkedHashMap<>(extras);
            for (LgcAlign.Part p : align) {
                if (!LgcCandRules.digitsOnly(p.surface())) {
                    words.putIfAbsent(p.surface(), new ComposeOptions.ExtraWord(null, null));
                }
            }
            ComposeOptions options = ComposeOptions.migration(words);
            List<NameComposition> parts = align.stream().filter(p -> drop.stream().noneMatch(d -> LgcAlign.key(d).equals(LgcAlign.key(p.surface()))))
                    .map(p -> composer.forward(p.surface(), options)).filter(c -> !c.tokens().isEmpty()).toList();
            if (!parts.isEmpty()) {
                return LgcSplitResult.join(t.cleanCmt(), parts);
            }
        }
        return compose(composer, t.cleanCmt(), t.columnName(), drop, splits, extras);
    }

    // ── action: editClean ─────────────────────────────────────────────

    /**
     * 다듬은 설명을 사람이 고친다(D-002). 고친 행은 「사람 수정」이라 다시 다듬어도 유지된다. {@code revert} 면 사람 수정을 풀고 자동 다듬기
     * 값으로 되돌린다. 어느 쪽이든 고른 행을 바로 다시 분해하고 결과 행을 돌려준다. 보류·제외·이름 확정 이후 행은 상태를 그대로 두고
     * 가안 이름만 바꾼다 — 사전 맵핑은 풀리지 않는다(바꾸려면 {@code mapCancel}·{@code mapSave}).
     */
    public Map<String, Object> editClean(LgcColEditCleanRequest request) {
        guard.requireStdAdmin();
        LgcColEditCleanRequest req = request == null ? new LgcColEditCleanRequest() : request;
        List<Long> ids = resolveIds(req.getIds(), req.getColumnNames());
        int updated;
        if (Boolean.TRUE.equals(req.getRevert())) {
            updated = writer.revertEditedClean(ids);
            List<LgcColWriter.Cleaned> cleaned = new ArrayList<>();
            for (String c : writer.commentsOf(ids)) {
                LegacyDescCleaner.CleanResult r = LegacyDescCleaner.clean(c);
                String value = r == null || r.cleaned() == null || r.cleaned().isBlank() ? null : r.cleaned().trim();
                List<String> rules = r == null || r.appliedRules() == null ? List.of() : r.appliedRules();
                cleaned.add(new LgcColWriter.Cleaned(c, value, rules.isEmpty() ? null : toJson(rules)));
            }
            writer.applyCleaned(cleaned);
            writer.cleanEmptyComments();
        } else {
            String v = req.getCleanCmt() == null || req.getCleanCmt().isBlank() ? null : req.getCleanCmt().trim();
            updated = writer.setEditedClean(ids, v);
        }
        ColumnNameComposer composer = new ColumnNameComposer(TermDictionaryLoader.load(termRepository));
        List<String> drop = candCollector.rejectedWords();
        Map<String, List<String>> splits = candCollector.splitRules();
        Map<String, ComposeOptions.ExtraWord> extras = candCollector.manualWords();
        Map<String, LgcSplitResult> cache = new HashMap<>();
        int termWaitRows = 0;
        int splitRows = 0;
        for (LgcColWriter.EditTarget t : writer.editTargets(ids)) {
            LgcSplitResult r = cache.computeIfAbsent(t.splitKey(), k -> composeRow(composer, t, drop, splits, extras));
            writer.applySplitToRow(t.lgcColId(), r, toJson(r.json()));
            if (r.placeholder()) {
                termWaitRows++;
            } else {
                splitRows++;
            }
        }
        int newCands = candCollector.relink(ids).newCands();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("updated", updated);
        out.put("newCands", newCands);
        out.put("termWaitRows", termWaitRows);
        out.put("splitRows", splitRows);
        out.put("rows", afterEdit(writer.editTargets(ids), cache));
        return out;
    }

    private static List<Map<String, Object>> afterEdit(List<LgcColWriter.EditTarget> targets, Map<String, LgcSplitResult> cache) {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (LgcColWriter.EditTarget t : targets) {
            LgcSplitResult r = cache.get(t.splitKey());
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("lgcColId", t.lgcColId());
            m.put("cleanCmt", t.cleanCmt());
            m.put("procStat", t.procStat());
            m.put("propLogical", r == null ? null : r.logical());
            m.put("propPhys", r == null ? null : r.phys());
            m.put("placeholder", r != null && r.placeholder());
            m.put("split", r == null ? null : r.json());
            rows.add(m);
        }
        return rows;
    }

    // ── action: hold·exclude·release ──────────────────────────────────

    /** 보류 — 사유는 메모에. */
    public Map<String, Object> hold(LgcColStateRequest request) {
        guard.requireStdAdmin();
        LgcColStateRequest req = request == null ? new LgcColStateRequest() : request;
        return changed(writer.hold(resolveIds(req.getIds(), req.getColumnNames()), trim(req.getReason())));
    }

    /** 제외 — 사유가 비면 「담당자 제외」. */
    public Map<String, Object> exclude(LgcColStateRequest request) {
        guard.requireStdAdmin();
        LgcColStateRequest req = request == null ? new LgcColStateRequest() : request;
        String reason = trim(req.getReason());
        return changed(writer.exclude(resolveIds(req.getIds(), req.getColumnNames()), reason == null ? "담당자 제외" : reason));
    }

    /** 되돌리기 — 보류·제외 행을 맵핑이 있으면 이름 확정으로, 없으면 분해 결과 상태(분해 전이면 미처리)로. 보류·제외해도 맵핑은 남는다. */
    public Map<String, Object> release(LgcColStateRequest request) {
        guard.requireStdAdmin();
        LgcColStateRequest req = request == null ? new LgcColStateRequest() : request;
        return changed(writer.release(resolveIds(req.getIds(), req.getColumnNames())));
    }

    private static Map<String, Object> changed(int n) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("changed", n);
        return out;
    }

    // ── action: dictSearch ────────────────────────────────────────────

    /**
     * 맵핑할 사전 컬럼 찾기 — {@code TB_MDM_COLUMN} 논리명·물리명 부분 일치(대소문자 무시), 기본 50건(최대 200). 읽기라 담당자도 본다.
     * 타입·길이·소수는 컬럼 값, 도메인을 고른 컬럼은 도메인 값이다.
     */
    public Map<String, Object> dictSearch(LgcColDictSearchRequest request) {
        LgcColDictSearchRequest req = request == null ? new LgcColDictSearchRequest() : request;
        int limit = req.getLimit() == null || req.getLimit() <= 0 ? DEFAULT_DICT_LIMIT : Math.min(req.getLimit(), MAX_DICT_LIMIT);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rows", reader.dictSearch(trim(req.getKeyword()), limit));
        return out;
    }

    // ── action: tokenSim ──────────────────────────────────────────────

    /**
     * 분해 낱말마다 용어 의미 유사도(KURE) — {@link LgcTokenSimilarity}. {@code cleanCmt} 가 오면 그 설명 묶음({@code view.descs} 의
     * {@code cleanCmt}, 없으면 원문과 맞춘다), 비면 대표 설명의 분해 결과를 쓴다. 읽기라 담당자도 본다. 인코더가 꺼져 있어도 막지 않는다.
     */
    public Map<String, Object> tokenSim(LgcColTokenSimRequest request) {
        String columnName = requireColumnName(request == null ? null : request.getColumnName());
        List<Map<String, Object>> rows = reader.rowsOf(columnName, true);
        if (rows.isEmpty()) {
            throw invalid("기존 컬럼을 찾을 수 없습니다: " + columnName);
        }
        List<Map<String, Object>> descs = descGroups(rows);
        String want = trim(request.getCleanCmt());
        Map<String, Object> group = descs.get(0);
        if (want != null) {
            group = descs.stream().filter(d -> want.equals(trim((String) d.get("cleanCmt"))) || want.equals(trim((String) d.get("descKey"))))
                    .findFirst().orElseThrow(() -> invalid("이 컬럼에 그 설명이 없습니다: " + want));
        }
        Object tokens = group.get("split") instanceof Map<?, ?> m ? m.get("tokens") : null;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("columnName", columnName);
        out.put("cleanCmt", group.get("cleanCmt"));
        out.putAll(tokenSimilarity.score(tokens instanceof List<?> l ? l : List.of()));
        if (out.get("tokens") instanceof List<?> scored) {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> marked = (List<Map<String, Object>>) scored;
            // 숫자 낱말 표시는 분해 결과에서 옮긴다 — 용어 대상 표시는 숫자를 보지 않는다
            if (tokens instanceof List<?> src) {
                for (int i = 0; i < marked.size() && i < src.size(); i++) {
                    if (src.get(i) instanceof Map<?, ?> t) {
                        marked.get(i).putIfAbsent("numeric", Boolean.TRUE.equals(t.get("numeric")));
                    }
                }
            }
            candCollector.markCands(marked);
        }
        return out;
    }

    // ── action: targetAdd·targetRemove·targetSearch ───────────────────

    /** 컬럼 등록 대상에 넣는다 — 제외·보류 행은 건너뛴다(이미 대상인 행도). 넣은 행 수. */
    public Map<String, Object> targetAdd(LgcColTargetRequest request) {
        guard.requireStdAdmin();
        LgcColTargetRequest req = request == null ? new LgcColTargetRequest() : request;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("added", writer.targetAdd(resolveIds(req.getLgcColIds(), req.getColumnNames())));
        return out;
    }

    /** 컬럼 등록 대상에서 뺀다. 맵핑은 그대로 둔다. 뺀 행 수. */
    public Map<String, Object> targetRemove(LgcColTargetRequest request) {
        guard.requireStdAdmin();
        LgcColTargetRequest req = request == null ? new LgcColTargetRequest() : request;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("removed", writer.targetRemove(resolveIds(req.getLgcColIds(), req.getColumnNames())));
        return out;
    }

    /**
     * 탭 ③ 등록 대상 목록 — 등록 대상 행을 (COLUMN_NAME, 설명) 으로 묶는다(설명 = 다듬은 설명, 없으면 원문 — {@code view.descs} 와 같은 단위).
     * 묶음마다 행 ID·가안 이름·사람 지정 이름({@code regLogical}·{@code regPhys}·{@code regCnt}, mdm V27)·모르는 낱말·같은 물리명의 사전 컬럼
     * (사람 지정 물리명, 없으면 가안으로 찾음)·맵핑한 사전 컬럼·맵핑 상태를 싣는다. 맵핑 상태별 수({@code counts})를 같이 준다.
     */
    public Map<String, Object> targetSearch(LgcColTargetSearchRequest request) {
        LgcColTargetSearchRequest req = request == null ? new LgcColTargetSearchRequest() : request;
        String mapStat = LgcColReader.code(req.getMapStat());
        if (mapStat != null && !LgcColReader.TARGET_MAP_STATS.contains(mapStat)) {
            throw invalid("맵핑 상태 조건은 ALL·UNMAPPED·DRAFT·CONFIRMED·MIXED 중 하나입니다: " + mapStat);
        }
        int pageSize = req.getPageSize() == null || req.getPageSize() <= 0 ? DEFAULT_PAGE_SIZE
                : Math.min(req.getPageSize(), MAX_PAGE_SIZE);
        int page = req.getPage() == null || req.getPage() < 1 ? 1 : req.getPage();
        LgcColReader.Filter filter = LgcColReader.targetFilter(trim(req.getKeyword()));
        List<Map<String, Object>> rows = reader.targetPage(filter, mapStat, (page - 1) * pageSize, pageSize);

        Map<String, List<LgcColReader.TargetRow>> byKey = new HashMap<>();
        if (!rows.isEmpty()) {
            for (LgcColReader.TargetRow t : reader.targetRows(rows.stream().map(r -> (String) r.get("columnName")).toList())) {
                byKey.computeIfAbsent(t.key(), k -> new ArrayList<>()).add(t);
            }
        }
        // 사전 비교는 쓸 이름(사람 지정 물리명, 없으면 가안)으로 한다.
        Map<String, Long> dictByPhys = reader.dictColIdsByPhys(rows.stream()
                .map(LgcColMngService::targetPhys).filter(p -> p != null && !p.contains(NamingRules.PLACEHOLDER)).toList());
        Map<Long, Map<String, Object>> mapCols = reader.dictColumns(rows.stream().map(r -> (Long) r.get("mapColId"))
                .filter(Objects::nonNull).toList());
        Map<Long, Map<String, Object>> dictCols = reader.dictColumns(dictByPhys.values().stream().distinct().toList());
        for (Map<String, Object> r : rows) {
            List<LgcColReader.TargetRow> members = byKey.getOrDefault((String) r.get("key"), List.of());
            r.put("lgcColIds", members.stream().map(LgcColReader.TargetRow::lgcColId).toList());
            String splitJson = members.stream().map(LgcColReader.TargetRow::splitJson).filter(Objects::nonNull).findFirst().orElse(null);
            Object split = parseJson(splitJson);
            r.put("unknownWords", unknownWords(split));
            r.put("tokens", tokenMarks(split));
            String phys = targetPhys(r);
            Long dictColId = phys == null ? null : dictByPhys.get(phys);
            r.put("dictColId", dictColId);
            Map<String, Object> dc = dictColId == null ? null : dictCols.get(dictColId);
            r.put("dictColName", dc == null ? null : dc.get("columnName"));
            r.put("dictStat", dictStat(phys, dictColId == null ? Set.of() : Set.of(phys)));
            Map<String, Object> mc = r.get("mapColId") == null ? null : mapCols.get((Long) r.get("mapColId"));
            r.put("mapColName", mc == null ? null : mc.get("columnName"));
            r.put("mapColPhys", mc == null ? null : mc.get("physName"));
        }
        Map<String, Integer> counts = reader.targetCounts(filter);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rows", rows);
        out.put("totalCount", mapStat == null ? counts.get("ALL") : counts.getOrDefault(mapStat, 0));
        out.put("page", page);
        out.put("pageSize", pageSize);
        out.put("counts", counts);
        return out;
    }

    /**
     * 상세의 사람 지정 이름 — 등록 대상에 이름과 함께 담은 행의 가장 많은 이름({@code logical}·{@code phys})과 그 이름의 행 수({@code rowCnt}).
     * 담은 행이 없으면 null.
     */
    static Map<String, Object> regName(List<Map<String, Object>> rows) {
        Map<List<String>, Integer> cnt = new LinkedHashMap<>();
        for (Map<String, Object> r : rows) {
            if (r.get("regPhys") != null) {
                cnt.merge(Arrays.asList((String) r.get("regLogical"), (String) r.get("regPhys")), 1, Integer::sum);
            }
        }
        return cnt.entrySet().stream().max(Map.Entry.comparingByValue()).map(e -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("logical", e.getKey().get(0));
            m.put("phys", e.getKey().get(1));
            m.put("rowCnt", e.getValue());
            return m;
        }).orElse(null);
    }

    /** 등록 대상 묶음의 쓸 물리명 — 사람 지정 물리명(REG_PHYS), 없으면 가안(PROP_PHYS). */
    static String targetPhys(Map<String, Object> row) {
        Object reg = row.get("regPhys");
        return reg != null ? (String) reg : (String) row.get("propPhys");
    }

    /** 목록 대표 설명의 분해 — 대표 다듬은 설명과 같은 행의 분해, 없으면(설명이 갈려 대표가 비는 등) 그 COLUMN_NAME 의 첫 분해. */
    static String repSplitJson(List<LgcColReader.RepSplit> splits, String repClean) {
        if (splits == null || splits.isEmpty()) {
            return null;
        }
        return splits.stream().filter(sp -> Objects.equals(sp.cleanCmt(), repClean)).findFirst().orElse(splits.get(0)).splitJson();
    }

    /**
     * 분해 낱말 표시 — {@code [{surface, status}]}. 설명 안에서 사전에 없는 낱말을 칠하는 데 쓴다(2026-12-21 사용자
     * 「컬럼 사전에서 각 용어를 찾지 못하는 것은 표시」). {@code status}: 등록 용어 표기 {@code TERM} · 별칭 {@code ALIAS} ·
     * 동의어 {@code SYNONYM} · 용어 대상(등록 전) {@code CANDIDATE} · 사전에 없음 {@code UNKNOWN}(모르는 낱말·약어 없음·뜻 여럿에서 못 고름) ·
     * 숫자만 {@code NUMBER}(용어가 필요 없음).
     */
    static List<Map<String, Object>> tokenMarks(Object split) {
        Object tokens = split instanceof Map<?, ?> m ? m.get("tokens") : null;
        List<Map<String, Object>> out = new ArrayList<>();
        if (tokens instanceof List<?> list) {
            for (Object o : list) {
                if (o instanceof Map<?, ?> t) {
                    Map<String, Object> mark = new LinkedHashMap<>();
                    mark.put("surface", t.get("surface"));
                    mark.put("status", markStatus(t));
                    out.add(mark);
                }
            }
        }
        return out;
    }

    private static String markStatus(Map<?, ?> t) {
        if (Boolean.TRUE.equals(t.get("numeric"))) {
            return "NUMBER";
        }
        String status = t.get("status") == null ? "" : t.get("status").toString();
        if (TokenStatus.CANDIDATE.name().equals(status)) {
            return "CANDIDATE";
        }
        boolean found = TokenStatus.MATCHED.name().equals(status) || TokenStatus.SYNONYM.name().equals(status)
                || (TokenStatus.AMBIGUOUS.name().equals(status) && t.get("termId") != null);
        if (!found) {
            return "UNKNOWN";
        }
        Object via = t.get("via");
        if ("ALIAS".equals(via)) {
            return "ALIAS";
        }
        if ("SYNONYM".equals(via)) {
            return "SYNONYM";
        }
        return "TERM";
    }

    /** 분해 결과에서 용어가 없는 낱말(모르는 낱말·약어 없음) 표기 — 숫자만인 낱말은 뺀다. */
    static List<String> unknownWords(Object split) {
        Object tokens = split instanceof Map<?, ?> m ? m.get("tokens") : null;
        List<String> out = new ArrayList<>();
        if (tokens instanceof List<?> list) {
            for (Object o : list) {
                if (o instanceof Map<?, ?> t && !Boolean.TRUE.equals(t.get("numeric")) && placeholderStatus(t.get("status"))) {
                    String surface = (String) t.get("surface");
                    if (surface != null && !out.contains(surface)) {
                        out.add(surface);
                    }
                }
            }
        }
        return out;
    }

    private static boolean placeholderStatus(Object status) {
        try {
            return status != null && ColumnNameComposer.isPlaceholder(TokenStatus.valueOf(status.toString()));
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    // ── action: mapSaveBatch ──────────────────────────────────────────

    /**
     * 맵핑 여러 건(탭 ③ [모두 등록]) — 항목마다 {@link #mapNow} 를 새 트랜잭션(REQUIRES_NEW)에서 돌린다. 새 이름이면 사전 컬럼을 만들고
     * 같은 물리명·다른 논리명은 {@code force} 없으면 MDM019 로 막는다(탭 ① 과 달리 담지 않고 바로 만든다). 한 항목이 실패해도 앞뒤 항목은 저장된 채로 남고, 실패
     * 항목은 {@code message} 에 까닭을 싣는다. 항목 = {@code {lgcColIds, target, force}}(맵핑은 행 단위라 {@code lgcColIds} 가 필요하다).
     */
    public Map<String, Object> mapSaveBatch(LgcColMapBatchRequest request) {
        guard.requireStdAdmin();
        List<Map<String, Object>> items = request == null || request.getItems() == null ? List.of() : request.getItems();
        if (items.isEmpty()) {
            throw invalid("저장할 맵핑을 고르세요");
        }
        List<Map<String, Object>> results = new ArrayList<>(items.size());
        int ok = 0;
        for (int i = 0; i < items.size(); i++) {
            Map<String, Object> r = new LinkedHashMap<>();
            r.put("index", i);
            try {
                LgcColMapSaveRequest one = batchItem(items.get(i));
                Map<String, Object> saved = itemTx.execute(st -> mapNow(one));
                r.put("ok", true);
                r.put("colId", saved.get("colId"));
                r.put("created", saved.get("created"));
                r.put("mapped", saved.get("mapped"));
                r.put("message", null);
                r.put("code", null);
                ok++;
            } catch (RuntimeException e) {
                r.put("ok", false);
                r.put("colId", null);
                r.put("created", false);
                r.put("mapped", 0);
                r.put("message", e.getMessage());
                r.put("code", errorCode(e));
            }
            results.add(r);
        }
        log.info("[lgcColMng] mapSaveBatch — items={} ok={} fail={}", items.size(), ok, items.size() - ok);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("results", results);
        out.put("okCount", ok);
        out.put("failCount", items.size() - ok);
        return out;
    }

    /** 실패 항목의 오류 코드 — OASIS 응답 {@code meta.code} 와 같은 값(MDM 오류면 {@code MDMnnn}, 예: 같은 물리명·다른 논리명 MDM019). 없으면 null. */
    static String errorCode(RuntimeException e) {
        if (e instanceof ResponseCodeAware coded) {
            return coded.responseCode();
        }
        if (e instanceof BusinessException b && b.getErrorCode() != null) {
            return b.getErrorCode().name();
        }
        return null;
    }

    @SuppressWarnings("unchecked")
    private static LgcColMapSaveRequest batchItem(Map<String, Object> item) {
        if (item == null) {
            throw invalid("빈 항목입니다");
        }
        LgcColMapSaveRequest one = new LgcColMapSaveRequest();
        List<Long> ids = new ArrayList<>();
        if (item.get("lgcColIds") instanceof List<?> list) {
            for (Object o : list) {
                Long id = toLong(o);
                if (id != null) {
                    ids.add(id);
                }
            }
        }
        if (ids.isEmpty()) {
            throw invalid("항목에 기존 컬럼 ID(lgcColIds)가 없습니다");
        }
        one.setLgcColIds(ids);
        one.setTarget(item.get("target") instanceof Map<?, ?> t ? (Map<String, Object>) t : null);
        Object force = item.get("force");
        one.setForce(Boolean.TRUE.equals(force) || "true".equalsIgnoreCase(String.valueOf(force)));
        return one;
    }

    // ── action: mapSave·mapCancel ─────────────────────────────────────

    /**
     * 탭 ① [맵핑 등록](기능설계서 B-201·§8.3, 설계 §10). 맵핑은 행(테이블) 단위다 — 같은 COLUMN_NAME 이라도 {@code lgcColIds} 로 고른 행만
     * 바뀐다. {@code lgcColIds} 가 비면 {@code columnName} 의 행 중 제외·보류가 아닌 행 전부.
     *
     * <ul>
     *   <li>{@code target.colId} — 있는 사전 컬럼에 바로 잇는다({@link #mapNow}). 사람 지정 이름은 비운다. 등록 대상 표시는 그대로 둔다
     *       (탭 ③ 은 맵핑 상태를 보인다).</li>
     *   <li>{@code target.logical}·{@code phys} — 같은 물리명·같은 논리명 사전 컬럼이 있거나 {@code force} 면 그 컬럼에 바로 잇는다.
     *       아니면 사전 컬럼을 만들지 않는다: 이름을 사람 지정 이름(REG_LOGICAL·REG_PHYS)으로 남기고 등록 대상에 담는다(2026-12-21 사용자
     *       「맵핑 등록하면 컬럼 등록 대상이 되어야」). 담은 행의 초안 맵핑은 지우고 이름 확정을 되돌린다. 컬럼은 탭 ③ [모두 등록]
     *       ({@link #mapSaveBatch})이 만든다. 같은 물리명·다른 논리명 컬럼이 있으면 담고 {@code warnings} 에 MDM019 를 싣는다.</li>
     * </ul>
     *
     * <p>확정된 맵핑·규칙 확정·이관 끝 행이 하나라도 있으면 아무것도 쓰지 않고 막는다. 제외 행도 막는다.
     * 응답: {@code colId}(담으면 null)·{@code created}(늘 false)·{@code mapped}·{@code staged}(담은 행 수)·{@code regLogical}·{@code regPhys}·
     * {@code warnings[{code, message, dictColId, dictName}]}.
     */
    public Map<String, Object> mapSave(LgcColMapSaveRequest request) {
        guard.requireStdAdmin();
        LgcColMapSaveRequest req = request == null ? new LgcColMapSaveRequest() : request;
        Map<String, Object> target = req.getTarget();
        if (target == null || target.isEmpty() || toLong(target.get("colId")) != null) {
            return mapNow(req);
        }
        List<LgcColWriter.MapRow> rows = mapTargetRows(req, true);
        List<Long> ids = rows.stream().map(LgcColWriter.MapRow::lgcColId).toList();
        long excluded = rows.stream().filter(r -> LgcColRules.EXCLUDED.equals(r.procStat())).count();
        if (excluded > 0) {
            throw invalid("제외한 기존 컬럼 " + excluded + "행은 맵핑할 수 없습니다. 먼저 되돌리세요.");
        }
        refuseLocked(rows, "바꿀");
        String logical = NamingRules.normalizeLogicalName(str(target.get("logical")));
        String phys = Objects.requireNonNullElse(str(target.get("phys")), "").toUpperCase(Locale.ROOT);
        if (logical.isEmpty() || phys.isEmpty()) {
            throw invalid("새 컬럼의 논리명·물리명을 모두 주세요");
        }
        if (logical.length() > REG_LOGICAL_MAX || phys.length() > REG_PHYS_MAX) {
            throw invalid("새 논리명은 " + REG_LOGICAL_MAX + "자, 물리명은 " + REG_PHYS_MAX + "자까지입니다");
        }
        if (logical.contains(NamingRules.PLACEHOLDER) || phys.contains(NamingRules.PLACEHOLDER)) {
            throw invalid(NamingRules.PLACEHOLDER + " 자리는 미등록 낱말입니다. 낱말을 등록하거나 이름을 고친 뒤 담으세요.");
        }
        Long found = reader.dictColIdByPhys(phys);
        Map<String, Object> dictCol = found == null ? null : reader.dictColumns(List.of(found)).get(found);
        List<Map<String, Object>> warnings = new ArrayList<>();
        if (dictCol != null) {
            String dictName = (String) dictCol.get("columnName");
            if (logical.equals(NamingRules.normalizeLogicalName(dictName)) || Boolean.TRUE.equals(req.getForce())) {
                return mapNow(req);
            }
            Map<String, Object> w = new LinkedHashMap<>();
            w.put("code", MdmErrorCode.COLUMN_DUPLICATED.code());
            w.put("message", "물리명 " + phys + " 은(는) 사전에 「" + dictName + "」(으)로 있습니다. 「등록 대상」 탭에서 등록할 때 다시 막습니다."
                    + " 그 컬럼에 이으려면 강제 연결을 고르세요.");
            w.put("dictColId", found);
            w.put("dictName", dictName);
            warnings.add(w);
        }
        // 보류 행은 담지 않는다(targetAdd 와 같다) — 맵핑도 그대로 둔다.
        List<Long> stageIds = rows.stream().filter(r -> !LgcColRules.HOLD.equals(r.procStat())).map(LgcColWriter.MapRow::lgcColId).toList();
        if (stageIds.isEmpty()) {
            throw invalid("보류한 기존 컬럼은 등록 대상에 담을 수 없습니다. 먼저 되돌리세요.");
        }
        int unmapped = writer.deleteDraftMapRules(stageIds);
        if (unmapped > 0) {
            writer.unmarkNamed(stageIds);
        }
        int staged = writer.saveRegName(stageIds, logical, phys);
        log.info("[lgcColMng] mapSave(담기) — rows={} staged={} unmapped={} warn={}", ids.size(), staged, unmapped, warnings.size());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("colId", null);
        out.put("created", false);
        out.put("mapped", 0);
        out.put("staged", staged);
        out.put("regLogical", logical);
        out.put("regPhys", phys);
        out.put("warnings", warnings);
        return out;
    }

    /** 사람 지정 이름 길이 — TB_MDM_LGC_COL.REG_LOGICAL·REG_PHYS(mdm V27). 물리명은 사전 컬럼 물리명 길이와 같다. */
    static final int REG_LOGICAL_MAX = 200;
    static final int REG_PHYS_MAX = 50;

    /**
     * 사전 컬럼에 바로 잇는다 — 탭 ① 의 있는 컬럼 고르기와 탭 ③ [모두 등록]({@link #mapSaveBatch}).
     *
     * <ul>
     *   <li>{@code target.colId} — 그 사전 컬럼에 잇는다. 분해 결과·행 상태(용어 대기 포함)·이름이 닮았는지는 보지 않는다(강제 맵핑).</li>
     *   <li>{@code target.logical}·{@code phys} — 같은 물리명의 사전 컬럼이 있으면 그 컬럼에 잇는다. 논리명이 다르면 {@code force} 일 때만
     *       잇고, 아니면 MDM019 로 막는다. 없으면 {@link ColumnMngService#save} 로 새로 만든다 — 모든 낱말이 등록 용어여야 한다(XV-201).
     *       도메인·타입은 비운다.</li>
     * </ul>
     *
     * <p>이미 맵핑한 행은 바꾼다(초안만). 맵핑한 행은 이름 확정이 되고 사람 지정 이름을 비운다(보류 행은 보류 그대로).
     */
    Map<String, Object> mapNow(LgcColMapSaveRequest request) {
        guard.requireStdAdmin();
        LgcColMapSaveRequest req = request == null ? new LgcColMapSaveRequest() : request;
        List<LgcColWriter.MapRow> rows = mapTargetRows(req, true);
        List<Long> ids = rows.stream().map(LgcColWriter.MapRow::lgcColId).toList();
        long excluded = rows.stream().filter(r -> LgcColRules.EXCLUDED.equals(r.procStat())).count();
        if (excluded > 0) {
            throw invalid("제외한 기존 컬럼 " + excluded + "행은 맵핑할 수 없습니다. 먼저 되돌리세요.");
        }
        refuseLocked(rows, "바꿀");

        Map<String, Object> target = req.getTarget();
        if (target == null || target.isEmpty()) {
            throw invalid("맵핑할 사전 컬럼을 고르거나 새 논리명·물리명을 주세요");
        }
        Long colId = toLong(target.get("colId"));
        boolean created = false;
        if (colId != null) {
            if (!reader.dictColumns(List.of(colId)).containsKey(colId)) {
                throw invalid("사전 컬럼을 찾을 수 없습니다: " + colId);
            }
        } else {
            String logical = NamingRules.normalizeLogicalName(str(target.get("logical")));
            String phys = Objects.requireNonNullElse(str(target.get("phys")), "").toUpperCase(Locale.ROOT);
            if (logical.isEmpty() || phys.isEmpty()) {
                throw invalid("새 컬럼의 논리명·물리명을 모두 주세요");
            }
            Long found = reader.dictColIdByPhys(phys);
            Map<String, Object> dictCol = found == null ? null : reader.dictColumns(List.of(found)).get(found);
            colId = dictCol == null ? null : found;
            if (colId != null) {
                String dictName = (String) dictCol.get("columnName");
                if (!logical.equals(NamingRules.normalizeLogicalName(dictName)) && !Boolean.TRUE.equals(req.getForce())) {
                    throw MdmErrors.of(MdmErrorCode.COLUMN_DUPLICATED, "물리명 " + phys + " 은(는) 사전에 「" + dictName
                            + "」(으)로 있습니다. 그 컬럼에 그대로 이으려면 강제 연결을 고르세요.", List.of());
                }
            } else {
                requireTermsRegistered(logical, phys);
                ColumnMngSaveRequest save = new ColumnMngSaveRequest();
                save.setColumnName(logical);
                save.setPhysName(phys);
                colId = toLong(columnMngService.save(save, List.of(), List.of()).get("columnId"));
                created = true;
            }
        }
        writer.upsertMapRules(ids, colId);
        int named = writer.markNamed(ids);
        writer.clearRegName(ids);
        log.info("[lgcColMng] mapSave — colId={} created={} rows={} named={} force={}", colId, created, ids.size(), named,
                Boolean.TRUE.equals(req.getForce()));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("colId", colId);
        out.put("created", created);
        out.put("mapped", ids.size());
        return out;
    }

    /**
     * 맵핑 해제 — 고른 행의 초안 맵핑 규칙을 지우고 이름 확정 행을 분해 결과 상태(용어 대기·분해 끝, 분해 전이면 미처리)로 되돌린다.
     * {@code lgcColIds} 가 비면 {@code columnName} 의 맵핑이 있는 행 전부. 확정된 맵핑·규칙 확정·이관 끝 행이 있으면 막는다. 앞서 만든 사전
     * 컬럼은 지우지 않는다(다른 곳에서 쓸 수 있다). 보류·제외 행은 상태를 그대로 둔다.
     */
    public Map<String, Object> mapCancel(LgcColMapSaveRequest request) {
        guard.requireStdAdmin();
        LgcColMapSaveRequest req = request == null ? new LgcColMapSaveRequest() : request;
        List<LgcColWriter.MapRow> rows = mapTargetRows(req, false);
        List<Long> ids = rows.stream().map(LgcColWriter.MapRow::lgcColId).toList();
        int canceled = 0;
        if (!ids.isEmpty()) {
            refuseLocked(rows, "해제할");
            canceled = writer.deleteDraftMapRules(ids);
            writer.unmarkNamed(ids);
        }
        log.info("[lgcColMng] mapCancel — rows={} canceled={}", ids.size(), canceled);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("canceled", canceled);
        return out;
    }

    /** 맵핑 대상 행 — 고른 ID(모두 있어야 함) 또는 COLUMN_NAME 의 행(맵핑은 제외·보류 뺀 행, 해제는 맵핑 있는 행). */
    private List<LgcColWriter.MapRow> mapTargetRows(LgcColMapSaveRequest req, boolean save) {
        List<Long> ids = req.getLgcColIds() == null ? List.of()
                : req.getLgcColIds().stream().filter(Objects::nonNull).distinct().toList();
        if (!ids.isEmpty()) {
            List<LgcColWriter.MapRow> rows = writer.mapRows(ids);
            Set<Long> found = rows.stream().map(LgcColWriter.MapRow::lgcColId).collect(Collectors.toSet());
            List<Long> missing = ids.stream().filter(id -> !found.contains(id)).toList();
            if (!missing.isEmpty()) {
                throw invalid("기존 컬럼을 찾을 수 없습니다: " + missing);
            }
            return rows;
        }
        if (req.getColumnName() == null || req.getColumnName().isBlank()) {
            throw invalid("대상 기존 컬럼을 고르세요");
        }
        String columnName = requireColumnName(req.getColumnName());
        List<Long> found = save ? writer.mapCandidateIds(columnName) : writer.mappedIds(columnName);
        if (found.isEmpty()) {
            if (save) {
                throw invalid("맵핑할 기존 컬럼이 없습니다(제외·보류 행은 대상이 아닙니다): " + columnName);
            }
            return List.of();
        }
        return writer.mapRows(found);
    }

    /** 확정된 맵핑이 있거나 규칙 확정·이관 끝인 행이 있으면 막는다. */
    private static void refuseLocked(List<LgcColWriter.MapRow> rows, String verb) {
        long locked = rows.stream().filter(r -> r.confirmed() || MAP_LOCKED.contains(r.procStat())).count();
        if (locked > 0) {
            throw invalid("확정된 맵핑이 있는 기존 컬럼 " + locked + "행은 " + verb + " 수 없습니다.");
        }
    }

    /**
     * XV-201 — 새 사전 컬럼은 모든 낱말이 등록 용어여야 한다. {@link ColumnMngService#save} 와 같은 분해({@code forward}, 기본 옵션)로 본다.
     * 사전을 어긋나게 두지 않으려고 막고, 사전에 있는 컬럼을 고르는 길을 알린다.
     */
    private void requireTermsRegistered(String logical, String phys) {
        NameComposition c = new ColumnNameComposer(TermDictionaryLoader.load(termRepository)).forward(logical);
        List<String> unresolved = c.tokens().stream().filter(t -> ColumnNameComposer.isPlaceholder(t.status()))
                .map(NameToken::surface).distinct().toList();
        if (unresolved.isEmpty() && !logical.contains("*") && !phys.contains("*")) {
            return;
        }
        String words = unresolved.isEmpty() ? NamingRules.PLACEHOLDER : String.join("·", unresolved);
        throw MdmErrors.of(MdmErrorCode.NAME_PLACEHOLDER_REMAINS, "용어 대상 「" + words + "」이(가) 아직 등록되지 않았습니다."
                + " 용어를 먼저 등록하거나 사전에 있는 컬럼을 골라 이으세요.", List.of());
    }

    private static Long toLong(Object v) {
        if (v == null) {
            return null;
        }
        if (v instanceof Number n) {
            return n.longValue();
        }
        String s = v.toString().trim();
        if (s.isEmpty()) {
            return null;
        }
        try {
            return Long.valueOf(s);
        } catch (NumberFormatException e) {
            throw invalid("사전 컬럼 ID 가 숫자가 아닙니다: " + s);
        }
    }

    private static String str(Object v) {
        return v == null ? null : trim(v.toString());
    }

    // ── 공통 ─────────────────────────────────────────────────────────

    private List<Long> resolveIds(List<Long> ids, List<String> columnNames) {
        Set<Long> out = new LinkedHashSet<>();
        if (ids != null) {
            ids.stream().filter(Objects::nonNull).forEach(out::add);
        }
        if (columnNames != null) {
            List<String> names = columnNames.stream().filter(s -> s != null && !s.isBlank())
                    .map(s -> s.trim().toUpperCase(Locale.ROOT)).distinct().toList();
            if (!names.isEmpty()) {
                out.addAll(writer.idsOfColumnNames(names));
            }
        }
        if (out.isEmpty()) {
            throw invalid("대상 기존 컬럼을 고르세요");
        }
        return List.copyOf(out);
    }

    private static String requireColumnName(String columnName) {
        if (columnName == null || columnName.isBlank()) {
            throw invalid("COLUMN_NAME 을 주세요");
        }
        return columnName.trim().toUpperCase(Locale.ROOT);
    }

    private static int chunkSize(LgcColBatchRequest request) {
        Integer v = request == null ? null : request.getChunkSize();
        return v == null || v <= 0 ? DEFAULT_CHUNK : Math.min(v, MAX_CHUNK);
    }

    /** 설명 비교 키 — 다듬은 설명, 없으면 원문. */
    static String descKey(Map<String, Object> row) {
        Object clean = row.get("cleanCmt");
        return clean != null ? (String) clean : (String) row.get("comments");
    }

    /** 대표 값과 다른지 — 값이 비면(NULL·빈칸) 다르지 않다고 본다(표시 없음). */
    static boolean diffFrom(String value, String rep) {
        return value != null && !value.isBlank() && !Objects.equals(value.trim(), rep == null ? null : rep.trim());
    }

    /** 가장 많이 나온 값(null·빈칸 제외, 앞뒤 빈칸은 지워서 센다). 같으면 글자 순 앞. 모두 비면 null. */
    static String mode(List<String> values) {
        Map<String, Long> counts = values.stream().filter(v -> v != null && !v.isBlank()).map(String::trim)
                .collect(Collectors.groupingBy(Function.identity(), Collectors.counting()));
        return counts.entrySet().stream()
                .min(Comparator.comparing((Map.Entry<String, Long> e) -> -e.getValue()).thenComparing(Map.Entry::getKey))
                .map(Map.Entry::getKey).orElse(null);
    }

    /** 가장 덜 된 상태(설계 §4 — 묶음 상태). */
    static String leastDone(List<String> states) {
        return states.stream().filter(Objects::nonNull).min(Comparator.comparingInt(LgcColRules::rank)).orElse(null);
    }

    private static String trim(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static String toJson(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("JSON 변환 실패", e);
        }
    }

    private static Object parseJson(String json) {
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
