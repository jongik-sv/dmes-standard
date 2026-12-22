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
import java.util.Objects;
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

    /**
     * 행마다 맵핑 규칙 하나 — 사전 컬럼·규칙 상태. 한 행의 규칙은 모두 같은 사전 컬럼을 가리킨다({@code LgcColWriter#upsertMapRules}).
     * 확정된 규칙이 하나라도 있으면 {@code CONFIRMED}({@code 'CONFIRMED' < 'DRAFT'}).
     */
    static final String MAP_PER_ROW = "(SELECT R.LGC_COL_ID, MIN(R.RULE_ID) RULE_ID, MIN(R.COL_ID) COL_ID, MIN(R.RULE_STAT) RULE_STAT"
            + " FROM TB_MDM_COL_MAP_RULE R GROUP BY R.LGC_COL_ID)";

    /**
     * COLUMN_NAME 묶음의 맵핑 상태(G 의 칸으로) — 맵핑 없음 null, 사전 컬럼이 둘 이상이면 {@code MIXED}, 초안 규칙이 하나라도 있으면
     * {@code DRAFT}, 모두 확정이면 {@code CONFIRMED}.
     */
    static final String MAP_STAT_SQL = "CASE WHEN A.MAPPED_CNT = 0 THEN NULL WHEN A.MAP_COL_CNT > 1 THEN 'MIXED'"
            + " WHEN A.MAP_DRAFT_CNT > 0 THEN 'DRAFT' ELSE 'CONFIRMED' END";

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
            // 컬럼명·설명 원문·다듬은 설명·새 논리명·새 물리명. 설명·논리명은 빈칸을 빼고도 비교한다
            // (예: 「소모 수 량 단위」(논리명 가안)로 찾아도 설명 「소모수량단위」 행이 나온다).
            existCond.add("(B.COLUMN_NAME LIKE :kw ESCAPE '\\' OR UPPER(B.COMMENTS) LIKE :kw ESCAPE '\\'"
                    + " OR UPPER(B.CLEAN_CMT) LIKE :kw ESCAPE '\\' OR UPPER(B.PROP_LOGICAL) LIKE :kw ESCAPE '\\'"
                    + " OR B.PROP_PHYS LIKE :kw ESCAPE '\\'"
                    + " OR REPLACE(UPPER(B.COMMENTS), ' ') LIKE :kwNs ESCAPE '\\'"
                    + " OR REPLACE(UPPER(B.CLEAN_CMT), ' ') LIKE :kwNs ESCAPE '\\'"
                    + " OR REPLACE(UPPER(B.PROP_LOGICAL), ' ') LIKE :kwNs ESCAPE '\\')");
            p.addValue("kw", LgcColRules.likeUpper(req.getKeyword()));
            p.addValue("kwNs", LgcColRules.likeUpper(req.getKeyword().replace(" ", "")));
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
        // 등록 대상 — 묶음 조건(대상 행이 하나라도 있는지)
        String regTarget = code(req.getRegTarget());
        List<String> groupCond = new ArrayList<>();
        if (regTarget != null) {
            groupCond.add(switch (regTarget) {
                case "Y" -> "A.TGT_CNT > 0";
                case "N" -> "A.TGT_CNT = 0";
                default -> throw com.dongkuk.dmes.mdm.common.support.MdmErrors.invalid("등록 대상 조건은 Y·N 중 하나입니다: " + regTarget);
            });
        }
        // 맵핑 상태 — 묶음 조건(맵핑 없음·초안·확정·여러 사전 컬럼)
        String mapStat = code(req.getMapStat());
        if (mapStat != null) {
            groupCond.add(switch (mapStat) {
                case "UNMAPPED" -> "A.MAPPED_CNT = 0";
                case "DRAFT", "CONFIRMED", "MIXED" -> "(" + MAP_STAT_SQL + ") = '" + mapStat + "'";
                default -> throw com.dongkuk.dmes.mdm.common.support.MdmErrors.invalid(
                        "맵핑 상태 조건은 ALL·UNMAPPED·DRAFT·CONFIRMED·MIXED 중 하나입니다: " + mapStat);
            });
        }
        String groupWhere = groupCond.isEmpty() ? "" : "WHERE  " + String.join(" AND ", groupCond);
        String rankCase = rankCase();
        String sql = """
                WITH F AS (
                SELECT A.COLUMN_NAME, A.COMMENTS, A.CLEAN_CMT, A.PROP_LOGICAL, A.PROP_PHYS, A.PLACEHOLDER_YN, A.PROC_STAT
                     , A.EXCL_CAND_YN, A.REG_TGT_YN
                     , M.COL_ID MAP_COL_ID
                     , M.RULE_STAT MAP_RULE_STAT
                     , %s TYPE_TEXT
                     , %s STAT_RANK
                FROM   TB_MDM_LGC_COL A
                LEFT JOIN %s M ON M.LGC_COL_ID = A.LGC_COL_ID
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
                     , COUNT(A.MAP_COL_ID) MAPPED_CNT
                     , COUNT(DISTINCT A.MAP_COL_ID) MAP_COL_CNT
                     , MIN(A.MAP_COL_ID) MAP_COL_ID
                     , SUM(CASE A.REG_TGT_YN WHEN 'Y' THEN 1 ELSE 0 END) TGT_CNT
                     , SUM(CASE A.MAP_RULE_STAT WHEN 'DRAFT' THEN 1 ELSE 0 END) MAP_DRAFT_CNT
                FROM   F A
                GROUP BY A.COLUMN_NAME)
                , H AS (
                SELECT A.*
                     , %s GRP_STAT
                     , CASE WHEN A.STAT_CNT > 1 THEN 'Y' ELSE 'N' END MIXED_YN
                     , %s MAP_STAT
                FROM   G A
                %s)
                """.formatted(TYPE_TEXT, rankCase, MAP_PER_ROW, whereSql, stateDecode(), MAP_STAT_SQL, groupWhere);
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
                     , A.MAPPED_CNT, A.MAP_COL_CNT, A.MAP_COL_ID, A.TGT_CNT, A.MAP_STAT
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
        // 맵핑 — 맵핑한 행 수, 서로 다른 사전 컬럼 수(2 이상이면 「여러 개」), 하나뿐일 때의 사전 컬럼 ID(이름은 서비스가 붙인다)
        int mapColCnt = rs.getInt("MAP_COL_CNT");
        m.put("mappedCnt", rs.getInt("MAPPED_CNT"));
        m.put("mapColCnt", mapColCnt);
        m.put("mapMulti", mapColCnt > 1);
        m.put("mapColId", mapColCnt == 1 ? rs.getLong("MAP_COL_ID") : null);
        int tgt = rs.getInt("TGT_CNT");
        m.put("regTarget", tgt == 0 ? "N" : tgt == rs.getInt("TBL_CNT") ? "Y" : "PART");
        m.put("mapStat", rs.getString("MAP_STAT"));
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
        // 용어 대기 중 「저장만 남음」(2026-12-22) — 묶음의 용어 대기 행이 모두 *** 없이(남은 낱말이 확인함 약어로) 잘린 컬럼명
        Integer saved = jdbc.queryForObject(f.withSql() + """
                SELECT COUNT(*)
                FROM   H B
                WHERE  B.GRP_STAT = 'TERM_WAIT'
                AND    NOT EXISTS (SELECT 1 FROM F A
                                   WHERE  A.COLUMN_NAME = B.COLUMN_NAME
                                   AND    A.PROC_STAT = 'TERM_WAIT'
                                   AND    (A.PROP_PHYS IS NULL OR INSTR(A.PROP_PHYS, '***') > 0))""", f.params(), Integer.class);
        out.put(LgcColRules.TERM_WAIT_SAVED, saved == null ? 0 : saved);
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
                WHERE  A.COLUMN_NAME IN (SELECT B.COLUMN_NAME FROM H B)
                GROUP BY A.PROC_STAT""", f.params(), rs -> {
            out.put(rs.getString("PROC_STAT"), rs.getInt("CNT"));
            all[0] += rs.getInt("CNT");
        });
        out.put("ALL", all[0]);
        Integer saved = jdbc.queryForObject(f.withSql() + """
                SELECT COUNT(*)
                FROM   F A
                WHERE  A.COLUMN_NAME IN (SELECT B.COLUMN_NAME FROM H B)
                AND    A.PROC_STAT = 'TERM_WAIT'
                AND    A.PROP_PHYS IS NOT NULL
                AND    INSTR(A.PROP_PHYS, '***') = 0""", f.params(), Integer.class);
        out.put(LgcColRules.TERM_WAIT_SAVED, saved == null ? 0 : saved);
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

    /** 조회 조건 「원천 시스템」 값 — 지금 올라온 시스템과 행 수. MES·APS·DMES 가 앞, 그 밖은 이름순, ETC 는 끝. */
    public List<Map<String, Object>> srcSystems() {
        return jdbc.query("""
                SELECT A.SRC_SYS, COUNT(*) ROW_CNT
                FROM   TB_MDM_LGC_COL A
                GROUP BY A.SRC_SYS
                ORDER BY DECODE(A.SRC_SYS, 'MES', 1, 'APS', 2, 'DMES', 3, 'ETC', 9, 5), A.SRC_SYS""", new MapSqlParameterSource(), (rs, i) -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("srcSys", rs.getString("SRC_SYS"));
            m.put("rowCnt", rs.getInt("ROW_CNT"));
            return m;
        });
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
                     , A.PLACEHOLDER_YN, A.EXCL_CAND_YN, A.EXCL_RSN, A.MEMO, A.LOAD_ID, A.REG_TGT_YN, A.REG_LOGICAL, A.REG_PHYS%s
                     , M.RULE_ID MAP_RULE_ID, M.COL_ID MAP_COL_ID, M.RULE_STAT MAP_STAT, C.COLUMN_NAME DICT_NAME, C.PHYS_NAME DICT_PHYS
                FROM   TB_MDM_LGC_COL A
                LEFT JOIN %s M ON M.LGC_COL_ID = A.LGC_COL_ID
                LEFT JOIN TB_MDM_COLUMN C ON C.COLUMN_ID = M.COL_ID
                WHERE  A.COLUMN_NAME = :columnName
                ORDER BY A.OWNER, A.TABLE_NAME""".formatted(TYPE_TEXT, withSplit ? ", A.CLEAN_RULES, A.SPLIT_JSON" : "", MAP_PER_ROW);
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
            m.put("regTarget", "Y".equals(rs.getString("REG_TGT_YN")));
            m.put("regLogical", rs.getString("REG_LOGICAL"));
            m.put("regPhys", rs.getString("REG_PHYS"));
            // 사전 맵핑(TB_MDM_COL_MAP_RULE) — 없으면 모두 null
            m.put("colId", rs.getObject("MAP_COL_ID", Long.class));
            m.put("colName", rs.getString("DICT_NAME"));
            m.put("colPhys", rs.getString("DICT_PHYS"));
            m.put("mapStat", rs.getString("MAP_STAT"));
            m.put("mapRuleId", rs.getObject("MAP_RULE_ID", Long.class));
            if (withSplit) {
                m.put("cleanRules", rs.getString("CLEAN_RULES"));
                m.put("splitJson", rs.getString("SPLIT_JSON"));
            }
            return m;
        });
    }

    // ── 등록 대상 목록(targetSearch) ─────────────────────────────────

    /** 탭 ③ 맵핑 상태 묶음 값. */
    public static final List<String> TARGET_MAP_STATS = List.of("UNMAPPED", "DRAFT", "CONFIRMED", "MIXED");

    /**
     * 등록 대상 행을 (COLUMN_NAME, 설명) 으로 묶은 CTE({@code H}). 설명 = 다듬은 설명, 없으면 원문({@code view.descs} 와 같은 단위).
     * 묶음 맵핑 상태: 맵핑 없음 {@code UNMAPPED}, 모든 행이 한 사전 컬럼에 초안 {@code DRAFT}·확정 {@code CONFIRMED}, 그 밖은 {@code MIXED}
     * (일부만 맵핑, 사전 컬럼이 여럿, 초안·확정 섞임).
     */
    static Filter targetFilter(String keyword) {
        MapSqlParameterSource p = new MapSqlParameterSource();
        String kw = "";
        if (keyword != null && !keyword.isBlank()) {
            kw = "AND    (A.COLUMN_NAME LIKE :kw ESCAPE '\\' OR UPPER(A.CLEAN_CMT) LIKE :kw ESCAPE '\\'"
                    + " OR UPPER(A.COMMENTS) LIKE :kw ESCAPE '\\' OR UPPER(A.PROP_LOGICAL) LIKE :kw ESCAPE '\\'"
                    + " OR A.PROP_PHYS LIKE :kw ESCAPE '\\' OR UPPER(A.REG_LOGICAL) LIKE :kw ESCAPE '\\'"
                    + " OR A.REG_PHYS LIKE :kw ESCAPE '\\')\n";
            p.addValue("kw", LgcColRules.likeUpper(keyword));
        }
        String sql = """
                WITH T AS (
                SELECT A.LGC_COL_ID, A.COLUMN_NAME, A.OWNER, A.TABLE_NAME, A.CLEAN_CMT, A.COMMENTS
                     , NVL(A.CLEAN_CMT, A.COMMENTS) DESC_KEY
                     , A.PROP_LOGICAL, A.PROP_PHYS, A.PLACEHOLDER_YN, A.REG_LOGICAL, A.REG_PHYS
                     , %s TYPE_TEXT
                     , M.COL_ID MAP_COL_ID, M.RULE_STAT MAP_STAT
                FROM   TB_MDM_LGC_COL A
                LEFT JOIN %s M ON M.LGC_COL_ID = A.LGC_COL_ID
                WHERE  A.REG_TGT_YN = 'Y'
                %s)
                , G AS (
                SELECT A.COLUMN_NAME, A.DESC_KEY
                     , MAX(A.CLEAN_CMT) CLEAN_CMT
                     , STATS_MODE(A.COMMENTS) REP_CMT
                     , COUNT(*) ROW_CNT
                     , COUNT(DISTINCT A.OWNER || '.' || A.TABLE_NAME) TBL_CNT
                     , STATS_MODE(A.PROP_LOGICAL) REP_LOGICAL
                     , STATS_MODE(A.PROP_PHYS) REP_PHYS
                     , MAX(A.PLACEHOLDER_YN) PLACEHOLDER_YN
                     , STATS_MODE(CASE WHEN A.REG_PHYS IS NOT NULL THEN A.REG_PHYS || CHR(1) || A.REG_LOGICAL END) REG_NAME
                     , COUNT(A.REG_PHYS) REG_CNT
                     , STATS_MODE(A.TYPE_TEXT) REP_TYPE
                     , COUNT(A.MAP_COL_ID) MAPPED_CNT
                     , COUNT(DISTINCT A.MAP_COL_ID) MAP_COL_CNT
                     , MIN(A.MAP_COL_ID) MAP_COL_ID
                     , SUM(CASE A.MAP_STAT WHEN 'CONFIRMED' THEN 1 ELSE 0 END) CONF_CNT
                FROM   T A
                GROUP BY A.COLUMN_NAME, A.DESC_KEY)
                , H AS (
                SELECT A.*
                     , CASE WHEN A.MAPPED_CNT = 0 THEN 'UNMAPPED'
                            WHEN A.MAPPED_CNT = A.ROW_CNT AND A.MAP_COL_CNT = 1 AND A.CONF_CNT = 0 THEN 'DRAFT'
                            WHEN A.MAPPED_CNT = A.ROW_CNT AND A.MAP_COL_CNT = 1 AND A.CONF_CNT = A.ROW_CNT THEN 'CONFIRMED'
                            ELSE 'MIXED' END GRP_MAP_STAT
                FROM   G A)
                """.formatted(TYPE_TEXT, MAP_PER_ROW, kw);
        return new Filter(sql, p);
    }

    /** 등록 대상 묶음 한 쪽 — 행 수 많은 순. {@code mapStat} 은 null(전체) 또는 {@link #TARGET_MAP_STATS} 하나. */
    public List<Map<String, Object>> targetPage(Filter f, String mapStat, int offset, int size) {
        MapSqlParameterSource p = new MapSqlParameterSource(f.params().getValues())
                .addValue("off", offset).addValue("size", size);
        String stat = "";
        if (mapStat != null) {
            stat = "WHERE  A.GRP_MAP_STAT = :mapStat\n";
            p.addValue("mapStat", mapStat);
        }
        return jdbc.query(f.withSql() + """
                SELECT A.*
                FROM   H A
                %sORDER BY A.ROW_CNT DESC, A.COLUMN_NAME, A.DESC_KEY
                OFFSET :off ROWS FETCH NEXT :size ROWS ONLY""".formatted(stat), p, (rs, i) -> {
            Map<String, Object> m = new LinkedHashMap<>();
            String columnName = rs.getString("COLUMN_NAME");
            String descKey = rs.getString("DESC_KEY");
            m.put("key", targetKey(columnName, descKey));
            m.put("columnName", columnName);
            m.put("cleanCmt", rs.getString("CLEAN_CMT"));
            m.put("comments", rs.getString("REP_CMT"));
            m.put("descKey", descKey);
            m.put("rowCnt", rs.getInt("ROW_CNT"));
            m.put("tableCnt", rs.getInt("TBL_CNT"));
            m.put("propLogical", rs.getString("REP_LOGICAL"));
            m.put("propPhys", rs.getString("REP_PHYS"));
            m.put("placeholder", "Y".equals(rs.getString("PLACEHOLDER_YN")));
            // 사람 지정 이름은 (물리명, 논리명) 짝으로 가장 많은 것 — 따로 고르면 아무도 정하지 않은 짝이 나온다.
            String regName = rs.getString("REG_NAME");
            int cut = regName == null ? -1 : regName.indexOf('\u0001');
            m.put("regLogical", cut < 0 ? null : emptyToNull(regName.substring(cut + 1)));
            m.put("regPhys", cut < 0 ? null : regName.substring(0, cut));
            m.put("regCnt", rs.getInt("REG_CNT"));
            m.put("typeText", rs.getString("REP_TYPE"));
            int mapColCnt = rs.getInt("MAP_COL_CNT");
            m.put("mappedCnt", rs.getInt("MAPPED_CNT"));
            m.put("mapColCnt", mapColCnt);
            m.put("mapColId", mapColCnt == 1 ? rs.getLong("MAP_COL_ID") : null);
            String stat0 = rs.getString("GRP_MAP_STAT");
            m.put("mapStat", "UNMAPPED".equals(stat0) ? null : stat0);
            return m;
        });
    }

    /** 등록 대상 묶음 맵핑 상태별 수 — {@code ALL}·{@link #TARGET_MAP_STATS}. */
    public Map<String, Integer> targetCounts(Filter f) {
        Map<String, Integer> out = new LinkedHashMap<>();
        out.put("ALL", 0);
        TARGET_MAP_STATS.forEach(s -> out.put(s, 0));
        int[] all = {0};
        jdbc.query(f.withSql() + """
                SELECT A.GRP_MAP_STAT, COUNT(*) CNT
                FROM   H A
                GROUP BY A.GRP_MAP_STAT""", f.params(), rs -> {
            out.put(rs.getString(1), rs.getInt(2));
            all[0] += rs.getInt(2);
        });
        out.put("ALL", all[0]);
        return out;
    }

    /** 등록 대상 행 하나 — 묶음 키와 분해 결과(대상 목록의 행 ID·모르는 낱말용). */
    public record TargetRow(long lgcColId, String key, String splitJson) {
    }

    /** COLUMN_NAME 들의 등록 대상 행(ID 순). */
    public List<TargetRow> targetRows(Collection<String> columnNames) {
        List<String> list = columnNames.stream().distinct().toList();
        List<TargetRow> out = new ArrayList<>();
        for (List<String> chunk : LgcColWriter.chunks(list)) {
            out.addAll(jdbc.query("""
                    SELECT A.LGC_COL_ID, A.COLUMN_NAME, NVL(A.CLEAN_CMT, A.COMMENTS) DESC_KEY, A.SPLIT_JSON
                    FROM   TB_MDM_LGC_COL A
                    WHERE  A.REG_TGT_YN = 'Y'
                    AND    A.COLUMN_NAME IN (:names)
                    ORDER BY A.LGC_COL_ID""", new MapSqlParameterSource("names", chunk),
                    (rs, i) -> new TargetRow(rs.getLong(1), targetKey(rs.getString(2), rs.getString(3)), rs.getString(4))));
        }
        return out;
    }

    /** 다듬은 설명 하나의 저장된 분해 결과 — 목록의 사전에 없는 낱말 표시용. */
    public record RepSplit(String columnName, String cleanCmt, String splitJson) {
    }

    /**
     * COLUMN_NAME 들의 (다듬은 설명마다 한 행) 저장된 분해 결과. 같은 다듬은 설명은 분해도 같으므로 ID 가 가장 작은 행 하나만 읽는다.
     * 목록 대표 설명({@code REP_CLEAN})의 분해를 서비스가 고른다. 다시 분해하지 않는다.
     */
    public List<RepSplit> repSplits(Collection<String> columnNames) {
        List<String> list = columnNames.stream().filter(Objects::nonNull).distinct().toList();
        List<RepSplit> out = new ArrayList<>();
        for (List<String> chunk : LgcColWriter.chunks(list)) {
            out.addAll(jdbc.query("""
                    SELECT B.COLUMN_NAME, B.CLEAN_CMT, B.SPLIT_JSON
                    FROM  (SELECT A.COLUMN_NAME, A.CLEAN_CMT, A.SPLIT_JSON
                                , ROW_NUMBER() OVER (PARTITION BY A.COLUMN_NAME, A.CLEAN_CMT ORDER BY A.LGC_COL_ID) RN
                           FROM   TB_MDM_LGC_COL A
                           WHERE  A.COLUMN_NAME IN (:names)
                           AND    A.SPLIT_JSON IS NOT NULL) B
                    WHERE  B.RN = 1""", new MapSqlParameterSource("names", chunk),
                    (rs, i) -> new RepSplit(rs.getString(1), rs.getString(2), rs.getString(3))));
        }
        return out;
    }

    /** 대상 묶음 키 — {@code COLUMN_NAME} + 줄바꿈 + 설명(없으면 빈 글자). */
    public static String targetKey(String columnName, String descKey) {
        return columnName + "\n" + (descKey == null ? "" : descKey);
    }

    /** 물리명 → 같은 물리명의 사전 컬럼 ID. */
    public Map<String, Long> dictColIdsByPhys(Collection<String> physNames) {
        List<String> list = physNames.stream().filter(s -> s != null && !s.isBlank()).distinct().toList();
        Map<String, Long> out = new LinkedHashMap<>();
        for (List<String> chunk : LgcColWriter.chunks(list)) {
            jdbc.query("""
                    SELECT A.PHYS_NAME, A.COLUMN_ID
                    FROM   TB_MDM_COLUMN A
                    WHERE  A.PHYS_NAME IN (:phys)""", new MapSqlParameterSource("phys", chunk),
                    rs -> {
                        out.put(rs.getString(1), rs.getLong(2));
                    });
        }
        return out;
    }

    // ── 사전 컬럼(dictSearch·mapSave) ─────────────────────────────────

    /** 사전 컬럼 한 줄의 칸 — 타입·길이·소수는 컬럼 값, 비면(도메인을 고른 컬럼) 도메인 값. */
    private static final String DICT_SELECT = """
            SELECT A.COLUMN_ID, A.COLUMN_NAME, A.PHYS_NAME, A.DOMAIN_ID, D.DOMAIN_NAME
                 , NVL(A.DATA_TYPE, D.DATA_TYPE) DATA_TYPE
                 , CASE WHEN A.DATA_TYPE IS NOT NULL THEN A.LENGTH ELSE D.LENGTH END LEN
                 , CASE WHEN A.DATA_TYPE IS NOT NULL THEN A.SCALE ELSE D.SCALE END SCL
            FROM   TB_MDM_COLUMN A
            LEFT JOIN TB_MDM_DOMAIN D ON D.DOMAIN_ID = A.DOMAIN_ID
            """;

    /**
     * 사전 컬럼 찾기 — 논리명·물리명 부분 일치(대소문자 무시). 물리명이 검색어와 같은 컬럼을 맨 앞에, 나머지는 논리명 순. 검색어가 비면 논리명
     * 순 앞쪽 {@code limit} 건.
     */
    public List<Map<String, Object>> dictSearch(String keyword, int limit) {
        MapSqlParameterSource p = new MapSqlParameterSource("limit", limit);
        String where = "";
        String order = "A.COLUMN_NAME, A.COLUMN_ID";
        if (keyword != null && !keyword.isBlank()) {
            where = "WHERE  (UPPER(A.COLUMN_NAME) LIKE :kw ESCAPE '\\' OR UPPER(A.PHYS_NAME) LIKE :kw ESCAPE '\\')\n";
            order = "CASE WHEN UPPER(A.PHYS_NAME) = :exact OR UPPER(A.COLUMN_NAME) = :exact THEN 0 ELSE 1 END, " + order;
            p.addValue("kw", LgcColRules.likeUpper(keyword)).addValue("exact", keyword.trim().toUpperCase(Locale.ROOT));
        }
        return jdbc.query(DICT_SELECT + where + "ORDER BY " + order + "\nFETCH FIRST :limit ROWS ONLY", p,
                (rs, i) -> dictRow(rs));
    }

    /** 사전 컬럼 ID → 한 줄(없는 ID 는 빠진다). */
    public Map<Long, Map<String, Object>> dictColumns(Collection<Long> colIds) {
        List<Long> list = colIds.stream().filter(java.util.Objects::nonNull).distinct().toList();
        Map<Long, Map<String, Object>> out = new LinkedHashMap<>();
        for (List<Long> chunk : LgcColWriter.chunks(list)) {
            jdbc.query(DICT_SELECT + "WHERE  A.COLUMN_ID IN (:ids)", new MapSqlParameterSource("ids", chunk), rs -> {
                Map<String, Object> m = dictRow(rs);
                out.put((Long) m.get("colId"), m);
            });
        }
        return out;
    }

    /** 물리명이 같은 사전 컬럼 ID. 없으면 null. */
    public Long dictColIdByPhys(String phys) {
        if (phys == null || phys.isBlank()) {
            return null;
        }
        List<Long> ids = jdbc.queryForList("""
                SELECT A.COLUMN_ID
                FROM   TB_MDM_COLUMN A
                WHERE  A.PHYS_NAME = :phys""", new MapSqlParameterSource("phys", phys), Long.class);
        return ids.isEmpty() ? null : ids.get(0);
    }

    private static Map<String, Object> dictRow(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("colId", rs.getLong("COLUMN_ID"));
        m.put("columnName", rs.getString("COLUMN_NAME"));
        m.put("physName", rs.getString("PHYS_NAME"));
        m.put("domainId", rs.getObject("DOMAIN_ID", Long.class));
        m.put("domainName", rs.getString("DOMAIN_NAME"));
        m.put("dataType", rs.getString("DATA_TYPE"));
        m.put("length", rs.getObject("LEN", Integer.class));
        m.put("scale", rs.getObject("SCL", Integer.class));
        return m;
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

    private static String emptyToNull(String s) {
        return s == null || s.isEmpty() ? null : s;
    }
}
