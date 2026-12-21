package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import com.dongkuk.dmes.mdm.dma.lgcColMng.dto.LgcColSearchRequest;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * 기존 컬럼 읽기(JDBC) — COLUMN_NAME 묶음 목록·상태별 수·관련 테이블 행·참고 사전(기능설계서 §3). 묶음·쪽 나누기는 DB 가 한다.
 */
@Repository
public class LgcColReader {

    /** 타입 글자 식 — {@link LgcColRules#typeText} 와 같은 모양. */
    static final String TYPE_TEXT = "CASE WHEN A.DATA_TYPE IS NULL THEN NULL WHEN A.DATA_LEN IS NULL THEN A.DATA_TYPE"
            + " ELSE A.DATA_TYPE || '(' || A.DATA_LEN || CASE WHEN A.DATA_SCALE IS NOT NULL THEN ',' || A.DATA_SCALE END || ')' END";

    private final NamedParameterJdbcTemplate jdbc;

    public LgcColReader(JdbcTemplate jdbc) {
        this.jdbc = new NamedParameterJdbcTemplate(jdbc);
    }

    // ── search ───────────────────────────────────────────────────────

    /** 조건을 SQL 로 만든 것. */
    record Filter(String withSql, MapSqlParameterSource params) {
    }

    /**
     * 조건 → 묶음 CTE({@code F} 행, {@code H} 묶음). 원천 시스템·테이블 묶음은 행 조건(묶음 값도 그 행으로 센다), 테이블명·검색어·분해
     * 결과는 「그런 행이 하나라도 있는 COLUMN_NAME」 조건이다.
     */
    static Filter filter(LgcColSearchRequest req) {
        MapSqlParameterSource p = new MapSqlParameterSource();
        List<String> rowCond = new ArrayList<>();
        String srcSys = code(req.getSrcSys());
        if (srcSys != null) {
            rowCond.add("%1$s.SRC_SYS = :srcSys");
            p.addValue("srcSys", srcSys);
        }
        String tblGrp = code(req.getTblGrp());
        if (tblGrp != null) {
            rowCond.add("%1$s.TBL_GRP = :tblGrp");
            p.addValue("tblGrp", tblGrp);
        }
        List<String> existCond = new ArrayList<>();
        if (req.getTableName() != null && !req.getTableName().isBlank()) {
            existCond.add("B.TABLE_NAME LIKE :tableLike ESCAPE '\\'");
            p.addValue("tableLike", LgcColRules.likeUpper(req.getTableName()));
        }
        if (req.getKeyword() != null && !req.getKeyword().isBlank()) {
            existCond.add("(B.COLUMN_NAME LIKE :kw ESCAPE '\\' OR UPPER(B.COMMENTS) LIKE :kw ESCAPE '\\'"
                    + " OR UPPER(B.CLEAN_CMT) LIKE :kw ESCAPE '\\')");
            p.addValue("kw", LgcColRules.likeUpper(req.getKeyword()));
        }
        String split = code(req.getSplitFilter());
        if (split != null) {
            existCond.add(switch (split) {
                case "TERM_ONLY" -> "B.SPLIT_DONE_YN = 'Y' AND B.PLACEHOLDER_YN = 'N' AND B.SPLIT_JSON IS NOT NULL";
                case "WITH_CAND" -> "B.PLACEHOLDER_YN = 'Y' AND JSON_EXISTS(B.SPLIT_JSON, '$.tokens[*]?(@.candId != null)')";
                case "UNKNOWN" -> "B.PLACEHOLDER_YN = 'Y'";
                case "NO_DESC" -> "B.COMMENTS IS NULL";
                default -> throw com.dongkuk.dmes.mdm.common.support.MdmErrors.invalid(
                        "분해 결과 조건은 ALL·TERM_ONLY·WITH_CAND·UNKNOWN·NO_DESC 중 하나입니다: " + split);
            });
        }
        List<String> where = new ArrayList<>();
        rowCond.forEach(c -> where.add(c.formatted("A")));
        if (!existCond.isEmpty()) {
            List<String> sub = new ArrayList<>();
            rowCond.forEach(c -> sub.add(c.formatted("B")));
            sub.addAll(existCond);
            where.add("A.COLUMN_NAME IN (SELECT B.COLUMN_NAME\n"
                    + "                       FROM   TB_MDM_LGC_COL B\n"
                    + "                       WHERE  " + String.join("\n                       AND    ", sub) + ")");
        }
        String whereSql = where.isEmpty() ? "" : "WHERE  " + String.join("\nAND    ", where) + "\n";
        String rankCase = rankCase();
        String sql = """
                WITH F AS (
                SELECT A.COLUMN_NAME, A.COMMENTS, A.CLEAN_CMT, A.PROP_LOGICAL, A.PROP_PHYS, A.PLACEHOLDER_YN, A.PROC_STAT
                     , A.EXCL_CAND_YN
                     , %s TYPE_TEXT
                     , %s STAT_RANK
                FROM   TB_MDM_LGC_COL A
                %s)
                , G AS (
                SELECT A.COLUMN_NAME
                     , COUNT(*) TBL_CNT
                     , COUNT(DISTINCT NVL(A.CLEAN_CMT, A.COMMENTS)) DESC_CNT
                     , STATS_MODE(A.COMMENTS) REP_CMT
                     , STATS_MODE(A.CLEAN_CMT) REP_CLEAN
                     , STATS_MODE(A.PROP_LOGICAL) REP_LOGICAL
                     , STATS_MODE(A.PROP_PHYS) REP_PHYS
                     , COUNT(DISTINCT A.PROP_PHYS) PHYS_CNT
                     , MAX(A.PLACEHOLDER_YN) PLACEHOLDER_YN
                     , STATS_MODE(A.TYPE_TEXT) REP_TYPE
                     , COUNT(DISTINCT A.TYPE_TEXT) TYPE_CNT
                     , MIN(A.STAT_RANK) MIN_RANK
                     , COUNT(DISTINCT A.PROC_STAT) STAT_CNT
                     , SUM(CASE A.EXCL_CAND_YN WHEN 'Y' THEN 1 ELSE 0 END) EXCL_CAND_CNT
                FROM   F A
                GROUP BY A.COLUMN_NAME)
                , H AS (
                SELECT A.*
                     , %s GRP_STAT
                     , CASE WHEN A.STAT_CNT > 1 THEN 'Y' ELSE 'N' END MIXED_YN
                FROM   G A)
                """.formatted(TYPE_TEXT, rankCase, whereSql, stateDecode());
        return new Filter(sql, p);
    }

    /** 상태 → 순서 번호 CASE. */
    static String rankCase() {
        StringBuilder sb = new StringBuilder("CASE A.PROC_STAT");
        for (int i = 0; i < LgcColRules.STATE_ORDER.size(); i++) {
            sb.append(" WHEN '").append(LgcColRules.STATE_ORDER.get(i)).append("' THEN ").append(i);
        }
        return sb.append(" ELSE ").append(LgcColRules.STATE_ORDER.size()).append(" END").toString();
    }

    /** 순서 번호 → 상태 DECODE. */
    static String stateDecode() {
        StringBuilder sb = new StringBuilder("DECODE(A.MIN_RANK");
        for (int i = 0; i < LgcColRules.STATE_ORDER.size(); i++) {
            sb.append(", ").append(i).append(", '").append(LgcColRules.STATE_ORDER.get(i)).append("'");
        }
        return sb.append(", 'EXCLUDED')").toString();
    }

    /** 묶음 한 쪽. {@code procStat} 은 null(전체)·상태 코드·{@code MIXED}. */
    public List<Map<String, Object>> page(Filter f, String procStat, int offset, int size) {
        MapSqlParameterSource p = new MapSqlParameterSource(f.params().getValues())
                .addValue("off", offset).addValue("size", size);
        String stat = "";
        if (LgcColRules.MIXED.equals(procStat)) {
            stat = "WHERE  A.MIXED_YN = 'Y'\n";
        } else if (procStat != null) {
            stat = "WHERE  A.GRP_STAT = :procStat\n";
            p.addValue("procStat", procStat);
        }
        String sql = f.withSql() + """
                SELECT A.COLUMN_NAME, A.TBL_CNT, A.DESC_CNT, A.REP_CMT, A.REP_CLEAN, A.REP_LOGICAL, A.REP_PHYS, A.PHYS_CNT
                     , A.PLACEHOLDER_YN, A.REP_TYPE, A.TYPE_CNT, A.GRP_STAT, A.MIXED_YN, A.EXCL_CAND_CNT
                FROM   H A
                %sORDER BY A.TBL_CNT DESC, A.COLUMN_NAME
                OFFSET :off ROWS FETCH NEXT :size ROWS ONLY""".formatted(stat);
        return jdbc.query(sql, p, (rs, i) -> groupRow(rs));
    }

    private static Map<String, Object> groupRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("columnName", rs.getString("COLUMN_NAME"));
        m.put("groupStat", rs.getString("GRP_STAT"));
        m.put("mixed", "Y".equals(rs.getString("MIXED_YN")));
        m.put("tableCnt", rs.getInt("TBL_CNT"));
        m.put("descCnt", rs.getInt("DESC_CNT"));
        m.put("comments", rs.getString("REP_CMT"));
        m.put("cleanCmt", rs.getString("REP_CLEAN"));
        m.put("propLogical", rs.getString("REP_LOGICAL"));
        m.put("propPhys", rs.getString("REP_PHYS"));
        m.put("physCnt", rs.getInt("PHYS_CNT"));
        m.put("placeholder", "Y".equals(rs.getString("PLACEHOLDER_YN")));
        m.put("typeText", rs.getString("REP_TYPE"));
        m.put("typeCnt", rs.getInt("TYPE_CNT"));
        m.put("exclCandCnt", rs.getInt("EXCL_CAND_CNT"));
        return m;
    }

    /** 묶음 상태별 수와 상태 섞임 수 — {@code ALL}·각 상태·{@code MIXED}. 없는 상태는 0. */
    public Map<String, Integer> groupStateCounts(Filter f) {
        Map<String, Integer> out = zeroCounts(true);
        int[] all = {0};
        int[] mixed = {0};
        jdbc.query(f.withSql() + """
                SELECT A.GRP_STAT
                     , COUNT(*) CNT
                     , SUM(CASE A.MIXED_YN WHEN 'Y' THEN 1 ELSE 0 END) MIXED_CNT
                FROM   H A
                GROUP BY A.GRP_STAT""", f.params(), rs -> {
            out.put(rs.getString("GRP_STAT"), rs.getInt("CNT"));
            all[0] += rs.getInt("CNT");
            mixed[0] += rs.getInt("MIXED_CNT");
        });
        out.put("ALL", all[0]);
        out.put(LgcColRules.MIXED, mixed[0]);
        return out;
    }

    /** 행(테이블·컬럼) 상태별 수 — {@code ALL}·각 상태. */
    public Map<String, Integer> rowStateCounts(Filter f) {
        Map<String, Integer> out = zeroCounts(false);
        int[] all = {0};
        jdbc.query(f.withSql() + """
                SELECT A.PROC_STAT
                     , COUNT(*) CNT
                FROM   F A
                GROUP BY A.PROC_STAT""", f.params(), rs -> {
            out.put(rs.getString("PROC_STAT"), rs.getInt("CNT"));
            all[0] += rs.getInt("CNT");
        });
        out.put("ALL", all[0]);
        return out;
    }

    private static Map<String, Integer> zeroCounts(boolean withMixed) {
        Map<String, Integer> out = new LinkedHashMap<>();
        out.put("ALL", 0);
        for (String s : List.of(LgcColRules.NEW, LgcColRules.TERM_WAIT, LgcColRules.SPLIT, LgcColRules.NAMED, LgcColRules.RULED,
                LgcColRules.MIGRATED, LgcColRules.HOLD, LgcColRules.EXCLUDED)) {
            out.put(s, 0);
        }
        if (withMixed) {
            out.put(LgcColRules.MIXED, 0);
        }
        return out;
    }

    /** 테이블 묶음 단추 값 — 묶음별 테이블 수, 많은 순. 원천 시스템 조건만 따른다. */
    public List<Map<String, Object>> tableGroups(String srcSys) {
        MapSqlParameterSource p = new MapSqlParameterSource();
        String where = "WHERE  A.TBL_GRP IS NOT NULL\n";
        if (srcSys != null) {
            where += "AND    A.SRC_SYS = :srcSys\n";
            p.addValue("srcSys", srcSys);
        }
        return jdbc.query("""
                SELECT A.TBL_GRP
                     , COUNT(DISTINCT A.OWNER || '.' || A.TABLE_NAME) TBL_CNT
                     , COUNT(*) ROW_CNT
                FROM   TB_MDM_LGC_COL A
                %sGROUP BY A.TBL_GRP
                ORDER BY TBL_CNT DESC, A.TBL_GRP""".formatted(where), p, (rs, i) -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("tblGrp", rs.getString("TBL_GRP"));
            m.put("tableCnt", rs.getInt("TBL_CNT"));
            m.put("rowCnt", rs.getInt("ROW_CNT"));
            return m;
        });
    }

    /** 종류별 마지막 적재 회차 — 화면 머리(A-HEAD). 키는 {@code COLUMN}·{@code TYPE}. */
    public Map<String, Object> lastLoads() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("COLUMN", null);
        out.put("TYPE", null);
        jdbc.query("""
                SELECT A.LOAD_ID, A.LOAD_KIND, A.FILE_NAME, A.LOAD_STAT, A.ROW_CNT, A.NEW_CNT, A.CHG_CNT, A.DEL_CNT, A.SKIP_CNT
                     , A.DUP_CNT, A.MISS_CNT, A.U_AT
                FROM   TB_MDM_LGC_LOAD A
                WHERE  A.LOAD_ID IN (SELECT MAX(B.LOAD_ID)
                                     FROM   TB_MDM_LGC_LOAD B
                                     GROUP BY B.LOAD_KIND)""", new MapSqlParameterSource(),
                rs -> {
                    out.put(rs.getString("LOAD_KIND"), loadRow(rs));
                });
        return out;
    }

    /** 회차 하나. */
    public Map<String, Object> load(long loadId) {
        List<Map<String, Object>> rows = jdbc.query("""
                SELECT A.LOAD_ID, A.LOAD_KIND, A.FILE_NAME, A.LOAD_STAT, A.ROW_CNT, A.NEW_CNT, A.CHG_CNT, A.DEL_CNT, A.SKIP_CNT
                     , A.DUP_CNT, A.MISS_CNT, A.U_AT
                FROM   TB_MDM_LGC_LOAD A
                WHERE  A.LOAD_ID = :loadId""", new MapSqlParameterSource("loadId", loadId), (rs, i) -> loadRow(rs));
        return rows.isEmpty() ? null : rows.get(0);
    }

    private static Map<String, Object> loadRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("loadId", rs.getLong("LOAD_ID"));
        m.put("loadKind", rs.getString("LOAD_KIND"));
        m.put("fileName", rs.getString("FILE_NAME"));
        m.put("loadStat", rs.getString("LOAD_STAT"));
        m.put("rowCnt", rs.getInt("ROW_CNT"));
        m.put("newCnt", rs.getInt("NEW_CNT"));
        m.put("chgCnt", rs.getInt("CHG_CNT"));
        m.put("delCnt", rs.getInt("DEL_CNT"));
        m.put("skipCnt", rs.getInt("SKIP_CNT"));
        m.put("dupCnt", rs.getInt("DUP_CNT"));
        m.put("missCnt", rs.getInt("MISS_CNT"));
        java.sql.Timestamp at = rs.getTimestamp("U_AT");
        m.put("loadedAt", at == null ? null : at.toLocalDateTime().withNano(0).toString());
        return m;
    }

    /** 사전에 이미 있는 표준 물리명. */
    public Set<String> existingPhysNames(Collection<String> physNames) {
        List<String> list = physNames.stream().filter(s -> s != null && !s.isBlank()).distinct().toList();
        Set<String> out = new HashSet<>();
        for (List<String> chunk : LgcColWriter.chunks(list)) {
            out.addAll(jdbc.queryForList("""
                    SELECT A.PHYS_NAME
                    FROM   TB_MDM_COLUMN A
                    WHERE  A.PHYS_NAME IN (:phys)""", new MapSqlParameterSource("phys", chunk), String.class));
        }
        return out;
    }

    // ── tables·view ──────────────────────────────────────────────────

    /** COLUMN_NAME 하나의 행 전체(테이블 순). {@code withSplit} 이면 SPLIT_JSON·CLEAN_RULES 원문을 싣는다. */
    public List<Map<String, Object>> rowsOf(String columnName, boolean withSplit) {
        String sql = """
                SELECT A.LGC_COL_ID, A.SRC_SYS, A.OWNER, A.TABLE_NAME, A.TBL_GRP, A.COMMENTS, A.CLEAN_CMT, A.CLEAN_EDITED_YN
                     , A.CLEAN_DONE_YN, A.DATA_TYPE, A.DATA_LEN, A.DATA_SCALE
                     , %s TYPE_TEXT
                     , A.NULL_YN, A.PK_SEQ, A.TYPE_SRC, A.PROC_STAT, A.SPLIT_DONE_YN, A.PROP_LOGICAL, A.PROP_PHYS
                     , A.PLACEHOLDER_YN, A.EXCL_CAND_YN, A.EXCL_RSN, A.MEMO, A.LOAD_ID%s
                FROM   TB_MDM_LGC_COL A
                WHERE  A.COLUMN_NAME = :columnName
                ORDER BY A.OWNER, A.TABLE_NAME""".formatted(TYPE_TEXT, withSplit ? ", A.CLEAN_RULES, A.SPLIT_JSON" : "");
        return jdbc.query(sql, new MapSqlParameterSource("columnName", columnName.trim().toUpperCase(Locale.ROOT)), (rs, i) -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("lgcColId", rs.getLong("LGC_COL_ID"));
            m.put("srcSys", rs.getString("SRC_SYS"));
            m.put("owner", rs.getString("OWNER"));
            m.put("tableName", rs.getString("TABLE_NAME"));
            m.put("tblGrp", rs.getString("TBL_GRP"));
            m.put("comments", rs.getString("COMMENTS"));
            m.put("cleanCmt", rs.getString("CLEAN_CMT"));
            m.put("cleanEdited", "Y".equals(rs.getString("CLEAN_EDITED_YN")));
            m.put("cleanDone", "Y".equals(rs.getString("CLEAN_DONE_YN")));
            m.put("dataType", rs.getString("DATA_TYPE"));
            m.put("dataLen", (Integer) rs.getObject("DATA_LEN", Integer.class));
            m.put("dataScale", (Integer) rs.getObject("DATA_SCALE", Integer.class));
            m.put("typeText", rs.getString("TYPE_TEXT"));
            m.put("nullYn", rs.getString("NULL_YN"));
            m.put("pkSeq", (Integer) rs.getObject("PK_SEQ", Integer.class));
            m.put("typeSrc", rs.getString("TYPE_SRC"));
            m.put("procStat", rs.getString("PROC_STAT"));
            m.put("splitDone", "Y".equals(rs.getString("SPLIT_DONE_YN")));
            m.put("propLogical", rs.getString("PROP_LOGICAL"));
            m.put("propPhys", rs.getString("PROP_PHYS"));
            m.put("placeholder", "Y".equals(rs.getString("PLACEHOLDER_YN")));
            m.put("exclCand", "Y".equals(rs.getString("EXCL_CAND_YN")));
            m.put("exclRsn", rs.getString("EXCL_RSN"));
            m.put("memo", rs.getString("MEMO"));
            m.put("loadId", rs.getLong("LOAD_ID"));
            if (withSplit) {
                m.put("cleanRules", rs.getString("CLEAN_RULES"));
                m.put("splitJson", rs.getString("SPLIT_JSON"));
            }
            return m;
        });
    }

    /** 참고 사전에서 낱말이 같은 항목(최대 50). 참고 자료일 뿐이다(설계 §2). */
    public List<Map<String, Object>> refsOf(Collection<String> words) {
        List<String> list = words.stream().filter(w -> w != null && !w.isBlank()).distinct().toList();
        if (list.isEmpty()) {
            return List.of();
        }
        List<Map<String, Object>> out = new ArrayList<>();
        for (List<String> chunk : LgcColWriter.chunks(list)) {
            out.addAll(jdbc.query("""
                    SELECT A.REF_ID, A.SRC_NAME, A.WORD, A.ENG_NAME, A.ABBR, A.CATEGORY, A.CLASS_WORD_YN, A.SYNONYMS
                    FROM   TB_MDM_TERM_REF A
                    WHERE  A.WORD IN (:words)
                    ORDER BY A.WORD, A.SRC_NAME, A.REF_ID
                    FETCH FIRST 50 ROWS ONLY""", new MapSqlParameterSource("words", chunk), (rs, i) -> {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("refId", rs.getLong("REF_ID"));
                m.put("srcName", rs.getString("SRC_NAME"));
                m.put("word", rs.getString("WORD"));
                m.put("engName", rs.getString("ENG_NAME"));
                m.put("abbr", rs.getString("ABBR"));
                m.put("category", rs.getString("CATEGORY"));
                m.put("classWord", "Y".equals(rs.getString("CLASS_WORD_YN")));
                m.put("synonyms", rs.getString("SYNONYMS"));
                return m;
            }));
        }
        return out.stream().limit(50).collect(Collectors.toList());
    }

    /** 비우거나 ALL 이면 null, 아니면 대문자. */
    static String code(String v) {
        if (v == null || v.isBlank()) {
            return null;
        }
        String c = v.trim().toUpperCase(Locale.ROOT);
        return "ALL".equals(c) ? null : c;
    }
}
