package com.dongkuk.dmes.mcm.ai.agent.run;

import com.dongkuk.dmes.mcm.ai.agent.doc.DocData;
import com.dongkuk.dmes.mcm.ai.agent.doc.DocPlan;
import com.dongkuk.dmes.mcm.ai.agent.doc.DocReports;
import com.dongkuk.dmes.mcm.ai.agent.doc.DocSources;
import com.dongkuk.dmes.mcm.ai.agent.report.AgentReport;
import com.dongkuk.dmes.mcm.ai.agent.report.AgentReports;
import com.dongkuk.dmes.mcm.ai.agent.report.Fact;
import com.dongkuk.dmes.mcm.ai.agent.report.ReportRows;
import com.dongkuk.dmes.mcm.ai.agent.report.ReportWriter;
import com.dongkuk.dmes.mcm.ai.agent.store.AgentRunStore;
import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.job.server.RunScope;
import com.dongkuk.dmes.mcm.userq.dto.UserQueryRequest;
import com.dongkuk.dmes.mcm.userq.service.UserQueryService;
import com.dongkuk.dmes.mcm.widget.query.WidgetQueryResult;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * AI 예약 한 건의 실행(설계 2026-12-23-ai-scheduled-tasks §4). 권한 확인 → 조회 → 마감 확인 → 숫자 계산 → 문장 작성 → 저장.
 * <b>담당자</b>로({@link RunScope#asUser}) 조회한다 — 맞춤 레포트의 할당 검사와 {@code :userId}·{@code :deptCd} 가 담당자로 돈다.
 * AI 에는 도구를 주지 않으므로 이 실행이 할 수 있는 일은 정해진 레포트 조회 하나뿐이다.
 */
public class AgentRunner {

    static final int HOLD_MIN = 10;
    static final int MAX_HOLD = 6;
    static final int FAIL_RETRY_MIN = 5;
    static final int MAX_FAIL_RETRY = 2;
    static final int MAX_ABORT = 3;
    /** 건수를 세는 조회는 자료가 없어도 0 이 든 한 행을 준다. 진짜 0건인지 자료가 없는지는 사람이 확인해야 한다. */
    public static final String NOTHING = "조건에 맞는 자료가 없어 수치가 모두 0입니다. 조회 기간과 대상 자료를 확인하세요";

    private static final Logger log = LoggerFactory.getLogger(AgentRunner.class);
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final DateTimeFormatter TITLE_DATE = DateTimeFormatter.ofPattern("yyyy-MM-dd");
    private static final DateTimeFormatter AS_OF = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");

    private final AgentRunStore store;
    private final AgentAccess access;
    private final AgentReports reports;
    private final UserQueryService queries;
    private final ReportWriter writer;
    private final DocReports docs;

    public AgentRunner(AgentRunStore store, AgentAccess access, AgentReports reports, UserQueryService queries, ReportWriter writer, DocReports docs) {
        this.store = store;
        this.access = access;
        this.reports = reports;
        this.queries = queries;
        this.writer = writer;
        this.docs = docs;
    }

    /** 선점한 한 건을 끝까지 처리한다. 예외를 던지지 않는다 — 어떤 오류든 상태로 남긴다. */
    public void run(AgentRunStore.Run run) {
        long startedAt = System.nanoTime();
        String outcome;
        try {
            outcome = execute(run);
        } catch (RuntimeException e) {
            log.warn("[aiAgent] 실행 오류 runId={} jobId={} 종류={}", run.runId(), run.jobId(), e.getClass().getSimpleName(), e);
            outcome = failed(run, "보고서를 만들지 못했습니다. 관리자에게 문의하세요");
        }
        log.info("[aiAgent] 실행 끝 runId={} jobId={} owner={} baseDate={} 결과={} ms={}", run.runId(), run.jobId(), run.ownerUsrId(), run.baseDate(), outcome,
                (System.nanoTime() - startedAt) / 1_000_000L);
    }

    private String execute(AgentRunStore.Run run) {
        if (run.abortCnt() >= MAX_ABORT) return finish(run, AgentRunStore.FAIL, "실행 중 서버가 " + MAX_ABORT + "번 멈춰 끝냈습니다", false);
        if (store.stopped()) return stopped(run);

        store.step(run, "ACCESS");
        if (DocPlan.REPORT_ID.equals(run.rptId())) return compose(run);
        AgentReport report = reports.find(run.rptId()).orElse(null);
        if (report == null) return finish(run, AgentRunStore.FAIL, "보고서 양식을 찾을 수 없습니다", false);
        Optional<String> deny = access.denyRun(run.ownerUsrId(), report.queryId());
        if (deny.isPresent()) return finish(run, AgentRunStore.BLOCKED, deny.get() + ". 예약을 중지했습니다", true);

        store.step(run, "QUERY");
        LocalDate baseDate = run.baseDate();
        Map<LocalDate, WidgetQueryResult> byDate = new LinkedHashMap<>();
        String colsJson;
        try {
            colsJson = RunScope.asUser(run.ownerUsrId(), () -> {
                for (LocalDate date : report.dates(baseDate)) byDate.put(date, query(report, date));
                return json(queries.getDef(request(report.queryId(), null)).get("columns"));
            });
        } catch (BusinessException e) {
            // 문구는 맞춤 레포트가 정한 안전한 글이다(SQL·DB 문구 없음).
            return failed(run, e.getMessage());
        }
        if (byDate.values().stream().anyMatch(WidgetQueryResult::truncated)) {
            return finish(run, AgentRunStore.FAIL, "조회 결과가 최대 행 수를 넘어 합계를 계산할 수 없습니다. 레포트의 최대 행 수를 확인하세요", false);
        }
        ReportRows rows = new ReportRows(byDate);
        if (!report.ready(baseDate, rows)) {
            if (run.holdCnt() >= MAX_HOLD) return finish(run, AgentRunStore.NO_DATA, TITLE_DATE.format(baseDate) + " 자료가 없거나 마감되지 않았습니다", false);
            store.hold(run, HOLD_MIN, "마감 전이라 " + HOLD_MIN + "분 뒤 다시 확인합니다");
            return "HOLD";
        }

        List<Fact> facts = report.facts(baseDate, rows);
        if (store.stopped()) return stopped(run);
        store.step(run, "WRITE");
        ReportWriter.Written written = writer.write(report.name(), facts, usage(run));

        store.step(run, "SAVE");
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("aiWritten", written.written());
        body.put("summary", written.summary());
        body.put("checks", written.checks());
        body.put("headline", report.headline());
        List<Map<String, Object>> baseRows = rows.of(baseDate);
        String status = written.written() ? AgentRunStore.DONE : AgentRunStore.DONE_NOAI;
        boolean saved = store.complete(run, status, written.written() ? null : "AI 문장 없이 숫자와 표만 만들었습니다",
                new AgentRunStore.Result(report.name() + " " + TITLE_DATE.format(baseDate), report.queryId(), colsJson, json(baseRows), json(facts), json(body),
                        baseRows.size(), written.written() ? writer.model() : null));
        return saved ? status : "LOST";
    }

    /** AI 가 구성한 보고서 — 고른 맞춤 레포트를 담당자로 조회하고, 저장된 쪽 구성에 값을 채운다. */
    private String compose(AgentRunStore.Run run) {
        AgentRunStore.Doc saved = store.doc(run.jobId()).orElse(null);
        DocPlan plan;
        try {
            plan = DocPlan.parse(saved == null ? null : saved.planJson());
        } catch (DocPlan.Invalid e) {
            return finish(run, AgentRunStore.FAIL, "저장된 보고서 구성을 읽을 수 없습니다. 예약의 [변경]에서 다시 구성해 주세요", false);
        }
        Optional<String> deny = access.denyRun(run.ownerUsrId(), DocSources.reportIds(plan));
        if (deny.isPresent()) return finish(run, AgentRunStore.BLOCKED, deny.get() + ". 예약을 중지했습니다", true);

        store.step(run, "QUERY");
        DocData data;
        try {
            data = RunScope.asUser(run.ownerUsrId(), () -> docs.query(plan));
        } catch (BusinessException e) {
            return failed(run, e.getMessage());
        }
        if (data.isEmpty()) return finish(run, AgentRunStore.NO_DATA, "조회한 자료가 없습니다", false);
        if (store.stopped()) return stopped(run);

        store.step(run, "WRITE");
        String asOf = AS_OF.format(saved.now());
        DocReports.Made made = docs.make(plan, data, asOf, saved.ownerNm(), usage(run));
        store.step(run, "SAVE");
        return store.complete(run, AgentRunStore.DONE, data.allZero() ? NOTHING : null, new AgentRunStore.Result(title(plan.title(), asOf), DocPlan.REPORT_ID, "[]", "[]", "[]", json(made.doc()),
                made.rowCnt(), made.analyzed() ? docs.model() : null, saved)) ? AgentRunStore.DONE : "LOST";
    }

    private static String title(String name, String asOf) {
        return name + " " + asOf;
    }

    private ReportWriter.CallListener usage(AgentRunStore.Run run) {
        return call -> store.usage(run.ownerUsrId(), run.runId(), writer.model(), call.usage() == null ? null : call.usage().inputTokens(),
                call.usage() == null ? null : call.usage().outputTokens(), call.elapsedMs(), call.ok());
    }

    private WidgetQueryResult query(AgentReport report, LocalDate date) {
        Map<String, Object> out = queries.run(request(report.queryId(), json(report.params(date))));
        @SuppressWarnings("unchecked")
        List<String> columns = (List<String>) out.get("columns");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) out.get("rows");
        return new WidgetQueryResult(columns, rows, Boolean.TRUE.equals(out.get("truncated")));
    }

    private String failed(AgentRunStore.Run run, String msg) {
        if (run.failCnt() < MAX_FAIL_RETRY) {
            store.retryAfterFail(run, FAIL_RETRY_MIN, msg);
            return "RETRY";
        }
        return finish(run, AgentRunStore.FAIL, msg, false);
    }

    private String stopped(AgentRunStore.Run run) {
        return finish(run, AgentRunStore.STOPPED, "AI 예약이 전체 정지되어 실행하지 않았습니다", false);
    }

    private String finish(AgentRunStore.Run run, String status, String msg, boolean stopJob) {
        return store.finish(run, status, msg, stopJob) ? status : "LOST";
    }

    private static UserQueryRequest request(String queryId, String paramsJson) {
        UserQueryRequest r = new UserQueryRequest();
        r.setQueryId(queryId);
        r.setParamsJson(paramsJson);
        return r;
    }

    private static String json(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("JSON 으로 바꾸지 못했습니다", e);
        }
    }
}
