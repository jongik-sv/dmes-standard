package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import static com.dongkuk.dmes.mdm.common.support.MdmErrors.invalid;

import com.dongkuk.dmes.mdm.common.naming.NamingRules;
import com.dongkuk.dmes.mdm.common.security.MdmStdAdminGuard;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColBatchRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColEditCleanRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColSearchRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColStateRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColTablesRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColUploadRequest;
import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColViewRequest;
import com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer;
import com.dongkuk.dmes.mdm.dma.naming.ComposeOptions;
import com.dongkuk.dmes.mdm.dma.naming.NameComposition;
import com.dongkuk.dmes.mdm.dma.naming.legacy.LegacyDescCleaner;
import com.dongkuk.dmes.mdm.dma.support.TermDictionaryLoader;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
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

/**
 * 기존 컬럼 관리({@code lgcColMng}) 「① 기존 컬럼」 탭 OASIS 진입 서비스(기능설계서 §3·§6.2, 설계 §5~§7, P1).
 *
 * <p>BPMN {@code services/dma/lgcColMng.bpmn} 의 {@code actionGateway} 분기와 1:1 이다. 읽기({@code search}·{@code tables}·
 * {@code view})는 서버 역할 검사가 없다(담당자도 본다, columnMng 와 같다). 쓰기는 모두 표준 관리자만이다({@link MdmStdAdminGuard}).
 *
 * <p><b>{@code @Transactional} 을 붙이지 않는다.</b> 붙이면 CGLIB 프록시가 파라미터 이름을 지워 OASIS 이름 바인딩이 깨진다.
 * 트랜잭션은 OASIS 가 동작 단위로 건다 — 묶음 하나(적재 2,000행·배치 500종)가 한 트랜잭션이다. 이 동작들은 LLM 을 부르지 않는다.
 *
 * <p>컬럼 사전({@code TB_MDM_COLUMN})에는 쓰지 않는다(설계 §2). 용어 대상({@code TB_MDM_TERM_CAND})도 만들지 않는다 — P2 몫이다.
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

    private final LgcColReader reader;
    private final LgcColWriter writer;
    private final MdmTermRepository termRepository;
    private final MdmStdAdminGuard guard;

    public LgcColMngService(LgcColReader reader, LgcColWriter writer, MdmTermRepository termRepository, MdmStdAdminGuard guard) {
        this.reader = reader;
        this.writer = writer;
        this.termRepository = termRepository;
        this.guard = guard;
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
        Map<String, Integer> stateCounts = reader.groupStateCounts(filter);
        int total = procStat == null ? stateCounts.get("ALL") : stateCounts.getOrDefault(procStat, 0);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rows", rows);
        out.put("totalCount", total);
        out.put("page", page);
        out.put("pageSize", pageSize);
        out.put("stateCounts", stateCounts);
        out.put("rowStateCounts", reader.rowStateCounts(filter));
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
            boolean dd = !Objects.equals(descKey(r), repDesc);
            boolean td = !Objects.equals(r.get("typeText"), repType);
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
        out.put("tableCnt", rows.size());
        out.put("descCnt", descs.stream().filter(d -> d.get("cleanCmt") != null || d.get("comments") != null).count());
        out.put("groupStat", groupStat);
        out.put("mixed", mixed);
        out.put("typeText", mode(rows.stream().map(r -> (String) r.get("typeText")).toList()));
        out.put("rep", rep);
        out.put("descs", descs);
        out.put("refs", reader.refsOf(words));
        out.put("nextAction", nextAction(groupStat, unknown));
        String phys = (String) rep.get("propPhys");
        out.put("dictStat", dictStat(phys, phys == null ? Set.of() : reader.existingPhysNames(List.of(phys))));
        return out;
    }

    private static Map<String, Object> descGroup(List<Map<String, Object>> group) {
        Map<String, Object> first = group.get(0);
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("cleanCmt", first.get("cleanCmt"));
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
        LgcUploadRows.Batch batch = LgcUploadRows.columns(req.getHeaders(), req.getRows());
        long loadId = writer.openLoad(req.getLoadId(), "COLUMN", req.getFileName());
        LgcColWriter.UpsertCounts c = writer.upsertColumns(loadId, batch.rows());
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
     * 다듬기가 안 끝난 행은 대상이 아니다({@code notCleaned}). 컬럼 사전·용어 대상은 만들지 않는다(P1). LLM 은 쓰지 않는다.
     */
    public Map<String, Object> split(LgcColBatchRequest request) {
        guard.requireStdAdmin();
        int chunk = chunkSize(request);
        if (request != null && Boolean.TRUE.equals(request.getRestart())) {
            writer.markSplitRestart();
        }
        List<LgcColWriter.SplitUnit> units = writer.pendingSplitUnits(chunk);
        int termWaitRows = 0;
        int splitRows = 0;
        if (!units.isEmpty()) {
            ColumnNameComposer composer = new ColumnNameComposer(TermDictionaryLoader.load(termRepository));
            List<LgcColWriter.SplitApplied> applied = new ArrayList<>(units.size());
            for (LgcColWriter.SplitUnit u : units) {
                LgcSplitResult r = compose(composer, u.cleanCmt(), u.columnName());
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
        }
        int remaining = writer.pendingSplitUnitCount();
        int notCleaned = writer.notCleanedForSplit();
        log.info("[lgcColMng] split — processed={} termWait={} split={} remaining={} notCleaned={}", units.size(), termWaitRows,
                splitRows, remaining, notCleaned);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("processed", units.size());
        out.put("termWaitRows", termWaitRows);
        out.put("splitRows", splitRows);
        out.put("newCands", 0);
        out.put("remaining", remaining);
        out.put("notCleaned", notCleaned);
        out.put("done", remaining == 0);
        return out;
    }

    /** 설명이 있으면 정방향, 없거나 분해 토큰이 없으면 기존 컬럼명 역분해. */
    static LgcSplitResult compose(ColumnNameComposer composer, String cleanCmt, String columnName) {
        if (cleanCmt != null && !cleanCmt.isBlank()) {
            NameComposition c = composer.forward(cleanCmt, ComposeOptions.migration(java.util.Map.of()));
            if (!c.tokens().isEmpty()) {
                return LgcSplitResult.of(c);
            }
        }
        return LgcSplitResult.of(composer.reverse(columnName == null ? "" : columnName));
    }

    // ── action: editClean ─────────────────────────────────────────────

    /**
     * 다듬은 설명을 사람이 고친다(D-002). 고친 행은 「사람 수정」이라 다시 다듬어도 유지된다. {@code revert} 면 사람 수정을 풀고 자동 다듬기
     * 값으로 되돌린다. 어느 쪽이든 고른 행을 바로 다시 분해하고 결과 행을 돌려준다. 보류·제외 행은 상태를 그대로 둔다.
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
        Map<String, LgcSplitResult> cache = new HashMap<>();
        int termWaitRows = 0;
        int splitRows = 0;
        for (LgcColWriter.EditTarget t : writer.editTargets(ids)) {
            String key = t.cleanCmt() != null ? "D:" + t.cleanCmt() : "N:" + t.columnName();
            LgcSplitResult r = cache.computeIfAbsent(key, k -> compose(composer, t.cleanCmt(), t.columnName()));
            writer.applySplitToRow(t.lgcColId(), r, toJson(r.json()));
            if (r.placeholder()) {
                termWaitRows++;
            } else {
                splitRows++;
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("updated", updated);
        out.put("termWaitRows", termWaitRows);
        out.put("splitRows", splitRows);
        out.put("rows", afterEdit(writer.editTargets(ids), cache));
        return out;
    }

    private static List<Map<String, Object>> afterEdit(List<LgcColWriter.EditTarget> targets, Map<String, LgcSplitResult> cache) {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (LgcColWriter.EditTarget t : targets) {
            LgcSplitResult r = cache.get(t.cleanCmt() != null ? "D:" + t.cleanCmt() : "N:" + t.columnName());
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

    /** 되돌리기 — 보류·제외 행을 분해 결과 상태(분해 전이면 미처리)로. */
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

    /** 가장 많이 나온 값(null 제외). 같으면 글자 순 앞. 모두 null 이면 null. */
    static String mode(List<String> values) {
        Map<String, Long> counts = values.stream().filter(Objects::nonNull)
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
