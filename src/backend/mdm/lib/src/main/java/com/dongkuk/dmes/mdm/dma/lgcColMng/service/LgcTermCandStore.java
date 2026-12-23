package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import static com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcColRules.cut;
import static com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcColRules.cutBytes;

import com.dongkuk.dmes.mdm.common.support.MdmTemporalBinder;
import com.dongkuk.dmes.mdm.contract.common.AuditStamp;
import com.dongkuk.dmes.mdm.contract.common.MdmNativeAuditSupport;
import java.sql.Types;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.stereotype.Repository;

/**
 * 용어 대상·걸린 기존 컬럼·참고 사전 읽기·쓰기(JDBC, mdm V23 {@code TB_MDM_TERM_CAND}·{@code TB_MDM_TERM_CAND_SRC}·{@code TB_MDM_TERM_REF}).
 * 1만 9천 행에서 나온 낱말을 다루므로 엔티티 대신 묶음 SQL 로 쓴다. 트랜잭션은 부르는 쪽(OASIS 동작 또는 항목 트랜잭션)이 건다.
 * 감사 칸은 {@link MdmNativeAuditSupport} 값으로 직접 쓴다({@link LgcColWriter} 와 같다).
 *
 * <p>LLM 유추 결과({@code AI_JSON}·{@code INFER_ERR}, 유추 전 → 유추됨)는 유추 실행기({@code infer/LgcInferJdbcStore})가 쓴다. 여기서는 쓰지 않는다.
 */
@Repository
public class LgcTermCandStore {

    private static final String AUDIT_SET = "A.U_USR_ID = :uUsrId, A.U_AT = :uAt, A.U_SVC_ID = :uSvcId, A.U_PGM_ID = :uPgmId"
            + ", A.VER = NVL(A.VER, 0) + 1";
    private static final String OPEN_IN = "('NEW','INFERRED','CONFIRMED','HOLD')";
    /** 대상 열린 상태 조건(C 별칭). */
    private static final String OPEN_CAND = "C.CAND_STAT IN " + OPEN_IN;
    /**
     * 용어 대상을 모으지 않은 분해 행 — 정방향 분해에 숫자 아닌 모르는 낱말(또는 추가 낱말로 찾은 등록 전 낱말 {@code CANDIDATE})이 있고 걸린
     * 대상이 하나도 없다({@code candCollect}).
     */
    static final String COLLECT_PENDING = """
            A.SPLIT_JSON IS NOT NULL
            AND    A.SPLIT_DONE_YN = 'Y'
            AND    JSON_VALUE(A.SPLIT_JSON, '$.mode') = 'FORWARD'
            AND    JSON_EXISTS(A.SPLIT_JSON, '$.tokens[*]?((@.status == "UNKNOWN" || @.status == "CANDIDATE") && !(@.numeric == true))')
            AND    NOT EXISTS (SELECT 1 FROM TB_MDM_TERM_CAND_SRC S WHERE S.LGC_COL_ID = A.LGC_COL_ID)""";
    /** 대상마다 걸린 행·COLUMN_NAME·설명 수(제외 행 뺌). */
    private static final String SRC_COUNTS = """
            (SELECT S.CAND_ID, COUNT(*) ROW_CNT, COUNT(DISTINCT L.COLUMN_NAME) COL_CNT
                  , COUNT(DISTINCT NVL(L.CLEAN_CMT, L.COMMENTS)) DESC_CNT
             FROM   TB_MDM_TERM_CAND_SRC S
             JOIN   TB_MDM_LGC_COL L ON L.LGC_COL_ID = S.LGC_COL_ID
             WHERE  L.PROC_STAT <> 'EXCLUDED'
             GROUP BY S.CAND_ID)""";

    /** 단서 행 한 번에 가져오는 수 — 쪽 2,000 대상이면 1만 행 남짓이다. */
    private static final int CLUE_FETCH_SIZE = 1000;
    /** 토큰 묶음 글 구분 — 토큰 사이 RS(30), 칸 사이 US(31). */
    private static final char TOK_SEP = 30;
    private static final char FIELD_SEP = 31;

    private final NamedParameterJdbcTemplate jdbc;
    /** 단서 읽기 전용 — 한 번에 많이 가져온다. */
    private final NamedParameterJdbcTemplate bulk;
    private final MdmNativeAuditSupport auditSupport;
    private final MdmTemporalBinder temporal;

    public LgcTermCandStore(JdbcTemplate jdbc, MdmNativeAuditSupport auditSupport, MdmTemporalBinder temporal) {
        this.jdbc = new NamedParameterJdbcTemplate(jdbc);
        JdbcTemplate fetching = new JdbcTemplate(jdbc.getDataSource());
        fetching.setFetchSize(CLUE_FETCH_SIZE);
        this.bulk = new NamedParameterJdbcTemplate(fetching);
        this.auditSupport = auditSupport;
        this.temporal = temporal;
    }

    // ── 대상 만들기·걸린 컬럼 ────────────────────────────────────────

    /** 낱말 → 대상 ID(열쇠 = 대문자 낱말), 새로 만든 수. */
    public record Ensured(Map<String, Long> ids, int created) {
    }

    /**
     * 낱말마다 용어 대상이 없으면 만든다(유추 전). 있는 대상은 상태·값을 건드리지 않는다. 대소문자만 다른 낱말은 같은 대상이다.
     * 돌려주는 열쇠는 대문자 낱말이다.
     */
    public Ensured ensureCands(Collection<String> words) {
        Map<String, String> wanted = new LinkedHashMap<>();
        for (String w : words) {
            String v = LgcCandRules.wordOf(w);
            if (v != null) {
                wanted.putIfAbsent(v.toUpperCase(Locale.ROOT), v);
            }
        }
        Map<String, Long> ids = idsOfWords(wanted.keySet());
        List<SqlParameterSource> inserts = new ArrayList<>();
        AuditStamp stamp = auditSupport.currentStamp();
        for (Map.Entry<String, String> e : wanted.entrySet()) {
            if (!ids.containsKey(e.getKey())) {
                inserts.add(audit(new MapSqlParameterSource("word", e.getValue()), stamp));
            }
        }
        if (!inserts.isEmpty()) {
            jdbc.batchUpdate("""
                    INSERT INTO TB_MDM_TERM_CAND (WORD, CAND_STAT
                         , VER, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID)
                    VALUES (:word, 'NEW'
                         , 0, :uUsrId, :uAt, :uSvcId, :uPgmId, :uUsrId, :uAt, :uSvcId, :uPgmId)""",
                    inserts.toArray(SqlParameterSource[]::new));
            ids = idsOfWords(wanted.keySet());
        }
        return new Ensured(ids, inserts.size());
    }

    private Map<String, Long> idsOfWords(Collection<String> uppers) {
        Map<String, Long> out = new HashMap<>();
        List<String> list = List.copyOf(uppers);
        for (List<String> chunk : LgcColWriter.chunks(list)) {
            jdbc.query("""
                    SELECT A.CAND_ID, UPPER(A.WORD) W
                    FROM   TB_MDM_TERM_CAND A
                    WHERE  UPPER(A.WORD) IN (:words)
                    ORDER BY A.CAND_ID DESC""", new MapSqlParameterSource("words", chunk),
                    rs -> {
                        out.put(rs.getString("W"), rs.getLong("CAND_ID")); // 작은 ID 가 이긴다(DESC 로 읽어 덮음)
                    });
        }
        return out;
    }

    /** 걸린 컬럼 하나. */
    public record Link(long candId, long lgcColId, int seq) {
    }

    /** 걸린 컬럼을 더한다 — 이미 있는 (대상, 행) 은 건너뛴다(첫 순번 유지). 더한 수. */
    public int insertLinks(List<Link> links) {
        if (links.isEmpty()) {
            return 0;
        }
        AuditStamp stamp = auditSupport.currentStamp();
        Map<String, Link> uniq = new LinkedHashMap<>();
        links.forEach(l -> uniq.putIfAbsent(l.candId() + ":" + l.lgcColId(), l));
        List<SqlParameterSource> params = uniq.values().stream().map(l -> (SqlParameterSource) audit(new MapSqlParameterSource("candId", l.candId())
                .addValue("lgcColId", l.lgcColId()).addValue("seq", Math.min(Math.max(l.seq(), 0), 99999)), stamp)).toList();
        int[] c = jdbc.batchUpdate("""
                INSERT INTO TB_MDM_TERM_CAND_SRC (CAND_ID, LGC_COL_ID, SEQ
                     , VER, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID)
                SELECT :candId, :lgcColId, :seq
                     , 0, :uUsrId, :uAt, :uSvcId, :uPgmId, :uUsrId, :uAt, :uSvcId, :uPgmId
                FROM   DUAL
                WHERE  NOT EXISTS (SELECT 1 FROM TB_MDM_TERM_CAND_SRC S WHERE S.CAND_ID = :candId AND S.LGC_COL_ID = :lgcColId)""",
                params.toArray(SqlParameterSource[]::new));
        int n = 0;
        for (int x : c) {
            n += Math.max(x, 0);
        }
        return n;
    }

    /**
     * 행들의 열린 대상(유추 전·유추됨·확인함·보류) 연결을 지운다 — 다시 분해한 뒤 새로 잇는다. 등록 끝·반려 대상의 연결은 남긴다(등록 취소·
     * 되돌리기 때 다시 분해할 행을 찾는다).
     */
    public int deleteOpenLinks(List<Long> lgcColIds) {
        int n = 0;
        for (List<Long> chunk : LgcColWriter.chunks(lgcColIds)) {
            n += jdbc.update("""
                    DELETE FROM TB_MDM_TERM_CAND_SRC S
                    WHERE  S.LGC_COL_ID IN (:ids)
                    AND    S.CAND_ID IN (SELECT C.CAND_ID FROM TB_MDM_TERM_CAND C WHERE %s)""".formatted(OPEN_CAND),
                    new MapSqlParameterSource("ids", chunk));
        }
        return n;
    }

    /** 열린 대상의 연결을 모두 지운다 — {@code candCollect} 처음부터. */
    public int deleteAllOpenLinks() {
        return jdbc.update("""
                DELETE FROM TB_MDM_TERM_CAND_SRC S
                WHERE  S.CAND_ID IN (SELECT C.CAND_ID FROM TB_MDM_TERM_CAND C WHERE %s)""".formatted(OPEN_CAND),
                new MapSqlParameterSource());
    }

    /** 기존 컬럼 한 행의 분해 결과. */
    public record RowSplit(long lgcColId, String splitJson) {
    }

    /** 고른 행의 분해 결과. */
    public List<RowSplit> rowSplits(List<Long> ids) {
        List<RowSplit> out = new ArrayList<>();
        for (List<Long> chunk : LgcColWriter.chunks(ids)) {
            out.addAll(jdbc.query("""
                    SELECT A.LGC_COL_ID, A.SPLIT_JSON
                    FROM   TB_MDM_LGC_COL A
                    WHERE  A.LGC_COL_ID IN (:ids)
                    AND    A.SPLIT_JSON IS NOT NULL""", new MapSqlParameterSource("ids", chunk),
                    (rs, i) -> new RowSplit(rs.getLong(1), rs.getString(2))));
        }
        return out;
    }

    /** 다듬은 설명이 같은 행 ID(분해 배치 단위 → 행). */
    public List<Long> idsOfCleanCmts(List<String> cleanCmts) {
        List<Long> out = new ArrayList<>();
        for (List<String> chunk : LgcColWriter.chunks(cleanCmts)) {
            out.addAll(jdbc.queryForList("""
                    SELECT A.LGC_COL_ID
                    FROM   TB_MDM_LGC_COL A
                    WHERE  A.CLEAN_CMT IN (:c)""", new MapSqlParameterSource("c", chunk), Long.class));
        }
        return out;
    }

    /** 용어 대상을 아직 모으지 않은 분해 행(ID 순) {@code limit} 개. */
    public List<RowSplit> pendingCollect(int limit) {
        return jdbc.query("""
                SELECT A.LGC_COL_ID, A.SPLIT_JSON
                FROM   TB_MDM_LGC_COL A
                WHERE  %s
                ORDER BY A.LGC_COL_ID
                FETCH FIRST :limit ROWS ONLY""".formatted(COLLECT_PENDING), new MapSqlParameterSource("limit", limit),
                (rs, i) -> new RowSplit(rs.getLong(1), rs.getString(2)));
    }

    public int pendingCollectCount() {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_LGC_COL A WHERE " + COLLECT_PENDING,
                new MapSqlParameterSource(), Integer.class);
        return n == null ? 0 : n;
    }

    /** 반려한 낱말(용어 아님) — 분해 입력에서 뺀다. */
    public List<String> rejectedWords() {
        return jdbc.queryForList("SELECT A.WORD FROM TB_MDM_TERM_CAND A WHERE A.CAND_STAT = 'REJECTED'",
                new MapSqlParameterSource(), String.class);
    }

    /** 대상에 걸린 기존 컬럼 ID. */
    public List<Long> linkedRowIds(Collection<Long> candIds) {
        List<Long> out = new ArrayList<>();
        for (List<Long> chunk : LgcColWriter.chunks(List.copyOf(candIds))) {
            out.addAll(jdbc.queryForList("""
                    SELECT DISTINCT S.LGC_COL_ID
                    FROM   TB_MDM_TERM_CAND_SRC S
                    WHERE  S.CAND_ID IN (:ids)""", new MapSqlParameterSource("ids", chunk), Long.class));
        }
        return out.stream().distinct().toList();
    }

    /** 대상에 걸린 기존 컬럼 중 다시 분해할 수 있는 행(미처리·용어 대기·분해 끝) ID — 행 ID 순. */
    public List<Long> splittableLinkedRowIds(Collection<Long> candIds) {
        java.util.TreeSet<Long> out = new java.util.TreeSet<>();
        for (List<Long> chunk : LgcColWriter.chunks(List.copyOf(candIds))) {
            out.addAll(jdbc.queryForList("""
                    SELECT DISTINCT S.LGC_COL_ID
                    FROM   TB_MDM_TERM_CAND_SRC S
                    JOIN   TB_MDM_LGC_COL L ON L.LGC_COL_ID = S.LGC_COL_ID
                    WHERE  S.CAND_ID IN (:ids)
                    AND    L.PROC_STAT IN ('NEW','TERM_WAIT','SPLIT')""", new MapSqlParameterSource("ids", chunk), Long.class));
        }
        return List.copyOf(out);
    }

    /** 걸린 행(제외 행 뺌)이 있는 대상만 — 준 순서. */
    public List<Long> candsWithLinks(Collection<Long> candIds) {
        java.util.Set<Long> has = new java.util.HashSet<>();
        for (List<Long> chunk : LgcColWriter.chunks(List.copyOf(candIds))) {
            has.addAll(jdbc.queryForList("""
                    SELECT DISTINCT S.CAND_ID
                    FROM   TB_MDM_TERM_CAND_SRC S
                    JOIN   TB_MDM_LGC_COL L ON L.LGC_COL_ID = S.LGC_COL_ID
                    WHERE  S.CAND_ID IN (:ids)
                    AND    L.PROC_STAT <> 'EXCLUDED'""", new MapSqlParameterSource("ids", chunk), Long.class));
        }
        return candIds.stream().filter(has::contains).toList();
    }

    /** 유추 전 대상 ID. */
    public List<Long> newCandIds() {
        return jdbc.queryForList("SELECT A.CAND_ID FROM TB_MDM_TERM_CAND A WHERE A.CAND_STAT = 'NEW' ORDER BY A.CAND_ID",
                new MapSqlParameterSource(), Long.class);
    }

    /** 다듬은 설명에 낱말이 든 행(제외 행 뺌) — 이미 아는 낱말을 합성어로 바꿀 때 다시 분해할 행. */
    public List<Long> idsContaining(String word) {
        return jdbc.queryForList("""
                SELECT A.LGC_COL_ID
                FROM   TB_MDM_LGC_COL A
                WHERE  INSTR(UPPER(A.CLEAN_CMT), UPPER(:w)) > 0
                AND    A.PROC_STAT <> 'EXCLUDED'""", new MapSqlParameterSource("w", word), Long.class);
    }

    // ── 대상 읽기 ────────────────────────────────────────────────────

    /** 용어 대상 한 행. */
    public record Cand(long candId, String word, String stat, String prevStat, String aiJson, String fixJson, Long termId,
                       String inferErr, String memo, String hint) {
    }

    private static final String CAND_SELECT = """
            SELECT A.CAND_ID, A.WORD, A.CAND_STAT, A.PREV_STAT, A.AI_JSON, A.FIX_JSON, A.TERM_ID, A.INFER_ERR, A.MEMO, A.HINT
            FROM   TB_MDM_TERM_CAND A
            """;

    public Optional<Cand> find(long candId) {
        return jdbc.query(CAND_SELECT + "WHERE A.CAND_ID = :id", new MapSqlParameterSource("id", candId), LgcTermCandStore::cand)
                .stream().findFirst();
    }

    public Optional<Cand> findByWord(String word) {
        return jdbc.query(CAND_SELECT + "WHERE UPPER(A.WORD) = UPPER(:w) ORDER BY A.CAND_ID",
                new MapSqlParameterSource("w", word), LgcTermCandStore::cand).stream().findFirst();
    }

    private static Cand cand(java.sql.ResultSet rs, int i) throws java.sql.SQLException {
        return new Cand(rs.getLong("CAND_ID"), rs.getString("WORD"), rs.getString("CAND_STAT"), rs.getString("PREV_STAT"),
                rs.getString("AI_JSON"), rs.getString("FIX_JSON"), rs.getObject("TERM_ID", Long.class), rs.getString("INFER_ERR"),
                rs.getString("MEMO"), rs.getString("HINT"));
    }

    /** 낱말(대소문자 무시)마다 용어 대상 ID·상태 — 열쇠는 대문자 낱말. 기존 컬럼 탭의 낱말 표시가 쓴다. */
    public Map<String, Map<String, Object>> candsOfWords(Collection<String> words) {
        List<String> uppers = words.stream().filter(w -> w != null && !w.isBlank()).map(w -> w.trim().toUpperCase(Locale.ROOT))
                .distinct().toList();
        Map<String, Map<String, Object>> out = new HashMap<>();
        for (List<String> chunk : LgcColWriter.chunks(uppers)) {
            jdbc.query("""
                    SELECT A.CAND_ID, UPPER(A.WORD) W, A.CAND_STAT
                    FROM   TB_MDM_TERM_CAND A
                    WHERE  UPPER(A.WORD) IN (:words)
                    ORDER BY A.CAND_ID DESC""", new MapSqlParameterSource("words", chunk), rs -> {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("candId", rs.getLong("CAND_ID"));
                m.put("candStat", rs.getString("CAND_STAT"));
                out.put(rs.getString("W"), m);
            });
        }
        return out;
    }

    /** 목록 조건 — 상태·검색어(낱말·유추·확정 용어명). */
    private static String where(String stat, String keyword, Collection<Long> hintIds, MapSqlParameterSource p) {
        List<String> cond = new ArrayList<>();
        if (stat != null) {
            cond.add("A.CAND_STAT = :stat");
            p.addValue("stat", stat);
        }
        if (keyword != null) {
            // 옛 약어·낱말과 유추·확정의 용어명·약어·영문명(2026-12-22 사용자)
            StringBuilder c = new StringBuilder("(UPPER(A.WORD) LIKE :kw ESCAPE '\\'");
            for (String f : List.of("termName", "engAbbr", "engName")) {
                c.append(" OR UPPER(JSON_VALUE(A.AI_JSON, '$.").append(f).append("')) LIKE :kw ESCAPE '\\'");
                c.append(" OR UPPER(JSON_VALUE(A.FIX_JSON, '$.").append(f).append("')) LIKE :kw ESCAPE '\\'");
            }
            c.append(" OR UPPER(A.OLD_ABBR) LIKE :kw ESCAPE '\\'");
            // 계산한 옛 약어가 찾기 글과 맞는 대상 — 서비스가 단서를 계산해 ID 로 준다(hintCands)
            List<List<Long>> chunks = LgcColWriter.chunks(List.copyOf(hintIds));
            for (int i = 0; i < chunks.size(); i++) {
                c.append(" OR A.CAND_ID IN (:kwIds").append(i).append(")");
                p.addValue("kwIds" + i, chunks.get(i));
            }
            cond.add(c.append(")").toString());
            p.addValue("kw", LgcColRules.likeUpper(keyword));
        }
        return cond.isEmpty() ? "" : "WHERE  " + String.join(" AND ", cond);
    }

    /** 옛 약어를 계산해 볼 대상 — ID·낱말·용어 ID(없으면 null). */
    public record HintCand(long candId, String word, Long termId) {
    }

    /**
     * 걸린 기존 컬럼명에 찾기 글 조각이 있는 대상(제외 행 뺌, 사람 옛 약어가 있는 대상 뺌 — 그 값은 {@link #where} 가 본다). 조각이 다른 낱말 것일 수
     * 있어 그대로 찾기 결과로 쓰지 않는다. 서비스가 옛 약어를 계산해 거른다. 약어 모양이 아니면 빈 목록.
     * 대상 ID 를 먼저 한 번 모은다(NO_MERGE) — {@code IN (하위 조회)} 는 대상마다 기존 컬럼을 다시 훑어 13초 걸렸다(2026-12-22).
     */
    public List<HintCand> hintCands(String keyword) {
        String piece = abbrPiece(keyword);
        if (piece == null) {
            return List.of();
        }
        return jdbc.query("""
                SELECT A.CAND_ID, A.WORD, A.TERM_ID
                FROM  (SELECT /*+ NO_MERGE */ DISTINCT S.CAND_ID
                       FROM   TB_MDM_TERM_CAND_SRC S
                       JOIN   TB_MDM_LGC_COL L ON L.LGC_COL_ID = S.LGC_COL_ID
                       WHERE  L.PROC_STAT <> 'EXCLUDED'
                       AND    '_' || UPPER(L.COLUMN_NAME) || '_' LIKE :piece ESCAPE '\\') K
                JOIN   TB_MDM_TERM_CAND A ON A.CAND_ID = K.CAND_ID
                WHERE  A.OLD_ABBR IS NULL""",
                new MapSqlParameterSource("piece", piece),
                (rs, i) -> new HintCand(rs.getLong("CAND_ID"), rs.getString("WORD"), rs.getObject("TERM_ID", Long.class)));
    }

    /** 약어 모양 찾기 글(영문·숫자만, {@code _} 없음)이면 컬럼명 조각 LIKE 글({@code %\_CNT\_%}), 아니면 null. */
    static String abbrPiece(String keyword) {
        String k = keyword == null ? "" : keyword.trim().toUpperCase(Locale.ROOT);
        return k.matches("[A-Z0-9]{1,30}") ? "%\\_" + k + "\\_%" : null;
    }

    /** 목록 한 쪽 — 걸린 행 많은 순, 같으면 낱말 순. */
    public List<Map<String, Object>> page(String stat, String keyword, Collection<Long> hintIds, int offset, int limit) {
        MapSqlParameterSource p = new MapSqlParameterSource("off", offset).addValue("lim", limit);
        String sql = """
                SELECT A.CAND_ID, A.WORD, A.CAND_STAT, A.AI_JSON, A.FIX_JSON, A.TERM_ID, A.INFER_ERR, A.MEMO, A.HINT, A.OLD_ABBR
                     , NVL(N.ROW_CNT, 0) ROW_CNT, NVL(N.COL_CNT, 0) COL_CNT, NVL(N.DESC_CNT, 0) DESC_CNT
                FROM   TB_MDM_TERM_CAND A
                LEFT JOIN %s N ON N.CAND_ID = A.CAND_ID
                %s
                ORDER BY NVL(N.ROW_CNT, 0) DESC, A.WORD, A.CAND_ID
                OFFSET :off ROWS FETCH NEXT :lim ROWS ONLY""".formatted(SRC_COUNTS, where(stat, keyword, hintIds, p));
        return jdbc.query(sql, p, (rs, i) -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("candId", rs.getLong("CAND_ID"));
            m.put("word", rs.getString("WORD"));
            m.put("stat", rs.getString("CAND_STAT"));
            m.put("aiJson", rs.getString("AI_JSON"));
            m.put("fixJson", rs.getString("FIX_JSON"));
            m.put("termId", rs.getObject("TERM_ID", Long.class));
            m.put("inferErr", rs.getString("INFER_ERR"));
            m.put("memo", rs.getString("MEMO"));
            m.put("hint", rs.getString("HINT"));
            m.put("oldAbbr", rs.getString("OLD_ABBR"));
            m.put("srcRowCnt", rs.getInt("ROW_CNT"));
            m.put("srcColCnt", rs.getInt("COL_CNT"));
            m.put("srcDescCnt", rs.getInt("DESC_CNT"));
            return m;
        });
    }

    /** 상태별 수(검색어 조건만) — {@code ALL} 포함. */
    public Map<String, Integer> statCounts(String keyword, Collection<Long> hintIds) {
        MapSqlParameterSource p = new MapSqlParameterSource();
        Map<String, Integer> out = new LinkedHashMap<>();
        out.put("ALL", 0);
        LgcCandRules.STATS.forEach(s -> out.put(s, 0));
        jdbc.query("SELECT A.CAND_STAT, COUNT(*) N FROM TB_MDM_TERM_CAND A " + where(null, keyword, hintIds, p) + " GROUP BY A.CAND_STAT", p,
                rs -> {
                    out.put(rs.getString(1), rs.getInt(2));
                    out.merge("ALL", rs.getInt(2), Integer::sum);
                });
        return out;
    }

    /** 진행 — 남은 낱말(열린 대상 중 한글 낱말, 걸린 행 있음)·용어 대기 행·용어 대기 설명 수. */
    public Map<String, Integer> progress() {
        Map<String, Integer> out = new LinkedHashMap<>();
        out.put("unknownLeft", count("""
                SELECT COUNT(*) FROM TB_MDM_TERM_CAND C
                WHERE  %s
                AND    REGEXP_LIKE(C.WORD, '[가-힣]')
                AND    EXISTS (SELECT 1 FROM TB_MDM_TERM_CAND_SRC S WHERE S.CAND_ID = C.CAND_ID)""".formatted(OPEN_CAND)));
        out.put("openCands", count("SELECT COUNT(*) FROM TB_MDM_TERM_CAND C WHERE " + OPEN_CAND));
        out.put("colsBlocked", count("SELECT COUNT(*) FROM TB_MDM_LGC_COL A WHERE A.PROC_STAT = 'TERM_WAIT'"));
        out.put("descsBlocked", count("""
                SELECT COUNT(DISTINCT NVL(A.CLEAN_CMT, A.COLUMN_NAME)) FROM TB_MDM_LGC_COL A WHERE A.PROC_STAT = 'TERM_WAIT'"""));
        return out;
    }

    private int count(String sql) {
        Integer n = jdbc.queryForObject(sql, new MapSqlParameterSource(), Integer.class);
        return n == null ? 0 : n;
    }

    /** 대상에 걸린 기존 컬럼(행 ID 순, 최대 {@code limit}). */
    public List<Map<String, Object>> sources(long candId, int limit) {
        return jdbc.query("""
                SELECT L.LGC_COL_ID, L.SRC_SYS, L.OWNER, L.TABLE_NAME, L.COLUMN_NAME, L.COMMENTS, L.CLEAN_CMT, L.PROC_STAT, S.SEQ
                FROM   TB_MDM_TERM_CAND_SRC S
                JOIN   TB_MDM_LGC_COL L ON L.LGC_COL_ID = S.LGC_COL_ID
                WHERE  S.CAND_ID = :id
                ORDER BY CASE WHEN L.PROC_STAT = 'EXCLUDED' THEN 1 ELSE 0 END, L.COLUMN_NAME, L.OWNER, L.TABLE_NAME
                FETCH FIRST :lim ROWS ONLY""", new MapSqlParameterSource("id", candId).addValue("lim", limit), (rs, i) -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("lgcColId", rs.getLong("LGC_COL_ID"));
            m.put("srcSys", rs.getString("SRC_SYS"));
            m.put("owner", rs.getString("OWNER"));
            m.put("tableName", rs.getString("TABLE_NAME"));
            m.put("columnName", rs.getString("COLUMN_NAME"));
            m.put("comments", rs.getString("COMMENTS"));
            m.put("cleanCmt", rs.getString("CLEAN_CMT"));
            m.put("procStat", rs.getString("PROC_STAT"));
            m.put("seq", rs.getInt("SEQ"));
            return m;
        });
    }

    /**
     * 근거 표 묶음 — 걸린 행(제외 행 뺌)을 (기존 컬럼명, 설명 = 다듬은 설명 없으면 원문)으로 묶어 사용 테이블·원천 시스템·행 수를 모은다.
     * 기존 컬럼명 순. {@code limit} 묶음을 넘으면 행 많은 묶음을 남긴다. 행은 {@code rowLimit} 개까지만 읽는다(근거 보기용).
     */
    public List<Map<String, Object>> sourceGroups(long candId, int limit, int rowLimit) {
        Map<String, Map<String, Object>> groups = new LinkedHashMap<>();
        jdbc.query("""
                SELECT L.LGC_COL_ID, L.SRC_SYS, L.OWNER, L.TABLE_NAME, L.COLUMN_NAME, NVL(L.CLEAN_CMT, L.COMMENTS) CMT, L.MANUAL_ALIGN
                FROM   TB_MDM_TERM_CAND_SRC S
                JOIN   TB_MDM_LGC_COL L ON L.LGC_COL_ID = S.LGC_COL_ID
                WHERE  S.CAND_ID = :id
                AND    L.PROC_STAT <> 'EXCLUDED'
                ORDER BY L.COLUMN_NAME, L.OWNER, L.TABLE_NAME
                FETCH FIRST :lim ROWS ONLY""", new MapSqlParameterSource("id", candId).addValue("lim", rowLimit), rs -> {
            String col = rs.getString("COLUMN_NAME");
            String cmt = rs.getString("CMT");
            Map<String, Object> g = groups.computeIfAbsent(clueKey(col, cmt, LgcAlign.valid(LgcAlign.parse(rs.getString("MANUAL_ALIGN")), cmt, col)), k -> {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("columnName", col);
                m.put("comment", cmt);
                m.put("srcSys", new java.util.ArrayList<String>());
                m.put("tables", new java.util.ArrayList<Map<String, Object>>());
                m.put("rowCnt", 0);
                m.put("groupKey", k);
                return m;
            });
            @SuppressWarnings("unchecked")
            List<String> sys = (List<String>) g.get("srcSys");
            String sy = rs.getString("SRC_SYS");
            if (sy != null && !sys.contains(sy)) {
                sys.add(sy);
            }
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> tables = (List<Map<String, Object>>) g.get("tables");
            Map<String, Object> t = new LinkedHashMap<>();
            t.put("owner", rs.getString("OWNER"));
            t.put("tableName", rs.getString("TABLE_NAME"));
            t.put("lgcColId", rs.getLong("LGC_COL_ID"));
            if (!tables.contains(t)) {
                tables.add(t);
            }
            g.put("rowCnt", (Integer) g.get("rowCnt") + 1);
        });
        List<Map<String, Object>> out = new ArrayList<>(groups.values());
        if (out.size() <= limit) {
            return out;
        }
        List<Map<String, Object>> top = new ArrayList<>(out);
        top.sort((a, b) -> Integer.compare((Integer) b.get("rowCnt"), (Integer) a.get("rowCnt")));
        java.util.Set<Object> keep = new java.util.HashSet<>();
        top.subList(0, limit).forEach(g -> keep.add(g.get("groupKey")));
        out.removeIf(g -> !keep.contains(g.get("groupKey")));
        return out;
    }

    /**
     * 단서 계산 행({@link LgcCandClues}) — 대상마다 걸린 행(제외 행 뺌)을 (기존 컬럼명, 설명)으로 묶어 행 수·낱말 토큰 순번·분해 토큰을 싣는다.
     * 행 많은 순 대상마다 {@code groupLimit} 묶음까지. 분해 결과(CLOB)는 DB 가 토큰 칸만 풀어 짧은 글로 준다(묶음마다 LOB 읽기를 하지 않는다).
     * 대상 ID 를 500개씩 한 번에 읽는다(쪽 행마다 따로 읽지 않는다).
     */
    public Map<Long, List<LgcCandClues.Row>> clueRows(Collection<Long> candIds, int groupLimit) {
        Map<Long, List<LgcCandClues.Row>> out = new HashMap<>();
        List<Long> ids = candIds == null ? List.of() : candIds.stream().filter(java.util.Objects::nonNull).distinct().toList();
        for (List<Long> chunk : LgcColWriter.chunks(ids)) {
            bulk.query("""
                    SELECT G.CAND_ID, G.SEQ, G.COLUMN_NAME, G.DESC_TEXT, G.CNT, L.MANUAL_ALIGN
                         , (SELECT LISTAGG(T.TSEQ || CHR(31) || T.SURF || CHR(31) || CASE WHEN T.TID IS NOT NULL THEN T.ABBR END
                                                  || CHR(31) || T.NUM, CHR(30)
                                           ON OVERFLOW TRUNCATE '' WITHOUT COUNT) WITHIN GROUP (ORDER BY T.TSEQ)
                            FROM   JSON_TABLE(L.SPLIT_JSON, '$.tokens[*]' COLUMNS (TSEQ NUMBER PATH '$.seq', SURF VARCHAR2(400) PATH '$.surface'
                                        , ABBR VARCHAR2(200) PATH '$.abbr', TID NUMBER PATH '$.termId'
                                        , NUM VARCHAR2(5) PATH '$.numeric')) T) TOKS
                    FROM  (SELECT B.CAND_ID, B.SEQ, B.COLUMN_NAME, B.DESC_TEXT, B.CNT, B.LGC_COL_ID
                                , ROW_NUMBER() OVER (PARTITION BY B.CAND_ID ORDER BY B.CNT DESC, B.COLUMN_NAME, B.DESC_TEXT) GRN
                           FROM  (SELECT S.CAND_ID, S.SEQ, L.COLUMN_NAME, NVL(L.CLEAN_CMT, L.COMMENTS) DESC_TEXT, L.LGC_COL_ID
                                       , ROW_NUMBER() OVER (PARTITION BY S.CAND_ID, L.COLUMN_NAME, NVL(L.CLEAN_CMT, L.COMMENTS), L.MANUAL_ALIGN
                                                            ORDER BY L.LGC_COL_ID) RN
                                       , COUNT(*) OVER (PARTITION BY S.CAND_ID, L.COLUMN_NAME, NVL(L.CLEAN_CMT, L.COMMENTS), L.MANUAL_ALIGN) CNT
                                  FROM   TB_MDM_TERM_CAND_SRC S
                                  JOIN   TB_MDM_LGC_COL L ON L.LGC_COL_ID = S.LGC_COL_ID
                                  WHERE  S.CAND_ID IN (:ids)
                                  AND    L.PROC_STAT <> 'EXCLUDED') B
                           WHERE  B.RN = 1) G
                    JOIN   TB_MDM_LGC_COL L ON L.LGC_COL_ID = G.LGC_COL_ID
                    WHERE  G.GRN <= :lim
                    ORDER BY G.CAND_ID, G.GRN""", new MapSqlParameterSource("ids", chunk).addValue("lim", groupLimit), rs -> {
                out.computeIfAbsent(rs.getLong("CAND_ID"), k -> new ArrayList<>()).add(new LgcCandClues.Row(rs.getString("COLUMN_NAME"),
                        rs.getString("DESC_TEXT"), rs.getInt("SEQ"), packedTokens(rs.getString("TOKS")), rs.getInt("CNT"),
                        LgcAlign.parse(rs.getString("MANUAL_ALIGN"))));
            });
        }
        return out;
    }

    /** 근거 표 묶음 열쇠 — 기존 컬럼명·설명·직접 맞춤. */
    static String clueKey(String columnName, String desc, List<LgcAlign.Part> align) {
        return columnName + "\u0000" + desc + "\u0000" + (align == null ? "" : LgcAlign.toJson(align));
    }

    /** {@code seq US surface US 아는약어 [US numeric]} 을 RS 로 이은 글 → 토큰. 숫자 표시가 없으면 표기가 숫자만인지로 본다. */
    static List<LgcCandClues.Tok> packedTokens(String packed) {
        List<LgcCandClues.Tok> out = new ArrayList<>();
        if (packed == null || packed.isEmpty()) {
            return out;
        }
        for (String t : packed.split(String.valueOf(TOK_SEP), -1)) {
            String[] f = t.split(String.valueOf(FIELD_SEP), -1);
            if (f.length < 2) {
                continue;
            }
            int seq;
            try {
                seq = Integer.parseInt(f[0].trim());
            } catch (NumberFormatException e) {
                seq = 0;
            }
            String abbr = f.length > 2 && !f[2].isEmpty() ? f[2] : null;
            String surface = f[1].isEmpty() ? null : f[1];
            out.add(f.length > 3 && !f[3].isEmpty() ? new LgcCandClues.Tok(seq, surface, abbr, "true".equalsIgnoreCase(f[3].trim()))
                    : new LgcCandClues.Tok(seq, surface, abbr));
        }
        return out;
    }

    /** 대상 하나의 걸린 행·COLUMN_NAME·설명 수(제외 행 뺌). */
    public Map<String, Integer> sourceCounts(long candId) {
        Map<String, Integer> out = new LinkedHashMap<>();
        out.put("srcRowCnt", 0);
        out.put("srcColCnt", 0);
        out.put("descCount", 0);
        jdbc.query("SELECT ROW_CNT, COL_CNT, DESC_CNT FROM " + SRC_COUNTS + " N WHERE N.CAND_ID = :id",
                new MapSqlParameterSource("id", candId), rs -> {
                    out.put("srcRowCnt", rs.getInt(1));
                    out.put("srcColCnt", rs.getInt(2));
                    out.put("descCount", rs.getInt(3));
                });
        return out;
    }

    /** 열린 대상의 약어(확정 값, 없으면 유추 값, 대문자) → 대상 ID — 약어 겹침 검사(XV-102). */
    public Map<String, Long> openCandAbbrs() {
        Map<String, Long> out = new HashMap<>();
        jdbc.query("""
                SELECT C.CAND_ID, UPPER(NVL(JSON_VALUE(C.FIX_JSON, '$.engAbbr'), JSON_VALUE(C.AI_JSON, '$.engAbbr'))) AB
                FROM   TB_MDM_TERM_CAND C
                WHERE  %s
                AND    NVL(JSON_VALUE(C.FIX_JSON, '$.engAbbr'), JSON_VALUE(C.AI_JSON, '$.engAbbr')) IS NOT NULL
                ORDER BY C.CAND_ID DESC""".formatted(OPEN_CAND), new MapSqlParameterSource(),
                rs -> {
                    out.put(rs.getString("AB"), rs.getLong("CAND_ID"));
                });
        return out;
    }

    /** 열린 대상 낱말이 걸린 기존 컬럼 — 추천 합성어 계산(제외 행 뺌). */
    public List<LgcCandRules.SrcRow> openSrcRows() {
        return jdbc.query("""
                SELECT C.WORD, L.COLUMN_NAME, L.SPLIT_JSON
                FROM   TB_MDM_TERM_CAND_SRC S
                JOIN   TB_MDM_TERM_CAND C ON C.CAND_ID = S.CAND_ID
                JOIN   TB_MDM_LGC_COL L ON L.LGC_COL_ID = S.LGC_COL_ID
                WHERE  %s
                AND    L.PROC_STAT <> 'EXCLUDED'
                AND    L.SPLIT_JSON IS NOT NULL""".formatted(OPEN_CAND), new MapSqlParameterSource(),
                (rs, i) -> new LgcCandRules.SrcRow(rs.getString(1), rs.getString(2), LgcTermCandService.parseJson(rs.getString(3))));
    }

    // ── 대상 쓰기 ────────────────────────────────────────────────────

    /**
     * 사람 힌트 저장({@code candHint}) — 등록 전(유추 전·유추됨·확인함·보류) 대상만. 빈 값(null)이면 지운다. 상태는 바꾸지 않는다. 고친 행 수.
     */
    public int saveHint(Collection<Long> candIds, String hint) {
        int n = 0;
        for (List<Long> chunk : LgcColWriter.chunks(List.copyOf(candIds))) {
            n += jdbc.update("""
                    UPDATE TB_MDM_TERM_CAND A
                    SET    A.HINT = :hint
                         , %s
                    WHERE  A.CAND_ID IN (:ids)
                    AND    A.CAND_STAT IN %s""".formatted(AUDIT_SET, OPEN_IN),
                    audit(new MapSqlParameterSource("ids", chunk).addValue("hint", hint, Types.VARCHAR)));
        }
        return n;
    }

    /**
     * 사람 옛 약어 저장({@code candHint} {@code target=oldAbbr}, 2026-12-22) — 등록 전 대상만. 빈 값(null)이면 지워 계산 값으로 돌아간다.
     * 상태는 바꾸지 않는다. 고친 행 수.
     */
    public int saveOldAbbr(Collection<Long> candIds, String oldAbbr) {
        int n = 0;
        for (List<Long> chunk : LgcColWriter.chunks(List.copyOf(candIds))) {
            n += jdbc.update("""
                    UPDATE TB_MDM_TERM_CAND A
                    SET    A.OLD_ABBR = :v
                         , %s
                    WHERE  A.CAND_ID IN (:ids)
                    AND    A.CAND_STAT IN %s""".formatted(AUDIT_SET, OPEN_IN),
                    audit(new MapSqlParameterSource("ids", chunk).addValue("v", oldAbbr, Types.VARCHAR)));
        }
        return n;
    }

    /** 사람이 정한 옛 약어(없으면 null). */
    public String oldAbbrOf(long candId) {
        List<String> v = jdbc.queryForList("SELECT A.OLD_ABBR FROM TB_MDM_TERM_CAND A WHERE A.CAND_ID = :id",
                new MapSqlParameterSource("id", candId), String.class);
        return v.isEmpty() ? null : v.get(0);
    }

    // ── 용어 찾기 ───────────────────────────────────────────────────

    /**
     * 사전 용어 찾기({@code termLookup}) — 용어명·약어·영문명·별칭·동의어에 검색어가 든 용어(대소문자 무시). 같은 용어명·약어 → 앞이 같은 것 →
     * 짧은 용어명 순, 최대 {@code limit}건. 별칭·동의어 칸은 JSON 배열 글이라 글자 포함으로 본다.
     */
    public List<Map<String, Object>> termLookup(String keyword, int limit) {
        String k = keyword.trim().toUpperCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
        MapSqlParameterSource p = new MapSqlParameterSource("kw", "%" + k + "%").addValue("pre", k + "%")
                .addValue("eq", keyword.trim().toUpperCase(Locale.ROOT)).addValue("lim", limit);
        return jdbc.query("""
                SELECT A.TERM_ID, A.TERM_NAME, A.ENG_ABBR, A.ENG_NAME
                FROM   TB_MDM_TERM A
                WHERE  UPPER(A.TERM_NAME) LIKE :kw ESCAPE '\\'
                OR     UPPER(A.ENG_ABBR) LIKE :kw ESCAPE '\\'
                OR     UPPER(A.ENG_NAME) LIKE :kw ESCAPE '\\'
                OR     UPPER(A.ALIASES) LIKE :kw ESCAPE '\\'
                OR     UPPER(A.SYNONYMS) LIKE :kw ESCAPE '\\'
                ORDER BY CASE WHEN UPPER(A.TERM_NAME) = :eq OR UPPER(A.ENG_ABBR) = :eq THEN 0
                              WHEN UPPER(A.TERM_NAME) LIKE :pre ESCAPE '\\' OR UPPER(A.ENG_ABBR) LIKE :pre ESCAPE '\\' THEN 1
                              ELSE 2 END
                       , LENGTH(A.TERM_NAME), A.TERM_NAME, A.TERM_ID
                FETCH FIRST :lim ROWS ONLY""", p, (rs, i) -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("termId", rs.getLong("TERM_ID"));
            m.put("termName", rs.getString("TERM_NAME"));
            m.put("engAbbr", rs.getString("ENG_ABBR"));
            m.put("engName", rs.getString("ENG_NAME"));
            return m;
        });
    }

    /**
     * 낱말과 같은 말인 사전 용어(2026-12-22) — 용어명·약어가 같거나 별칭·동의어 배열에 그 말이 그대로 있다(대소문자 무시). 같은 용어명 → 약어 →
     * 별칭 → 동의어 순, 최대 {@code limit}건. {@code sameBy} = NAME·ABBR·ALIAS·SYNONYM. {@code systems} 는 사용 시스템 JSON 배열 글 그대로다.
     */
    public List<Map<String, Object>> sameTerms(String word, int limit) {
        if (word == null || word.isBlank()) {
            return List.of();
        }
        String eq = word.trim().toUpperCase(Locale.ROOT);
        String q = "%\"" + eq.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "\"%";
        MapSqlParameterSource p = new MapSqlParameterSource("eq", eq).addValue("q", q).addValue("lim", limit);
        return jdbc.query("""
                SELECT * FROM (
                  SELECT A.TERM_ID, A.TERM_NAME, A.ENG_ABBR, A.SYSTEMS
                       , CASE WHEN UPPER(A.TERM_NAME) = :eq THEN 'NAME' WHEN UPPER(A.ENG_ABBR) = :eq THEN 'ABBR'
                              WHEN UPPER(A.ALIASES) LIKE :q ESCAPE '\\' THEN 'ALIAS' ELSE 'SYNONYM' END SAME_BY
                  FROM   TB_MDM_TERM A
                  WHERE  UPPER(A.TERM_NAME) = :eq OR UPPER(A.ENG_ABBR) = :eq
                  OR     UPPER(A.ALIASES) LIKE :q ESCAPE '\\' OR UPPER(A.SYNONYMS) LIKE :q ESCAPE '\\')
                ORDER BY DECODE(SAME_BY, 'NAME', 0, 'ABBR', 1, 'ALIAS', 2, 3), TERM_NAME, TERM_ID
                FETCH FIRST :lim ROWS ONLY""", p, (rs, i) -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("termId", rs.getLong("TERM_ID"));
            m.put("termName", rs.getString("TERM_NAME"));
            m.put("abbr", rs.getString("ENG_ABBR"));
            m.put("systems", rs.getString("SYSTEMS"));
            m.put("sameBy", rs.getString("SAME_BY"));
            return m;
        });
    }

    /** 확정 값 저장 → 확인함. 보류에서 저장하면 보류가 풀린다. */
    public int saveFix(long candId, String fixJson) {
        return jdbc.update("""
                UPDATE TB_MDM_TERM_CAND A
                SET    A.FIX_JSON = :fix
                     , A.CAND_STAT = 'CONFIRMED'
                     , A.PREV_STAT = CASE WHEN A.CAND_STAT = 'HOLD' THEN NULL ELSE A.PREV_STAT END
                     , %s
                WHERE  A.CAND_ID = :id""".formatted(AUDIT_SET),
                audit(new MapSqlParameterSource("id", candId).addValue("fix", fixJson, Types.CLOB)));
    }

    /**
     * 상태를 바꾸고 바뀌기 전 상태를 {@code PREV_STAT} 에 둔다(보류·반려·등록). {@code from} 상태인 행만 바꾼다. 메모가 오면 같이 쓴다.
     * 바뀐 수.
     */
    public int moveStat(Collection<Long> candIds, Collection<String> from, String to, String memo, boolean setMemo) {
        int n = 0;
        for (List<Long> chunk : LgcColWriter.chunks(List.copyOf(candIds))) {
            n += jdbc.update("""
                    UPDATE TB_MDM_TERM_CAND A
                    SET    A.PREV_STAT = A.CAND_STAT
                         , A.CAND_STAT = :to
                         , A.MEMO = CASE WHEN :setMemo = 'Y' THEN :memo ELSE A.MEMO END
                         , %s
                    WHERE  A.CAND_ID IN (:ids)
                    AND    A.CAND_STAT IN (:from)""".formatted(AUDIT_SET),
                    audit(new MapSqlParameterSource("ids", chunk).addValue("from", List.copyOf(from)).addValue("to", to)
                            .addValue("setMemo", setMemo ? "Y" : "N").addValue("memo", cut(memo, 1000), Types.VARCHAR)));
        }
        return n;
    }

    /** 등록 끝 — 등록·대체한 용어 ID 를 쓰고, 바뀌기 전 상태를 둔다. 확정 값이 오면 같이 쓴다([별칭으로 등록]). */
    public int register(long candId, long termId, String fixJson) {
        return jdbc.update("""
                UPDATE TB_MDM_TERM_CAND A
                SET    A.PREV_STAT = CASE WHEN A.CAND_STAT = 'REGISTERED' THEN A.PREV_STAT ELSE A.CAND_STAT END
                     , A.CAND_STAT = 'REGISTERED'
                     , A.TERM_ID = :termId
                     , A.FIX_JSON = NVL(:fix, A.FIX_JSON)
                     , %s
                WHERE  A.CAND_ID = :id""".formatted(AUDIT_SET),
                audit(new MapSqlParameterSource("id", candId).addValue("termId", termId).addValue("fix", fixJson, Types.CLOB)));
    }

    /**
     * 그 전 상태로 되돌린다(보류·반려 되돌리기, [등록 취소]). 그 전 상태가 없거나 보류·반려·등록 끝이면 유추 값 유무로 유추됨·유추 전.
     * 용어 ID 는 지운다. {@code from} 상태인 행만. 바뀐 수.
     */
    public int restorePrev(Collection<Long> candIds, Collection<String> from) {
        int n = 0;
        for (List<Long> chunk : LgcColWriter.chunks(List.copyOf(candIds))) {
            n += jdbc.update("""
                    UPDATE TB_MDM_TERM_CAND A
                    SET    A.CAND_STAT = CASE WHEN A.PREV_STAT IN ('NEW','INFERRED','CONFIRMED') THEN A.PREV_STAT
                                              WHEN A.FIX_JSON IS NOT NULL THEN 'CONFIRMED'
                                              WHEN A.AI_JSON IS NOT NULL THEN 'INFERRED' ELSE 'NEW' END
                         , A.PREV_STAT = NULL
                         , A.TERM_ID = NULL
                         , %s
                    WHERE  A.CAND_ID IN (:ids)
                    AND    A.CAND_STAT IN (:from)""".formatted(AUDIT_SET),
                    audit(new MapSqlParameterSource("ids", chunk).addValue("from", List.copyOf(from))));
        }
        return n;
    }

    // ── 덩어리 나누기(2026-12-21) ──────────────────────────────────

    /** 사람이 넣은 대상 표시({@code MANUAL_YN = 'Y'}, mdm V26) — [용어 대상으로]·[나누기] 조각. 빈 대상 정리가 지우지 않는다. */
    public int markManual(Collection<Long> candIds) {
        int n = 0;
        for (List<Long> chunk : LgcColWriter.chunks(List.copyOf(candIds))) {
            n += jdbc.update("""
                    UPDATE TB_MDM_TERM_CAND A
                    SET    A.MANUAL_YN = 'Y'
                         , %s
                    WHERE  A.CAND_ID IN (:ids)
                    AND    A.MANUAL_YN = 'N'""".formatted(AUDIT_SET), audit(new MapSqlParameterSource("ids", chunk)));
        }
        return n;
    }

    /**
     * 빈 대상 정리 — 걸린 행이 없고, 유추 전이고, 유추 값·확정 값·힌트·메모·유추 실패가 없고, 사람이 넣지 않은 대상을 지운다.
     * 덩어리를 조각으로 모은 뒤 남은 옛 덩어리 대상이 여기에 든다. 사람이 손댄 대상은 지우지 않는다. 지운 수.
     */
    public int deleteOrphans() {
        return jdbc.update("""
                DELETE FROM TB_MDM_TERM_CAND C
                WHERE  C.CAND_STAT = 'NEW'
                AND    C.MANUAL_YN = 'N'
                AND    C.AI_JSON IS NULL
                AND    C.FIX_JSON IS NULL
                AND    C.HINT IS NULL
                AND    C.MEMO IS NULL
                AND    C.INFER_ERR IS NULL
                AND    NOT EXISTS (SELECT 1 FROM TB_MDM_TERM_CAND_SRC S WHERE S.CAND_ID = C.CAND_ID)""",
                new MapSqlParameterSource());
    }

    /**
     * 분해 추가 낱말 — 낱말 → {대상 ID, 가안 약어}.
     * <ul>
     *   <li>확인함 대상(2026-12-22) — 확정 값의 약어로 미리 자른다. 새 용어·합성어는 {@code engAbbr}, 별칭·동의어는 대표 용어 약어
     *       ({@code repTermId} → 사전, 없으면 {@code termName} 의 사전 용어, 그래도 없으면 같은 이름 확인함 새 용어의 {@code engAbbr}).
     *       반려·나누기는 넣지 않는다. 사람이 넣은 대상이 아니어도 넣는다.</li>
     *   <li>사람이 넣은 열린 대상(2026-12-21, {@code MANUAL_YN = 'Y'}, 유추 전·유추됨·확인함·보류) — 약어 없음({@code ***}).</li>
     * </ul>
     * 둘 다 사전 용어가 아니라 분해 토큰은 {@code CANDIDATE} 이고, 행은 「분해 끝」이 되지 않는다({@link LgcSplitResult#of}).
     */
    public Map<String, com.dongkuk.dmes.mdm.dma.naming.ComposeOptions.ExtraWord> manualOpenWords() {
        Map<String, com.dongkuk.dmes.mdm.dma.naming.ComposeOptions.ExtraWord> out = new LinkedHashMap<>();
        record Fix(long candId, String word, String act, String abbr, Long rep, String termName, Long repCand) {
        }
        List<Fix> fixes = jdbc.query("""
                SELECT C.CAND_ID, C.WORD,
                       JSON_VALUE(C.FIX_JSON, '$.action') ACT,
                       JSON_VALUE(C.FIX_JSON, '$.engAbbr') ABBR,
                       JSON_VALUE(C.FIX_JSON, '$.repTermId' RETURNING NUMBER) REP,
                       JSON_VALUE(C.FIX_JSON, '$.termName') TNAME,
                       JSON_VALUE(C.FIX_JSON, '$.repCandId' RETURNING NUMBER) REPC
                FROM   TB_MDM_TERM_CAND C
                WHERE  C.CAND_STAT = 'CONFIRMED'
                AND    C.FIX_JSON IS NOT NULL
                ORDER BY C.CAND_ID""", new MapSqlParameterSource(), (rs, i) -> {
            long rep = rs.getLong("REP");
            Long repId = rs.wasNull() ? null : rep;
            long repc = rs.getLong("REPC");
            Long repCandId = rs.wasNull() ? null : repc;
            return new Fix(rs.getLong("CAND_ID"), rs.getString("WORD"), rs.getString("ACT"), blankToNull(rs.getString("ABBR")),
                    repId, blankToNull(rs.getString("TNAME")), repCandId);
        });
        Map<String, String> newTermAbbr = new HashMap<>();
        Map<Long, String> candAbbr = new HashMap<>();
        for (Fix f : fixes) {
            if (("NEW_TERM".equals(f.act()) || "COMPOUND".equals(f.act())) && f.abbr() != null) {
                candAbbr.put(f.candId(), f.abbr());
                newTermAbbr.putIfAbsent(f.word(), f.abbr());
                if (f.termName() != null) {
                    newTermAbbr.putIfAbsent(f.termName(), f.abbr());
                }
            }
        }
        for (Fix f : fixes) {
            String abbr;
            if ("NEW_TERM".equals(f.act()) || "COMPOUND".equals(f.act())) {
                abbr = f.abbr();
            } else if ("ALIAS".equals(f.act()) || "SYNONYM".equals(f.act())) {
                abbr = f.rep() != null ? termAbbrById(f.rep()) : null;
                if (abbr == null && f.repCand() != null) {
                    abbr = candAbbr.containsKey(f.repCand()) ? candAbbr.get(f.repCand()) : repCandAbbr(f.repCand());
                }
                if (abbr == null && f.termName() != null) {
                    abbr = termAbbrByName(f.termName());
                    abbr = abbr != null ? abbr : newTermAbbr.get(f.termName());
                }
            } else {
                continue;
            }
            out.putIfAbsent(f.word(), new com.dongkuk.dmes.mdm.dma.naming.ComposeOptions.ExtraWord(f.candId(), abbr));
        }
        jdbc.query("""
                SELECT C.CAND_ID, C.WORD
                FROM   TB_MDM_TERM_CAND C
                WHERE  C.MANUAL_YN = 'Y'
                AND    %s
                ORDER BY C.CAND_ID""".formatted(OPEN_CAND), new MapSqlParameterSource(), rs -> {
            out.putIfAbsent(rs.getString("WORD"), new com.dongkuk.dmes.mdm.dma.naming.ComposeOptions.ExtraWord(rs.getLong("CAND_ID"), null));
        });
        return out;
    }

    /** 등록 끝 대표 대상의 용어 약어(확인함 대표는 확정 약어 지도가 맡는다). 보류·반려·열린 대상이면 null — 대표 약어를 잃는다. */
    private String repCandAbbr(long candId) {
        List<String> r = jdbc.queryForList("""
                SELECT T.ENG_ABBR
                FROM   TB_MDM_TERM_CAND C
                JOIN   TB_MDM_TERM T ON T.TERM_ID = C.TERM_ID
                WHERE  C.CAND_ID = :id
                AND    C.CAND_STAT = 'REGISTERED'""", new MapSqlParameterSource("id", candId), String.class);
        return r.isEmpty() ? null : blankToNull(r.get(0));
    }

    /** 확인함 대상(확정 값 있음, 2026-12-22) — 등록과 같이 다룬다(겹침 검사·KURE·대표). 확정 값이 깨진 대상은 뺀다. */
    public List<LgcCandRules.Peer> confirmedPeers() {
        List<LgcCandRules.Peer> out = new ArrayList<>();
        jdbc.query("""
                SELECT C.CAND_ID, C.WORD, C.FIX_JSON
                FROM   TB_MDM_TERM_CAND C
                WHERE  C.CAND_STAT = 'CONFIRMED'
                AND    C.FIX_JSON IS NOT NULL
                ORDER BY C.CAND_ID""", new MapSqlParameterSource(), rs -> {
            Object fix = LgcTermCandService.parseJson(rs.getString("FIX_JSON"));
            if (fix instanceof Map<?, ?> m) {
                @SuppressWarnings("unchecked")
                Map<String, Object> mm = (Map<String, Object>) m;
                LgcCandRules.Peer p = LgcCandRules.peerOf(rs.getLong("CAND_ID"), rs.getString("WORD"), mm);
                if (p != null) {
                    out.add(p);
                }
            }
        });
        return out;
    }

    /** 확인함 대상 중 대표가 {@code repCandIds} 인 대상(별칭·동의어, {@code repCandId}). */
    public List<Cand> dependents(Collection<Long> repCandIds) {
        if (repCandIds == null || repCandIds.isEmpty()) {
            return List.of();
        }
        List<Cand> out = new ArrayList<>();
        for (List<Long> chunk : LgcColWriter.chunks(List.copyOf(repCandIds))) {
            out.addAll(jdbc.query(CAND_SELECT + """
                    WHERE A.CAND_STAT = 'CONFIRMED'
                    AND   JSON_VALUE(A.FIX_JSON, '$.repCandId' RETURNING NUMBER) IN (:ids)
                    ORDER BY A.CAND_ID""", new MapSqlParameterSource("ids", chunk), LgcTermCandStore::cand));
        }
        return out;
    }

    /** 확정 값을 지우고 열린 대상으로 — 유추 값이 있으면 유추됨, 없으면 유추 전(확인함 대상만). 바뀐 수. */
    public int clearFixToOpen(long candId) {
        return jdbc.update("""
                UPDATE TB_MDM_TERM_CAND A
                SET    A.FIX_JSON = NULL
                     , A.CAND_STAT = CASE WHEN A.AI_JSON IS NOT NULL THEN 'INFERRED' ELSE 'NEW' END
                     , A.PREV_STAT = NULL
                     , %s
                WHERE  A.CAND_ID = :id
                AND    A.CAND_STAT = 'CONFIRMED'""".formatted(AUDIT_SET), audit(new MapSqlParameterSource("id", candId)));
    }

    private String termAbbrById(long termId) {
        List<String> r = jdbc.queryForList("SELECT T.ENG_ABBR FROM TB_MDM_TERM T WHERE T.TERM_ID = :id",
                new MapSqlParameterSource("id", termId), String.class);
        return r.isEmpty() ? null : blankToNull(r.get(0));
    }

    private String termAbbrByName(String name) {
        List<String> r = jdbc.queryForList("SELECT T.ENG_ABBR FROM TB_MDM_TERM T WHERE T.TERM_NAME = :n ORDER BY T.TERM_ID",
                new MapSqlParameterSource("n", name), String.class);
        return r.isEmpty() ? null : blankToNull(r.get(0));
    }

    private static String blankToNull(String v) {
        return v == null || v.isBlank() ? null : v.trim();
    }

    /** 낱말로 자르기 대상 행 조건 — 다듬은 설명에 낱말이 들고(대소문자 무시) 분해 상태를 바꿀 수 있는 행(미처리·용어 대기·분해 끝, 보류·제외·확정 뺌). */
    private static final String WORD_CUT_ROWS = """
            A.CLEAN_CMT IS NOT NULL
            AND    INSTR(UPPER(A.CLEAN_CMT), UPPER(:w)) > 0
            AND    A.PROC_STAT IN ('NEW','TERM_WAIT','SPLIT')""";

    /** 낱말로 자르기(2026-12-21, {@code wordCut}) — 다듬은 설명에 낱말이 든 행 ID(행 ID 순). */
    public List<Long> wordCutRowIds(String word) {
        return jdbc.queryForList("SELECT A.LGC_COL_ID FROM TB_MDM_LGC_COL A WHERE " + WORD_CUT_ROWS + " ORDER BY A.LGC_COL_ID",
                new MapSqlParameterSource("w", word), Long.class);
    }

    /** 낱말로 자르기 미리 보기 — 낱말이 든 다듬은 설명(행 많은 순, 같으면 글자 순) {@code limit} 개. */
    public List<String> wordCutSample(String word, int limit) {
        return jdbc.queryForList("""
                SELECT A.CLEAN_CMT
                FROM   TB_MDM_LGC_COL A
                WHERE  %s
                GROUP BY A.CLEAN_CMT
                ORDER BY COUNT(*) DESC, A.CLEAN_CMT
                FETCH FIRST :lim ROWS ONLY""".formatted(WORD_CUT_ROWS), new MapSqlParameterSource("w", word).addValue("lim", limit),
                String.class);
    }

    /** 대상에 걸린 기존 컬럼 한 행 — ID·다듬은 설명. */
    public record LinkedRow(long lgcColId, String cleanCmt) {
    }

    /** 대상에 걸린 기존 컬럼(행 ID 순) — 낱말 바꾸기가 다듬은 설명에서 새 낱말을 찾는다. */
    public List<LinkedRow> linkedRows(long candId) {
        return jdbc.query("""
                SELECT L.LGC_COL_ID, L.CLEAN_CMT
                FROM   TB_MDM_TERM_CAND_SRC S
                JOIN   TB_MDM_LGC_COL L ON L.LGC_COL_ID = S.LGC_COL_ID
                WHERE  S.CAND_ID = :id
                ORDER BY L.LGC_COL_ID""", new MapSqlParameterSource("id", candId),
                (rs, i) -> new LinkedRow(rs.getLong(1), rs.getString(2)));
    }

    /**
     * 긴 용어명 등록 뒤 남은 낱말 대상을 유추 전으로 되돌린다(2026-12-21, 「재」 → 재처리) — 확정 값·유추 값·힌트·유추 실패·용어 ID 를 지우고
     * 바뀌기 전 상태를 둔다. 남은 행(다른 뜻)을 다시 정하게 한다. 바뀐 수.
     */
    public int resetToNew(long candId) {
        return jdbc.update("""
                UPDATE TB_MDM_TERM_CAND A
                SET    A.PREV_STAT = A.CAND_STAT
                     , A.CAND_STAT = 'NEW'
                     , A.FIX_JSON = NULL
                     , A.AI_JSON = NULL
                     , A.HINT = NULL
                     , A.INFER_ERR = NULL
                     , A.TERM_ID = NULL
                     , %s
                WHERE  A.CAND_ID = :id""".formatted(AUDIT_SET), audit(new MapSqlParameterSource("id", candId)));
    }

    /** 대상에 걸린 행 수 — 제외 행 뺌(목록 「걸린 행」 {@code srcRowCnt} 와 같은 수, [삭제] 판정). */
    public int activeLinkCount(long candId) {
        Integer n = jdbc.queryForObject("""
                SELECT COUNT(*)
                FROM   TB_MDM_TERM_CAND_SRC S
                JOIN   TB_MDM_LGC_COL L ON L.LGC_COL_ID = S.LGC_COL_ID
                WHERE  S.CAND_ID = :id
                AND    L.PROC_STAT <> 'EXCLUDED'""", new MapSqlParameterSource("id", candId), Integer.class);
        return n == null ? 0 : n;
    }

    /**
     * 용어 대상 삭제(2026-12-22, {@code candDelete}) — 걸린 행(제외 행 뺌)이 없고 등록 끝·나눔이 아닌 대상 하나를 지운다. 먼저 제외 행에 걸린
     * 연결({@code TB_MDM_TERM_CAND_SRC})을 지우고 대상을 지운다. 대상을 가리키는 다른 표는 없다. 다른 대상 삭제(빈 대상 정리)처럼 감사 기록
     * 없이 지운다. 지운 대상 수(0 또는 1).
     */
    public int deleteCand(long candId) {
        String guard = """
                EXISTS (SELECT 1 FROM TB_MDM_TERM_CAND C WHERE C.CAND_ID = :id AND C.CAND_STAT NOT IN ('REGISTERED','SPLIT'))
                AND NOT EXISTS (SELECT 1 FROM TB_MDM_TERM_CAND_SRC X JOIN TB_MDM_LGC_COL L ON L.LGC_COL_ID = X.LGC_COL_ID
                                WHERE X.CAND_ID = :id AND L.PROC_STAT <> 'EXCLUDED')""";
        MapSqlParameterSource p = new MapSqlParameterSource("id", candId);
        jdbc.update("DELETE FROM TB_MDM_TERM_CAND_SRC S WHERE S.CAND_ID = :id AND " + guard, p);
        return jdbc.update("""
                DELETE FROM TB_MDM_TERM_CAND C
                WHERE  C.CAND_ID = :id
                AND    C.CAND_STAT NOT IN ('REGISTERED','SPLIT')
                AND    NOT EXISTS (SELECT 1 FROM TB_MDM_TERM_CAND_SRC S WHERE S.CAND_ID = C.CAND_ID)""", p);
    }

    /** 사람이 넣은 표시를 뗀다(합치기·자르기 취소) — 이관 분해의 추가 낱말에서 빠진다. 바꾼 대상 수. */
    public int unmarkManual(long candId) {
        return jdbc.update("""
                UPDATE TB_MDM_TERM_CAND A
                SET    A.MANUAL_YN = 'N'
                     , %s
                WHERE  A.CAND_ID = :id
                AND    A.MANUAL_YN = 'Y'""".formatted(AUDIT_SET), audit(new MapSqlParameterSource("id", candId)));
    }

    /** 사람이 넣은 대상인지({@code MANUAL_YN = 'Y'}). 없는 대상이면 false. */
    public boolean isManual(long candId) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND A WHERE A.CAND_ID = :id AND A.MANUAL_YN = 'Y'",
                new MapSqlParameterSource("id", candId), Integer.class);
        return n != null && n > 0;
    }

    /** 대상에 걸린 행 수. */
    public int linkCount(long candId) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC S WHERE S.CAND_ID = :id",
                new MapSqlParameterSource("id", candId), Integer.class);
        return n == null ? 0 : n;
    }

    /**
     * 낱말을 바꾼 옛 대상 지우기 — 걸린 행이 없고, 열린 상태이고, 사람이 손대지 않은(확정 값·힌트·메모 없음, {@code MANUAL_YN = 'N'}) 대상
     * 하나만 지운다. 유추 값은 보지 않는다(잘못 자른 낱말의 유추다). 지운 수(0 또는 1).
     */
    public int deleteIfUntouched(long candId) {
        return jdbc.update("""
                DELETE FROM TB_MDM_TERM_CAND C
                WHERE  C.CAND_ID = :id
                AND    %s
                AND    C.MANUAL_YN = 'N'
                AND    C.FIX_JSON IS NULL
                AND    C.HINT IS NULL
                AND    C.MEMO IS NULL
                AND    NOT EXISTS (SELECT 1 FROM TB_MDM_TERM_CAND_SRC S WHERE S.CAND_ID = C.CAND_ID)""".formatted(OPEN_CAND),
                new MapSqlParameterSource("id", candId));
    }

    /**
     * 낱말 바꾸기 값 옮기기(2026-12-22) — 옛 대상의 유추 값·확정 값·힌트·메모·상태(그 전 상태 포함)를 새 낱말 대상에 통째로 쓴다. 새 대상에
     * 유추 값·확정 값이 없고 열린 상태일 때만 쓴다(칸마다 섞지 않는다). 힌트·메모는 옛 대상 값이 있으면 그 값, 없으면 새 대상 값을 둔다.
     * 상태는 옛 대상이 유추됨·확인함·보류일 때만 옮긴다. 옛 대상은 그대로다(지우기는 {@link #deleteCarried}). 바뀐 수(0 또는 1).
     */
    public int carryFrom(long oldCandId, long newCandId) {
        return jdbc.update("""
                UPDATE TB_MDM_TERM_CAND A
                SET    (A.AI_JSON, A.FIX_JSON, A.HINT, A.MEMO, A.OLD_ABBR, A.CAND_STAT, A.PREV_STAT) = (
                           SELECT O.AI_JSON, O.FIX_JSON, NVL(O.HINT, A.HINT), NVL(O.MEMO, A.MEMO), NVL(O.OLD_ABBR, A.OLD_ABBR)
                                , CASE WHEN O.CAND_STAT IN ('INFERRED','CONFIRMED','HOLD') THEN O.CAND_STAT ELSE A.CAND_STAT END
                                , CASE WHEN O.CAND_STAT IN ('INFERRED','CONFIRMED','HOLD') THEN O.PREV_STAT ELSE A.PREV_STAT END
                           FROM   TB_MDM_TERM_CAND O
                           WHERE  O.CAND_ID = :oldId)
                     , %s
                WHERE  A.CAND_ID = :newId
                AND    A.CAND_ID <> :oldId
                AND    A.AI_JSON IS NULL
                AND    A.FIX_JSON IS NULL
                AND    A.CAND_STAT IN %s
                AND    EXISTS (SELECT 1 FROM TB_MDM_TERM_CAND O WHERE O.CAND_ID = :oldId)""".formatted(AUDIT_SET, OPEN_IN),
                audit(new MapSqlParameterSource("oldId", oldCandId).addValue("newId", newCandId)));
    }

    /**
     * 값을 옮긴 옛 대상 지우기(2026-12-22, 낱말 바꾸기) — 걸린 행이 없고 열린 상태면 지운다. 확정 값·힌트·사람이 넣음은 보지 않는다(이미 새
     * 낱말로 옮겼다). 다른 대상 삭제({@link #deleteIfUntouched}·{@link #deleteOrphans})와 같이 감사 기록 없이 지운다. 지운 수(0 또는 1).
     */
    public int deleteCarried(long candId) {
        return jdbc.update("""
                DELETE FROM TB_MDM_TERM_CAND C
                WHERE  C.CAND_ID = :id
                AND    %s
                AND    NOT EXISTS (SELECT 1 FROM TB_MDM_TERM_CAND_SRC S WHERE S.CAND_ID = C.CAND_ID)""".formatted(OPEN_CAND),
                new MapSqlParameterSource("id", candId));
    }

    /** 나눔 규칙 — 대문자 낱말 → 조각(확정 값 {@code parts}). 나눔 상태 대상만. */
    public Map<String, List<String>> splitRules() {
        Map<String, List<String>> out = new HashMap<>();
        jdbc.query("SELECT A.WORD, A.FIX_JSON FROM TB_MDM_TERM_CAND A WHERE A.CAND_STAT = 'SPLIT'", new MapSqlParameterSource(), rs -> {
            Object fix = LgcTermCandService.parseJson(rs.getString("FIX_JSON"));
            if (fix instanceof Map<?, ?> m && m.get("parts") instanceof List<?> parts && parts.size() > 1) {
                out.put(rs.getString("WORD").trim().toUpperCase(Locale.ROOT), parts.stream().map(String::valueOf).toList());
            }
        });
        return out;
    }

    /** 나눔으로 — 바뀌기 전 상태를 두고 확정 값에 나눈 조각을 쓴다. 나눌 수 있는 상태(등록 전)만. 바뀐 수. */
    public int markSplit(long candId, String fixJson) {
        return jdbc.update("""
                UPDATE TB_MDM_TERM_CAND A
                SET    A.PREV_STAT = A.CAND_STAT
                     , A.CAND_STAT = 'SPLIT'
                     , A.FIX_JSON = :fix
                     , %s
                WHERE  A.CAND_ID = :id
                AND    A.CAND_STAT IN %s""".formatted(AUDIT_SET, OPEN_IN),
                audit(new MapSqlParameterSource("id", candId).addValue("fix", fixJson, Types.CLOB)));
    }

    /** 나눔을 풀 때 확정 값을 나누기 전 값으로 되돌린다(없으면 비움). 나눔 상태만. */
    public int restoreFixOfSplit(long candId, String prevFixJson) {
        return jdbc.update("""
                UPDATE TB_MDM_TERM_CAND A
                SET    A.FIX_JSON = :fix
                     , %s
                WHERE  A.CAND_ID = :id
                AND    A.CAND_STAT = 'SPLIT'""".formatted(AUDIT_SET),
                audit(new MapSqlParameterSource("id", candId).addValue("fix", prevFixJson, Types.CLOB)));
    }

    /** 확정 값을 지운다 — [별칭으로 등록]이 넣은 값을 [등록 취소]가 걷는다. */
    public int clearFix(long candId) {
        return jdbc.update("""
                UPDATE TB_MDM_TERM_CAND A
                SET    A.FIX_JSON = NULL
                     , %s
                WHERE  A.CAND_ID = :id""".formatted(AUDIT_SET), audit(new MapSqlParameterSource("id", candId)));
    }

    // ── 참고 사전 ────────────────────────────────────────────────────

    public int deleteRefs(String srcName) {
        return jdbc.update("DELETE FROM TB_MDM_TERM_REF A WHERE A.SRC_NAME = :src", new MapSqlParameterSource("src", srcName));
    }

    public int insertRefs(String srcName, List<Map<String, String>> rows) {
        if (rows.isEmpty()) {
            return 0;
        }
        AuditStamp stamp = auditSupport.currentStamp();
        List<SqlParameterSource> params = new ArrayList<>(rows.size());
        for (Map<String, String> r : rows) {
            params.add(audit(new MapSqlParameterSource("src", cut(srcName, 200))
                    .addValue("word", cut(r.get("WORD"), 200))
                    .addValue("engName", cut(r.get("ENG_NAME"), 400), Types.VARCHAR)
                    .addValue("abbr", cut(r.get("ABBR"), 100), Types.VARCHAR)
                    .addValue("category", cut(r.get("CATEGORY"), 200), Types.VARCHAR)
                    .addValue("classYn", r.get("CLASS_WORD_YN"), Types.VARCHAR)
                    .addValue("synonyms", cutBytes(r.get("SYNONYMS"), 4000), Types.VARCHAR), stamp));
        }
        int[] c = jdbc.batchUpdate("""
                INSERT INTO TB_MDM_TERM_REF (SRC_NAME, WORD, ENG_NAME, ABBR, CATEGORY, CLASS_WORD_YN, SYNONYMS
                     , VER, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID)
                VALUES (:src, :word, :engName, :abbr, :category, :classYn, :synonyms
                     , 0, :uUsrId, :uAt, :uSvcId, :uPgmId, :uUsrId, :uAt, :uSvcId, :uPgmId)""",
                params.toArray(SqlParameterSource[]::new));
        int n = 0;
        for (int x : c) {
            n += x < 0 ? 1 : x; // 일괄 실행이 -2(SUCCESS_NO_INFO)를 줄 수 있다
        }
        return n;
    }

    public int countRefs(String srcName) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_REF A WHERE A.SRC_NAME = :src",
                new MapSqlParameterSource("src", srcName), Integer.class);
        return n == null ? 0 : n;
    }

    /**
     * 참고 사전에서 낱말이 단어이거나 유의어에 든 항목(최대 50). 유의어는 쉼표로 나누고 괄호 주석을 떼어 맞춘다. {@code via} 는 {@code WORD} 또는
     * {@code SYNONYM}. 약어는 참고만 한다(설계 §8.1).
     */
    /** 참고 사전 단어 전체(KURE 참고 행) — 단어가 빈 행은 뺀다. */
    public List<LgcTokenSimilarity.RefWord> refWords() {
        return jdbc.query("""
                SELECT A.REF_ID, A.SRC_NAME, A.WORD, A.ENG_NAME, A.ABBR, A.CATEGORY
                FROM   TB_MDM_TERM_REF A
                WHERE  A.WORD IS NOT NULL
                ORDER BY A.REF_ID""", new MapSqlParameterSource(),
                (rs, i) -> new LgcTokenSimilarity.RefWord(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6)));
    }

    public List<Map<String, Object>> refsMatching(String word) {
        List<Map<String, Object>> out = new ArrayList<>();
        jdbc.query("""
                SELECT A.REF_ID, A.SRC_NAME, A.WORD, A.ENG_NAME, A.ABBR, A.CATEGORY, A.CLASS_WORD_YN, A.SYNONYMS
                FROM   TB_MDM_TERM_REF A
                WHERE  UPPER(A.WORD) = UPPER(:w)
                OR     UPPER(A.ABBR) = UPPER(:w)
                OR     INSTR(UPPER(A.SYNONYMS), UPPER(:w)) > 0
                ORDER BY A.SRC_NAME, A.REF_ID
                FETCH FIRST 200 ROWS ONLY""", new MapSqlParameterSource("w", word), rs -> {
            String refWord = rs.getString("WORD");
            String syn = rs.getString("SYNONYMS");
            String abbr = rs.getString("ABBR");
            String via = refWord != null && refWord.trim().equalsIgnoreCase(word) ? "WORD"
                    : LgcCandRules.refSynonyms(syn).stream().anyMatch(s -> s.equalsIgnoreCase(word)) ? "SYNONYM"
                    : abbr != null && abbr.trim().equalsIgnoreCase(word) ? "ABBR" : null;
            if (via == null || out.size() >= 50) {
                return;
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("refId", rs.getLong("REF_ID"));
            m.put("srcName", rs.getString("SRC_NAME"));
            m.put("word", refWord);
            m.put("engName", rs.getString("ENG_NAME"));
            m.put("abbr", rs.getString("ABBR"));
            m.put("category", rs.getString("CATEGORY"));
            m.put("classWord", "Y".equals(rs.getString("CLASS_WORD_YN")));
            m.put("synonyms", syn);
            m.put("via", via);
            out.add(m);
        });
        out.sort((a, b) -> "WORD".equals(a.get("via")) == "WORD".equals(b.get("via")) ? 0 : "WORD".equals(a.get("via")) ? -1 : 1);
        return out;
    }

    // ── 공통 ─────────────────────────────────────────────────────────

    private MapSqlParameterSource audit(MapSqlParameterSource p) {
        return audit(p, auditSupport.currentStamp());
    }

    private MapSqlParameterSource audit(MapSqlParameterSource p, AuditStamp stamp) {
        return p.addValue("uUsrId", stamp.userId(), Types.VARCHAR)
                .addValue("uAt", temporal.toDb(stamp.at()))
                .addValue("uSvcId", stamp.serviceId(), Types.VARCHAR)
                .addValue("uPgmId", stamp.programId(), Types.VARCHAR);
    }
}
