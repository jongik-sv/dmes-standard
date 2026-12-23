package com.dongkuk.dmes.mcm.ai.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.cactus.security.context.UserContextHolder;
import com.dongkuk.dmes.mcm.ai.agent.report.AgentReports;
import com.dongkuk.dmes.mcm.ai.agent.report.JobRunDailyReport;
import com.dongkuk.dmes.mcm.ai.agent.report.ReportWriter;
import com.dongkuk.dmes.mcm.ai.agent.run.AgentAccess;
import com.dongkuk.dmes.mcm.ai.agent.run.AgentRunner;
import com.dongkuk.dmes.mcm.ai.agent.store.AgentRunStore;
import com.dongkuk.dmes.mcm.entity.SecUser;
import com.dongkuk.dmes.mcm.repository.SecUserRepository;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.PermResolver;
import com.dongkuk.dmes.mcm.userq.UserQueryOraConfig;
import com.dongkuk.dmes.mcm.userq.repository.UserQueryAssignRepository;
import com.dongkuk.dmes.mcm.userq.repository.UserQueryDefRepository;
import com.dongkuk.dmes.mcm.userq.repository.UserQueryStore;
import com.dongkuk.dmes.mcm.userq.service.UserQueryService;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmClient;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmReply;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmUsage;
import com.dongkuk.dmes.mcm.widget.common.WidgetUserContext;
import com.dongkuk.dmes.mcm.widget.common.WidgetUserContextResolver;
import com.dongkuk.dmes.mcm.widget.def.repository.WidgetDefRepository;
import com.dongkuk.dmes.mcm.widget.query.WidgetQueryDataSource;
import com.dongkuk.dmes.mcm.widget.query.WidgetQueryExecutor;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

/** AI 예약 한 건의 실행 — 선점·권한·조회·마감 확인·결과 저장을 실제 Oracle 에서 확인한다. 권한 계산과 AI 는 대역이다. */
@SpringJUnitConfig(UserQueryOraConfig.class)
class AgentRunnerOraTest {

    private static final String S = "MCMAPUSER.";
    private static final String QUERY = "SAMPLE_JOB_RUN_HIST";
    private static final String GOOD = "{\"summary\":[\"실행은 {{run_cnt}}입니다.\"],\"checks\":[]}";

    @Autowired DataSource dataSource;
    @Autowired JdbcTemplate jdbc;
    @Autowired UserQueryDefRepository defs;
    @Autowired UserQueryAssignRepository assigns;
    @Autowired UserQueryStore queryStore;

    private AgentRunStore store;
    private AgentRunner runner;
    private final Set<String> actions = new HashSet<>();
    private final Set<String> aiActions = new HashSet<>();
    private String reply = GOOD;
    private String queriedAs;

    @BeforeEach
    void setUp() {
        clean();
        jdbc.update("INSERT INTO " + S + "TB_MCM_SEC_USER (USER_ID, USER_NM, DEPT_CD, USE_TP) VALUES ('userA', '사용자A', 'D100', 'Y')");
        sql("SELECT 'j1' AS JOB_ID, 'OK' AS STATUS FROM DUAL WHERE :fromDt IS NOT NULL", 1000);
        jdbc.update("INSERT INTO " + S + "TB_MCM_USRQ_ASSIGN (QUERY_ID, USER_ID) VALUES (?, 'userA')", QUERY);
        jdbc.update("INSERT INTO " + S + "TB_MCM_JOB_DEF (JOB_ID, MODULE_CD, JOB_NM, JOB_KIND, SERVICE_ID, ACTION, CRON_EXPR, USE_YN, TIMEOUT_SEC, OWNER_TP) "
                + "VALUES ('a1', 'MCM', '아침 보고서', 'AGENT', 'jobAgent', 'run', '0 7 * * *', 'Y', 600, 'USER')");
        jdbc.update("INSERT INTO " + S + "TB_MCM_AGENT_JOB (JOB_ID, OWNER_USR_ID, RPT_ID) VALUES ('a1', 'userA', 'jobRunDaily')");
        jdbc.update("INSERT INTO " + S + "TB_MCM_AGENT_RECV (JOB_ID, USER_ID) VALUES ('a1', 'userB')");
        actions.addAll(Set.of("aiAgentJob/save", "userQuery/run"));
        aiActions.add("userQuery/run");

        store = new AgentRunStore(dataSource, "MCMAPUSER");
        WidgetUserContextResolver identity = mock(WidgetUserContextResolver.class);
        when(identity.current()).thenAnswer(i -> {
            queriedAs = UserContextHolder.getUserId();
            return new WidgetUserContext(queriedAs, queriedAs, "D100", "생산팀", List.of("D100"));
        });
        UserQueryService queries = new UserQueryService(defs, assigns, queryStore,
                new WidgetQueryExecutor(mock(WidgetDefRepository.class), identity, WidgetQueryDataSource.shared(dataSource)), identity);
        SecUserRepository users = mock(SecUserRepository.class);
        SecUser user = new SecUser();
        user.setUseTp("Y");
        when(users.findById("userA")).thenReturn(Optional.of(user));
        PermGraphLoader graphs = mock(PermGraphLoader.class);
        PermResolver resolver = mock(PermResolver.class);
        PermGraph graph = null;
        when(graphs.loadForUsers(any())).thenReturn(graph);
        when(resolver.actionsOf(any(), any())).thenAnswer(i -> byObject(actions));
        when(resolver.aiActionsOf(any(), any())).thenAnswer(i -> byObject(aiActions));
        AgentAccess access = new AgentAccess(users, graphs, resolver, defs, assigns, Clock.system(ZoneId.of("Asia/Seoul")));
        LlmClient llm = (system, messages, tools) -> new LlmReply(reply, List.of(), "end_turn", null, new LlmUsage(11L, 7L));
        runner = new AgentRunner(store, access, new AgentReports(List.of(new JobRunDailyReport())), queries, new ReportWriter(new AgentLlm(llm, "qwen", null)));
    }

    @AfterEach
    void clean() {
        for (String t : List.of("TB_MCM_AI_USAGE", "TB_MCM_AGENT_RESULT_USER", "TB_MCM_AGENT_RESULT", "TB_MCM_AGENT_RUN", "TB_MCM_AGENT_RECV", "TB_MCM_AGENT_JOB",
                "TB_MCM_JOB_DEF", "TB_MCM_USRQ_ASSIGN", "TB_MCM_USRQ_DEF")) jdbc.update("DELETE FROM " + S + t);
        jdbc.update("DELETE FROM " + S + "TB_MCM_SEC_USER WHERE USER_ID = 'userA'");
        jdbc.update("UPDATE " + S + "TB_MCM_AGENT_CFG SET CFG_VAL = 'N' WHERE CFG_KEY = 'STOP_YN'");
    }

    private static Map<String, Set<String>> byObject(Set<String> flat) {
        Map<String, Set<String>> out = new java.util.HashMap<>();
        for (String f : flat) out.computeIfAbsent(f.split("/")[0], k -> new HashSet<>()).add(f.split("/")[1]);
        return out;
    }

    private void sql(String sql, int maxRows) {
        jdbc.update("DELETE FROM " + S + "TB_MCM_USRQ_DEF");
        jdbc.update("INSERT INTO " + S + "TB_MCM_USRQ_DEF (QUERY_ID, QUERY_NM, SQL_TEXT, PARAMS_JSON, MAX_ROW_CNT, USE_YN) VALUES (?, '이력', ?, ?, ?, 'Y')", QUERY, sql,
                "[{\"name\":\"fromDt\",\"type\":\"date\"},{\"name\":\"toDt\",\"type\":\"date\"}]", maxRows);
    }

    private AgentRunStore.Run runOnce() {
        store.enqueue("a1", java.util.UUID.randomUUID().toString(), LocalDateTime.of(2026, 12, 23, 7, 0));
        AgentRunStore.Run run = store.claim().orElseThrow();
        runner.run(run);
        return run;
    }

    private Map<String, Object> row() {
        return jdbc.queryForMap("SELECT * FROM " + S + "TB_MCM_AGENT_RUN");
    }

    private void ready() {
        jdbc.update("UPDATE " + S + "TB_MCM_AGENT_RUN SET NEXT_TRY_AT = NEXT_TRY_AT - INTERVAL '1' HOUR");
    }

    private int count(String table) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + S + table, Integer.class);
    }

    @Test
    @DisplayName("등록자로 조회해 결과를 저장하고, 등록자와 받는 사용자에게 전달한다. 사용량은 등록자와 부서로 남긴다")
    void done() {
        runOnce();
        assertThat(row()).containsEntry("STATUS", "DONE").containsEntry("BASE_DD", "20261222");
        assertThat(queriedAs).isEqualTo("userA");
        assertThat(UserContextHolder.get()).isNull();
        Map<String, Object> r = jdbc.queryForMap("SELECT TITLE, QUERY_ID, ROW_CNT, MODEL_NM, TO_CHAR(ROWS_JSON) R, TO_CHAR(REPORT_JSON) P, TO_CHAR(FACTS_JSON) F FROM "
                + S + "TB_MCM_AGENT_RESULT");
        assertThat(r).containsEntry("QUERY_ID", QUERY).containsEntry("MODEL_NM", "qwen").containsEntry("TITLE", "[견본] 예약 작업 실행 보고서 2026-12-22");
        assertThat((String) r.get("R")).contains("j1");
        assertThat((String) r.get("P")).contains("실행은 1건입니다.");
        assertThat((String) r.get("F")).contains("run_cnt");
        assertThat(jdbc.queryForList("SELECT USER_ID FROM " + S + "TB_MCM_AGENT_RESULT_USER ORDER BY USER_ID", String.class)).containsExactly("userA", "userB");
        assertThat(jdbc.queryForMap("SELECT USER_ID, DEPT_CD, IN_TOK_CNT, OUT_TOK_CNT, OK_YN FROM " + S + "TB_MCM_AI_USAGE")).containsEntry("USER_ID", "userA")
                .containsEntry("DEPT_CD", "D100").containsEntry("OK_YN", "Y");
    }

    @Test
    @DisplayName("AI 문장이 규칙에 맞지 않으면 숫자와 표만으로 완료한다")
    void noAi() {
        reply = "{\"summary\":[\"실행은 99건입니다.\"]}";
        runOnce();
        assertThat(row()).containsEntry("STATUS", "DONE_NOAI");
        assertThat(jdbc.queryForObject("SELECT TO_CHAR(REPORT_JSON) FROM " + S + "TB_MCM_AGENT_RESULT", String.class)).contains("\"aiWritten\":false").doesNotContain("99");
        assertThat(count("TB_MCM_AI_USAGE")).isEqualTo(2);
    }

    @Test
    @DisplayName("권한이 빠졌으면 조회하지 않고 예약을 중지한다 — 예약 권한·조회 권한·조회의 AI 권한·레포트 할당")
    void blocked() {
        List<Runnable> removals = List.of(() -> actions.remove("aiAgentJob/save"), () -> actions.remove("userQuery/run"), () -> aiActions.remove("userQuery/run"),
                () -> jdbc.update("DELETE FROM " + S + "TB_MCM_USRQ_ASSIGN"));
        for (Runnable remove : removals) {
            setUp();
            queriedAs = null;
            remove.run();
            runOnce();
            assertThat(row()).containsEntry("STATUS", "BLOCKED");
            assertThat(queriedAs).isNull();
            assertThat(count("TB_MCM_AGENT_RESULT")).isZero();
            assertThat(jdbc.queryForObject("SELECT USE_YN FROM " + S + "TB_MCM_JOB_DEF", String.class)).isEqualTo("N");
            assertThat(jdbc.queryForList("SELECT USER_ID FROM " + S + "TB_MCM_AGENT_RESULT_USER", String.class)).containsExactly("userA");
        }
    }

    @Test
    @DisplayName("자료가 없으면 10분 간격으로 여섯 번 다시 확인하고, 그래도 없으면 실적 없음으로 끝낸다")
    void noData() {
        sql("SELECT 'j1' AS JOB_ID, 'OK' AS STATUS FROM DUAL WHERE :fromDt IS NULL", 1000);
        runOnce();
        assertThat(row()).containsEntry("STATUS", "WAIT");
        assertThat(store.claim()).isEmpty();
        for (int i = 0; i < 6; i++) {
            ready();
            runner.run(store.claim().orElseThrow());
        }
        assertThat(row()).containsEntry("STATUS", "NO_DATA").containsEntry("BASE_DD", "20261222");
        assertThat(count("TB_MCM_AI_USAGE")).isZero();
    }

    @Test
    @DisplayName("조회 오류는 두 번 다시 실행하고 실패로 끝낸다. 최대 행 수를 넘으면 바로 실패다")
    void queryFailure() {
        sql("SELECT 1/0 AS JOB_ID FROM DUAL WHERE :fromDt IS NOT NULL", 1000);
        runOnce();
        assertThat(row()).containsEntry("STATUS", "WAIT");
        for (int i = 0; i < 2; i++) {
            ready();
            runner.run(store.claim().orElseThrow());
        }
        assertThat(row()).containsEntry("STATUS", "FAIL");
        jdbc.update("DELETE FROM " + S + "TB_MCM_AGENT_RESULT_USER");
        jdbc.update("DELETE FROM " + S + "TB_MCM_AGENT_RUN");
        sql("SELECT LEVEL AS JOB_ID, 'OK' AS STATUS FROM DUAL WHERE :fromDt IS NOT NULL CONNECT BY LEVEL <= 5", 2);
        runOnce();
        assertThat(row()).containsEntry("STATUS", "FAIL");
        assertThat((String) row().get("MSG")).contains("최대 행 수");
    }

    @Test
    @DisplayName("전체 정지면 실행하지 않는다")
    void stopped() {
        jdbc.update("UPDATE " + S + "TB_MCM_AGENT_CFG SET CFG_VAL = 'Y' WHERE CFG_KEY = 'STOP_YN'");
        runOnce();
        assertThat(row()).containsEntry("STATUS", "STOPPED");
        assertThat(queriedAs).isNull();
    }

    @Test
    @DisplayName("선점이 만료되면 다른 작업자가 가져가고, 늦게 끝난 앞 작업자는 결과를 쓰지 못한다. 세 번 멈추면 실패로 끝낸다")
    void lease() {
        store.enqueue("a1", "r1", LocalDateTime.of(2026, 12, 23, 7, 0));
        AgentRunStore.Run first = store.claim().orElseThrow();
        assertThat(store.claim()).isEmpty();
        jdbc.update("UPDATE " + S + "TB_MCM_AGENT_RUN SET LEASE_UNTIL = LEASE_UNTIL - INTERVAL '1' HOUR");
        AgentRunStore.Run second = store.claim().orElseThrow();
        assertThat(second.abortCnt()).isEqualTo(1);
        runner.run(first);
        assertThat(row()).containsEntry("STATUS", "RUN");
        assertThat(count("TB_MCM_AGENT_RESULT")).isZero();
        runner.run(second);
        assertThat(row()).containsEntry("STATUS", "DONE");
        assertThat(count("TB_MCM_AGENT_RESULT")).isEqualTo(1);

        jdbc.update("UPDATE " + S + "TB_MCM_AGENT_RUN SET STATUS = 'RUN', ABORT_CNT = 2, LEASE_UNTIL = STARTED_AT - INTERVAL '1' HOUR");
        runner.run(store.claim().orElseThrow());
        assertThat(row()).containsEntry("STATUS", "FAIL");
    }

    @Test
    @DisplayName("보관 기간이 지난 실행과 결과를 지운다. 대기 중인 실행과 사용량은 남긴다")
    void purge() {
        runOnce();
        store.enqueue("a1", "r2", LocalDateTime.of(2020, 1, 1, 7, 0));
        assertThat(store.purge(90)).isZero();
        jdbc.update("UPDATE " + S + "TB_MCM_AGENT_RUN SET SCHED_AT = SCHED_AT - INTERVAL '3' YEAR WHERE RUN_ID <> 'r2'");
        assertThat(store.purge(90)).isEqualTo(1);
        assertThat(count("TB_MCM_AGENT_RESULT")).isZero();
        assertThat(count("TB_MCM_AGENT_RESULT_USER")).isZero();
        assertThat(count("TB_MCM_AGENT_RUN")).isEqualTo(1);
        assertThat(count("TB_MCM_AI_USAGE")).isEqualTo(1);
    }
}
