package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import static com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcColRules.cut;
import static com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcColRules.cutBytes;

import com.dongkuk.dmes.mdm.common.support.MdmErrors;
import com.dongkuk.dmes.mdm.common.support.MdmTemporalBinder;
import com.dongkuk.dmes.mdm.contract.common.AuditStamp;
import com.dongkuk.dmes.mdm.contract.common.MdmNativeAuditSupport;
import com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcUploadRows.Key;
import com.dongkuk.dmes.mdm.entity.MdmLgcLoad;
import com.dongkuk.dmes.mdm.repository.MdmLgcLoadRepository;
import java.sql.Types;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.stereotype.Repository;

/**
 * 기존 컬럼 쓰기(JDBC) — 적재·타입 채우기·다듬기·분해·보류·제외·사전 맵핑·등록 대상. 1만 9천 행을 다루므로 엔티티 대신 묶음 SQL 로 쓴다. 회차 행만
 * 엔티티({@link MdmLgcLoad})로 만든다(IDENTITY 값을 받으려고).
 *
 * <p>트랜잭션은 OASIS 가 동작 단위로 건다. 여기서 따로 열지 않는다. 감사 칸은 {@link MdmNativeAuditSupport} 값으로 직접 쓴다.
 */
@Repository
public class LgcColWriter {

    /** IN 목록 한 번에 넣는 최대 수 — Oracle 의 IN 1,000 개 제한 안. */
    static final int IN_CHUNK = 500;

    private static final String AUDIT_SET = "A.U_USR_ID = :uUsrId, A.U_AT = :uAt, A.U_SVC_ID = :uSvcId, A.U_PGM_ID = :uPgmId"
            + ", A.VER = NVL(A.VER, 0) + 1";
    private static final String SPLITTABLE_IN = "('NEW','TERM_WAIT','SPLIT')";

    /** 분해 배치 대상 행 — 다듬기가 끝났고(또는 사람이 고쳤고) 분해가 안 끝난 미처리·용어 대기·분해 끝 행. */
    static final String SPLIT_PENDING = "A.SPLIT_DONE_YN = 'N' AND A.PROC_STAT IN " + SPLITTABLE_IN
            + " AND (A.CLEAN_DONE_YN = 'Y' OR A.CLEAN_EDITED_YN = 'Y')";
    /** 다듬기 배치 대상 행 — 사람이 고치지 않았고 다듬기가 안 끝난 행. */
    static final String CLEAN_PENDING = "A.CLEAN_DONE_YN = 'N' AND A.CLEAN_EDITED_YN = 'N'";
    /** 행 {@code A} 에 사전 컬럼 맵핑 규칙이 있다. */
    static final String HAS_MAP = "EXISTS (SELECT 1 FROM TB_MDM_COL_MAP_RULE R WHERE R.LGC_COL_ID = A.LGC_COL_ID)";
    /** 행 {@code A} 의 분해 결과 상태 — 분해가 끝나 있으면 용어 대기·분해 끝, 아니면 미처리({@link LgcColRules#releasedState}). */
    static final String SPLIT_STATE = "CASE WHEN A.SPLIT_DONE_YN = 'Y' AND A.SPLIT_JSON IS NOT NULL"
            + " THEN CASE A.PLACEHOLDER_YN WHEN 'Y' THEN 'TERM_WAIT' ELSE 'SPLIT' END ELSE 'NEW' END";

    private final NamedParameterJdbcTemplate jdbc;
    private final MdmNativeAuditSupport auditSupport;
    private final MdmTemporalBinder temporal;
    private final MdmLgcLoadRepository loadRepository;

    public LgcColWriter(JdbcTemplate jdbc, MdmNativeAuditSupport auditSupport, MdmTemporalBinder temporal,
                        MdmLgcLoadRepository loadRepository) {
        this.jdbc = new NamedParameterJdbcTemplate(jdbc);
        this.auditSupport = auditSupport;
        this.temporal = temporal;
        this.loadRepository = loadRepository;
    }

    // ── 적재 회차 ─────────────────────────────────────────────────────

    /** 첫 묶음이면 회차를 만들고, 아니면 그 회차가 같은 종류이고 아직 올리는 중인지 본다. 회차 ID 를 돌려준다. */
    public long openLoad(Long loadId, String kind, String fileName) {
        if (loadId == null) {
            return loadRepository.saveAndFlush(new MdmLgcLoad(kind, cut(fileName, 400))).getLoadId();
        }
        MdmLgcLoad load = loadRepository.findById(loadId)
                .orElseThrow(() -> MdmErrors.invalid("적재 회차를 찾을 수 없습니다: " + loadId));
        if (!kind.equals(load.getLoadKind())) {
            throw MdmErrors.invalid("다른 종류의 적재 회차입니다: " + loadId);
        }
        if ("DONE".equals(load.getLoadStat())) {
            throw MdmErrors.invalid("이미 끝난 적재 회차입니다: " + loadId);
        }
        return loadId;
    }

    /** 회차 건수에 이번 묶음 건수를 더한다. */
    public void addLoadCounts(long loadId, int read, int newCnt, int chgCnt, int skip, int dup, int miss) {
        String sql = """
                UPDATE TB_MDM_LGC_LOAD A
                SET    A.ROW_CNT = A.ROW_CNT + :read
                     , A.NEW_CNT = A.NEW_CNT + :newCnt
                     , A.CHG_CNT = A.CHG_CNT + :chgCnt
                     , A.SKIP_CNT = A.SKIP_CNT + :skip
                     , A.DUP_CNT = A.DUP_CNT + :dup
                     , A.MISS_CNT = A.MISS_CNT + :miss
                     , %s
                WHERE  A.LOAD_ID = :loadId""".formatted(AUDIT_SET);
        jdbc.update(sql, audit(new MapSqlParameterSource("loadId", loadId)
                .addValue("read", read).addValue("newCnt", newCnt).addValue("chgCnt", chgCnt)
                .addValue("skip", skip).addValue("dup", dup).addValue("miss", miss)));
    }

    /** 회차를 끝낸다. */
    public void finishLoad(long loadId, int delCnt) {
        String sql = """
                UPDATE TB_MDM_LGC_LOAD A
                SET    A.LOAD_STAT = 'DONE'
                     , A.DEL_CNT = A.DEL_CNT + :delCnt
                     , %s
                WHERE  A.LOAD_ID = :loadId""".formatted(AUDIT_SET);
        jdbc.update(sql, audit(new MapSqlParameterSource("loadId", loadId).addValue("delCnt", delCnt)));
    }

    // ── 컬럼 목록 적재 ────────────────────────────────────────────────

    /** OWNER 마다 이미 올라온 원천 시스템. */
    public Map<String, List<String>> srcSysByOwner(java.util.Collection<String> owners) {
        Map<String, List<String>> out = new HashMap<>();
        if (owners.isEmpty()) {
            return out;
        }
        jdbc.query("""
                SELECT DISTINCT A.OWNER, A.SRC_SYS
                FROM   TB_MDM_LGC_COL A
                WHERE  A.OWNER IN (:owners)
                ORDER BY A.OWNER, A.SRC_SYS""", new MapSqlParameterSource("owners", owners), rs -> {
            out.computeIfAbsent(rs.getString("OWNER"), k -> new ArrayList<>()).add(rs.getString("SRC_SYS"));
        });
        return out;
    }

    /** 이름 없이(「ETC」) 올라온 OWNER 의 행을 이번에 적은 시스템으로 바꾼다. */
    public int renameEtc(java.util.Collection<String> owners, String srcSys) {
        if (owners.isEmpty() || "ETC".equals(srcSys)) {
            return 0;
        }
        return jdbc.update("""
                UPDATE TB_MDM_LGC_COL A
                SET    A.SRC_SYS = :srcSys
                     , %s
                WHERE  A.SRC_SYS = 'ETC'
                AND    A.OWNER IN (:owners)""".formatted(AUDIT_SET),
                audit(new MapSqlParameterSource("srcSys", srcSys).addValue("owners", owners)));
    }

    /** 이미 있는 행 — 적재 비교에 쓰는 칸만. */
    record Existing(long lgcColId, long loadId, String comments, String procStat, String exclRsn, String typeSrc) {
    }

    /** 묶음 적재 건수 — 새로·바뀜·파일 안 중복(앞 묶음에서 이미 본 키). */
    public record UpsertCounts(int newCnt, int chgCnt, int dupCnt) {
    }

    /**
     * 컬럼 목록 행을 반영한다(설계 §5.1). 없으면 넣고, 설명이 바뀌면 설명을 바꾸고 다듬기·분해를 다시 하게 표시한다(미처리·용어 대기·분해 끝은
     * 미처리로). 원본에 없어 제외했던 행이 다시 오면 미처리로 되돌린다 — 맵핑이 남아 있으면 이름 확정으로. 그대로인 행은 회차만 바꾼다.
     * 이름 확정 이후 행은 설명이 바뀌어도 상태·맵핑을 그대로 둔다.
     */
    public UpsertCounts upsertColumns(long loadId, List<LgcUploadRows.Row> rows, Map<String, String> ownerSys) {
        Map<Key, Existing> existing = findExisting(rows.stream().map(LgcUploadRows.Row::key).toList());
        AuditStamp stamp = auditSupport.currentStamp();
        List<SqlParameterSource> inserts = new ArrayList<>();
        List<SqlParameterSource> changes = new ArrayList<>();
        List<SqlParameterSource> touches = new ArrayList<>();
        int newCnt = 0;
        int chgCnt = 0;
        int dupCnt = 0;
        for (LgcUploadRows.Row row : rows) {
            Key key = row.key();
            String comments = cutBytes(LgcColRules.str(row.get("COMMENTS")), 4000);
            Existing ex = existing.get(key);
            if (ex == null) {
                inserts.add(audit(new MapSqlParameterSource()
                        .addValue("loadId", loadId)
                        .addValue("srcSys", ownerSys.getOrDefault(key.owner(), LgcColRules.srcSysOf(key.owner())))
                        .addValue("owner", cut(key.owner(), 128))
                        .addValue("tableName", cut(key.tableName(), 128))
                        .addValue("columnName", cut(key.columnName(), 128))
                        .addValue("tblGrp", LgcColRules.tblGrpOf(key.tableName()), Types.VARCHAR)
                        .addValue("exclCand", LgcColRules.exclCand(key.tableName()) ? "Y" : "N")
                        .addValue("comments", comments, Types.VARCHAR), stamp));
                newCnt++;
                continue;
            }
            boolean sameLoad = ex.loadId() == loadId;
            boolean missing = LgcColRules.EXCLUDED.equals(ex.procStat()) && LgcColRules.MISSING_REASON.equals(ex.exclRsn());
            boolean changed = !Objects.equals(ex.comments(), comments);
            if (sameLoad) {
                dupCnt++; // 앞 묶음에서 이미 본 키 — 뒤 행을 쓴다(XV-003)
            }
            if (changed || (missing && !sameLoad)) {
                changes.add(audit(new MapSqlParameterSource("id", ex.lgcColId())
                        .addValue("loadId", loadId)
                        .addValue("comments", comments, Types.VARCHAR)
                        .addValue("missingReason", LgcColRules.MISSING_REASON), stamp));
                if (!sameLoad) {
                    chgCnt++;
                }
            } else if (!sameLoad) {
                touches.add(new MapSqlParameterSource("id", ex.lgcColId()).addValue("loadId", loadId));
            }
        }
        if (!inserts.isEmpty()) {
            jdbc.batchUpdate("""
                    INSERT INTO TB_MDM_LGC_COL (LOAD_ID, SRC_SYS, OWNER, TABLE_NAME, COLUMN_NAME, TBL_GRP, EXCL_CAND_YN, COMMENTS
                         , VER, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID)
                    VALUES (:loadId, :srcSys, :owner, :tableName, :columnName, :tblGrp, :exclCand, :comments
                         , 0, :uUsrId, :uAt, :uSvcId, :uPgmId, :uUsrId, :uAt, :uSvcId, :uPgmId)""",
                    inserts.toArray(SqlParameterSource[]::new));
        }
        if (!changes.isEmpty()) {
            // SET 식은 모두 바뀌기 전 값을 읽는다(Oracle 문장 단위 읽기 일관성)
            jdbc.batchUpdate("""
                    UPDATE TB_MDM_LGC_COL A
                    SET    A.COMMENTS = :comments
                         , A.LOAD_ID = :loadId
                         , A.CLEAN_DONE_YN = CASE WHEN A.CLEAN_EDITED_YN = 'Y' THEN A.CLEAN_DONE_YN ELSE 'N' END
                         , A.SPLIT_DONE_YN = 'N'
                         , A.PROC_STAT = CASE WHEN A.PROC_STAT IN %s THEN 'NEW'
                                              WHEN A.PROC_STAT = 'EXCLUDED' AND A.EXCL_RSN = :missingReason
                                              THEN CASE WHEN %s THEN 'NAMED' ELSE 'NEW' END
                                              ELSE A.PROC_STAT END
                         , A.EXCL_RSN = CASE WHEN A.PROC_STAT = 'EXCLUDED' AND A.EXCL_RSN = :missingReason THEN NULL
                                             ELSE A.EXCL_RSN END
                         , %s
                    WHERE  A.LGC_COL_ID = :id""".formatted(SPLITTABLE_IN, HAS_MAP, AUDIT_SET),
                    changes.toArray(SqlParameterSource[]::new));
        }
        if (!touches.isEmpty()) {
            // 그대로인 행 — 이번 회차에 있었다는 표시만(원본에 없음 판단용). 내용이 같으므로 감사 칸은 두지 않는다
            jdbc.batchUpdate("""
                    UPDATE TB_MDM_LGC_COL A
                    SET    A.LOAD_ID = :loadId
                    WHERE  A.LGC_COL_ID = :id""", touches.toArray(SqlParameterSource[]::new));
        }
        return new UpsertCounts(newCnt, chgCnt, dupCnt);
    }

    /**
     * 마지막 묶음 뒤 — 이번 회차에 나온 OWNER 의 행 중 이번 회차에 없던 행을 「제외(원본에 없음)」로 둔다. 지우지 않는다(설계 §5.1).
     * 이미 제외된 행은 그대로 둔다. 바꾼 행 수를 돌려준다.
     */
    public int excludeMissing(long loadId) {
        String sql = """
                UPDATE TB_MDM_LGC_COL A
                SET    A.PROC_STAT = 'EXCLUDED'
                     , A.EXCL_RSN = :missingReason
                     , %s
                WHERE  A.LOAD_ID <> :loadId
                AND    A.PROC_STAT <> 'EXCLUDED'
                AND    A.OWNER IN (SELECT B.OWNER
                                   FROM   TB_MDM_LGC_COL B
                                   WHERE  B.LOAD_ID = :loadId)""".formatted(AUDIT_SET);
        return jdbc.update(sql, audit(new MapSqlParameterSource("loadId", loadId)
                .addValue("missingReason", LgcColRules.MISSING_REASON)));
    }

    // ── 타입 파일 ─────────────────────────────────────────────────────

    /** 타입 채우기 건수 — 채움·못 찾음·사람 값이라 건너뜀. */
    public record TypeCounts(int filled, int missing, int keptManual) {
    }

    /** 타입 파일 행으로 타입 칸을 채운다. 사람이 넣은 값({@code MANUAL})은 파일 값으로 덮지 않는다. */
    public TypeCounts fillTypes(List<LgcUploadRows.Row> rows, String defaultSrc) {
        Map<Key, Existing> existing = findExisting(rows.stream().map(LgcUploadRows.Row::key).toList());
        AuditStamp stamp = auditSupport.currentStamp();
        List<SqlParameterSource> updates = new ArrayList<>();
        int missing = 0;
        int kept = 0;
        for (LgcUploadRows.Row row : rows) {
            Existing ex = existing.get(row.key());
            if (ex == null) {
                missing++;
                continue;
            }
            String src = typeSrcOf(row.get("TYPE_SRC"), defaultSrc);
            if ("MANUAL".equals(ex.typeSrc()) && !"MANUAL".equals(src)) {
                kept++;
                continue;
            }
            LgcColRules.ParsedType t = LgcColRules.parseType(LgcColRules.str(row.get("DATA_TYPE")),
                    first(row, "DATA_LENGTH", "DATA_LEN", "LENGTH", "CHAR_LENGTH"),
                    first(row, "DATA_PRECISION", "PRECISION"),
                    first(row, "DATA_SCALE", "SCALE"));
            updates.add(audit(new MapSqlParameterSource("id", ex.lgcColId())
                    .addValue("dataType", t.dataType(), Types.VARCHAR)
                    .addValue("dataLen", t.len(), Types.INTEGER)
                    .addValue("dataScale", t.scale(), Types.INTEGER)
                    .addValue("nullYn", LgcColRules.nullYn(first(row, "NULLABLE", "NULL_YN")), Types.VARCHAR)
                    .addValue("pkSeq", LgcColRules.intOf(first(row, "PK_SEQ", "PK")), Types.INTEGER)
                    .addValue("typeSrc", src), stamp));
        }
        if (!updates.isEmpty()) {
            jdbc.batchUpdate("""
                    UPDATE TB_MDM_LGC_COL A
                    SET    A.DATA_TYPE = :dataType
                         , A.DATA_LEN = :dataLen
                         , A.DATA_SCALE = :dataScale
                         , A.NULL_YN = :nullYn
                         , A.PK_SEQ = :pkSeq
                         , A.TYPE_SRC = :typeSrc
                         , %s
                    WHERE  A.LGC_COL_ID = :id""".formatted(AUDIT_SET), updates.toArray(SqlParameterSource[]::new));
        }
        return new TypeCounts(updates.size(), missing, kept);
    }

    static String typeSrcOf(Object rowValue, String defaultSrc) {
        String v = LgcColRules.str(rowValue);
        if (v != null) {
            v = v.toUpperCase(java.util.Locale.ROOT);
            if (v.equals("WIKI") || v.equals("DB") || v.equals("MANUAL")) {
                return v;
            }
        }
        return defaultSrc;
    }

    private static Object first(LgcUploadRows.Row row, String... headers) {
        for (String h : headers) {
            Object v = row.get(h);
            if (LgcColRules.str(v) != null) {
                return v;
            }
        }
        return null;
    }

    private Map<Key, Existing> findExisting(Collection<Key> keys) {
        Map<Key, Existing> out = new HashMap<>();
        List<String> tables = keys.stream().map(Key::tableName).distinct().toList();
        for (List<String> chunk : chunks(tables)) {
            jdbc.query("""
                    SELECT A.LGC_COL_ID, A.OWNER, A.TABLE_NAME, A.COLUMN_NAME, A.LOAD_ID, A.COMMENTS, A.PROC_STAT, A.EXCL_RSN, A.TYPE_SRC
                    FROM   TB_MDM_LGC_COL A
                    WHERE  A.TABLE_NAME IN (:tables)""", new MapSqlParameterSource("tables", chunk), rs -> {
                out.put(new Key(rs.getString("OWNER"), rs.getString("TABLE_NAME"), rs.getString("COLUMN_NAME")),
                        new Existing(rs.getLong("LGC_COL_ID"), rs.getLong("LOAD_ID"), rs.getString("COMMENTS"),
                                rs.getString("PROC_STAT"), rs.getString("EXCL_RSN"), rs.getString("TYPE_SRC")));
            });
        }
        out.keySet().retainAll(keys);
        return out;
    }

    // ── 다듬기 ───────────────────────────────────────────────────────

    /** 다시 다듬기 — 사람이 고치지 않은 행 전체를 다듬기 대상으로 되돌린다. */
    public int markCleanRestart() {
        return jdbc.update("""
                UPDATE TB_MDM_LGC_COL A
                SET    A.CLEAN_DONE_YN = 'N'
                WHERE  A.CLEAN_EDITED_YN = 'N'
                AND    A.CLEAN_DONE_YN = 'Y'""", new MapSqlParameterSource());
    }

    /** 설명이 없는 다듬기 대상 행은 다듬을 것이 없으니 바로 끝낸다. 다듬은 설명이 있었으면 분해를 다시 하게 표시한다. */
    public int cleanEmptyComments() {
        String sql = """
                UPDATE TB_MDM_LGC_COL A
                SET    A.SPLIT_DONE_YN = CASE WHEN A.CLEAN_CMT IS NULL THEN A.SPLIT_DONE_YN ELSE 'N' END
                     , A.CLEAN_CMT = NULL
                     , A.CLEAN_RULES = NULL
                     , A.CLEAN_DONE_YN = 'Y'
                     , %s
                WHERE  A.COMMENTS IS NULL
                AND    %s""".formatted(AUDIT_SET, CLEAN_PENDING);
        return jdbc.update(sql, audit(new MapSqlParameterSource()));
    }

    /** 다듬기 대상 설명(원문) 종류를 앞에서 {@code limit} 개. */
    public List<String> pendingComments(int limit) {
        return jdbc.queryForList("""
                SELECT A.COMMENTS
                FROM   TB_MDM_LGC_COL A
                WHERE  A.COMMENTS IS NOT NULL
                AND    %s
                GROUP BY A.COMMENTS
                ORDER BY A.COMMENTS
                FETCH FIRST :limit ROWS ONLY""".formatted(CLEAN_PENDING),
                new MapSqlParameterSource("limit", limit), String.class);
    }

    /** 남은 다듬기 대상 설명 종류 수. */
    public int pendingCommentCount() {
        Integer n = jdbc.queryForObject("""
                SELECT COUNT(DISTINCT A.COMMENTS)
                FROM   TB_MDM_LGC_COL A
                WHERE  A.COMMENTS IS NOT NULL
                AND    %s""".formatted(CLEAN_PENDING), new MapSqlParameterSource(), Integer.class);
        return n == null ? 0 : n;
    }

    /** 다듬은 설명 하나. */
    public record Cleaned(String comments, String cleaned, String rulesJson) {
    }

    /**
     * 다듬은 설명을 같은 원문의 다듬기 대상 행 모두에 쓴다. 다듬은 값이 바뀐 행은 분해를 다시 하게 표시한다.
     * 사람이 고친 행({@code CLEAN_EDITED_YN = 'Y'})은 대상이 아니라 그대로다.
     */
    public int applyCleaned(List<Cleaned> cleaned) {
        if (cleaned.isEmpty()) {
            return 0;
        }
        AuditStamp stamp = auditSupport.currentStamp();
        SqlParameterSource[] params = cleaned.stream()
                .map(c -> audit(new MapSqlParameterSource("comments", c.comments())
                        .addValue("cleaned", cutBytes(c.cleaned(), 4000), Types.VARCHAR)
                        .addValue("rules", c.rulesJson(), Types.VARCHAR), stamp))
                .toArray(SqlParameterSource[]::new);
        int[] counts = jdbc.batchUpdate("""
                UPDATE TB_MDM_LGC_COL A
                SET    A.SPLIT_DONE_YN = CASE WHEN DECODE(A.CLEAN_CMT, :cleaned, 1, 0) = 1 THEN A.SPLIT_DONE_YN ELSE 'N' END
                     , A.CLEAN_CMT = :cleaned
                     , A.CLEAN_RULES = :rules
                     , A.CLEAN_DONE_YN = 'Y'
                     , %s
                WHERE  A.COMMENTS = :comments
                AND    %s""".formatted(AUDIT_SET, CLEAN_PENDING), params);
        return sum(counts);
    }

    // ── 분해 ─────────────────────────────────────────────────────────

    /** 다시 분해 — 미처리·용어 대기·분해 끝 행 전체를 분해 대상으로 되돌린다. */
    public int markSplitRestart() {
        return jdbc.update("""
                UPDATE TB_MDM_LGC_COL A
                SET    A.SPLIT_DONE_YN = 'N'
                WHERE  A.SPLIT_DONE_YN = 'Y'
                AND    A.PROC_STAT IN %s""".formatted(SPLITTABLE_IN), new MapSqlParameterSource());
    }

    /** 분해 단위 — 다듬은 설명 하나. 설명이 없으면 기존 컬럼명 하나(역분해). */
    public record SplitUnit(String cleanCmt, String columnName) {
    }

    /** 분해 대상 단위를 앞에서 {@code limit} 개. */
    public List<SplitUnit> pendingSplitUnits(int limit) {
        return jdbc.query("""
                SELECT A.CLEAN_CMT
                     , CASE WHEN A.CLEAN_CMT IS NULL THEN A.COLUMN_NAME END COLUMN_NAME
                FROM   TB_MDM_LGC_COL A
                WHERE  %s
                GROUP BY A.CLEAN_CMT, CASE WHEN A.CLEAN_CMT IS NULL THEN A.COLUMN_NAME END
                ORDER BY 1, 2
                FETCH FIRST :limit ROWS ONLY""".formatted(SPLIT_PENDING), new MapSqlParameterSource("limit", limit),
                (rs, i) -> new SplitUnit(rs.getString(1), rs.getString(2)));
    }

    /** 남은 분해 대상 단위 수. */
    public int pendingSplitUnitCount() {
        Integer n = jdbc.queryForObject("""
                SELECT COUNT(*)
                FROM   (SELECT 1 ONE
                        FROM   TB_MDM_LGC_COL A
                        WHERE  %s
                        GROUP BY A.CLEAN_CMT, CASE WHEN A.CLEAN_CMT IS NULL THEN A.COLUMN_NAME END)""".formatted(SPLIT_PENDING),
                new MapSqlParameterSource(), Integer.class);
        return n == null ? 0 : n;
    }

    /** 다듬기가 안 끝나 분해하지 못한 행 수 — 화면이 「먼저 설명 다듬기」를 알린다. */
    public int notCleanedForSplit() {
        Integer n = jdbc.queryForObject("""
                SELECT COUNT(*)
                FROM   TB_MDM_LGC_COL A
                WHERE  A.SPLIT_DONE_YN = 'N'
                AND    A.PROC_STAT IN %s
                AND    %s""".formatted(SPLITTABLE_IN, CLEAN_PENDING), new MapSqlParameterSource(), Integer.class);
        return n == null ? 0 : n;
    }

    /** 체크한 행 분해 판정용 한 행(2026-12-22) — 처리 상태·다듬기 끝(또는 사람 수정) 여부. */
    public record SplitCheck(long lgcColId, String procStat, boolean cleaned) {
    }

    /** 체크한 행 분해 판정 — ID 순. */
    public List<SplitCheck> splitChecks(List<Long> ids) {
        List<SplitCheck> out = new ArrayList<>();
        for (List<Long> chunk : chunks(ids)) {
            out.addAll(jdbc.query("""
                    SELECT A.LGC_COL_ID, A.PROC_STAT
                         , CASE WHEN A.CLEAN_DONE_YN = 'Y' OR A.CLEAN_EDITED_YN = 'Y' THEN 'Y' ELSE 'N' END CLEANED
                    FROM   TB_MDM_LGC_COL A
                    WHERE  A.LGC_COL_ID IN (:ids)
                    ORDER BY A.LGC_COL_ID""", new MapSqlParameterSource("ids", chunk),
                    (rs, i) -> new SplitCheck(rs.getLong(1), rs.getString(2), "Y".equals(rs.getString(3)))));
        }
        return out;
    }

    /** 전체 분해({@code restart}) 대상 행 수 — 미처리·용어 대기·분해 끝 행(확인 창 수). */
    public int splittableRowCount() {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_LGC_COL A WHERE A.PROC_STAT IN " + SPLITTABLE_IN,
                new MapSqlParameterSource(), Integer.class);
        return n == null ? 0 : n;
    }

    /** 단위 하나의 분해 결과. */
    public record SplitApplied(SplitUnit unit, LgcSplitResult result, String json) {
    }

    /** 분해 결과를 그 단위의 대상 행 모두에 쓴다. 단위마다 바꾼 행 수를 돌려준다. */
    public int[] applySplit(List<SplitApplied> applied) {
        if (applied.isEmpty()) {
            return new int[0];
        }
        AuditStamp stamp = auditSupport.currentStamp();
        String set = """
                UPDATE TB_MDM_LGC_COL A
                SET    A.SPLIT_JSON = :json
                     , A.PROP_LOGICAL = :logical
                     , A.PROP_PHYS = :phys
                     , A.PLACEHOLDER_YN = :placeholder
                     , A.PROC_STAT = :state
                     , A.SPLIT_DONE_YN = 'Y'
                     , %s
                WHERE  %s
                """.formatted(AUDIT_SET, SPLIT_PENDING);
        List<Integer> descIdx = new ArrayList<>();
        List<Integer> nameIdx = new ArrayList<>();
        List<SqlParameterSource> desc = new ArrayList<>();
        List<SqlParameterSource> name = new ArrayList<>();
        for (int i = 0; i < applied.size(); i++) {
            SplitApplied a = applied.get(i);
            MapSqlParameterSource p = splitParams(a, stamp);
            if (a.unit().cleanCmt() != null) {
                desc.add(p.addValue("cleanCmt", a.unit().cleanCmt()));
                descIdx.add(i);
            } else {
                name.add(p.addValue("columnName", a.unit().columnName()));
                nameIdx.add(i);
            }
        }
        int[] out = new int[applied.size()];
        if (!desc.isEmpty()) {
            int[] c = jdbc.batchUpdate(set + "AND    A.CLEAN_CMT = :cleanCmt", desc.toArray(SqlParameterSource[]::new));
            for (int i = 0; i < c.length; i++) {
                out[descIdx.get(i)] = Math.max(c[i], 0);
            }
        }
        if (!name.isEmpty()) {
            int[] c = jdbc.batchUpdate(set + "AND    A.CLEAN_CMT IS NULL\nAND    A.COLUMN_NAME = :columnName",
                    name.toArray(SqlParameterSource[]::new));
            for (int i = 0; i < c.length; i++) {
                out[nameIdx.get(i)] = Math.max(c[i], 0);
            }
        }
        return out;
    }

    private MapSqlParameterSource splitParams(SplitApplied a, AuditStamp stamp) {
        return audit(new MapSqlParameterSource("json", a.json())
                .addValue("logical", cutBytes(a.result().logical(), 4000), Types.VARCHAR)
                .addValue("phys", cut(a.result().phys(), 400), Types.VARCHAR)
                .addValue("placeholder", a.result().placeholder() ? "Y" : "N")
                .addValue("state", a.result().state()), stamp);
    }

    // ── 사람 손질(editClean) ─────────────────────────────────────────

    /** 행 하나의 분해 입력 — 다듬은 설명·컬럼명·직접 맞춤(없으면 null). */
    public record EditTarget(long lgcColId, String cleanCmt, String columnName, String procStat, String manualAlign) {

        public EditTarget(long lgcColId, String cleanCmt, String columnName, String procStat) {
            this(lgcColId, cleanCmt, columnName, procStat, null);
        }

        /** 분해 결과가 같은 행끼리 같은 열쇠 — 설명(없으면 컬럼명), 직접 맞춘 행은 컬럼명과 맞춤까지. */
        String splitKey() {
            return cleanCmt == null ? "N:" + columnName
                    : manualAlign == null ? "D:" + cleanCmt : "A:" + cleanCmt + "\u0000" + columnName + "\u0000" + manualAlign;
        }
    }

    /** 직접 맞춤 저장(2026-12-23). null 이면 지워 자동으로 돌아간다. 바뀐 행 수. */
    public int saveManualAlign(List<Long> ids, String json) {
        int n = 0;
        for (List<Long> chunk : chunks(ids)) {
            n += jdbc.update("""
                    UPDATE TB_MDM_LGC_COL A
                    SET    A.MANUAL_ALIGN = :align
                         , %s
                    WHERE  A.LGC_COL_ID IN (:ids)""".formatted(AUDIT_SET),
                    audit(new MapSqlParameterSource("ids", chunk).addValue("align", json, Types.VARCHAR)));
        }
        return n;
    }

    /** 컬럼명과 다듬은 설명이 같은 행(제외 행 뺌) ID. */
    public List<Long> sameRowIds(String columnName, String cleanCmt) {
        return jdbc.queryForList("""
                SELECT A.LGC_COL_ID
                FROM   TB_MDM_LGC_COL A
                WHERE  A.COLUMN_NAME = :col
                AND    A.CLEAN_CMT = :cmt
                AND    A.PROC_STAT <> 'EXCLUDED'
                ORDER BY A.LGC_COL_ID""", new MapSqlParameterSource("col", columnName).addValue("cmt", cleanCmt), Long.class);
    }

    /** 이 설명들의 행 중 직접 맞춘, 다시 분해할 수 있는 행 ID. */
    public List<Long> alignedRowIds(List<String> cleanCmts) {
        List<Long> out = new ArrayList<>();
        for (List<String> chunk : chunks(cleanCmts)) {
            out.addAll(jdbc.queryForList("""
                    SELECT A.LGC_COL_ID
                    FROM   TB_MDM_LGC_COL A
                    WHERE  A.MANUAL_ALIGN IS NOT NULL
                    AND    A.CLEAN_CMT IN (:cmts)
                    AND    A.PROC_STAT IN %s""".formatted(SPLITTABLE_IN), new MapSqlParameterSource("cmts", chunk), Long.class));
        }
        return out;
    }

    /** 다듬은 설명을 사람 값으로 바꾼다(다시 다듬어도 유지). */
    public int setEditedClean(List<Long> ids, String cleanCmt) {
        int n = 0;
        for (List<Long> chunk : chunks(ids)) {
            n += jdbc.update("""
                    UPDATE TB_MDM_LGC_COL A
                    SET    A.CLEAN_CMT = :cleanCmt
                         , A.CLEAN_RULES = NULL
                         , A.CLEAN_EDITED_YN = 'Y'
                         , A.CLEAN_DONE_YN = 'Y'
                         , A.SPLIT_DONE_YN = 'N'
                         , %s
                    WHERE  A.LGC_COL_ID IN (:ids)""".formatted(AUDIT_SET),
                    audit(new MapSqlParameterSource("ids", chunk).addValue("cleanCmt", cutBytes(cleanCmt, 4000), Types.VARCHAR)));
        }
        return n;
    }

    /** 사람 수정을 풀어 자동 다듬기 대상으로 되돌린다. */
    public int revertEditedClean(List<Long> ids) {
        int n = 0;
        for (List<Long> chunk : chunks(ids)) {
            n += jdbc.update("""
                    UPDATE TB_MDM_LGC_COL A
                    SET    A.CLEAN_EDITED_YN = 'N'
                         , A.CLEAN_DONE_YN = 'N'
                         , A.SPLIT_DONE_YN = 'N'
                         , %s
                    WHERE  A.LGC_COL_ID IN (:ids)""".formatted(AUDIT_SET), audit(new MapSqlParameterSource("ids", chunk)));
        }
        return n;
    }

    /** 고른 행의 원문 설명 종류(다시 다듬기용). */
    public List<String> commentsOf(List<Long> ids) {
        List<String> out = new ArrayList<>();
        for (List<Long> chunk : chunks(ids)) {
            out.addAll(jdbc.queryForList("""
                    SELECT DISTINCT A.COMMENTS
                    FROM   TB_MDM_LGC_COL A
                    WHERE  A.LGC_COL_ID IN (:ids)
                    AND    A.COMMENTS IS NOT NULL""", new MapSqlParameterSource("ids", chunk), String.class));
        }
        return out.stream().distinct().toList();
    }

    /** 고른 행의 분해 입력. */
    public List<EditTarget> editTargets(List<Long> ids) {
        List<EditTarget> out = new ArrayList<>();
        for (List<Long> chunk : chunks(ids)) {
            out.addAll(jdbc.query("""
                    SELECT A.LGC_COL_ID, A.CLEAN_CMT, A.COLUMN_NAME, A.PROC_STAT, A.MANUAL_ALIGN
                    FROM   TB_MDM_LGC_COL A
                    WHERE  A.LGC_COL_ID IN (:ids)
                    ORDER BY A.LGC_COL_ID""", new MapSqlParameterSource("ids", chunk),
                    (rs, i) -> new EditTarget(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5))));
        }
        return out;
    }

    /**
     * 행 하나에 분해 결과를 쓴다(배치 대상 조건 없이). 미처리·용어 대기·분해 끝 행만 분해 결과 상태가 된다. 보류·제외·이름 확정 이후 행은
     * 상태를 그대로 두고 분해 칸(가안 이름)만 바꾼다 — 사전 맵핑은 풀리지 않는다(기능설계서 §7.1). 맵핑을 바꾸려면 {@code mapCancel}·
     * {@code mapSave} 를 쓴다.
     */
    public void applySplitToRow(long lgcColId, LgcSplitResult result, String json) {
        String sql = """
                UPDATE TB_MDM_LGC_COL A
                SET    A.SPLIT_JSON = :json
                     , A.PROP_LOGICAL = :logical
                     , A.PROP_PHYS = :phys
                     , A.PLACEHOLDER_YN = :placeholder
                     , A.PROC_STAT = CASE WHEN A.PROC_STAT IN %s THEN :state ELSE A.PROC_STAT END
                     , A.SPLIT_DONE_YN = 'Y'
                     , %s
                WHERE  A.LGC_COL_ID = :id""".formatted(SPLITTABLE_IN, AUDIT_SET);
        jdbc.update(sql, splitParams(new SplitApplied(new SplitUnit(null, null), result, json), auditSupport.currentStamp())
                .addValue("id", lgcColId));
    }

    // ── 보류·제외·되돌리기 ────────────────────────────────────────────

    /** COLUMN_NAME 들의 행 ID. */
    public List<Long> idsOfColumnNames(List<String> columnNames) {
        List<Long> out = new ArrayList<>();
        for (List<String> chunk : chunks(columnNames)) {
            out.addAll(jdbc.queryForList("""
                    SELECT A.LGC_COL_ID
                    FROM   TB_MDM_LGC_COL A
                    WHERE  A.COLUMN_NAME IN (:names)""", new MapSqlParameterSource("names", chunk), Long.class));
        }
        return out;
    }

    /** 보류 — 사유는 MEMO 에. 이미 보류인 행은 사유만 바꾼다. 바뀐 행 수. */
    public int hold(List<Long> ids, String reason) {
        return updateIds(ids, """
                UPDATE TB_MDM_LGC_COL A
                SET    A.PROC_STAT = 'HOLD'
                     , A.MEMO = NVL(:reason, A.MEMO)
                     , %s
                WHERE  A.LGC_COL_ID IN (:ids)""".formatted(AUDIT_SET), new MapSqlParameterSource("reason", cut(reason, 1000))
                .addValue("reason", cut(reason, 1000), Types.VARCHAR));
    }

    /** 제외 — 사유는 EXCL_RSN 에. 바뀐 행 수. */
    public int exclude(List<Long> ids, String reason) {
        return updateIds(ids, """
                UPDATE TB_MDM_LGC_COL A
                SET    A.PROC_STAT = 'EXCLUDED'
                     , A.EXCL_RSN = :reason
                     , %s
                WHERE  A.LGC_COL_ID IN (:ids)""".formatted(AUDIT_SET), new MapSqlParameterSource()
                .addValue("reason", cut(reason, 400), Types.VARCHAR));
    }

    /**
     * 되돌리기 — 보류·제외 행을 맵핑이 있으면 이름 확정(확정된 규칙이 있으면 규칙 확정)으로, 없으면 분해 결과 상태(분해 전이면 미처리)로.
     * 제외 사유는 지운다. 바뀐 행 수.
     */
    public int release(List<Long> ids) {
        return updateIds(ids, """
                UPDATE TB_MDM_LGC_COL A
                SET    A.PROC_STAT = CASE WHEN EXISTS (SELECT 1 FROM TB_MDM_COL_MAP_RULE R
                                                       WHERE  R.LGC_COL_ID = A.LGC_COL_ID
                                                       AND    R.RULE_STAT = 'CONFIRMED') THEN 'RULED'
                                          WHEN %s THEN 'NAMED'
                                          ELSE %s END
                     , A.EXCL_RSN = NULL
                     , %s
                WHERE  A.LGC_COL_ID IN (:ids)
                AND    A.PROC_STAT IN ('HOLD','EXCLUDED')""".formatted(HAS_MAP, SPLIT_STATE, AUDIT_SET), new MapSqlParameterSource());
    }

    private int updateIds(List<Long> ids, String sql, MapSqlParameterSource base) {
        int n = 0;
        for (List<Long> chunk : chunks(ids)) {
            MapSqlParameterSource p = new MapSqlParameterSource(base.getValues()).addValue("ids", chunk);
            for (String name : base.getParameterNames()) {
                p.registerSqlType(name, base.getSqlType(name));
            }
            n += jdbc.update(sql, audit(p));
        }
        return n;
    }

    // ── 사전 맵핑(mapSave·mapCancel) ─────────────────────────────────

    /** 맵핑 대상 행 하나 — 상태, 맵핑 규칙 유무, 확정된 규칙 유무. */
    public record MapRow(long lgcColId, String columnName, String procStat, boolean mapped, boolean confirmed) {
    }

    /** 고른 행의 맵핑 상태(없는 ID 는 빠진다). */
    public List<MapRow> mapRows(List<Long> ids) {
        List<MapRow> out = new ArrayList<>();
        for (List<Long> chunk : chunks(ids)) {
            out.addAll(jdbc.query("""
                    SELECT A.LGC_COL_ID, A.COLUMN_NAME, A.PROC_STAT
                         , (SELECT COUNT(*) FROM TB_MDM_COL_MAP_RULE R WHERE R.LGC_COL_ID = A.LGC_COL_ID) MAP_CNT
                         , (SELECT COUNT(*) FROM TB_MDM_COL_MAP_RULE R WHERE R.LGC_COL_ID = A.LGC_COL_ID
                                                                         AND R.RULE_STAT = 'CONFIRMED') CONF_CNT
                    FROM   TB_MDM_LGC_COL A
                    WHERE  A.LGC_COL_ID IN (:ids)
                    ORDER BY A.LGC_COL_ID""", new MapSqlParameterSource("ids", chunk),
                    (rs, i) -> new MapRow(rs.getLong(1), rs.getString(2), rs.getString(3), rs.getInt(4) > 0, rs.getInt(5) > 0)));
        }
        return out;
    }

    /** COLUMN_NAME 의 맵핑 대상 행 — 제외·보류 행은 뺀다(기능설계서 B-201). */
    public List<Long> mapCandidateIds(String columnName) {
        return jdbc.queryForList("""
                SELECT A.LGC_COL_ID
                FROM   TB_MDM_LGC_COL A
                WHERE  A.COLUMN_NAME = :columnName
                AND    A.PROC_STAT NOT IN ('EXCLUDED','HOLD')
                ORDER BY A.LGC_COL_ID""", new MapSqlParameterSource("columnName", columnName), Long.class);
    }

    /** COLUMN_NAME 의 맵핑이 있는 행(상태와 관계없이). */
    public List<Long> mappedIds(String columnName) {
        return jdbc.queryForList("""
                SELECT A.LGC_COL_ID
                FROM   TB_MDM_LGC_COL A
                WHERE  A.COLUMN_NAME = :columnName
                AND    %s
                ORDER BY A.LGC_COL_ID""".formatted(HAS_MAP), new MapSqlParameterSource("columnName", columnName), Long.class);
    }

    /**
     * 행마다 사전 컬럼 맵핑 규칙을 넣거나 바꾼다(설계 §5.3 — 기존 컬럼 한 행 → 사전 컬럼 하나). 있던 규칙은 사전 컬럼을 바꾸고 초안으로 둔다.
     * 사전 컬럼이 바뀌면 그 컬럼에서 나온 새 컬럼명·숫자 자리 값은 지우고 규칙 버전을 올린다. 확정된 규칙은 부르는 쪽이 먼저 막는다.
     * 규칙 종류·변환식(P4)은 건드리지 않는다. 바꾼 행 수(넣은 + 바꾼 규칙)를 돌려준다.
     */
    public int upsertMapRules(List<Long> ids, long colId) {
        AuditStamp stamp = auditSupport.currentStamp();
        int n = 0;
        for (List<Long> chunk : chunks(ids)) {
            MapSqlParameterSource p = audit(new MapSqlParameterSource("ids", chunk).addValue("colId", colId), stamp);
            n += jdbc.update("""
                    UPDATE TB_MDM_COL_MAP_RULE A
                    SET    A.TGT_COLUMN = CASE WHEN A.COL_ID = :colId THEN A.TGT_COLUMN END
                         , A.NUM_VAL = CASE WHEN A.COL_ID = :colId THEN A.NUM_VAL END
                         , A.NUM_PAD = CASE WHEN A.COL_ID = :colId THEN A.NUM_PAD END
                         , A.RULE_VER = CASE WHEN A.COL_ID = :colId THEN A.RULE_VER ELSE A.RULE_VER + 1 END
                         , A.COL_ID = :colId
                         , A.RULE_STAT = 'DRAFT'
                         , %s
                    WHERE  A.LGC_COL_ID IN (:ids)
                    AND    A.RULE_STAT = 'DRAFT'""".formatted(AUDIT_SET), p);
            n += jdbc.update("""
                    INSERT INTO TB_MDM_COL_MAP_RULE (LGC_COL_ID, COL_ID, RULE_STAT, RULE_VER
                         , VER, C_USR_ID, C_AT, C_SVC_ID, C_PGM_ID, U_USR_ID, U_AT, U_SVC_ID, U_PGM_ID)
                    SELECT A.LGC_COL_ID, :colId, 'DRAFT', 1
                         , 0, :uUsrId, :uAt, :uSvcId, :uPgmId, :uUsrId, :uAt, :uSvcId, :uPgmId
                    FROM   TB_MDM_LGC_COL A
                    WHERE  A.LGC_COL_ID IN (:ids)
                    AND    NOT %s""".formatted(HAS_MAP), p);
        }
        return n;
    }

    /** 맵핑한 행 중 미처리·용어 대기·분해 끝 행을 이름 확정으로. 보류·제외 행은 그대로(되돌리면 이름 확정이 된다). 바뀐 행 수. */
    public int markNamed(List<Long> ids) {
        return updateIds(ids, """
                UPDATE TB_MDM_LGC_COL A
                SET    A.PROC_STAT = 'NAMED'
                     , %s
                WHERE  A.LGC_COL_ID IN (:ids)
                AND    A.PROC_STAT IN %s""".formatted(AUDIT_SET, SPLITTABLE_IN), new MapSqlParameterSource());
    }

    /** 고른 행의 초안 맵핑 규칙을 지운다. 지운 규칙 수. 사전 컬럼은 지우지 않는다. */
    public int deleteDraftMapRules(List<Long> ids) {
        int n = 0;
        for (List<Long> chunk : chunks(ids)) {
            n += jdbc.update("""
                    DELETE FROM TB_MDM_COL_MAP_RULE
                    WHERE  LGC_COL_ID IN (:ids)
                    AND    RULE_STAT = 'DRAFT'""", new MapSqlParameterSource("ids", chunk));
        }
        return n;
    }

    /** 맵핑이 없어진 이름 확정 행을 분해 결과 상태(분해 전이면 미처리)로. 보류·제외 행은 그대로. 바뀐 행 수. */
    public int unmarkNamed(List<Long> ids) {
        return updateIds(ids, """
                UPDATE TB_MDM_LGC_COL A
                SET    A.PROC_STAT = %s
                     , %s
                WHERE  A.LGC_COL_ID IN (:ids)
                AND    A.PROC_STAT = 'NAMED'
                AND    NOT %s""".formatted(SPLIT_STATE, AUDIT_SET, HAS_MAP), new MapSqlParameterSource());
    }

    // ── 등록 대상(targetAdd·targetRemove) ──────────────────────────────

    /** 등록 대상에 넣는다 — 제외·보류 행과 이미 대상인 행은 건너뛴다. 넣은 행 수. */
    public int targetAdd(List<Long> ids) {
        return updateIds(ids, """
                UPDATE TB_MDM_LGC_COL A
                SET    A.REG_TGT_YN = 'Y'
                     , A.REG_TGT_AT = :uAt
                     , A.REG_TGT_BY = :uUsrId
                     , %s
                WHERE  A.LGC_COL_ID IN (:ids)
                AND    A.REG_TGT_YN = 'N'
                AND    A.PROC_STAT NOT IN ('EXCLUDED','HOLD')""".formatted(AUDIT_SET), new MapSqlParameterSource());
    }

    /** 등록 대상에서 뺀다(사람 지정 이름도 비운다, mdm V27). 맵핑은 그대로 둔다. 뺀 행 수. */
    public int targetRemove(List<Long> ids) {
        return updateIds(ids, """
                UPDATE TB_MDM_LGC_COL A
                SET    A.REG_TGT_YN = 'N'
                     , A.REG_TGT_AT = NULL
                     , A.REG_TGT_BY = NULL
                     , A.REG_LOGICAL = NULL
                     , A.REG_PHYS = NULL
                     , %s
                WHERE  A.LGC_COL_ID IN (:ids)
                AND    A.REG_TGT_YN = 'Y'""".formatted(AUDIT_SET), new MapSqlParameterSource());
    }

    /**
     * 사람 지정 이름을 남기고 등록 대상에 담는다(탭 ① [맵핑 등록]의 새 이름, mdm V27). 제외·보류 행은 건너뛴다.
     * 이미 대상인 행은 넣은 일시·사용자를 그대로 두고 이름만 바꾼다. 바뀐 행 수.
     */
    public int saveRegName(List<Long> ids, String logical, String phys) {
        return updateIds(ids, """
                UPDATE TB_MDM_LGC_COL A
                SET    A.REG_TGT_AT = CASE A.REG_TGT_YN WHEN 'Y' THEN A.REG_TGT_AT ELSE :uAt END
                     , A.REG_TGT_BY = CASE A.REG_TGT_YN WHEN 'Y' THEN A.REG_TGT_BY ELSE :uUsrId END
                     , A.REG_TGT_YN = 'Y'
                     , A.REG_LOGICAL = :regLogical
                     , A.REG_PHYS = :regPhys
                     , %s
                WHERE  A.LGC_COL_ID IN (:ids)
                AND    A.PROC_STAT NOT IN ('EXCLUDED','HOLD')""".formatted(AUDIT_SET),
                new MapSqlParameterSource().addValue("regLogical", logical, Types.VARCHAR).addValue("regPhys", phys, Types.VARCHAR));
    }

    /** 사람 지정 이름을 비운다 — 사전 컬럼에 바로 맵핑한 행(이름이 더는 쓰이지 않음). 등록 대상 표시는 그대로. 비운 행 수. */
    public int clearRegName(List<Long> ids) {
        return updateIds(ids, """
                UPDATE TB_MDM_LGC_COL A
                SET    A.REG_LOGICAL = NULL
                     , A.REG_PHYS = NULL
                     , %s
                WHERE  A.LGC_COL_ID IN (:ids)
                AND    (A.REG_LOGICAL IS NOT NULL OR A.REG_PHYS IS NOT NULL)""".formatted(AUDIT_SET), new MapSqlParameterSource());
    }

    // ── 공통 ─────────────────────────────────────────────────────────

    private MapSqlParameterSource audit(MapSqlParameterSource p) {
        return audit(p, auditSupport.currentStamp());
    }

    private MapSqlParameterSource audit(MapSqlParameterSource p, AuditStamp stamp) {
        // null 도 문자열 형으로 바인딩한다(드라이버가 형 없는 null 을 다르게 추론하지 않게, UserOwnershipStore 와 같다)
        return p.addValue("uUsrId", stamp.userId(), Types.VARCHAR)
                .addValue("uAt", temporal.toDb(stamp.at()))
                .addValue("uSvcId", stamp.serviceId(), Types.VARCHAR)
                .addValue("uPgmId", stamp.programId(), Types.VARCHAR);
    }

    static <T> List<List<T>> chunks(List<T> list) {
        List<List<T>> out = new ArrayList<>();
        for (int i = 0; i < list.size(); i += IN_CHUNK) {
            out.add(list.subList(i, Math.min(list.size(), i + IN_CHUNK)));
        }
        return out;
    }

    private static int sum(int[] counts) {
        int n = 0;
        for (int c : counts) {
            n += Math.max(c, 0);
        }
        return n;
    }
}
