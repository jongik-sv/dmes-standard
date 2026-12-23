package com.dongkuk.dmes.mcm.oracheck;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.dongkuk.dmes.mcm.ai.agent.store.AgentRunStore;
import com.dongkuk.dmes.mcm.job.server.AgentRunQueue;
import com.dongkuk.dmes.mcm.job.server.ClaimedBatch;
import com.dongkuk.dmes.mcm.job.server.JobDispatchScope;
import com.dongkuk.dmes.mcm.job.server.JobDispatchService;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataRetrievalFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.support.TransactionTemplate;

/** 예약 판정의 AI 예약(JOB_KIND='AGENT') 분기 — 접수 기록과 대기 행이 한 트랜잭션이고, 모듈 호출 목록에는 들어가지 않는다. */
@SpringJUnitConfig(OraCheckJpaConfig.class)
class AgentDispatchOraTest {

    private static final String NOW_SQL = "CAST(SYSTIMESTAMP AT TIME ZONE 'Asia/Seoul' AS TIMESTAMP)";
    /** 시험하는 동안 다시 오지 않는 반복 일정. 일·월을 모두 고정한 식은 「한 번」 이라 쓰지 않는다. */
    private static final String MONTHLY = "0 0 1 * *";
    private static final String ONCE = "0 0 1 1 *";
    private static final DateTimeFormatter DD = DateTimeFormatter.ofPattern("yyyyMMdd");

    @Autowired DataSource dataSource;
    @Autowired JdbcTemplate jdbc;
    private AgentRunStore store;
    private JobDispatchService service;
    private TransactionTemplate tx;

    @BeforeEach
    void setUp() {
        clean();
        store = new AgentRunStore(dataSource, "MCMAPUSER");
        service = new JobDispatchService(dataSource, "MCMAPUSER", store);
        tx = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
        JobDispatchScope.open();
    }

    @AfterEach
    void clean() {
        JobDispatchScope.close();
        for (String t : List.of("TB_MCM_AGENT_RUN", "TB_MCM_AGENT_RECV", "TB_MCM_AGENT_JOB", "TB_MCM_JOB_RUN", "TB_MCM_JOB_DEF")) jdbc.update("DELETE FROM MCMAPUSER." + t);
    }

    private void def(String jobId, String cron, String misfire, String nextExpr) {
        jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_JOB_DEF (JOB_ID, MODULE_CD, JOB_NM, JOB_KIND, SERVICE_ID, ACTION, CRON_EXPR, USE_YN, TIMEOUT_SEC, NEXT_RUN_AT, "
                + "OWNER_TP, MISFIRE_RUN_YN) VALUES (?, 'MCM', '이름 ' || ?, 'AGENT', 'jobAgent', 'run', ?, 'Y', 600, " + nextExpr + ", 'USER', ?)",
                jobId, jobId, cron, misfire);
    }

    private void agent(String jobId, String cron, String misfire, String nextExpr) {
        def(jobId, cron, misfire, nextExpr);
        jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_AGENT_JOB (JOB_ID, OWNER_USR_ID, RPT_ID) VALUES (?, 'userA', 'jobRunDaily')", jobId);
    }

    private ClaimedBatch claim() {
        return tx.execute(s -> service.claimDue(50, "Y"));
    }

    private int count(String table, String where) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM MCMAPUSER." + table + " WHERE " + where, Integer.class);
    }

    private LocalDateTime dbNow() {
        return jdbc.queryForObject("SELECT " + NOW_SQL + " FROM DUAL", Timestamp.class).toLocalDateTime();
    }

    @Test
    @DisplayName("같은 시각 20건을 한 번에 접수한다 — 건너뜀 0, 모듈 호출 0, 접수 기록과 대기 행의 RUN_ID 가 같다")
    void burst() {
        for (int i = 0; i < 20; i++) agent("a" + i, MONTHLY, "Y", NOW_SQL + " - INTERVAL '5' SECOND");
        ClaimedBatch batch = claim();
        assertThat(batch.runs()).isEmpty();
        assertThat(count("TB_MCM_JOB_RUN", "STATUS = 'OK' AND TRIGGER_TP = 'S' AND ENDED_AT IS NOT NULL")).isEqualTo(20);
        assertThat(count("TB_MCM_AGENT_RUN", "STATUS = 'WAIT' AND OWNER_USR_ID = 'userA'")).isEqualTo(20);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM MCMAPUSER.TB_MCM_JOB_RUN A, MCMAPUSER.TB_MCM_AGENT_RUN B WHERE A.RUN_ID = B.RUN_ID AND A.JOB_ID = B.JOB_ID",
                Integer.class)).isEqualTo(20);
        assertThat(claim().runs()).isEmpty();
        assertThat(count("TB_MCM_AGENT_RUN", "1 = 1")).isEqualTo(20);
    }

    @Test
    @DisplayName("대상일은 회차 시각의 전날이다. 접수 때의 작업 이름과 양식을 남긴다")
    void baseDate() {
        agent("a1", MONTHLY, "Y", NOW_SQL + " - INTERVAL '5' SECOND");
        claim();
        Map<String, Object> r = jdbc.queryForMap("SELECT * FROM MCMAPUSER.TB_MCM_AGENT_RUN");
        LocalDate slot = ((Timestamp) r.get("SCHED_AT")).toLocalDateTime().toLocalDate();
        assertThat(r).containsEntry("BASE_DD", DD.format(slot.minusDays(1))).containsEntry("JOB_NM", "이름 a1").containsEntry("RPT_ID", "jobRunDaily");
    }

    @Test
    @DisplayName("며칠 멈췄다 켜지면 마지막 회차 하나만 접수한다 — 대상일은 처음 놓친 날이 아니라 마지막 회차의 전날")
    void outage() {
        agent("a1", "0 0 * * *", "Y", "TRUNC(" + NOW_SQL + ") - INTERVAL '4' DAY");
        claim();
        assertThat(count("TB_MCM_AGENT_RUN", "1 = 1")).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT BASE_DD FROM MCMAPUSER.TB_MCM_AGENT_RUN", String.class)).isEqualTo(DD.format(dbNow().toLocalDate().minusDays(1)));
        assertThat(jdbc.queryForObject("SELECT TRIGGER_TP FROM MCMAPUSER.TB_MCM_JOB_RUN", String.class)).isEqualTo("C");
    }

    @Test
    @DisplayName("앞 회차가 대기·실행 중이면 새 회차를 건너뛴다")
    void overlap() {
        agent("a1", MONTHLY, "Y", NOW_SQL + " - INTERVAL '5' SECOND");
        claim();
        jdbc.update("UPDATE MCMAPUSER.TB_MCM_JOB_DEF SET NEXT_RUN_AT = " + NOW_SQL + " - INTERVAL '2' SECOND");
        claim();
        assertThat(count("TB_MCM_AGENT_RUN", "1 = 1")).isEqualTo(1);
        assertThat(count("TB_MCM_JOB_RUN", "STATUS = 'SKIP'")).isEqualTo(1);
    }

    @Test
    @DisplayName("대기열이 없으면(기능 꺼짐) 선점하지 않고 그대로 둔다. 다른 유형은 선점한다")
    void featureOff() {
        agent("a1", MONTHLY, "Y", NOW_SQL + " - INTERVAL '5' SECOND");
        JobDispatchService off = new JobDispatchService(dataSource, "MCMAPUSER");
        assertThat(tx.execute(s -> off.claimDue(50, "Y")).runs()).isEmpty();
        assertThat(count("TB_MCM_JOB_RUN", "1 = 1")).isZero();
        assertThat(off.claimManual("a1", "userA", Map.of()).rejectReason()).contains("꺼져");
    }

    @Test
    @DisplayName("예약 상세가 없으면 정의 오류로 닫고 대기 행을 만들지 않는다")
    void broken() {
        def("a1", MONTHLY, "Y", NOW_SQL + " - INTERVAL '5' SECOND");
        claim();
        assertThat(count("TB_MCM_AGENT_RUN", "1 = 1")).isZero();
        assertThat(jdbc.queryForObject("SELECT STATUS || ' ' || MSG FROM MCMAPUSER.TB_MCM_JOB_RUN", String.class)).startsWith("FAIL").contains("AI 예약 상세");
    }

    private JobDispatchService failingWith(RuntimeException error) {
        return new JobDispatchService(dataSource, "MCMAPUSER", new AgentRunQueue() {
            @Override public boolean exists(String jobId) { return true; }
            @Override public boolean busy(String jobId) { return false; }
            @Override public void enqueue(String jobId, String runId, LocalDateTime slotAt) { throw error; }
        });
    }

    @Test
    @DisplayName("대기 행을 넣지 못하면 정상 접수로 남지 않는다 — DB 오류는 묶음을 롤백하고, 그 밖의 오류는 실패로 닫는다")
    void enqueueFailure() {
        agent("a1", MONTHLY, "Y", NOW_SQL + " - INTERVAL '5' SECOND");
        JobDispatchService db = failingWith(new DataRetrievalFailureException("DB 오류"));
        assertThatThrownBy(() -> tx.execute(s -> db.claimDue(50, "Y"))).hasMessageContaining("DB 오류");
        assertThat(count("TB_MCM_JOB_RUN", "1 = 1")).isZero();

        JobDispatchService other = failingWith(new IllegalStateException("대기열 오류"));
        assertThat(tx.execute(s -> other.claimDue(50, "Y")).runs()).isEmpty();
        assertThat(jdbc.queryForList("SELECT STATUS FROM MCMAPUSER.TB_MCM_JOB_RUN", String.class)).containsExactly("FAIL");
        assertThat(count("TB_MCM_AGENT_RUN", "1 = 1")).isZero();

        jdbc.update("DELETE FROM MCMAPUSER.TB_MCM_JOB_RUN");
        assertThatThrownBy(() -> other.claimManual("a1", "userA", Map.of())).hasMessageContaining("대기열 오류");
        assertThat(count("TB_MCM_JOB_RUN", "1 = 1")).isZero();
    }

    @Test
    @DisplayName("지금 실행도 대기열에 넣고 실행 ID 를 돌려준다. 실행 중이면 거절한다")
    void manual() {
        agent("a1", MONTHLY, "Y", NOW_SQL + " + INTERVAL '1' HOUR");
        JobDispatchService.ManualClaim c = service.claimManual("a1", "userA", Map.of());
        assertThat(c.rejectReason()).isNull();
        assertThat(c.request()).isNull();
        assertThat(count("TB_MCM_AGENT_RUN", "RUN_ID = '" + c.queuedRunId() + "' AND STATUS = 'WAIT'")).isEqualTo(1);
        assertThat(count("TB_MCM_JOB_RUN", "RUN_ID = '" + c.queuedRunId() + "' AND STATUS = 'OK' AND TRIGGER_TP = 'M' AND REQ_USR_ID = 'userA'")).isEqualTo(1);
        assertThat(service.claimManual("a1", "userA", Map.of()).rejectReason()).contains("이미 실행 중");
    }

    private String useYn(String jobId) {
        return jdbc.queryForObject("SELECT USE_YN FROM MCMAPUSER.TB_MCM_JOB_DEF WHERE JOB_ID = ?", String.class, jobId);
    }

    @Test
    @DisplayName("한 번만 실행 — 접수하면서 꺼지고, 다음 판정에서 다시 실행되지 않는다. 실행한 시각은 그대로 남는다")
    void onceRunsOnce() {
        agent("a1", ONCE, "Y", NOW_SQL + " - INTERVAL '5' SECOND");
        LocalDateTime slot = jdbc.queryForObject("SELECT NEXT_RUN_AT FROM MCMAPUSER.TB_MCM_JOB_DEF", Timestamp.class).toLocalDateTime();
        claim();
        assertThat(count("TB_MCM_AGENT_RUN", "STATUS = 'WAIT'")).isEqualTo(1);
        assertThat(useYn("a1")).isEqualTo("N");
        assertThat(jdbc.queryForObject("SELECT NEXT_RUN_AT FROM MCMAPUSER.TB_MCM_JOB_DEF", Timestamp.class).toLocalDateTime()).isEqualTo(slot);
        claim();
        assertThat(count("TB_MCM_AGENT_RUN", "1 = 1")).isEqualTo(1);
    }

    @Test
    @DisplayName("한 번만 실행 — 서버가 꺼져 놓쳤으면 켜진 뒤 한 번 실행하고 끈다. 대상일은 예약한 날의 전날이다")
    void onceMissed() {
        agent("a1", ONCE, "Y", NOW_SQL + " - INTERVAL '3' DAY");
        claim();
        assertThat(jdbc.queryForObject("SELECT BASE_DD FROM MCMAPUSER.TB_MCM_AGENT_RUN", String.class)).isEqualTo(DD.format(dbNow().toLocalDate().minusDays(4)));
        assertThat(useYn("a1")).isEqualTo("N");
    }

    @Test
    @DisplayName("한 번만 실행 — 건너뛰거나 정의 오류로 닫아도 꺼진다(다음 해에 다시 실행되지 않는다)")
    void onceClosedAlways() {
        agent("late", ONCE, "N", NOW_SQL + " - INTERVAL '3' DAY");
        def("broken", ONCE, "Y", NOW_SQL + " - INTERVAL '5' SECOND");
        claim();
        assertThat(count("TB_MCM_AGENT_RUN", "1 = 1")).isZero();
        assertThat(useYn("late")).isEqualTo("N");
        assertThat(useYn("broken")).isEqualTo("N");
    }

    @Test
    @DisplayName("AI 예약이 아닌 작업은 일·월을 고정한 식이어도 켜진 채 다음 해로 넘어간다")
    void yearlyJobStaysOn() {
        def("y1", ONCE, "Y", NOW_SQL + " - INTERVAL '5' SECOND");
        jdbc.update("UPDATE MCMAPUSER.TB_MCM_JOB_DEF SET JOB_KIND = 'BPMN', SERVICE_ID = 'dmaDailyClose' WHERE JOB_ID = 'y1'");
        assertThat(claim().runs()).hasSize(1);
        assertThat(useYn("y1")).isEqualTo("Y");
        assertThat(count("TB_MCM_JOB_DEF", "NEXT_RUN_AT > " + NOW_SQL)).isEqualTo(1);
    }

    @Test
    @DisplayName("「지금 실행」 은 한 번만 실행하는 예약을 끄지 않는다 — 예약한 시각에도 실행된다")
    void manualKeepsOnce() {
        agent("a1", ONCE, "Y", NOW_SQL + " + INTERVAL '1' HOUR");
        assertThat(service.claimManual("a1", "userA", Map.of()).queuedRunId()).isNotNull();
        assertThat(useYn("a1")).isEqualTo("Y");
    }
}
