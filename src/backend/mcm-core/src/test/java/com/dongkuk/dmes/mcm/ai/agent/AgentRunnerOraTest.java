package com.dongkuk.dmes.mcm.ai.agent;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.cactus.security.context.UserContextHolder;
import com.dongkuk.dmes.mcm.ai.agent.doc.DocQueries;
import com.dongkuk.dmes.mcm.ai.agent.doc.DocReports;
import com.dongkuk.dmes.mcm.ai.agent.doc.DocSources;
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
        ReportWriter writer = new ReportWriter(new AgentLlm(llm, "qwen", null));
        DocQueries docQueries = new DocQueries(new DocSources(queries, null));
        runner = new AgentRunner(store, access, new AgentReports(List.of(new JobRunDailyReport())), queries, writer, new DocReports(docQueries, writer));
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
    @DisplayName("담당자로 조회해 결과를 저장하고, 담당자와 받는 사용자에게 전달한다. 사용량은 담당자와 부서로 남긴다")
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

    private static final String DOC = """
            {"title":"사용자 현황","queries":[{"id":"total","title":"합계","source":"report/%s","params":{"fromDt":"prevMonthStart"},"columns":[{"key":"USER_CNT","label":"사용자","fmt":"int","agg":"count"},{"key":"ME_ID","label":"나","fmt":"text","agg":"max","of":"ME_ID"}]}],
             "pages":[{"title":"요약","blocks":[{"type":"kpi","items":[{"label":"사용자","value":"{{total.USER_CNT}}","unit":"명"}]},{"type":"text","items":["조회한 사람은 {{total.ME_ID}}입니다."]}]}]}
            """;
    private static final String DOC_SQL = "SELECT USER_ID, :userId AS ME_ID FROM MCMAPUSER.TB_MCM_SEC_USER WHERE USER_ID = 'userA' AND :fromDt IS NOT NULL";

    private void composed(String sql, int maxRows) {
        sql(sql, maxRows);
        jdbc.update("UPDATE " + S + "TB_MCM_AGENT_JOB SET RPT_ID = 'AI_DOC', PLAN_JSON = ?", DOC.formatted(QUERY));
        jdbc.update("DELETE FROM " + S + "TB_MCM_AGENT_RECV");
    }

    @Test
    @DisplayName("AI 가 구성한 보고서 — 고른 맞춤 레포트를 담당자로 조회해 값을 채우고, 쓴 자료·조건·행 수를 적는다. AI 문장이 없어도 완료다")
    void composedDone() {
        composed(DOC_SQL, 1000);
        reply = "안녕";
        runOnce();
        assertThat(row()).containsEntry("STATUS", "DONE");
        assertThat(queriedAs).isEqualTo("userA");
        Map<String, Object> r = jdbc.queryForMap("SELECT TITLE, QUERY_ID, MODEL_NM, TO_CHAR(REPORT_JSON) P FROM " + S + "TB_MCM_AGENT_RESULT");
        assertThat(r).containsEntry("QUERY_ID", "AI_DOC").containsEntry("MODEL_NM", null);
        assertThat((String) r.get("TITLE")).startsWith("사용자 현황 20");
        String since = java.time.LocalDate.now(ZoneId.of("Asia/Seoul")).minusMonths(1).withDayOfMonth(1).toString();
        assertThat((String) r.get("P")).contains("조회한 사람은 userA입니다.", "\"text\":\"1\"", "\"author\":\"사용자A\"", "자료: 맞춤 레포트 「이력」 · 조회 조건 fromDt " + since + ", toDt 전체 · 1행");
        assertThat(jdbc.queryForList("SELECT USER_ID FROM " + S + "TB_MCM_AGENT_RESULT_USER", String.class)).containsExactly("userA");
    }

    @Test
    @DisplayName("AI 가 구성한 보고서 — 그때 쓴 요청·프롬프트·구성을 결과에 남긴다. 수치가 모두 0 이면 자료가 없다고 알린다")
    void composedKept() {
        composed(DOC_SQL.replace("'userA'", "'없는사람'"), 1000);
        jdbc.update("UPDATE " + S + "TB_MCM_AGENT_JOB SET REQ_TXT = '사용자 수', PROMPT_TXT = '- 목적', ADD_PROMPT_TXT = '더'");
        runOnce();
        assertThat(row()).containsEntry("STATUS", "DONE").containsEntry("MSG", AgentRunner.NOTHING);
        jdbc.update("UPDATE " + S + "TB_MCM_AGENT_JOB SET REQ_TXT = '바꿈', PROMPT_TXT = NULL, ADD_PROMPT_TXT = NULL, PLAN_JSON = '{}'");
        Map<String, Object> r = jdbc.queryForMap("SELECT REQ_TXT, TO_CHAR(PROMPT_TXT) PROMPT_TXT, ADD_PROMPT_TXT, TO_CHAR(PLAN_JSON) PLAN_JSON FROM " + S + "TB_MCM_AGENT_RESULT");
        assertThat(r).containsEntry("REQ_TXT", "사용자 수").containsEntry("PROMPT_TXT", "- 목적").containsEntry("ADD_PROMPT_TXT", "더");
        assertThat((String) r.get("PLAN_JSON")).contains("report/" + QUERY);
    }

    @Test
    @DisplayName("AI 가 구성한 보고서 — 최대 행 수를 넘은 자료로는 만들지 않는다. 할당이 빠지면 예약을 중지하고, 조회문으로 만든 예전 구성은 조회하지 않는다")
    void composedRefused() {
        composed("SELECT LEVEL AS USER_ID, 'x' AS ME_ID FROM DUAL WHERE :fromDt IS NOT NULL CONNECT BY LEVEL <= 5", 2);
        runOnce();
        assertThat(row()).containsEntry("STATUS", "WAIT").extracting("MSG").asString().contains("최대 2행을 넘어 합계를 낼 수 없습니다");
        assertThat(count("TB_MCM_AGENT_RESULT")).isZero();

        jdbc.update("DELETE FROM " + S + "TB_MCM_AGENT_RUN");
        jdbc.update("DELETE FROM " + S + "TB_MCM_USRQ_ASSIGN");
        queriedAs = null;
        runOnce();
        assertThat(row()).containsEntry("STATUS", "BLOCKED").extracting("MSG").asString().contains("할당되어 있지 않습니다");
        assertThat(jdbc.queryForObject("SELECT USE_YN FROM " + S + "TB_MCM_JOB_DEF", String.class)).isEqualTo("N");

        jdbc.update("DELETE FROM " + S + "TB_MCM_AGENT_RUN");
        jdbc.update("UPDATE " + S + "TB_MCM_AGENT_JOB SET PLAN_JSON = ?", DOC.formatted(QUERY).replace("\"source\":\"report/" + QUERY + "\"", "\"sql\":\"SELECT 1 AS USER_CNT, 'x' AS ME_ID FROM DUAL\""));
        runOnce();
        assertThat(row()).containsEntry("STATUS", "FAIL").extracting("MSG").asString().contains("다시 구성해 주세요");
        assertThat(queriedAs).as("조회하지 않았다").isNull();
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
