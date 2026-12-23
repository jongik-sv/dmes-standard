package com.dongkuk.dmes.mcm.ai.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.mcm.ai.agent.doc.DocDesk;
import com.dongkuk.dmes.mcm.ai.agent.doc.DocPlan;
import com.dongkuk.dmes.mcm.ai.agent.dto.AiAgentJobRequest;
import com.dongkuk.dmes.mcm.ai.agent.report.AgentReports;
import com.dongkuk.dmes.mcm.ai.agent.report.JobRunDailyReport;
import com.dongkuk.dmes.mcm.ai.agent.run.AgentAccess;
import com.dongkuk.dmes.mcm.ai.agent.service.AiAgentJobService;
import com.dongkuk.dmes.mcm.ai.agent.store.AgentRunStore;
import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.ai.agent.store.AiAgentJobStore;
import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.job.server.JobDispatchService;
import com.dongkuk.dmes.mcm.userq.UserQueryOraConfig;
import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.support.TransactionTemplate;

/** AI 예약 화면 서비스 — 담당자 고정, 받는 사용자 제한, 결과 열람 권한, 관리자가 할 수 있는 일의 범위. 운영처럼 서비스 호출마다 트랜잭션 하나로 부른다. */
@SpringJUnitConfig(UserQueryOraConfig.class)
class AiAgentJobServiceOraTest {

    private static final String S = "MCMAPUSER.";
    private static final String QUERY = "SAMPLE_JOB_RUN_HIST";

    @Autowired DataSource dataSource;
    @Autowired JdbcTemplate jdbc;
    @Autowired TransactionTemplate tx;

    private AgentAccess access;
    private AgentRunStore runs;
    private AiAgentJobService service;
    private String me = "userA";
    private String deny;
    /** 실행 권한이 없는 사용자. */
    private String noRight = "userC";
    private boolean personal;
    private final Set<String> readers = new HashSet<>(Set.of("userA", "userB"));

    @BeforeEach
    void setUp() {
        clean();
        for (String u : List.of("userA", "userB", "userC", "boss")) {
            jdbc.update("INSERT INTO " + S + "TB_MCM_SEC_USER (USER_ID, USER_NM, DEPT_CD, USE_TP) VALUES (?, '이름' || ?, 'D100', 'Y')", u, u);
        }
        jdbc.update("INSERT INTO " + S + "TB_MCM_USRQ_DEF (QUERY_ID, QUERY_NM, SQL_TEXT, MAX_ROW_CNT, USE_YN) VALUES (?, '이력', 'SELECT 1 AS A FROM DUAL', 10, 'Y')", QUERY);
        for (String u : List.of("userA", "userB")) jdbc.update("INSERT INTO " + S + "TB_MCM_USRQ_ASSIGN (QUERY_ID, USER_ID) VALUES (?, ?)", QUERY, u);
        access = mock(AgentAccess.class);
        when(access.denyRun(anyString(), anyString())).thenAnswer(i -> Optional.ofNullable(i.getArgument(0).equals(noRight) ? "맞춤 레포트가 할당되어 있지 않습니다" : deny));
        when(access.canRead(anyString(), anyString())).thenAnswer(i -> readers.contains(i.<String>getArgument(0)));
        when(access.isManager(anyString())).thenAnswer(i -> "boss".equals(i.getArgument(0)));
        when(access.usesVariables(anyString(), any())).thenAnswer(i -> personal);
        SecurityIdentity identity = mock(SecurityIdentity.class);
        when(identity.requireUserId()).thenAnswer(i -> me);
        runs = new AgentRunStore(dataSource, "MCMAPUSER");
        when(access.denyRun(anyString(), anyCollection())).thenAnswer(i -> Optional.ofNullable(i.getArgument(0).equals(noRight) || !i.getArgument(1).equals(Set.of(QUERY)) ? "맞춤 레포트가 할당되어 있지 않습니다" : deny));
        when(access.canRead(anyString(), eq(Set.of(QUERY)))).thenAnswer(i -> readers.contains(i.<String>getArgument(0)));
        DocDesk docs = mock(DocDesk.class);
        when(docs.deny(anyString())).thenAnswer(i -> Optional.ofNullable(deny));
        when(docs.verified(anyString(), any())).thenAnswer(i -> {
            access.denyRun(i.getArgument(0), Set.of(QUERY)).ifPresent(reason -> {
                throw new BusinessException(ErrorCode.ACCESS_DENIED, reason);
            });
            return DocPlan.parse(i.getArgument(1));
        });
        when(docs.view(any(DocPlan.class))).thenReturn(Map.of("outline", List.of("요약: 설명"), "tables", List.of("사용자"), "fixedDates", List.of()));
        when(docs.view(anyString())).thenReturn(Map.of("outline", List.of("요약: 설명"), "tables", List.of("사용자"), "fixedDates", List.of()));
        service = new AiAgentJobService(new AiAgentJobStore(dataSource, "MCMAPUSER"), runs, access, new AgentReports(List.of(new JobRunDailyReport())),
                new JobDispatchService(dataSource, "MCMAPUSER", runs), identity, docs, true);
    }

    @AfterEach
    void clean() {
        for (String t : List.of("TB_MCM_AGENT_RESULT_USER", "TB_MCM_AGENT_RESULT", "TB_MCM_AGENT_RUN", "TB_MCM_AGENT_RECV", "TB_MCM_AGENT_JOB", "TB_MCM_JOB_RUN",
                "TB_MCM_JOB_DEF", "TB_MCM_USRQ_ASSIGN", "TB_MCM_USRQ_DEF")) jdbc.update("DELETE FROM " + S + t);
        jdbc.update("DELETE FROM " + S + "TB_MCM_SEC_USER WHERE USER_ID IN ('userA', 'userB', 'userC', 'boss')");
        jdbc.update("UPDATE " + S + "TB_MCM_AGENT_CFG SET CFG_VAL = 'N' WHERE CFG_KEY = 'STOP_YN'");
    }

    private <T> T call(Supplier<T> action) {
        return tx.execute(s -> action.get());
    }

    private static AiAgentJobRequest req() {
        AiAgentJobRequest r = new AiAgentJobRequest();
        r.setJobNm("아침 보고서");
        r.setRptId("jobRunDaily");
        r.setRepeatTp("DAILY");
        r.setTime("07:00");
        return r;
    }

    private static AiAgentJobRequest id(String jobId) {
        AiAgentJobRequest r = new AiAgentJobRequest();
        r.setJobId(jobId);
        return r;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> saved(AiAgentJobRequest r) {
        return (Map<String, Object>) call(() -> service.save(r)).get("job");
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> rows(Map<String, Object> out) {
        return (List<Map<String, Object>>) out.get("rows");
    }

    @Test
    @DisplayName("등록하면 담당자는 인증된 사용자이고, 놓친 회차 실행이 켜진 AGENT 작업이 생긴다. 고치면 VER 로 겹침을 막는다")
    void saveAndUpdate() {
        AiAgentJobRequest r = req();
        r.setReceiversJson("[\"userB\",\"userA\"]");
        r.setReqTxt("아침 7시에 만들어줘");
        Map<String, Object> job = saved(r);
        String jobId = (String) job.get("jobId");
        assertThat(job).containsEntry("scheduleDesc", "매일 07:00").containsEntry("repeatTp", "DAILY").containsEntry("time", "07:00")
                .containsEntry("receivers", List.of("userB")).containsEntry("reqTxt", "아침 7시에 만들어줘");
        assertThat(jdbc.queryForMap("SELECT JOB_KIND, CRON_EXPR, USE_YN, MISFIRE_RUN_YN, MODULE_CD FROM " + S + "TB_MCM_JOB_DEF WHERE JOB_ID = ?", jobId))
                .containsEntry("JOB_KIND", "AGENT").containsEntry("CRON_EXPR", "0 7 * * *").containsEntry("MISFIRE_RUN_YN", "Y").containsEntry("MODULE_CD", "MCM");
        assertThat(jdbc.queryForObject("SELECT OWNER_USR_ID FROM " + S + "TB_MCM_AGENT_JOB", String.class)).isEqualTo("userA");

        AiAgentJobRequest edit = req();
        edit.setJobId(jobId);
        edit.setVer(((Number) job.get("ver")).longValue());
        edit.setRepeatTp("WEEKLY");
        edit.setDays("1,3");
        assertThat(saved(edit)).containsEntry("scheduleDesc", "매주 월·수 07:00").containsEntry("receivers", List.of());
        assertThatThrownBy(() -> saved(edit)).hasMessageContaining("먼저 변경");
        assertThat(rows(call(() -> service.search(new AiAgentJobRequest())))).singleElement().satisfies(x -> assertThat(x).containsEntry("jobNm", "아침 보고서")
                .containsEntry("recvCnt", new java.math.BigDecimal(0)));
    }

    private static final String PLAN = "{\"title\":\"진행현황 보고서\",\"queries\":[{\"id\":\"q\",\"title\":\"합계\",\"source\":\"report/" + QUERY + "\",\"columns\":[{\"key\":\"N1\",\"label\":\"수\","
            + "\"fmt\":\"int\",\"agg\":\"count\"}]}],\"pages\":[{\"title\":\"요약\",\"blocks\":[{\"type\":\"text\",\"items\":[\"{{q.N1}}건입니다.\"]}]}]}";

    private static AiAgentJobRequest composed() {
        AiAgentJobRequest r = req();
        r.setJobNm(null);
        r.setRptId("AI_DOC");
        r.setPlanJson(PLAN);
        r.setPromptTxt("- 목적: 진행현황");
        r.setAddPromptTxt("시스템별로 더 자세히");
        return r;
    }

    @Test
    @DisplayName("AI 가 구성하는 보고서 — 프롬프트와 구성을 저장하고, 담당자만 받으며, 고정 양식으로 바꾸면 비운다")
    void composedJob() {
        Map<String, Object> job = saved(composed());
        assertThat(job).containsEntry("jobNm", "진행현황 보고서").containsEntry("rptNm", "AI가 구성하는 보고서").containsEntry("promptTxt", "- 목적: 진행현황")
                .containsEntry("addPromptTxt", "시스템별로 더 자세히").containsEntry("outline", List.of("요약: 설명"));
        assertThat(DocPlan.parse((String) job.get("planJson")).title()).isEqualTo("진행현황 보고서");
        AiAgentJobRequest shared = composed();
        shared.setReceiversJson("[\"userB\"]");
        assertThatThrownBy(() -> saved(shared)).hasMessageContaining("담당자만 받습니다");

        AiAgentJobRequest edit = req();
        edit.setJobId((String) job.get("jobId"));
        edit.setVer(((Number) job.get("ver")).longValue());
        assertThat(saved(edit)).containsEntry("rptId", "jobRunDaily").doesNotContainKey("planJson");
        assertThat(jdbc.queryForMap("SELECT PROMPT_TXT, ADD_PROMPT_TXT, PLAN_JSON FROM " + S + "TB_MCM_AGENT_JOB").values()).containsOnlyNulls();
        deny = "맞춤 레포트가 할당되어 있지 않습니다";
        assertThatThrownBy(() -> saved(composed())).hasMessageContaining("할당되어 있지 않습니다");
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> origin(Map<String, Object> result) {
        return (Map<String, Object>) result.get("origin");
    }

    @Test
    @DisplayName("한 번 실행한 결과를 그대로 반복 예약으로 등록할 수 있다 — 결과를 만든 구성을 주고, 예약을 바꾸거나 지워도 남는다. 직접 설정한 주기도 저장한다")
    void repeatFromResult() {
        AiAgentJobRequest first = composed();
        first.setRepeatTp("ONCE");
        LocalDateTime at = dbNow().plusDays(1);
        first.setRunDate(at.toLocalDate().toString());
        String jobId = (String) saved(first).get("jobId");
        runs.enqueue(jobId, "r1", at.withSecond(0).withNano(0));
        AgentRunStore.Run run = runs.claim().orElseThrow();
        AgentRunStore.Doc doc = runs.doc(jobId).orElseThrow();
        assertThat(runs.complete(run, "DONE", null, new AgentRunStore.Result("보고서", "AI_DOC", "[]", "[]", "[]", "{\"title\":\"보고서\"}", 3, null, doc))).isTrue();
        call(() -> service.delete(id(jobId)));

        AiAgentJobRequest r = new AiAgentJobRequest();
        r.setRunId("r1");
        Map<String, Object> from = origin(call(() -> service.result(r)));
        assertThat(from).containsEntry("kept", true).containsEntry("repeats", false).containsEntry("addPromptTxt", "시스템별로 더 자세히").containsEntry("fixedDates", List.of());
        AiAgentJobRequest again = composed();
        again.setPlanJson((String) from.get("planJson"));
        again.setRepeatTp("CRON");
        again.setTime(null);
        again.setCronExpr("0 9,14 * * 1-5");
        Map<String, Object> job = saved(again);
        assertThat(job).containsEntry("repeatTp", "CRON").containsEntry("cronExpr", "0 9,14 * * 1-5").containsEntry("planJson", doc.planJson());
        again.setCronExpr("*/10 * * * *");
        assertThatThrownBy(() -> saved(again)).hasMessageContaining("60분 이상");
    }

    @Test
    @DisplayName("AI 가 구성한 결과는 담당자만, 쓴 맞춤 레포트를 지금도 모두 볼 수 있을 때만 연다. 어떤 자료를 썼는지 모르는 결과는 관리자만 연다")
    void composedResult() {
        String jobId = (String) saved(composed()).get("jobId");
        runs.enqueue(jobId, "rd", LocalDateTime.of(2026, 12, 23, 7, 0));
        assertThat(runs.complete(runs.claim().orElseThrow(), "DONE", null, new AgentRunStore.Result("보고서", "AI_DOC", "[]", "[]", "[]", "{\"title\":\"보고서\"}", 3, null, runs.doc(jobId).orElseThrow()))).isTrue();
        AiAgentJobRequest r = new AiAgentJobRequest();
        r.setRunId("rd");
        Map<String, Object> seen = call(() -> service.result(r));
        assertThat(seen).containsEntry("rptId", "AI_DOC").containsEntry("doc", Map.of("title", "보고서")).doesNotContainKey("rows");
        assertThat(origin(seen)).containsEntry("kept", true).containsEntry("repeats", true).containsEntry("promptTxt", "- 목적: 진행현황");
        readers.remove("userA");
        assertThatThrownBy(() -> call(() -> service.result(r))).as("할당이 빠졌다").hasMessageContaining("볼 권한이 없습니다");
        readers.add("userA");
        jdbc.update("UPDATE " + S + "TB_MCM_AGENT_RESULT SET PLAN_JSON = '{\"queries\":[{\"sql\":\"SELECT 1 FROM DUAL\"}]}'");
        assertThatThrownBy(() -> call(() -> service.result(r))).as("조회문으로 만든 예전 결과").hasMessageContaining("볼 권한이 없습니다");
        jdbc.update("INSERT INTO " + S + "TB_MCM_AGENT_RESULT_USER (RUN_ID, USER_ID) VALUES ('rd', 'userB')");
        me = "userB";
        assertThatThrownBy(() -> call(() -> service.result(r))).hasMessageContaining("볼 권한이 없습니다");
    }

    @Test
    @DisplayName("담당자 변경과 재개 — AI 가 구성한 예약은 쓰는 맞춤 레포트가 모두 할당된 사용자에게만 넘기고, 조회문으로 만든 예전 예약은 다시 구성하게 한다")
    void composedOwner() {
        Map<String, Object> job = saved(composed());
        assertThatThrownBy(() -> call(() -> service.changeOwner(hand(job, "userC")))).hasMessageContaining("할당되어 있지 않습니다");
        jdbc.update("UPDATE " + S + "TB_MCM_AGENT_JOB SET PLAN_JSON = '{\"queries\":[{\"sql\":\"SELECT 1 FROM DUAL\"}]}'");
        assertThatThrownBy(() -> call(() -> service.changeOwner(hand(job, "userB")))).hasMessageContaining("다시 구성해 주세요");
        AiAgentJobRequest on = id((String) job.get("jobId"));
        on.setUseYn("Y");
        assertThatThrownBy(() -> call(() -> service.setUse(on))).hasMessageContaining("다시 구성해 주세요");
    }

    @Test
    @DisplayName("권한이 없으면 등록·미리 보기·재개를 거절한다")
    void denied() {
        String jobId = (String) saved(req()).get("jobId");
        AiAgentJobRequest off = id(jobId);
        off.setUseYn("N");
        call(() -> service.setUse(off));
        deny = "AI 예약 권한이 없습니다";
        assertThatThrownBy(() -> saved(req())).hasMessageContaining("권한이 없습니다");
        assertThatThrownBy(() -> call(() -> service.preview(req()))).hasMessageContaining("권한이 없습니다");
        AiAgentJobRequest on = id(jobId);
        on.setUseYn("Y");
        assertThatThrownBy(() -> call(() -> service.setUse(on))).hasMessageContaining("권한이 없습니다");
        deny = null;
        call(() -> service.setUse(on));
        assertThat(jdbc.queryForObject("SELECT USE_YN FROM " + S + "TB_MCM_JOB_DEF", String.class)).isEqualTo("Y");
    }

    @Test
    @DisplayName("받는 사용자는 레포트가 할당된 사람만, 20명까지. 담당자 기준 레포트는 다른 사람에게 보낼 수 없다")
    void receivers() {
        AiAgentJobRequest r = req();
        r.setReceiversJson("[\"userC\"]");
        assertThatThrownBy(() -> saved(r)).hasMessageContaining("할당되지 않은");
        StringBuilder many = new StringBuilder("[\"x0\"");
        for (int i = 1; i <= 20; i++) many.append(",\"x").append(i).append('"');
        r.setReceiversJson(many + "]");
        assertThatThrownBy(() -> saved(r)).hasMessageContaining("20명");
        r.setReceiversJson("{}");
        assertThatThrownBy(() -> saved(r)).hasMessageContaining("형식");
        personal = true;
        r.setReceiversJson("[\"userB\"]");
        assertThatThrownBy(() -> saved(r)).hasMessageContaining("담당자 기준");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + S + "TB_MCM_JOB_DEF", Integer.class)).isZero();
    }

    @Test
    @DisplayName("한 사람이 5개까지 등록한다. 미리 보기는 저장하지 않고 다음 실행 3개를 준다")
    void limitAndPreview() {
        assertThat((List<?>) call(() -> service.preview(req())).get("nextRuns")).hasSize(3);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + S + "TB_MCM_JOB_DEF", Integer.class)).isZero();
        for (int i = 0; i < 5; i++) saved(req());
        assertThatThrownBy(() -> saved(req())).hasMessageContaining("5개까지");
        assertThatThrownBy(() -> call(() -> service.preview(req()))).hasMessageContaining("5개까지");
        me = "userB";
        saved(req());
    }

    @Test
    @DisplayName("남의 예약은 조회·변경·삭제할 수 없다. 관리자는 중지와 지금 실행만 할 수 있고, 담당자로 실행된다")
    void ownership() {
        Map<String, Object> job = saved(req());
        String jobId = (String) job.get("jobId");
        AiAgentJobRequest edit = req();
        edit.setJobId(jobId);
        edit.setVer(0L);
        AiAgentJobRequest off = id(jobId);
        off.setUseYn("N");
        AiAgentJobRequest on = id(jobId);
        on.setUseYn("Y");
        for (String other : List.of("userB", "boss")) {
            me = other;
            assertThatThrownBy(() -> call(() -> service.get(id(jobId)))).hasMessage("예약을 찾을 수 없습니다");
            assertThatThrownBy(() -> saved(edit)).hasMessage("예약을 찾을 수 없습니다");
            assertThatThrownBy(() -> call(() -> service.delete(id(jobId)))).hasMessage("예약을 찾을 수 없습니다");
            assertThatThrownBy(() -> call(() -> service.setUse(on))).hasMessage("예약을 찾을 수 없습니다");
        }
        me = "userB";
        assertThatThrownBy(() -> call(() -> service.setUse(off))).hasMessage("예약을 찾을 수 없습니다");
        assertThatThrownBy(() -> call(() -> service.runNow(id(jobId)))).hasMessage("예약을 찾을 수 없습니다");
        me = "boss";
        assertThat(rows(call(() -> service.searchAll(new AiAgentJobRequest())))).hasSize(1);
        assertThat(call(() -> service.runNow(id(jobId)))).containsEntry("accepted", true);
        assertThat(jdbc.queryForObject("SELECT OWNER_USR_ID FROM " + S + "TB_MCM_AGENT_RUN", String.class)).isEqualTo("userA");
        call(() -> service.setUse(off));
        assertThat(jdbc.queryForObject("SELECT USE_YN FROM " + S + "TB_MCM_JOB_DEF", String.class)).isEqualTo("N");
    }

    private static AiAgentJobRequest hand(Map<String, Object> job, String to) {
        AiAgentJobRequest r = id((String) job.get("jobId"));
        r.setVer(((Number) job.get("ver")).longValue());
        r.setOwnerUsrId(to);
        return r;
    }

    @Test
    @DisplayName("담당자 변경 — 담당자나 관리자만, 실행할 수 있는 사용자에게만. 다음 실행부터 새 담당자가 받고, 받은 결과는 앞 담당자에게 남는다")
    void changeOwner() {
        AiAgentJobRequest r = req();
        r.setReceiversJson("[\"userB\"]");
        Map<String, Object> job = saved(r);
        String jobId = (String) job.get("jobId");
        call(() -> service.runNow(id(jobId)));
        assertThatThrownBy(() -> call(() -> service.changeOwner(hand(job, "userB")))).as("접수한 실행이 있다").hasMessageContaining("대기 또는 실행 중");
        String old = complete();

        assertThatThrownBy(() -> call(() -> service.changeOwner(hand(job, "userC")))).hasMessageContaining("새 담당자가 이 예약을 실행할 수 없습니다").hasMessageContaining("할당되어 있지 않습니다");
        assertThatThrownBy(() -> call(() -> service.changeOwner(hand(job, "userA")))).hasMessageContaining("지금 담당자와 같습니다");
        me = "userB";
        assertThatThrownBy(() -> call(() -> service.changeOwner(hand(job, "userB")))).as("남의 예약은 가져올 수 없다").hasMessage("예약을 찾을 수 없습니다");
        me = "userA";
        AiAgentJobRequest find = id(jobId);
        find.setKeyword("이름user");
        assertThat((List<?>) call(() -> service.ownerSearch(find)).get("users")).as("지금 담당자와 권한 없는 사용자는 뺀다").singleElement()
                .isEqualTo(Map.of("userId", "userB", "userNm", "이름userB", "deptCd", "D100"));
        find.setKeyword("%");
        assertThatThrownBy(() -> call(() -> service.ownerSearch(find))).hasMessageContaining("2자 이상");
        find.setKeyword("%%");
        assertThat((List<?>) call(() -> service.ownerSearch(find)).get("users")).isEmpty();

        jdbc.update("UPDATE " + S + "TB_MCM_AGENT_CFG SET CFG_VAL = '0' WHERE CFG_KEY = 'MAX_JOB_PER_USER'");
        try {
            assertThatThrownBy(() -> call(() -> service.changeOwner(hand(job, "userB")))).hasMessageContaining("새 담당자의 예약이 이미");
        } finally {
            jdbc.update("UPDATE " + S + "TB_MCM_AGENT_CFG SET CFG_VAL = '5' WHERE CFG_KEY = 'MAX_JOB_PER_USER'");
        }
        assertThat(call(() -> service.changeOwner(hand(job, "userB")))).containsEntry("ownerUsrId", "userB");
        assertThatThrownBy(() -> call(() -> service.get(id(jobId)))).as("넘긴 예약은 더 볼 수 없다").hasMessage("예약을 찾을 수 없습니다");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + S + "TB_MCM_AGENT_RECV", Integer.class)).as("담당자는 늘 받으므로 받는 사람에서 뺀다").isZero();
        AiAgentJobRequest seen = new AiAgentJobRequest();
        seen.setRunId(old);
        assertThat(call(() -> service.result(seen))).as("받은 결과는 남는다").containsEntry("runId", old);

        me = "boss";
        assertThatThrownBy(() -> call(() -> service.changeOwner(hand(job, "userA")))).as("앞에서 바뀌어 VER 가 다르다").hasMessageContaining("먼저 변경");
        me = "userB";
        assertThat(rows(call(() -> service.search(new AiAgentJobRequest())))).hasSize(1);
        // 같은 초에는 한 번만 접수한다 — 앞 실행을 1분 전으로 옮긴다.
        jdbc.update("UPDATE " + S + "TB_MCM_JOB_RUN SET SCHED_AT = SCHED_AT - INTERVAL '1' MINUTE");
        assertThat(call(() -> service.runNow(id(jobId)))).containsEntry("accepted", true);
        String next = complete();
        assertThat(jdbc.queryForList("SELECT USER_ID FROM " + S + "TB_MCM_AGENT_RESULT_USER WHERE RUN_ID = ?", String.class, next)).containsExactly("userB");
        assertThat(jdbc.queryForObject("SELECT OWNER_USR_ID FROM " + S + "TB_MCM_AGENT_RUN WHERE RUN_ID = ?", String.class, next)).isEqualTo("userB");
    }

    @Test
    @DisplayName("대기 중에는 지금 실행과 삭제를 거절한다. 삭제해도 받은 결과는 남는다")
    void deleteKeepsResults() {
        String jobId = (String) saved(req()).get("jobId");
        call(() -> service.runNow(id(jobId)));
        assertThat(call(() -> service.runNow(id(jobId)))).containsEntry("accepted", false);
        assertThatThrownBy(() -> call(() -> service.delete(id(jobId)))).hasMessageContaining("대기 또는 실행 중");
        complete();
        call(() -> service.delete(id(jobId)));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + S + "TB_MCM_JOB_DEF", Integer.class)).isZero();
        assertThat(rows(call(() -> service.resultList(new AiAgentJobRequest())))).hasSize(1);
    }

    private String complete() {
        AgentRunStore.Run run = runs.claim().orElseThrow();
        runs.complete(run, "DONE", null, new AgentRunStore.Result("보고서 제목", QUERY, "[]", "[{\"A\":1}]", "[{\"key\":\"k\",\"label\":\"건수\",\"text\":\"1건\"}]",
                "{\"aiWritten\":true,\"summary\":[\"요약\"],\"checks\":[],\"headline\":[\"k\"]}", 1, "qwen"));
        return run.runId();
    }

    @Test
    @DisplayName("결과는 받은 사람만, 지금 레포트 권한이 있을 때만 열린다. 열면 읽음이 된다")
    void results() {
        AiAgentJobRequest r = req();
        r.setReceiversJson("[\"userB\"]");
        String jobId = (String) saved(r).get("jobId");
        call(() -> service.runNow(id(jobId)));
        AiAgentJobRequest open = new AiAgentJobRequest();
        open.setRunId(complete());

        me = "userB";
        assertThat(call(() -> service.resultList(new AiAgentJobRequest()))).containsEntry("unreadCnt", 1);
        Map<String, Object> result = call(() -> service.result(open));
        assertThat(result).containsEntry("title", "보고서 제목").containsEntry("hasReport", true).containsEntry("rows", List.of(Map.of("A", 1)))
                .containsEntry("ownerNm", "이름userA");
        assertThat(call(() -> service.resultList(new AiAgentJobRequest()))).containsEntry("unreadCnt", 0);
        // 알림은 읽은 뒤 1시간 동안 남는다. 읽지 않은 것만 볼 때는 바로 빠진다.
        AiAgentJobRequest recent = new AiAgentJobRequest();
        recent.setRecentYn("Y");
        AiAgentJobRequest unread = new AiAgentJobRequest();
        unread.setUnreadYn("Y");
        assertThat(rows(call(() -> service.resultList(recent)))).hasSize(1);
        assertThat(rows(call(() -> service.resultList(unread)))).isEmpty();
        jdbc.update("UPDATE " + S + "TB_MCM_AGENT_RESULT_USER SET READ_AT = READ_AT - INTERVAL '61' MINUTE");
        assertThat(rows(call(() -> service.resultList(recent)))).isEmpty();
        jdbc.update("UPDATE " + S + "TB_MCM_AGENT_RESULT_USER SET READ_AT = NULL");
        assertThat(rows(call(() -> service.resultList(recent)))).hasSize(1);

        readers.remove("userB");
        assertThatThrownBy(() -> call(() -> service.result(open))).hasMessageContaining("조회할 권한이 없습니다");
        me = "userC";
        readers.add("userC");
        assertThatThrownBy(() -> call(() -> service.result(open))).hasMessage("결과를 찾을 수 없습니다");
        assertThat(rows(call(() -> service.resultList(new AiAgentJobRequest())))).isEmpty();
    }

    @Test
    @DisplayName("전체 정지는 설정만 바꾸고 예약의 사용 여부는 그대로 둔다")
    void stopAll() {
        saved(req());
        AiAgentJobRequest r = new AiAgentJobRequest();
        r.setStopYn("Y");
        call(() -> service.stopAll(r));
        assertThat(runs.stopped()).isTrue();
        assertThat(call(() -> service.search(new AiAgentJobRequest()))).containsEntry("stopYn", "Y").containsEntry("enabled", true);
        assertThat(jdbc.queryForObject("SELECT USE_YN FROM " + S + "TB_MCM_JOB_DEF", String.class)).isEqualTo("Y");
        assertThatThrownBy(() -> call(() -> service.stopAll(new AiAgentJobRequest()))).hasMessageContaining("Y 또는 N");
    }

    private static AiAgentJobRequest once(LocalDateTime at) {
        AiAgentJobRequest r = req();
        r.setRepeatTp("ONCE");
        r.setRunDate(at.toLocalDate().toString());
        r.setTime(String.format("%02d:%02d", at.getHour(), at.getMinute()));
        return r;
    }

    private LocalDateTime dbNow() {
        return new AiAgentJobStore(dataSource, "MCMAPUSER").dbNow();
    }

    /** 예약한 시각이 지나 판정이 끈 상태로 만든다. */
    private void pass(String jobId, LocalDateTime at) {
        jdbc.update("UPDATE " + S + "TB_MCM_JOB_DEF SET USE_YN = 'N', NEXT_RUN_AT = ?, CRON_EXPR = ? WHERE JOB_ID = ?", java.sql.Timestamp.valueOf(at),
                at.getMinute() + " " + at.getHour() + " " + at.getDayOfMonth() + " " + at.getMonthValue() + " *", jobId);
    }

    @Test
    @DisplayName("한 번만 실행 — 다음 실행은 하나뿐이고, 저장한 날짜를 그대로 돌려준다. 지난 시각은 거절한다")
    void once() {
        LocalDateTime at = dbNow().plusHours(30).withSecond(0).withNano(0);
        assertThat((List<?>) call(() -> service.preview(once(at))).get("nextRuns")).hasSize(1);
        Map<String, Object> job = saved(once(at));
        assertThat(job).containsEntry("repeatTp", "ONCE").containsEntry("runDate", at.toLocalDate().toString());
        assertThat((String) job.get("scheduleDesc")).startsWith("한 번 " + at.toLocalDate());
        assertThat(jdbc.queryForObject("SELECT NEXT_RUN_AT FROM " + S + "TB_MCM_JOB_DEF", java.sql.Timestamp.class).toLocalDateTime()).isEqualTo(at);
        assertThatThrownBy(() -> saved(once(dbNow().minusMinutes(2)))).hasMessageContaining("지났습니다");
        assertThatThrownBy(() -> call(() -> service.preview(once(dbNow().minusMinutes(2))))).hasMessageContaining("지났습니다");
    }

    @Test
    @DisplayName("한 번만 실행 — 끝난 예약은 재개할 수 없고 5개 상한에 세지 않는다. 일정을 바꾸면 다시 켜진다")
    void onceFinished() {
        LocalDateTime past = dbNow().minusHours(1).withSecond(0).withNano(0);
        String jobId = (String) saved(once(dbNow().plusHours(1))).get("jobId");
        pass(jobId, past);
        AiAgentJobRequest on = id(jobId);
        on.setUseYn("Y");
        assertThatThrownBy(() -> call(() -> service.setUse(on))).hasMessageContaining("지난");
        for (int i = 0; i < 5; i++) saved(req());

        AiAgentJobRequest again = once(dbNow().plusHours(3));
        again.setJobId(jobId);
        again.setVer(((Number) jdbc.queryForObject("SELECT VER FROM " + S + "TB_MCM_JOB_DEF WHERE JOB_ID = ?", Long.class, jobId)).longValue());
        assertThatThrownBy(() -> saved(again)).hasMessageContaining("5개까지");
        assertThatThrownBy(() -> call(() -> service.preview(again))).hasMessageContaining("5개까지");
        jdbc.update("DELETE FROM " + S + "TB_MCM_AGENT_JOB WHERE JOB_ID <> ?", jobId);
        assertThat(saved(again)).containsEntry("useYn", "Y");
        assertThat(jdbc.queryForObject("SELECT NEXT_RUN_AT FROM " + S + "TB_MCM_JOB_DEF WHERE JOB_ID = ?", java.sql.Timestamp.class, jobId).toLocalDateTime()).isAfter(dbNow());
    }
}
