package com.dongkuk.dmes.mcm.ai.agent.store;

import java.sql.Timestamp;
import java.sql.Types;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import javax.sql.DataSource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

/** AI 예약 화면({@code aiAgentJob})의 SQL. 트랜잭션은 OASIS 가 연 것에 합류한다. */
public class AiAgentJobStore {

    /** 목록 조건. {@code owner} 가 null 이면 모든 담당자. */
    public record Filter(String owner, String keyword, String useYn) {}

    /** AI 가 구성하는 보고서의 기본 프롬프트·추가 프롬프트·구성. 고정 양식이면 모두 null. */
    public record DocText(String promptTxt, String addPromptTxt, String planJson) {
        public static final DocText NONE = new DocText(null, null, null);
    }

    static final int LIST_MAX = 500;
    private static final String PGM = "aiAgentJob";
    private static final Pattern SCHEMA = Pattern.compile("^[A-Za-z][A-Za-z0-9_$#]{0,29}$");
    private static final String NOW = "CAST(SYSTIMESTAMP AT TIME ZONE 'Asia/Seoul' AS TIMESTAMP)";

    private final JdbcTemplate jdbc;
    private final NamedParameterJdbcTemplate named;
    private final String s;

    public AiAgentJobStore(DataSource dataSource, String schema) {
        if (schema == null || !SCHEMA.matcher(schema).matches()) throw new IllegalArgumentException("dmes.job.schema 는 식별자여야 합니다");
        this.jdbc = new JdbcTemplate(dataSource);
        this.named = new NamedParameterJdbcTemplate(jdbc);
        this.s = schema + ".";
    }

    public LocalDateTime dbNow() {
        return jdbc.queryForObject("SELECT " + NOW + " FROM DUAL", Timestamp.class).toLocalDateTime();
    }

    // ── 예약 ─────────────────────────────────────────────────────────

    public List<Map<String, Object>> list(Filter f) {
        StringBuilder sql = new StringBuilder("""
                SELECT A.JOB_ID, B.JOB_NM, B.CRON_EXPR, B.USE_YN, B.NEXT_RUN_AT, B.VER, A.OWNER_USR_ID, A.RPT_ID
                     , C.USER_NM OWNER_NM, C.DEPT_CD OWNER_DEPT_CD
                     , D.RUN_ID LAST_RUN_ID, D.STATUS LAST_STATUS, D.MSG LAST_MSG, D.SCHED_AT LAST_SCHED_AT
                     , (SELECT COUNT(*) FROM %1$sTB_MCM_AGENT_RECV E WHERE E.JOB_ID = A.JOB_ID) RECV_CNT
                FROM   %1$sTB_MCM_AGENT_JOB A
                     , %1$sTB_MCM_JOB_DEF B
                     , %1$sTB_MCM_SEC_USER C
                     , (SELECT R.JOB_ID, R.RUN_ID, R.STATUS, R.MSG, R.SCHED_AT
                             , ROW_NUMBER() OVER (PARTITION BY R.JOB_ID ORDER BY R.SCHED_AT DESC, R.RUN_ID) RN
                        FROM   %1$sTB_MCM_AGENT_RUN R) D
                WHERE  B.JOB_ID = A.JOB_ID
                AND    C.USER_ID(+) = A.OWNER_USR_ID
                AND    D.JOB_ID(+) = A.JOB_ID
                AND    D.RN(+) = 1
                """.formatted(s));
        MapSqlParameterSource p = new MapSqlParameterSource();
        if (f.owner() != null) {
            sql.append("AND    A.OWNER_USR_ID = :owner\n");
            p.addValue("owner", f.owner());
        }
        if (f.useYn() != null) {
            sql.append("AND    B.USE_YN = :useYn\n");
            p.addValue("useYn", f.useYn());
        }
        if (f.keyword() != null) {
            sql.append("AND    (UPPER(B.JOB_NM) LIKE :kw OR UPPER(C.USER_NM) LIKE :kw OR UPPER(A.OWNER_USR_ID) LIKE :kw)\n");
            p.addValue("kw", "%" + f.keyword().toUpperCase(java.util.Locale.ROOT).replace("%", "").replace("_", "") + "%");
        }
        sql.append("ORDER BY B.JOB_NM, A.JOB_ID\nFETCH FIRST ").append(LIST_MAX).append(" ROWS ONLY");
        return named.queryForList(sql.toString(), p);
    }

    public Optional<Map<String, Object>> find(String jobId) {
        return jdbc.queryForList("""
                SELECT A.JOB_ID, A.OWNER_USR_ID, A.RPT_ID, A.REQ_TXT, A.PROMPT_TXT, A.ADD_PROMPT_TXT, A.PLAN_JSON, B.JOB_NM, B.CRON_EXPR, B.USE_YN, B.NEXT_RUN_AT, B.VER
                FROM   %1$sTB_MCM_AGENT_JOB A
                     , %1$sTB_MCM_JOB_DEF B
                WHERE  A.JOB_ID = ?
                AND    B.JOB_ID = A.JOB_ID
                """.formatted(s), jobId).stream().findFirst();
    }

    /** 정의 행을 잠근다 — 예약 판정과 같은 행이라, 잠근 뒤 확인한 대기 여부가 지우는 동안 바뀌지 않는다. */
    public void lock(String jobId) {
        jdbc.queryForList("SELECT JOB_ID FROM " + s + "TB_MCM_JOB_DEF WHERE JOB_ID = ? FOR UPDATE WAIT 5", jobId);
    }

    /** 예약 수 상한을 세는 동안 같은 설정 행을 잠근다 — 동시에 등록해도 상한을 넘지 않는다. 시각이 지난 「한 번」 예약은 다시 실행되지 않으므로 세지 않는다. */
    public int countOwnedLocked(String owner) {
        jdbc.queryForList("SELECT CFG_KEY FROM " + s + "TB_MCM_AGENT_CFG WHERE CFG_KEY = ? FOR UPDATE WAIT 5", AgentRunStore.CFG_MAX_JOB);
        return jdbc.queryForObject("""
                SELECT COUNT(*)
                FROM   %1$sTB_MCM_AGENT_JOB A
                     , %1$sTB_MCM_JOB_DEF B
                WHERE  A.OWNER_USR_ID = ?
                AND    B.JOB_ID = A.JOB_ID
                AND    NOT (B.USE_YN = 'N' AND B.NEXT_RUN_AT <= %2$s AND REGEXP_LIKE(B.CRON_EXPR, '^[0-9]+ [0-9]+ [0-9]+ [0-9]+ [*]$'))
                """.formatted(s, NOW), Integer.class, owner);
    }

    public void insert(String jobId, String jobNm, String cron, LocalDateTime nextRunAt, String owner, String rptId, String reqTxt, DocText doc) {
        jdbc.update("""
                INSERT INTO %1$sTB_MCM_JOB_DEF
                       (JOB_ID, MODULE_CD, JOB_NM, JOB_KIND, SERVICE_ID, ACTION, CRON_EXPR, USE_YN, TIMEOUT_SEC, NEXT_RUN_AT, OWNER_TP, MISFIRE_RUN_YN,
                        C_AT, C_USR_ID, C_PGM_ID, C_SVC_ID, U_AT, U_USR_ID, U_PGM_ID, U_SVC_ID, VER)
                VALUES (?, 'MCM', ?, 'AGENT', 'jobAgent', 'run', ?, 'Y', 600, ?, 'USER', 'Y', %2$s, ?, '%3$s', '%3$s', %2$s, ?, '%3$s', '%3$s', 0)
                """.formatted(s, NOW, PGM), jobId, jobNm, cron, Timestamp.valueOf(nextRunAt), owner, owner);
        jdbc.update("""
                INSERT INTO %1$sTB_MCM_AGENT_JOB
                       (JOB_ID, OWNER_USR_ID, RPT_ID, REQ_TXT, PROMPT_TXT, ADD_PROMPT_TXT, PLAN_JSON,
                        VER, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID)
                VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, %2$s, '%3$s', '%3$s', ?, %2$s, '%3$s', '%3$s')
                """.formatted(s, NOW, PGM), new Object[]{jobId, owner, rptId, reqTxt, doc.promptTxt(), doc.addPromptTxt(), doc.planJson(), owner, owner},
                new int[]{Types.VARCHAR, Types.VARCHAR, Types.VARCHAR, Types.VARCHAR, Types.CLOB, Types.VARCHAR, Types.CLOB, Types.VARCHAR, Types.VARCHAR});
    }

    /** VER 가 맞을 때만 고친다. {@code nextRunAt} 이 null 이면 다음 실행 시각은 그대로 둔다. 바뀐 행 수. */
    public int update(String jobId, String jobNm, String cron, LocalDateTime nextRunAt, String rptId, String reqTxt, DocText doc, String userId,
                      long expectVer) {
        int n = jdbc.update("""
                UPDATE %1$sTB_MCM_JOB_DEF
                SET    JOB_NM = ?, CRON_EXPR = ?, NEXT_RUN_AT = NVL(?, NEXT_RUN_AT)
                     , U_AT = %2$s, U_USR_ID = ?, U_PGM_ID = '%3$s', U_SVC_ID = '%3$s', VER = VER + 1
                WHERE  JOB_ID = ?
                AND    VER = ?
                AND    JOB_KIND = 'AGENT'
                """.formatted(s, NOW, PGM), new Object[]{jobNm, cron, ts(nextRunAt), userId, jobId, expectVer},
                new int[]{Types.VARCHAR, Types.VARCHAR, Types.TIMESTAMP, Types.VARCHAR, Types.VARCHAR, Types.BIGINT});
        if (n == 1) {
            jdbc.update("""
                    UPDATE %1$sTB_MCM_AGENT_JOB
                    SET    RPT_ID = ?, REQ_TXT = NVL(?, REQ_TXT), PROMPT_TXT = ?, ADD_PROMPT_TXT = ?, PLAN_JSON = ?
                         , U_AT = %2$s, U_USR_ID = ?, U_PGM_ID = '%3$s', VER = VER + 1
                    WHERE  JOB_ID = ?
                    """.formatted(s, NOW, PGM), new Object[]{rptId, reqTxt, doc.promptTxt(), doc.addPromptTxt(), doc.planJson(), userId, jobId},
                    new int[]{Types.VARCHAR, Types.VARCHAR, Types.CLOB, Types.VARCHAR, Types.CLOB, Types.VARCHAR, Types.VARCHAR});
        }
        return n;
    }

    public void setUse(String jobId, String useYn, LocalDateTime nextRunAt, String userId) {
        jdbc.update("""
                UPDATE %1$sTB_MCM_JOB_DEF
                SET    USE_YN = ?, NEXT_RUN_AT = NVL(?, NEXT_RUN_AT)
                     , U_AT = %2$s, U_USR_ID = ?, U_PGM_ID = '%3$s', U_SVC_ID = '%3$s', VER = VER + 1
                WHERE  JOB_ID = ?
                AND    JOB_KIND = 'AGENT'
                """.formatted(s, NOW, PGM), new Object[]{useYn, ts(nextRunAt), userId, jobId},
                new int[]{Types.VARCHAR, Types.TIMESTAMP, Types.VARCHAR, Types.VARCHAR});
    }

    /** 담당자를 바꾼다. 새 담당자는 늘 결과를 받으므로 받는 사람에서 뺀다. VER 가 다르면 0. */
    public int changeOwner(String jobId, String ownerId, String userId, long expectVer) {
        int n = jdbc.update("""
                UPDATE %1$sTB_MCM_JOB_DEF
                SET    U_AT = %2$s, U_USR_ID = ?, U_PGM_ID = '%3$s', U_SVC_ID = '%3$s', VER = VER + 1
                WHERE  JOB_ID = ?
                AND    VER = ?
                AND    JOB_KIND = 'AGENT'
                """.formatted(s, NOW, PGM), userId, jobId, expectVer);
        if (n == 1) {
            jdbc.update("""
                    UPDATE %1$sTB_MCM_AGENT_JOB
                    SET    OWNER_USR_ID = ?
                         , U_AT = %2$s, U_USR_ID = ?, U_PGM_ID = '%3$s', VER = VER + 1
                    WHERE  JOB_ID = ?
                    """.formatted(s, NOW, PGM), ownerId, userId, jobId);
            jdbc.update("DELETE FROM " + s + "TB_MCM_AGENT_RECV WHERE JOB_ID = ? AND USER_ID = ?", jobId, ownerId);
        }
        return n;
    }

    /** 이름이나 사번으로 찾은 사용 중인 사용자. */
    public List<Map<String, Object>> activeUsers(String keyword) {
        String kw = "%" + keyword.toUpperCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
        return jdbc.queryForList("""
                SELECT A.USER_ID, A.USER_NM, A.DEPT_CD
                FROM   %1$sTB_MCM_SEC_USER A
                WHERE  A.USE_TP = 'Y'
                AND    (A.END_ACTIVE_DATE IS NULL OR A.END_ACTIVE_DATE > %2$s)
                AND    (UPPER(A.USER_NM) LIKE ? ESCAPE '\\' OR UPPER(A.USER_ID) LIKE ? ESCAPE '\\')
                ORDER BY A.USER_NM, A.USER_ID
                FETCH FIRST %3$d ROWS ONLY
                """.formatted(s, NOW, LIST_MAX), kw, kw);
    }

    /** 예약과 접수 기록을 지운다. 이미 받은 결과(TB_MCM_AGENT_RUN 이하)는 보관 기간까지 남긴다. */
    public void delete(String jobId) {
        jdbc.update("DELETE FROM " + s + "TB_MCM_AGENT_RECV WHERE JOB_ID = ?", jobId);
        jdbc.update("DELETE FROM " + s + "TB_MCM_AGENT_JOB WHERE JOB_ID = ?", jobId);
        jdbc.update("DELETE FROM " + s + "TB_MCM_JOB_RUN WHERE JOB_ID = ?", jobId);
        jdbc.update("DELETE FROM " + s + "TB_MCM_JOB_DEF WHERE JOB_ID = ? AND JOB_KIND = 'AGENT'", jobId);
    }

    public List<String> receivers(String jobId) {
        return jdbc.queryForList("SELECT USER_ID FROM " + s + "TB_MCM_AGENT_RECV WHERE JOB_ID = ? ORDER BY USER_ID", String.class, jobId);
    }

    public void replaceReceivers(String jobId, Collection<String> userIds, String userId) {
        jdbc.update("DELETE FROM " + s + "TB_MCM_AGENT_RECV WHERE JOB_ID = ?", jobId);
        for (String u : userIds) {
            jdbc.update("""
                    INSERT INTO %1$sTB_MCM_AGENT_RECV
                           (JOB_ID, USER_ID, VER, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID)
                    VALUES (?, ?, 0, ?, %2$s, '%3$s', '%3$s', ?, %2$s, '%3$s', '%3$s')
                    """.formatted(s, NOW, PGM), jobId, u, userId, userId);
        }
    }

    /** 레포트가 할당된 사용 중인 사용자 — 결과를 받을 수 있는 사람이다. */
    public List<Map<String, Object>> assignedUsers(String queryId) {
        return jdbc.queryForList("""
                SELECT B.USER_ID, B.USER_NM, B.DEPT_CD
                FROM   %1$sTB_MCM_USRQ_ASSIGN A
                     , %1$sTB_MCM_SEC_USER B
                WHERE  A.QUERY_ID = ?
                AND    B.USER_ID = A.USER_ID
                AND    B.USE_TP = 'Y'
                AND    (B.END_ACTIVE_DATE IS NULL OR B.END_ACTIVE_DATE > %2$s)
                ORDER BY B.USER_NM, B.USER_ID
                FETCH FIRST %3$d ROWS ONLY
                """.formatted(s, NOW, LIST_MAX), queryId);
    }

    // ── 받은 결과 ────────────────────────────────────────────────────

    /** 받은 결과를 어디까지 보일지. RECENT 는 읽지 않은 것과, 읽은 지 1시간이 안 된 것이다. 읽은 시각과 같은 시계로 견준다. */
    public enum Seen {
        ALL(""),
        UNREAD("AND    A.READ_AT IS NULL"),
        RECENT("AND    (A.READ_AT IS NULL OR A.READ_AT > " + NOW + " - INTERVAL '1' HOUR)");

        private final String where;

        Seen(String where) {
            this.where = where;
        }
    }

    public List<Map<String, Object>> results(String userId, Seen seen, int limit) {
        return jdbc.queryForList("""
                SELECT A.RUN_ID, A.READ_AT, B.JOB_NM, B.RPT_ID, B.BASE_DD, B.STATUS, B.MSG, B.SCHED_AT, B.ENDED_AT, B.OWNER_USR_ID
                     , C.TITLE, D.USER_NM OWNER_NM
                FROM   %1$sTB_MCM_AGENT_RESULT_USER A
                     , %1$sTB_MCM_AGENT_RUN B
                     , %1$sTB_MCM_AGENT_RESULT C
                     , %1$sTB_MCM_SEC_USER D
                WHERE  A.USER_ID = ?
                AND    B.RUN_ID = A.RUN_ID
                AND    C.RUN_ID(+) = A.RUN_ID
                AND    D.USER_ID(+) = B.OWNER_USR_ID
                %2$s
                ORDER BY B.SCHED_AT DESC, A.RUN_ID
                FETCH FIRST ? ROWS ONLY
                """.formatted(s, seen.where), userId, limit);
    }

    public int unreadCount(String userId) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + s + "TB_MCM_AGENT_RESULT_USER WHERE USER_ID = ? AND READ_AT IS NULL", Integer.class, userId);
    }

    /** 이 사용자가 받은 결과 한 건. 받지 않았으면 비어 있다. */
    public Optional<Map<String, Object>> result(String runId, String userId) {
        return jdbc.queryForList("""
                SELECT B.RUN_ID, B.JOB_ID, B.JOB_NM, B.RPT_ID, B.BASE_DD, B.STATUS, B.MSG, B.SCHED_AT, B.ENDED_AT, B.OWNER_USR_ID, D.USER_NM OWNER_NM
                     , C.TITLE, C.QUERY_ID, C.COLS_JSON, C.ROWS_JSON, C.FACTS_JSON, C.REPORT_JSON, C.ROW_CNT, C.MODEL_NM
                     , C.REQ_TXT, C.PROMPT_TXT, C.ADD_PROMPT_TXT, C.PLAN_JSON
                FROM   %1$sTB_MCM_AGENT_RESULT_USER A
                     , %1$sTB_MCM_AGENT_RUN B
                     , %1$sTB_MCM_AGENT_RESULT C
                     , %1$sTB_MCM_SEC_USER D
                WHERE  A.RUN_ID = ?
                AND    A.USER_ID = ?
                AND    B.RUN_ID = A.RUN_ID
                AND    C.RUN_ID(+) = A.RUN_ID
                AND    D.USER_ID(+) = B.OWNER_USR_ID
                """.formatted(s), runId, userId).stream().findFirst();
    }

    public void markRead(String runId, String userId) {
        jdbc.update("UPDATE " + s + "TB_MCM_AGENT_RESULT_USER SET READ_AT = " + NOW + ", U_AT = " + NOW + ", U_USR_ID = ?, U_PGM_ID = '" + PGM
                + "', VER = VER + 1 WHERE RUN_ID = ? AND USER_ID = ? AND READ_AT IS NULL", userId, runId, userId);
    }

    public void setCfg(String key, String value, String userId) {
        int n = jdbc.update("UPDATE " + s + "TB_MCM_AGENT_CFG SET CFG_VAL = ?, U_AT = " + NOW + ", U_USR_ID = ?, U_SVC_ID = '" + PGM + "', U_PGM_ID = '" + PGM
                + "', VER = VER + 1 WHERE CFG_KEY = ?", value, userId, key);
        if (n != 1) throw new IllegalStateException("AI 예약 설정 행이 없습니다: " + key);
    }

    private static Timestamp ts(LocalDateTime t) {
        return t == null ? null : Timestamp.valueOf(t);
    }
}
