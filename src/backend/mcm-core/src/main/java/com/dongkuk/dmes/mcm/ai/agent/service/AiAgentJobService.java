package com.dongkuk.dmes.mcm.ai.agent.service;

import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.ai.agent.dto.AiAgentJobRequest;
import com.dongkuk.dmes.mcm.ai.agent.report.AgentReport;
import com.dongkuk.dmes.mcm.ai.agent.report.AgentReports;
import com.dongkuk.dmes.mcm.ai.agent.run.AgentAccess;
import com.dongkuk.dmes.mcm.ai.agent.store.AgentRunStore;
import com.dongkuk.dmes.mcm.ai.agent.store.AiAgentJobStore;
import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.job.def.CronSpec;
import com.dongkuk.dmes.mcm.job.server.JobDispatchService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * AI 예약 OASIS 서비스 {@code aiAgentJob}(설계 2026-12-23-ai-scheduled-tasks §5·§8). {@code @Transactional} 없음(OASIS 가 서비스마다 트랜잭션을 연다).
 * <ul>
 *   <li>등록자는 늘 인증된 사용자다. 요청으로 다른 사용자를 등록자로 만들 수 없고, 관리자도 남의 예약을 고치거나 다시 켜지 못한다(중지·지금 실행만).</li>
 *   <li>등록·재개·미리 보기는 실행할 때와 같은 권한 판정({@link AgentAccess#denyRun})을 통과해야 한다.</li>
 *   <li>결과는 받은 사용자만, 그리고 지금 레포트 권한이 있을 때만 열린다.</li>
 * </ul>
 */
public class AiAgentJobService {

    static final int MAX_RECEIVERS = 20;
    static final int DEFAULT_MAX_JOBS = 5;
    private static final int NEXT_RUNS = 3;
    private static final int RESULT_DEFAULT = 100;
    private static final int RESULT_MAX = 300;
    private static final Set<String> USER_VARIABLES = Set.of("userId", "deptCd");
    private static final DateTimeFormatter ISO = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss");
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Logger log = LoggerFactory.getLogger(AiAgentJobService.class);

    private final AiAgentJobStore store;
    private final AgentRunStore runs;
    private final AgentAccess access;
    private final AgentReports reports;
    private final JobDispatchService dispatch;
    private final SecurityIdentity identity;
    private final boolean enabled;

    public AiAgentJobService(AiAgentJobStore store, AgentRunStore runs, AgentAccess access, AgentReports reports, JobDispatchService dispatch,
                             SecurityIdentity identity, boolean enabled) {
        this.store = store;
        this.runs = runs;
        this.access = access;
        this.reports = reports;
        this.dispatch = dispatch;
        this.identity = identity;
        this.enabled = enabled;
    }

    // ── 받은 결과 ────────────────────────────────────────────────────

    public Map<String, Object> resultList(AiAgentJobRequest req) {
        String me = identity.requireUserId();
        int limit = req.getLimit() == null ? RESULT_DEFAULT : Math.max(1, Math.min(RESULT_MAX, req.getLimit()));
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Map<String, Object> r : store.results(me, "Y".equals(req.getUnreadYn()), limit)) {
            Map<String, Object> m = resultHead(r);
            m.put("readYn", r.get("READ_AT") == null ? "N" : "Y");
            rows.add(m);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rows", rows);
        out.put("unreadCnt", store.unreadCount(me));
        return out;
    }

    /** 결과 한 건을 열고 읽음으로 표시한다. 받지 않은 결과와 없는 결과는 같은 문구다. */
    public Map<String, Object> result(AiAgentJobRequest req) {
        String me = identity.requireUserId();
        Map<String, Object> r = store.result(text(req.getRunId()), me).orElseThrow(() -> invalid("결과를 찾을 수 없습니다"));
        String queryId = (String) r.get("QUERY_ID");
        if (queryId != null && !access.canRead(me, queryId)) {
            throw new BusinessException(ErrorCode.ACCESS_DENIED, "이 결과의 맞춤 레포트를 조회할 권한이 없습니다");
        }
        store.markRead(req.getRunId(), me);
        Map<String, Object> m = resultHead(r);
        m.put("hasReport", queryId != null);
        if (queryId != null) {
            m.put("rowCnt", r.get("ROW_CNT"));
            m.put("modelNm", r.get("MODEL_NM"));
            m.put("columns", json(r.get("COLS_JSON")));
            m.put("rows", json(r.get("ROWS_JSON")));
            m.put("facts", json(r.get("FACTS_JSON")));
            m.put("report", json(r.get("REPORT_JSON")));
        }
        return m;
    }

    private static Map<String, Object> resultHead(Map<String, Object> r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("runId", r.get("RUN_ID"));
        m.put("title", r.get("TITLE") == null ? r.get("JOB_NM") : r.get("TITLE"));
        m.put("jobNm", r.get("JOB_NM"));
        m.put("baseDd", r.get("BASE_DD"));
        m.put("status", r.get("STATUS"));
        m.put("msg", r.get("MSG"));
        m.put("schedAt", iso(r.get("SCHED_AT")));
        m.put("endedAt", iso(r.get("ENDED_AT")));
        m.put("ownerNm", r.get("OWNER_NM") == null ? r.get("OWNER_USR_ID") : r.get("OWNER_NM"));
        return m;
    }

    // ── 예약 조회 ────────────────────────────────────────────────────

    public Map<String, Object> search(AiAgentJobRequest req) {
        return jobList(new AiAgentJobStore.Filter(identity.requireUserId(), blankToNull(req.getKeyword()), yn(req.getUseYn())));
    }

    /** 모든 등록자의 예약. 동작 권한(searchAll)이 있는 사용자만 호출할 수 있다. */
    public Map<String, Object> searchAll(AiAgentJobRequest req) {
        return jobList(new AiAgentJobStore.Filter(null, blankToNull(req.getKeyword()), yn(req.getUseYn())));
    }

    private Map<String, Object> jobList(AiAgentJobStore.Filter filter) {
        List<Map<String, Object>> rows = new ArrayList<>();
        for (Map<String, Object> r : store.list(filter)) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("jobId", r.get("JOB_ID"));
            m.put("jobNm", r.get("JOB_NM"));
            m.put("rptNm", reportName((String) r.get("RPT_ID")));
            m.put("scheduleDesc", describe(r));
            m.put("useYn", r.get("USE_YN"));
            m.put("nextRunAt", "Y".equals(r.get("USE_YN")) ? iso(r.get("NEXT_RUN_AT")) : null);
            m.put("lastStatus", r.get("LAST_STATUS"));
            m.put("lastMsg", r.get("LAST_MSG"));
            m.put("lastSchedAt", iso(r.get("LAST_SCHED_AT")));
            m.put("recvCnt", r.get("RECV_CNT"));
            m.put("ownerUsrId", r.get("OWNER_USR_ID"));
            m.put("ownerNm", r.get("OWNER_NM") == null ? r.get("OWNER_USR_ID") : r.get("OWNER_NM"));
            m.put("ownerDeptCd", r.get("OWNER_DEPT_CD"));
            m.put("ver", r.get("VER"));
            rows.add(m);
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("rows", rows);
        out.put("enabled", enabled);
        out.put("stopYn", runs.stopped() ? "Y" : "N");
        out.put("maxJobs", runs.cfgInt(AgentRunStore.CFG_MAX_JOB, DEFAULT_MAX_JOBS));
        return out;
    }

    public Map<String, Object> get(AiAgentJobRequest req) {
        return Map.of("job", jobView(requireOwned(req.getJobId(), identity.requireUserId())));
    }

    private Map<String, Object> jobView(Map<String, Object> r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("jobId", r.get("JOB_ID"));
        m.put("jobNm", r.get("JOB_NM"));
        m.put("rptId", r.get("RPT_ID"));
        m.put("rptNm", reportName((String) r.get("RPT_ID")));
        m.put("reqTxt", r.get("REQ_TXT"));
        m.put("useYn", r.get("USE_YN"));
        m.put("nextRunAt", iso(r.get("NEXT_RUN_AT")));
        m.put("ver", r.get("VER"));
        m.put("scheduleDesc", describe(r));
        ScheduleSpec spec = specOf(r);
        if (spec != null) {
            m.put("repeatTp", spec.repeatTp());
            m.put("days", spec.days().stream().map(String::valueOf).collect(Collectors.joining(",")));
            m.put("dayOfMonth", spec.dayOfMonth());
            m.put("runDate", spec.runDate() == null ? null : spec.runDate().toString());
            m.put("time", spec.timeText());
        }
        m.put("receivers", store.receivers((String) r.get("JOB_ID")));
        return m;
    }

    /** 예약할 수 있는 보고서 양식과, 양식마다 결과를 받을 수 있는 사용자. 예약할 수 없는 양식은 이유를 준다. */
    public Map<String, Object> reports(AiAgentJobRequest req) {
        String me = identity.requireUserId();
        List<Map<String, Object>> out = new ArrayList<>();
        for (AgentReport report : reports.all()) {
            Optional<String> deny = access.denyRun(me, report.queryId());
            boolean personal = deny.isEmpty() && access.usesVariables(report.queryId(), USER_VARIABLES);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("rptId", report.id());
            m.put("rptNm", report.name());
            m.put("rptDesc", report.description());
            m.put("denyReason", deny.orElse(null));
            m.put("ownerOnly", personal);
            m.put("users", deny.isPresent() || personal ? List.of() : candidates(report.queryId(), me));
            out.add(m);
        }
        return Map.of("reports", out);
    }

    private List<Map<String, Object>> candidates(String queryId, String me) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> u : store.assignedUsers(queryId)) {
            if (me.equals(u.get("USER_ID"))) continue;
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("userId", u.get("USER_ID"));
            m.put("userNm", u.get("USER_NM"));
            m.put("deptCd", u.get("DEPT_CD"));
            out.add(m);
        }
        return out;
    }

    // ── 등록·변경 ────────────────────────────────────────────────────

    private record Plan(String jobNm, AgentReport report, ScheduleSpec schedule, List<Map<String, Object>> receivers) {
        List<String> receiverIds() {
            return receivers.stream().map(r -> (String) r.get("userId")).toList();
        }
    }

    /** 저장하지 않고 검사만 한다 — AI 도우미의 확인 카드와 화면의 다음 실행 시각이 쓴다. */
    public Map<String, Object> preview(AiAgentJobRequest req) {
        String me = identity.requireUserId();
        Plan plan = plan(req, me);
        LocalDateTime now = store.dbNow();
        LocalDateTime first = firstRun(plan.schedule(), now);
        String jobId = blankToNull(req.getJobId());
        if (jobId == null || expired(requireOwned(jobId, me), now)) requireRoom(me);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("jobNm", plan.jobNm());
        out.put("rptId", plan.report().id());
        out.put("rptNm", plan.report().name());
        out.put("scheduleDesc", plan.schedule().describe());
        out.put("nextRuns", (plan.schedule().once() ? List.of(first) : plan.schedule().cron().nextN(now, NEXT_RUNS)).stream().map(ISO::format).toList());
        out.put("receivers", plan.receivers());
        out.put("enabled", enabled);
        return out;
    }

    public Map<String, Object> save(AiAgentJobRequest req) {
        String me = identity.requireUserId();
        Plan plan = plan(req, me);
        CronSpec cron = plan.schedule().cron();
        LocalDateTime now = store.dbNow();
        LocalDateTime first = firstRun(plan.schedule(), now);
        String jobId = blankToNull(req.getJobId());
        if (jobId == null) {
            requireRoom(me);
            jobId = "AI_" + UUID.randomUUID().toString().replace("-", "").substring(0, 20);
            store.insert(jobId, plan.jobNm(), cron.expression(), first, me, plan.report().id(), requestText(req.getReqTxt()));
        } else {
            Map<String, Object> before = requireOwned(jobId, me);
            if (req.getVer() == null) throw new BusinessException(ErrorCode.REQUIRED_VALUE, "버전(ver)이 없습니다. 다시 조회하세요");
            boolean revive = expired(before, now);
            if (revive) requireRoom(me);
            boolean changed = revive || !cron.expression().equals(before.get("CRON_EXPR"));
            if (store.update(jobId, plan.jobNm(), cron.expression(), changed ? first : null, plan.report().id(), me, req.getVer()) == 0) {
                throw new BusinessException(ErrorCode.BUSINESS_ERROR, "다른 곳에서 먼저 변경했습니다. 다시 조회하세요");
            }
            if (revive) store.setUse(jobId, "Y", first, me);   // 끝난 「한 번」 예약의 일정을 바꾸는 것은 다시 실행하려는 뜻이다
        }
        store.replaceReceivers(jobId, plan.receiverIds(), me);
        return Map.of("job", jobView(requireOwned(jobId, me)));
    }

    private Plan plan(AiAgentJobRequest req, String me) {
        AgentReport report = reports.find(blankToNull(req.getRptId())).orElseThrow(() -> invalid("보고서 양식을 선택해 주세요"));
        access.denyRun(me, report.queryId()).ifPresent(reason -> {
            throw new BusinessException(ErrorCode.ACCESS_DENIED, reason);
        });
        String name = blankToNull(req.getJobNm());
        if (name == null) name = report.name();
        if (name.length() > 100) throw invalid("예약 이름은 100자까지입니다");
        ScheduleSpec schedule;
        try {
            schedule = ScheduleSpec.of(req.getRepeatTp(), req.getDays(), req.getDayOfMonth(), req.getTime(), req.getRunDate());
        } catch (IllegalArgumentException e) {
            throw invalid(e.getMessage());
        }
        return new Plan(name, report, schedule, receivers(req.getReceiversJson(), report, me));
    }

    /** 받는 사용자 — 레포트가 할당된 사용자만. 등록자는 늘 받으므로 목록에서 뺀다. */
    private List<Map<String, Object>> receivers(String raw, AgentReport report, String me) {
        Set<String> ids = new LinkedHashSet<>();
        if (blankToNull(raw) != null) {
            JsonNode node;
            try {
                node = JSON.readTree(raw);
            } catch (JsonProcessingException e) {
                throw invalid("받는 사용자 목록의 형식이 잘못되었습니다");
            }
            if (node == null || !node.isArray()) throw invalid("받는 사용자 목록의 형식이 잘못되었습니다");
            for (JsonNode n : node) if (n.isTextual() && !n.asText().isBlank()) ids.add(n.asText().strip());
        }
        ids.remove(me);
        if (ids.isEmpty()) return List.of();
        if (ids.size() > MAX_RECEIVERS) throw invalid("받는 사용자는 " + MAX_RECEIVERS + "명까지 지정할 수 있습니다");
        if (access.usesVariables(report.queryId(), USER_VARIABLES)) throw invalid("등록자 기준으로 조회하는 레포트라 다른 사용자에게 보낼 수 없습니다");
        Map<String, Map<String, Object>> allowed = new LinkedHashMap<>();
        for (Map<String, Object> u : candidates(report.queryId(), me)) allowed.put((String) u.get("userId"), u);
        List<Map<String, Object>> out = new ArrayList<>();
        for (String id : ids) {
            Map<String, Object> u = allowed.get(id);
            if (u == null) throw invalid("맞춤 레포트가 할당되지 않은 사용자는 결과를 받을 수 없습니다: " + id);
            out.add(u);
        }
        return out;
    }

    private void requireRoom(String me) {
        int max = runs.cfgInt(AgentRunStore.CFG_MAX_JOB, DEFAULT_MAX_JOBS);
        if (store.countOwnedLocked(me) >= max) throw invalid("AI 예약은 한 사람이 " + max + "개까지 등록할 수 있습니다");
    }

    // ── 중지·재개·삭제·지금 실행 ─────────────────────────────────────

    public Map<String, Object> setUse(AiAgentJobRequest req) {
        String me = identity.requireUserId();
        String useYn = yn(req.getUseYn());
        if (useYn == null) throw invalid("사용 여부는 Y 또는 N 이어야 합니다");
        if ("N".equals(useYn)) {
            Map<String, Object> job = requireOwnedOrManaged(req.getJobId(), me);
            store.setUse((String) job.get("JOB_ID"), "N", null, me);
        } else {
            Map<String, Object> job = requireOwned(req.getJobId(), me);
            AgentReport report = reports.find((String) job.get("RPT_ID")).orElseThrow(() -> invalid("보고서 양식을 찾을 수 없습니다"));
            access.denyRun(me, report.queryId()).ifPresent(reason -> {
                throw new BusinessException(ErrorCode.ACCESS_DENIED, reason);
            });
            LocalDateTime now = store.dbNow();
            if (expired(job, now)) throw invalid("실행 일시가 지난 「한 번」 예약입니다. [변경]에서 날짜와 시각을 바꾸면 다시 실행됩니다");
            store.setUse((String) job.get("JOB_ID"), "Y", CronSpec.parse((String) job.get("CRON_EXPR")).next(now), me);
        }
        return Map.of("jobId", req.getJobId(), "useYn", useYn);
    }

    public Map<String, Object> delete(AiAgentJobRequest req) {
        String jobId = (String) requireOwned(req.getJobId(), identity.requireUserId()).get("JOB_ID");
        store.lock(jobId);
        if (runs.busy(jobId)) throw invalid("대기 또는 실행 중인 예약은 삭제할 수 없습니다. 끝난 뒤 다시 시도하세요");
        store.delete(jobId);
        return Map.of("deleted", 1);
    }

    /** 지금 실행 — 누가 누르든 등록자의 권한으로 실행하고, 등록자가 지정한 사용자에게만 전달한다. */
    public Map<String, Object> runNow(AiAgentJobRequest req) {
        String me = identity.requireUserId();
        Map<String, Object> job = requireOwnedOrManaged(req.getJobId(), me);
        JobDispatchService.ManualClaim claim = dispatch.claimManual((String) job.get("JOB_ID"), me, Map.of());
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("accepted", claim.queuedRunId() != null);
        out.put("message", claim.queuedRunId() != null ? "접수했습니다. 끝나면 받은 결과에 표시됩니다" : claim.rejectReason());
        out.put("runId", claim.queuedRunId());
        return out;
    }

    /** 전체 정지·해제. 개별 예약의 사용 여부는 바꾸지 않으므로 해제하면 그대로 다시 실행된다. 동작 권한(stopAll)이 있는 사용자만 호출할 수 있다. */
    public Map<String, Object> stopAll(AiAgentJobRequest req) {
        String me = identity.requireUserId();
        String stopYn = yn(req.getStopYn());
        if (stopYn == null) throw invalid("정지 여부는 Y 또는 N 이어야 합니다");
        store.setCfg(AgentRunStore.CFG_STOP, stopYn, me);
        log.warn("[aiAgent] 전체 정지={} 사용자={}", stopYn, me);
        return Map.of("stopYn", stopYn);
    }

    // ── 도우미 ───────────────────────────────────────────────────────

    /** 남의 예약과 없는 예약은 같은 문구다. */
    private Map<String, Object> requireOwned(String jobId, String me) {
        return store.find(text(jobId)).filter(j -> me.equals(j.get("OWNER_USR_ID"))).orElseThrow(() -> invalid("예약을 찾을 수 없습니다"));
    }

    private Map<String, Object> requireOwnedOrManaged(String jobId, String me) {
        return store.find(text(jobId)).filter(j -> me.equals(j.get("OWNER_USR_ID")) || access.isManager(me)).orElseThrow(() -> invalid("예약을 찾을 수 없습니다"));
    }

    private String reportName(String rptId) {
        return reports.find(rptId).map(AgentReport::name).orElse(rptId);
    }

    private static LocalDateTime firstRun(ScheduleSpec schedule, LocalDateTime now) {
        try {
            return schedule.firstRun(now);
        } catch (IllegalArgumentException e) {
            throw invalid(e.getMessage());
        }
    }

    private static ScheduleSpec specOf(Map<String, Object> job) {
        Timestamp next = (Timestamp) job.get("NEXT_RUN_AT");
        return ScheduleSpec.fromCron((String) job.get("CRON_EXPR"), next == null ? null : next.toLocalDateTime());
    }

    /** 실행 일시가 지나 꺼진 「한 번」 예약인지. 식에 연도가 없어 그대로 켜면 다음 해에 실행된다. */
    private static boolean expired(Map<String, Object> job, LocalDateTime now) {
        ScheduleSpec spec = specOf(job);
        return spec != null && spec.once() && "N".equals(job.get("USE_YN")) && !spec.runDate().atTime(spec.time()).isAfter(now);
    }

    private static String describe(Map<String, Object> job) {
        ScheduleSpec spec = specOf(job);
        return spec == null ? (String) job.get("CRON_EXPR") : spec.describe();
    }

    private static String requestText(String raw) {
        String t = blankToNull(raw);
        return t == null || t.length() <= 500 ? t : t.substring(0, 500);
    }

    private static Object json(Object clob) {
        if (clob == null) return null;
        try {
            return JSON.readValue(String.valueOf(clob), Object.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("저장된 결과를 읽지 못했습니다", e);
        }
    }

    private static String iso(Object ts) {
        return ts == null ? null : ISO.format(((Timestamp) ts).toLocalDateTime());
    }

    private static String yn(String v) {
        return "Y".equals(v) || "N".equals(v) ? v : null;
    }

    private static String text(String s) {
        return s == null ? "" : s.strip();
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }

    private static BusinessException invalid(String message) {
        return new BusinessException(ErrorCode.INVALID_VALUE, message);
    }
}
