package com.dongkuk.dmes.mcm.ai.agent.store;

import com.dongkuk.dmes.mcm.job.server.AgentRunQueue;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import javax.sql.DataSource;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * AI 예약의 대기·실행·결과 SQL(설계 2026-12-23-ai-scheduled-tasks §4.3·§7).
 * <ul>
 *   <li>{@link AgentRunQueue} 메서드는 부른 쪽(예약 판정) 트랜잭션에 합류한다 — 자기 트랜잭션을 열지 않는다.</li>
 *   <li>작업자가 쓰는 메서드는 짧은 자기 트랜잭션으로 커밋한다. 조회와 AI 호출을 기다리는 동안 잠금을 쥐지 않는다.</li>
 *   <li>선점은 VER 를 조건으로 한 UPDATE 다. 갱신 행이 0 이면 다른 작업자가 먼저 가져갔거나 선점이 만료돼 빼앗긴 것이라 결과를 쓰지 않는다.</li>
 * </ul>
 */
public class AgentRunStore implements AgentRunQueue {

    /** 선점한 실행 한 건. {@code ver} 는 이 작업자가 가진 선점의 표다. */
    public record Run(String runId, String jobId, String jobNm, String ownerUsrId, String rptId, LocalDate baseDate, int holdCnt, int failCnt, int abortCnt,
                      long ver) {}

    /** 저장할 결과. */
    public record Result(String title, String queryId, String colsJson, String rowsJson, String factsJson, String reportJson, int rowCnt, String modelNm, Doc doc) {
        /** 고정 양식의 결과 — 구성이 없다. */
        public Result(String title, String queryId, String colsJson, String rowsJson, String factsJson, String reportJson, int rowCnt, String modelNm) {
            this(title, queryId, colsJson, rowsJson, factsJson, reportJson, rowCnt, modelNm, null);
        }
    }

    /** 저장된 보고서 구성과 그것을 만든 요청·프롬프트. */
    public record Doc(String planJson, String request, String prompt, String extra, String ownerNm, LocalDateTime now) {}

    /** 보고서 구성 호출의 사용량 REF_ID(실행이 아니라 등록할 때 쓴다). */
    public static final String REF_DRAFT = "DRAFT";
    public static final String DONE = "DONE";
    public static final String DONE_NOAI = "DONE_NOAI";
    public static final String NO_DATA = "NO_DATA";
    public static final String BLOCKED = "BLOCKED";
    public static final String STOPPED = "STOPPED";
    public static final String FAIL = "FAIL";

    public static final String CFG_STOP = "STOP_YN";
    public static final String CFG_MAX_JOB = "MAX_JOB_PER_USER";
    public static final String CFG_KEEP_DAYS = "KEEP_DAYS";

    static final int LEASE_MIN = 10;
    private static final int CLAIM_CANDIDATES = 10;
    private static final int MSG_MAX = 500;
    private static final String PGM = "aiAgent";
    private static final Pattern SCHEMA = Pattern.compile("^[A-Za-z][A-Za-z0-9_$#]{0,29}$");
    private static final DateTimeFormatter DD = DateTimeFormatter.ofPattern("yyyyMMdd");
    private static final String NOW = "CAST(SYSTIMESTAMP AT TIME ZONE 'Asia/Seoul' AS TIMESTAMP)";

    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final String s;

    public AgentRunStore(DataSource dataSource, String schema) {
        if (schema == null || !SCHEMA.matcher(schema).matches()) throw new IllegalArgumentException("dmes.job.schema 는 식별자여야 합니다");
        this.jdbc = new JdbcTemplate(dataSource);
        this.tx = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.s = schema + ".";
    }

    // ── 대기열(판정 트랜잭션에 합류) ─────────────────────────────────

    @Override
    public boolean exists(String jobId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + s + "TB_MCM_AGENT_JOB WHERE JOB_ID = ?", Integer.class, jobId) > 0;
    }

    @Override
    public boolean busy(String jobId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + s + "TB_MCM_AGENT_RUN WHERE JOB_ID = ? AND STATUS IN ('WAIT', 'RUN')", Integer.class, jobId) > 0;
    }

    @Override
    public void enqueue(String jobId, String runId, LocalDateTime slotAt) {
        int n = jdbc.update("""
                INSERT INTO %1$sTB_MCM_AGENT_RUN
                       (RUN_ID, JOB_ID, JOB_NM, OWNER_USR_ID, RPT_ID, SCHED_AT, BASE_DD, STATUS, NEXT_TRY_AT, VER,
                        C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID)
                SELECT ?, A.JOB_ID, B.JOB_NM, A.OWNER_USR_ID, A.RPT_ID, ?, ?, 'WAIT', %2$s, 0,
                       'SCHEDULER', %2$s, 'jobDispatch', '%3$s', 'SCHEDULER', %2$s, 'jobDispatch', '%3$s'
                FROM   %1$sTB_MCM_AGENT_JOB A
                     , %1$sTB_MCM_JOB_DEF B
                WHERE  A.JOB_ID = ?
                AND    B.JOB_ID = A.JOB_ID
                """.formatted(s, NOW, PGM), runId, Timestamp.valueOf(slotAt), DD.format(slotAt.toLocalDate().minusDays(1)), jobId);
        if (n != 1) throw new IllegalStateException("AI 예약 대기 행을 넣지 못했습니다");
    }

    // ── 작업자 ───────────────────────────────────────────────────────

    /** 실행할 행 하나를 선점한다. 대기 시각이 지난 WAIT 와 선점이 만료된 RUN(실행하던 서버가 멈춤)을 오래된 순서로 본다. */
    public Optional<Run> claim() {
        List<Map<String, Object>> candidates = jdbc.queryForList("""
                SELECT A.RUN_ID, A.VER
                FROM   %1$sTB_MCM_AGENT_RUN A
                WHERE  (A.STATUS = 'WAIT' AND A.NEXT_TRY_AT <= %2$s)
                OR     (A.STATUS = 'RUN' AND A.LEASE_UNTIL < %2$s)
                ORDER BY A.NEXT_TRY_AT, A.RUN_ID
                FETCH FIRST %3$d ROWS ONLY
                """.formatted(s, NOW, CLAIM_CANDIDATES));
        for (Map<String, Object> c : candidates) {
            String runId = (String) c.get("RUN_ID");
            long ver = ((Number) c.get("VER")).longValue();
            Integer n = tx.execute(st -> jdbc.update("""
                    UPDATE %1$sTB_MCM_AGENT_RUN
                    SET    ABORT_CNT = ABORT_CNT + CASE WHEN STATUS = 'RUN' THEN 1 ELSE 0 END
                         , STATUS = 'RUN'
                         , STEP_CD = NULL
                         , LEASE_UNTIL = %2$s + NUMTODSINTERVAL(%3$d, 'MINUTE')
                         , STARTED_AT = NVL(STARTED_AT, %2$s)
                         , U_AT = %2$s, U_USR_ID = 'SCHEDULER', U_SVC_ID = 'aiAgentRun', U_PGM_ID = '%4$s', VER = VER + 1
                    WHERE  RUN_ID = ?
                    AND    VER = ?
                    AND    STATUS IN ('WAIT', 'RUN')
                    """.formatted(s, NOW, LEASE_MIN, PGM), runId, ver));
            if (n != null && n == 1) return Optional.of(load(runId, ver + 1));
        }
        return Optional.empty();
    }

    private Run load(String runId, long ver) {
        return jdbc.queryForObject("""
                SELECT A.JOB_ID, A.JOB_NM, A.OWNER_USR_ID, A.RPT_ID, A.BASE_DD, A.HOLD_CNT, A.FAIL_CNT, A.ABORT_CNT
                FROM   %sTB_MCM_AGENT_RUN A
                WHERE  A.RUN_ID = ?
                """.formatted(s), (rs, i) -> new Run(runId, rs.getString("JOB_ID"), rs.getString("JOB_NM"), rs.getString("OWNER_USR_ID"),
                rs.getString("RPT_ID"), LocalDate.parse(rs.getString("BASE_DD"), DD), rs.getInt("HOLD_CNT"), rs.getInt("FAIL_CNT"),
                rs.getInt("ABORT_CNT"), ver), runId);
    }

    /** AI 가 구성한 보고서의 구성·담당자 이름과 지금 시각. 예약이 지워졌으면 비어 있다. */
    public Optional<Doc> doc(String jobId) {
        return jdbc.query("""
                SELECT A.PLAN_JSON, A.REQ_TXT, A.PROMPT_TXT, A.ADD_PROMPT_TXT, NVL(B.USER_NM, A.OWNER_USR_ID) OWNER_NM, %2$s NOW_AT
                FROM   %1$sTB_MCM_AGENT_JOB A
                     , %1$sTB_MCM_SEC_USER B
                WHERE  A.JOB_ID = ?
                AND    B.USER_ID(+) = A.OWNER_USR_ID
                """.formatted(s, NOW), (rs, i) -> new Doc(rs.getString("PLAN_JSON"), rs.getString("REQ_TXT"), rs.getString("PROMPT_TXT"),
                        rs.getString("ADD_PROMPT_TXT"), rs.getString("OWNER_NM"), rs.getTimestamp("NOW_AT").toLocalDateTime()), jobId)
                .stream().findFirst();
    }

    /** 오늘 이 사용자가 보고서 구성에 쓴 AI 호출 수. */
    public int draftCallsToday(String userId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + s + "TB_MCM_AI_USAGE WHERE USER_ID = ? AND REF_ID = '" + REF_DRAFT + "' AND USED_AT >= TRUNC(" + NOW + ")",
                Integer.class, userId);
    }

    /** 화면에 보일 진행 단계. 선점의 표(VER)는 바꾸지 않는다. */
    public void step(Run run, String stepCd) {
        tx.executeWithoutResult(st -> jdbc.update("UPDATE " + s + "TB_MCM_AGENT_RUN SET STEP_CD = ? WHERE RUN_ID = ? AND VER = ? AND STATUS = 'RUN'",
                stepCd, run.runId(), run.ver()));
    }

    /** 마감 전이라 {@code delayMin} 분 뒤 다시 확인한다. */
    public boolean hold(Run run, int delayMin, String msg) {
        return retry(run, "HOLD_CNT", delayMin, msg);
    }

    /** 조회 오류라 {@code delayMin} 분 뒤 다시 실행한다. */
    public boolean retryAfterFail(Run run, int delayMin, String msg) {
        return retry(run, "FAIL_CNT", delayMin, msg);
    }

    private boolean retry(Run run, String counter, int delayMin, String msg) {
        return Boolean.TRUE.equals(tx.execute(st -> jdbc.update("""
                UPDATE %1$sTB_MCM_AGENT_RUN
                SET    STATUS = 'WAIT', STEP_CD = NULL, LEASE_UNTIL = NULL
                     , %3$s = %3$s + 1
                     , NEXT_TRY_AT = %2$s + NUMTODSINTERVAL(?, 'MINUTE')
                     , MSG = ?
                     , U_AT = %2$s, VER = VER + 1
                WHERE  RUN_ID = ?
                AND    VER = ?
                AND    STATUS = 'RUN'
                """.formatted(s, NOW, counter), delayMin, cut(msg), run.runId(), run.ver()) == 1));
    }

    /** 결과 없이 끝낸다. 담당자의 결과함에 안내로 보인다. {@code stopJob} 이면 예약도 중지한다(권한이 빠진 경우). */
    public boolean finish(Run run, String status, String msg, boolean stopJob) {
        return Boolean.TRUE.equals(tx.execute(st -> {
            if (!close(run, status, msg)) return false;
            deliver(run.runId(), List.of(run.ownerUsrId()));
            if (stopJob) {
                jdbc.update("UPDATE " + s + "TB_MCM_JOB_DEF SET USE_YN = 'N', U_AT = " + NOW + ", U_USR_ID = 'SCHEDULER', U_PGM_ID = '" + PGM
                        + "', VER = VER + 1 WHERE JOB_ID = ?", run.jobId());
            }
            return true;
        }));
    }

    /** 결과를 저장하고 받는 사용자에게 전달한다. 선점을 빼앗겼으면 아무것도 쓰지 않고 false. */
    public boolean complete(Run run, String status, String msg, Result r) {
        return Boolean.TRUE.equals(tx.execute(st -> {
            if (!close(run, status, msg)) return false;
            Doc d = r.doc();
            jdbc.update("""
                    INSERT INTO %1$sTB_MCM_AGENT_RESULT
                           (RUN_ID, TITLE, QUERY_ID, COLS_JSON, ROWS_JSON, FACTS_JSON, REPORT_JSON, ROW_CNT, MODEL_NM,
                            REQ_TXT, PROMPT_TXT, ADD_PROMPT_TXT, PLAN_JSON, VER,
                            C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'SCHEDULER', %2$s, 'aiAgentRun', '%3$s', 'SCHEDULER', %2$s, 'aiAgentRun', '%3$s')
                    """.formatted(s, NOW, PGM),
                    new Object[]{run.runId(), r.title(), r.queryId(), r.colsJson(), r.rowsJson(), r.factsJson(), r.reportJson(), r.rowCnt(), r.modelNm(),
                            d == null ? null : d.request(), d == null ? null : d.prompt(), d == null ? null : d.extra(), d == null ? null : d.planJson()},
                    new int[]{Types.VARCHAR, Types.VARCHAR, Types.VARCHAR, Types.CLOB, Types.CLOB, Types.CLOB, Types.CLOB, Types.INTEGER, Types.VARCHAR,
                            Types.VARCHAR, Types.CLOB, Types.VARCHAR, Types.CLOB});
            deliver(run.runId(), receivers(run));
            return true;
        }));
    }

    private boolean close(Run run, String status, String msg) {
        return jdbc.update("""
                UPDATE %1$sTB_MCM_AGENT_RUN
                SET    STATUS = ?, MSG = ?, LEASE_UNTIL = NULL, ENDED_AT = %2$s, U_AT = %2$s, VER = VER + 1
                WHERE  RUN_ID = ?
                AND    VER = ?
                AND    STATUS = 'RUN'
                """.formatted(s, NOW), new Object[]{status, cut(msg), run.runId(), run.ver()},
                new int[]{Types.VARCHAR, Types.VARCHAR, Types.VARCHAR, Types.BIGINT}) == 1;
    }

    /** 담당자와 지정한 받는 사용자. 실행하는 사이 예약이 지워졌으면 담당자만 받는다. */
    private Collection<String> receivers(Run run) {
        List<String> ids = jdbc.queryForList("SELECT USER_ID FROM " + s + "TB_MCM_AGENT_RECV WHERE JOB_ID = ?", String.class, run.jobId());
        java.util.LinkedHashSet<String> out = new java.util.LinkedHashSet<>();
        out.add(run.ownerUsrId());
        out.addAll(ids);
        return out;
    }

    private void deliver(String runId, Collection<String> users) {
        for (String user : users) {
            try {
                jdbc.update("""
                        INSERT INTO %1$sTB_MCM_AGENT_RESULT_USER
                               (RUN_ID, USER_ID, VER, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID)
                        VALUES (?, ?, 0, 'SCHEDULER', %2$s, 'aiAgentRun', '%3$s', 'SCHEDULER', %2$s, 'aiAgentRun', '%3$s')
                        """.formatted(s, NOW, PGM), runId, user);
            } catch (DuplicateKeyException e) {
                // 이미 전달했다
            }
        }
    }

    // ── 설정·사용량·보관 ─────────────────────────────────────────────

    /** 설정 값. 행이 없으면 기본값. */
    public String cfg(String key, String fallback) {
        return jdbc.queryForList("SELECT CFG_VAL FROM " + s + "TB_MCM_AGENT_CFG WHERE CFG_KEY = ?", String.class, key).stream().findFirst().orElse(fallback);
    }

    public int cfgInt(String key, int fallback) {
        try {
            return Integer.parseInt(cfg(key, String.valueOf(fallback)).trim());
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    public boolean stopped() {
        return "Y".equals(cfg(CFG_STOP, "N"));
    }

    /** AI 호출 한 번을 기록한다. 부서는 지금의 소속이다. 질문과 자료는 남기지 않는다. */
    public void usage(String userId, String refId, String modelNm, Long inTok, Long outTok, long elapsedMs, boolean ok) {
        tx.executeWithoutResult(st -> jdbc.update("""
                INSERT INTO %1$sTB_MCM_AI_USAGE
                       (USAGE_ID, USED_AT, USER_ID, DEPT_CD, SRC_TP, REF_ID, MODEL_NM, IN_TOK_CNT, OUT_TOK_CNT, ELAPSED_MS, OK_YN,
                        C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID)
                VALUES (?, %2$s, ?, (SELECT MAX(U.DEPT_CD) FROM %1$sTB_MCM_SEC_USER U WHERE U.USER_ID = ?), 'AGENT', ?, ?, ?, ?, ?, ?,
                        ?, %2$s, 'aiAgentRun', '%3$s', ?, %2$s, 'aiAgentRun', '%3$s')
                """.formatted(s, NOW, PGM),
                new Object[]{UUID.randomUUID().toString(), userId, userId, refId, modelNm, inTok, outTok, elapsedMs, ok ? "Y" : "N", userId, userId},
                new int[]{Types.VARCHAR, Types.VARCHAR, Types.VARCHAR, Types.VARCHAR, Types.VARCHAR, Types.BIGINT, Types.BIGINT, Types.BIGINT, Types.VARCHAR,
                        Types.VARCHAR, Types.VARCHAR}));
    }

    /** 보관 기간이 지난 실행과 결과를 지운다. 끝나지 않은 실행은 두고, 사용량 기록은 지우지 않는다. */
    public int purge(int keepDays) {
        Integer n = tx.execute(st -> {
            String old = " WHERE RUN_ID IN (SELECT A.RUN_ID FROM " + s + "TB_MCM_AGENT_RUN A WHERE A.SCHED_AT < " + NOW
                    + " - NUMTODSINTERVAL(?, 'DAY') AND A.STATUS NOT IN ('WAIT', 'RUN'))";
            jdbc.update("DELETE FROM " + s + "TB_MCM_AGENT_RESULT_USER" + old, keepDays);
            jdbc.update("DELETE FROM " + s + "TB_MCM_AGENT_RESULT" + old, keepDays);
            return jdbc.update("DELETE FROM " + s + "TB_MCM_AGENT_RUN" + old, keepDays);
        });
        return n == null ? 0 : n;
    }

    private static String cut(String msg) {
        return msg == null || msg.length() <= MSG_MAX ? msg : msg.substring(0, MSG_MAX - 1) + "…";
    }
}
