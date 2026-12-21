package com.dongkuk.dmes.mdm.dma.lgcColMng;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import com.dongkuk.dmes.mdm.contract.common.MdmErrorCode;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.Map;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

/**
 * 기존 컬럼 관리({@code lgcColMng}) P1 — BPMN 까지 태우는 HTTP 시험(DmaOasisHttpTest 와 같은 방식, 복제 PDB).
 *
 * <p>역할은 {@code X-Authenticated-Role} 헤더 → 실제 사용자 경로로 준다. 데이터는 JdbcTemplate 으로 넣고 읽는다(OASIS 동작 트랜잭션이
 * 커밋한 행을 새 연결로 확인). 다듬기는 자리 표시 {@code LegacyDescCleaner}(앞뒤 빈칸만 지움) 기준이다.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT,
        properties = "cactus.security.client-key=" + LgcColMngOasisHttpTest.TEST_CLIENT_KEY)
@ActiveProfiles("local")
class LgcColMngOasisHttpTest extends AbstractMdmSharedDbTest {

    /** DmaOasisHttpTest 와 같은 값 — 같은 컨텍스트를 나눠 쓴다. */
    static final String TEST_CLIENT_KEY = "mdm-dma-test-client-key";
    private static final String STD_ADMIN = "MDM_STD_ADMIN";
    private static final String STEWARD = "MDM_STEWARD";

    @LocalServerPort
    int port;

    @Autowired
    DataSource dataSource;

    private final HttpClient client = HttpClient.newHttpClient();
    private final ObjectMapper json = new ObjectMapper();
    private JdbcTemplate jdbc;

    @BeforeEach
    void seed() {
        jdbc = new JdbcTemplate(dataSource);
        for (String t : new String[] {"TB_MDM_MIG_RUN", "TB_MDM_COL_MAP_RULE", "TB_MDM_TBL_MAP", "TB_MDM_TERM_CAND_SRC",
                "TB_MDM_TERM_CAND", "TB_MDM_TERM_REF", "TB_MDM_LGC_COL", "TB_MDM_LGC_LOAD", "TB_MDM_COLUMN_SYSTEM",
                "TB_MDM_COLUMN", "TB_MDM_TERM"}) {
            jdbc.update("DELETE FROM " + t);
        }
        insertTerm("코일", "COIL");
        insertTerm("두께", "THK");
        insertTerm("폭", "WTH");
    }

    // ── 권한 ─────────────────────────────────────────────────────────

    @Test
    void H1_담당자의_적재는_MDM016_이고_행이_없다() throws Exception {
        JsonNode body = post("upload", STEWARD, uploadParams(null, true, row("MESAPUSER", "TB_M47_A", "COIL_THK", "코일두께")));

        assertFalse(body.path("meta").path("success").asBoolean(true), body.toString());
        assertTrue(body.path("meta").path("message").asText().startsWith(
                MdmErrorCode.STD_ADMIN_ROLE_REQUIRED.defaultMessage()), body.toString());
        assertEquals(0, count("TB_MDM_LGC_COL"));
        assertEquals(0, count("TB_MDM_LGC_LOAD"));
    }

    // ── 적재 ─────────────────────────────────────────────────────────

    @Test
    void H2_두_묶음_적재는_회차_누계를_내고_빈_키와_중복을_센다() throws Exception {
        JsonNode first = result(post("upload", STD_ADMIN, uploadParams(null, false,
                row("MESAPUSER", "TB_M47_A", "COIL_THK", "코일두께"),
                row("MESAPUSER", "TB_M47_A", "COIL_WTH", "코일 폭"),
                row("MESAPUSER", "", "X", "빈 테이블"))));
        long loadId = first.path("loadId").asLong();
        assertEquals(1, first.path("chunk").path("skipCnt").asInt(), first.toString());
        assertFalse(first.path("done").asBoolean(true));

        JsonNode second = result(post("upload", STD_ADMIN, uploadParams(loadId, true,
                row("MESAPUSER", "TB_M47_A", "COIL_THK", "코일 두께(바뀜)"), // 앞 묶음과 같은 키 — 뒤 행 사용(XV-003)
                row("APSUSER", "TB_APS_LOG_X", "COIL_THK", "코일두께"),
                row("APSUSER", "TB_APS_LOG_X", "MEMO_TXT", null))));

        assertEquals(loadId, second.path("loadId").asLong());
        assertEquals("DONE", second.path("loadStat").asText());
        assertEquals(6, second.path("rowCnt").asInt(), second.toString());
        assertEquals(4, second.path("newCnt").asInt());
        assertEquals(0, second.path("chgCnt").asInt());
        assertEquals(1, second.path("skipCnt").asInt());
        assertEquals(1, second.path("dupCnt").asInt());
        assertEquals(0, second.path("delCnt").asInt());
        assertEquals(4, count("TB_MDM_LGC_COL"));
        Map<String, Object> aps = jdbc.queryForMap("SELECT SRC_SYS, TBL_GRP, EXCL_CAND_YN, PROC_STAT, C_USR_ID FROM TB_MDM_LGC_COL "
                + "WHERE OWNER = 'APSUSER' AND COLUMN_NAME = 'COIL_THK'");
        assertEquals("APS", aps.get("SRC_SYS"));
        assertEquals("APS", aps.get("TBL_GRP"));
        assertEquals("Y", aps.get("EXCL_CAND_YN"), "LOG_ 테이블은 제외 후보 표시");
        assertEquals("NEW", aps.get("PROC_STAT"));
        assertEquals("stdadmin", aps.get("C_USR_ID"), "HTTP 경로에서는 감사 칸이 채워진다");
        assertEquals("코일 두께(바뀜)", jdbc.queryForObject("SELECT COMMENTS FROM TB_MDM_LGC_COL WHERE OWNER = 'MESAPUSER' "
                + "AND COLUMN_NAME = 'COIL_THK'", String.class));
    }

    @Test
    void H3_다시_올리면_바뀐_행만_반영하고_없어진_행은_제외하며_다시_오면_되살린다() throws Exception {
        uploadAll(row("MESAPUSER", "TB_M47_A", "COIL_THK", "코일두께"), row("MESAPUSER", "TB_M47_A", "COIL_WTH", "코일폭"),
                row("APSUSER", "TB_APS_B", "COIL_THK", "코일두께"));
        runCleanAndSplit();
        assertEquals("SPLIT", stat("MESAPUSER", "COIL_THK"));

        JsonNode second = uploadAll(row("MESAPUSER", "TB_M47_A", "COIL_THK", "코일 두께"), row("MESAPUSER", "TB_M47_A", "NEW_COL", "새"));
        assertEquals(1, second.path("newCnt").asInt(), second.toString());
        assertEquals(1, second.path("chgCnt").asInt());
        assertEquals(1, second.path("delCnt").asInt(), "MESAPUSER 의 COIL_WTH 만 원본에 없음 — APSUSER 행은 이번 파일 밖이라 그대로");
        assertEquals("NEW", stat("MESAPUSER", "COIL_THK"), "설명이 바뀌면 미처리로");
        assertEquals("EXCLUDED", stat("MESAPUSER", "COIL_WTH"));
        assertEquals("원본에 없음", jdbc.queryForObject("SELECT EXCL_RSN FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'COIL_WTH'", String.class));
        assertEquals("SPLIT", stat("APSUSER", "COIL_THK"));

        JsonNode third = uploadAll(row("MESAPUSER", "TB_M47_A", "COIL_THK", "코일 두께"), row("MESAPUSER", "TB_M47_A", "NEW_COL", "새"),
                row("MESAPUSER", "TB_M47_A", "COIL_WTH", "코일폭"));
        assertEquals(1, third.path("chgCnt").asInt(), "원본에 없음 행이 다시 오면 바뀜으로 센다");
        assertEquals("NEW", stat("MESAPUSER", "COIL_WTH"));
        assertNull(jdbc.queryForObject("SELECT EXCL_RSN FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'COIL_WTH'", String.class));
    }

    @Test
    void H4_머리_줄에_키_칸이_없으면_XV001_문구로_막는다() throws Exception {
        ObjectNode params = uploadParams(null, true, row("MESAPUSER", "TB_A", "C", "x"));
        params.putArray("headers").add("OWNER").add("TABLE_NAME").add("COMMENTS");

        JsonNode body = post("upload", STD_ADMIN, params);

        assertFalse(body.path("meta").path("success").asBoolean(true), body.toString());
        assertTrue(body.path("meta").path("message").asText().contains("엑셀 첫 줄에 OWNER, TABLE_NAME, COLUMN_NAME 이 있어야 합니다."),
                body.toString());
        assertEquals(0, count("TB_MDM_LGC_LOAD"), "실패한 동작은 회차도 남기지 않는다");
    }

    @Test
    void H5_타입_파일로_타입을_채우고_못_찾은_행을_센다() throws Exception {
        uploadAll(row("MESAPUSER", "TB_M47_A", "COIL_THK", "코일두께"), row("MESAPUSER", "TB_M47_A", "REG_DT", "등록일"));
        ObjectNode params = json.createObjectNode().put("fileName", "types.csv").put("last", true).put("typeSrc", "WIKI");
        ArrayNode rows = params.putArray("rows");
        rows.addObject().put("OWNER", "MESAPUSER").put("TABLE_NAME", "TB_M47_A").put("COLUMN_NAME", "COIL_THK")
                .put("DATA_TYPE", "NUMBER(10,3)").put("NULLABLE", "N").put("PK_SEQ", "1");
        rows.addObject().put("OWNER", "MESAPUSER").put("TABLE_NAME", "TB_M47_A").put("COLUMN_NAME", "REG_DT")
                .put("DATA_TYPE", "VARCHAR2").put("DATA_LENGTH", 8).put("NULLABLE", "Y");
        rows.addObject().put("OWNER", "MESAPUSER").put("TABLE_NAME", "TB_NONE").put("COLUMN_NAME", "X").put("DATA_TYPE", "DATE");

        JsonNode r = result(post("uploadType", STD_ADMIN, params));

        assertEquals("TYPE", r.path("loadKind").asText());
        assertEquals(2, r.path("chgCnt").asInt(), r.toString());
        assertEquals(1, r.path("missCnt").asInt());
        assertEquals(2, r.path("chunk").path("filled").asInt());
        Map<String, Object> thk = jdbc.queryForMap("SELECT DATA_TYPE, DATA_LEN, DATA_SCALE, NULL_YN, PK_SEQ, TYPE_SRC FROM TB_MDM_LGC_COL "
                + "WHERE COLUMN_NAME = 'COIL_THK'");
        assertEquals("NUMBER", thk.get("DATA_TYPE"));
        assertEquals(10, ((Number) thk.get("DATA_LEN")).intValue());
        assertEquals(3, ((Number) thk.get("DATA_SCALE")).intValue());
        assertEquals("N", thk.get("NULL_YN"));
        assertEquals(1, ((Number) thk.get("PK_SEQ")).intValue());
        assertEquals("WIKI", thk.get("TYPE_SRC"));
    }

    // ── 다듬기·분해 ──────────────────────────────────────────────────

    @Test
    void H6_다듬기와_분해_배치는_done_까지_돌고_사전과_용어_대상은_건드리지_않는다() throws Exception {
        uploadAll(row("MESAPUSER", "TB_M47_A", "COIL_THK", " 코일두께 "), row("MESAPUSER", "TB_M47_B", "COIL_THK", "코일두께"),
                row("MESAPUSER", "TB_M47_A", "COIL_DEV", "코일 편차"), row("MESAPUSER", "TB_M47_A", "COIL_WTH", null));

        // 다듬기 전 분해는 대상이 없다
        JsonNode early = batch("split", 500, false);
        assertEquals(0, early.path("processed").asInt());
        assertEquals(4, early.path("notCleaned").asInt(), early.toString());

        JsonNode c1 = batch("clean", 1, false);
        assertEquals(1, c1.path("processed").asInt(), c1.toString());
        assertEquals(1, c1.path("remaining").asInt());
        assertFalse(c1.path("done").asBoolean(true));
        JsonNode c2 = batch("clean", 1, false);
        assertTrue(c2.path("done").asBoolean(false), c2.toString());
        assertEquals("코일두께", jdbc.queryForObject("SELECT CLEAN_CMT FROM TB_MDM_LGC_COL WHERE TABLE_NAME = 'TB_M47_A' "
                + "AND COLUMN_NAME = 'COIL_THK'", String.class));

        JsonNode s = batch("split", 500, false);
        assertEquals(3, s.path("processed").asInt(), "설명 2종 + 설명 없는 컬럼명 1개: " + s);
        assertEquals(3, s.path("splitRows").asInt(), s.toString());
        assertEquals(1, s.path("termWaitRows").asInt());
        assertEquals(0, s.path("newCands").asInt());
        assertTrue(s.path("done").asBoolean(false));

        Map<String, Object> thk = jdbc.queryForMap("SELECT PROC_STAT, PROP_PHYS, PROP_LOGICAL, PLACEHOLDER_YN, SPLIT_JSON FROM TB_MDM_LGC_COL "
                + "WHERE TABLE_NAME = 'TB_M47_B' AND COLUMN_NAME = 'COIL_THK'");
        assertEquals("SPLIT", thk.get("PROC_STAT"));
        assertEquals("COIL_THK", thk.get("PROP_PHYS"));
        assertEquals("코일 두께", thk.get("PROP_LOGICAL"));
        JsonNode splitJson = json.readTree((String) thk.get("SPLIT_JSON"));
        assertEquals("FORWARD", splitJson.path("mode").asText());
        assertEquals(2, splitJson.path("tokens").size());
        assertEquals("COIL", splitJson.path("tokens").get(0).path("abbr").asText());

        assertEquals("TERM_WAIT", stat("MESAPUSER", "COIL_DEV"));
        assertEquals("Y", jdbc.queryForObject("SELECT PLACEHOLDER_YN FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'COIL_DEV'", String.class));
        Map<String, Object> wth = jdbc.queryForMap("SELECT PROC_STAT, PROP_LOGICAL, SPLIT_JSON FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'COIL_WTH'");
        assertEquals("SPLIT", wth.get("PROC_STAT"));
        assertEquals("코일 폭", wth.get("PROP_LOGICAL"));
        assertEquals("REVERSE", json.readTree((String) wth.get("SPLIT_JSON")).path("mode").asText(), "설명 없음은 기존 물리명 역분해 가안");

        assertEquals(0, count("TB_MDM_COLUMN"), "P1 은 컬럼 사전에 쓰지 않는다");
        assertEquals(0, count("TB_MDM_TERM_CAND"), "P1 은 용어 대상을 만들지 않는다");

        // 다시 분해(restart) — 이미 끝난 행도 다시 계산한다
        JsonNode again = batch("split", 500, true);
        assertEquals(3, again.path("processed").asInt(), again.toString());
    }

    @Test
    void H7_사람이_고친_설명은_다시_다듬어도_유지되고_바로_다시_분해된다() throws Exception {
        uploadAll(row("MESAPUSER", "TB_M47_A", "COIL_DEV", "코일편차"), row("MESAPUSER", "TB_M47_B", "COIL_DEV", "코일편차"));
        runCleanAndSplit();
        long id = jdbc.queryForObject("SELECT LGC_COL_ID FROM TB_MDM_LGC_COL WHERE TABLE_NAME = 'TB_M47_A'", Long.class);

        ObjectNode p = json.createObjectNode().put("cleanCmt", "코일 두께");
        p.putArray("ids").add(id);
        JsonNode edit = result(post("editClean", STD_ADMIN, p));
        assertEquals(1, edit.path("updated").asInt(), edit.toString());
        assertEquals("COIL_THK", edit.path("rows").get(0).path("propPhys").asText());
        assertEquals("SPLIT", edit.path("rows").get(0).path("procStat").asText());

        batch("clean", 500, true);
        assertEquals("코일 두께", jdbc.queryForObject("SELECT CLEAN_CMT FROM TB_MDM_LGC_COL WHERE LGC_COL_ID = ?", String.class, id));
        assertEquals("Y", jdbc.queryForObject("SELECT CLEAN_EDITED_YN FROM TB_MDM_LGC_COL WHERE LGC_COL_ID = ?", String.class, id));

        JsonNode view = result(post("view", STEWARD, json.createObjectNode().put("columnName", "coil_dev")));
        assertEquals(2, view.path("tableCnt").asInt(), view.toString());
        assertEquals(2, view.path("descs").size());
        assertTrue(view.path("mixed").asBoolean(false));
        assertEquals("TERM_WAIT", view.path("groupStat").asText());
        assertFalse(view.path("nextAction").asText().isEmpty());

        // 되돌리기 — 자동 다듬기 값으로
        ObjectNode r = json.createObjectNode().put("revert", true);
        r.putArray("ids").add(id);
        result(post("editClean", STD_ADMIN, r));
        assertEquals("N", jdbc.queryForObject("SELECT CLEAN_EDITED_YN FROM TB_MDM_LGC_COL WHERE LGC_COL_ID = ?", String.class, id));
        assertEquals("코일편차", jdbc.queryForObject("SELECT CLEAN_CMT FROM TB_MDM_LGC_COL WHERE LGC_COL_ID = ?", String.class, id));
        assertEquals("TERM_WAIT", jdbc.queryForObject("SELECT PROC_STAT FROM TB_MDM_LGC_COL WHERE LGC_COL_ID = ?", String.class, id));
    }

    // ── 조회 ─────────────────────────────────────────────────────────

    @Test
    void H8_담당자도_묶음_조회_관련_테이블을_보고_상태별_수와_상태_섞임이_나온다() throws Exception {
        uploadAll(row("MESAPUSER", "TB_M47_A", "COIL_THK", "코일두께"), row("MESAPUSER", "TB_M47_B", "COIL_THK", "코일두께"),
                row("APSUSER", "TB_APS_C", "COIL_THK", "코일 편차"), row("MESAPUSER", "TB_M30_D", "COIL_WTH", "코일폭"));
        runCleanAndSplit();

        JsonNode all = result(post("search", STEWARD, json.createObjectNode()));
        assertEquals(2, all.path("totalCount").asInt(), all.toString());
        JsonNode first = all.path("rows").get(0);
        assertEquals("COIL_THK", first.path("columnName").asText(), "테이블 수 많은 순");
        assertEquals(3, first.path("tableCnt").asInt());
        assertEquals(2, first.path("descCnt").asInt());
        assertEquals("TERM_WAIT", first.path("groupStat").asText(), "가장 덜 된 상태");
        assertTrue(first.path("mixed").asBoolean(false));
        assertEquals("코일두께", first.path("cleanCmt").asText());
        assertEquals("COIL_THK", first.path("propPhys").asText());
        assertEquals(2, first.path("physCnt").asInt());
        assertEquals("NEW", first.path("dictStat").asText());
        assertEquals(1, all.path("stateCounts").path("MIXED").asInt());
        assertEquals(1, all.path("stateCounts").path("TERM_WAIT").asInt());
        assertEquals(1, all.path("stateCounts").path("SPLIT").asInt());
        assertEquals(3, all.path("rowStateCounts").path("SPLIT").asInt());
        assertEquals(4, all.path("rowStateCounts").path("ALL").asInt());
        assertEquals("COLUMN", all.path("lastLoads").path("COLUMN").path("loadKind").asText());
        assertTrue(all.path("tblGroups").size() >= 3, all.path("tblGroups").toString());

        JsonNode mixed = result(post("search", STEWARD, json.createObjectNode().put("procStat", "MIXED")));
        assertEquals(1, mixed.path("totalCount").asInt());
        JsonNode mes = result(post("search", STEWARD, json.createObjectNode().put("srcSys", "MES")));
        assertEquals(2, mes.path("rows").get(0).path("tableCnt").asInt(), "원천 시스템은 행 조건 — APS 행은 묶음 값에서 빠진다");
        assertEquals("SPLIT", mes.path("rows").get(0).path("groupStat").asText());
        JsonNode byTable = result(post("search", STEWARD, json.createObjectNode().put("tableName", "m30")));
        assertEquals(1, byTable.path("totalCount").asInt());
        assertEquals("COIL_WTH", byTable.path("rows").get(0).path("columnName").asText());
        JsonNode byKeyword = result(post("search", STEWARD, json.createObjectNode().put("keyword", "편차")));
        assertEquals(1, byKeyword.path("totalCount").asInt());
        assertEquals(3, byKeyword.path("rows").get(0).path("tableCnt").asInt(), "검색어는 그 행이 있는 묶음 — 묶음 값은 전체 행");
        JsonNode unknown = result(post("search", STEWARD, json.createObjectNode().put("splitFilter", "UNKNOWN")));
        assertEquals(1, unknown.path("totalCount").asInt());
        JsonNode paged = result(post("search", STEWARD, json.createObjectNode().put("page", 2).put("pageSize", 1)));
        assertEquals(1, paged.path("rows").size());
        assertEquals("COIL_WTH", paged.path("rows").get(0).path("columnName").asText());

        JsonNode tables = result(post("tables", STEWARD, json.createObjectNode().put("columnName", "COIL_THK").put("filter", "DESC_DIFF")));
        assertEquals(3, tables.path("counts").path("ALL").asInt(), tables.toString());
        assertEquals(1, tables.path("rows").size());
        assertEquals("TB_APS_C", tables.path("rows").get(0).path("tableName").asText());
    }

    @Test
    void H9_보류_제외_되돌리기() throws Exception {
        uploadAll(row("MESAPUSER", "TB_M47_A", "COIL_THK", "코일두께"), row("MESAPUSER", "TB_M47_B", "COIL_THK", "코일두께"),
                row("MESAPUSER", "TB_M47_A", "COIL_DEV", "코일편차"));
        runCleanAndSplit();

        ObjectNode hold = json.createObjectNode().put("reason", "담당 확인");
        hold.putArray("columnNames").add("coil_thk");
        assertEquals(2, result(post("hold", STD_ADMIN, hold)).path("changed").asInt());
        assertEquals("HOLD", stat("MESAPUSER", "COIL_THK"));
        assertEquals("담당 확인", jdbc.queryForObject("SELECT MAX(MEMO) FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'COIL_THK'", String.class));

        ObjectNode excl = json.createObjectNode();
        excl.putArray("columnNames").add("COIL_DEV");
        assertEquals(1, result(post("exclude", STD_ADMIN, excl)).path("changed").asInt());
        assertEquals("담당자 제외", jdbc.queryForObject("SELECT EXCL_RSN FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'COIL_DEV'", String.class));

        ObjectNode rel = json.createObjectNode();
        rel.putArray("columnNames").add("COIL_THK").add("COIL_DEV");
        assertEquals(3, result(post("release", STD_ADMIN, rel)).path("changed").asInt());
        assertEquals("SPLIT", stat("MESAPUSER", "COIL_THK"), "분해 결과 상태로 돌아간다");
        assertEquals("TERM_WAIT", stat("MESAPUSER", "COIL_DEV"));
        assertNull(jdbc.queryForObject("SELECT EXCL_RSN FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'COIL_DEV'", String.class));

        JsonNode none = post("hold", STD_ADMIN, json.createObjectNode());
        assertFalse(none.path("meta").path("success").asBoolean(true), "대상이 없으면 막는다");
    }

    // ── helpers ─────────────────────────────────────────────────────────

    private JsonNode uploadAll(ObjectNode... rows) throws Exception {
        return result(post("upload", STD_ADMIN, uploadParams(null, true, rows)));
    }

    private void runCleanAndSplit() throws Exception {
        for (int i = 0; i < 10 && !batch("clean", 500, false).path("done").asBoolean(false); i++) {
            // done 까지
        }
        for (int i = 0; i < 10 && !batch("split", 500, false).path("done").asBoolean(false); i++) {
            // done 까지
        }
    }

    private JsonNode batch(String action, int chunk, boolean restart) throws Exception {
        return result(post(action, STD_ADMIN, json.createObjectNode().put("chunkSize", chunk).put("restart", restart)));
    }

    private ObjectNode uploadParams(Long loadId, boolean last, ObjectNode... rows) {
        ObjectNode p = json.createObjectNode().put("fileName", "조회결과.xlsx").put("last", last);
        if (loadId != null) {
            p.put("loadId", loadId);
        }
        ArrayNode arr = p.putArray("rows");
        for (ObjectNode r : rows) {
            arr.add(r);
        }
        return p;
    }

    private ObjectNode row(String owner, String table, String column, String comments) {
        ObjectNode r = json.createObjectNode().put("OWNER", owner).put("TABLE_NAME", table).put("COLUMN_NAME", column);
        if (comments != null) {
            r.put("COMMENTS", comments);
        }
        return r;
    }

    private String stat(String owner, String column) {
        return jdbc.queryForObject("SELECT MIN(PROC_STAT) FROM TB_MDM_LGC_COL WHERE OWNER = ? AND COLUMN_NAME = ?", String.class,
                owner, column);
    }

    private JsonNode result(JsonNode body) {
        assertTrue(body.path("meta").path("success").asBoolean(false), body.toString());
        return body.path("data").path("result");
    }

    private JsonNode post(String action, String role, ObjectNode params) throws IOException, InterruptedException {
        ObjectNode body = json.createObjectNode();
        body.putObject("meta").put("menuId", "lgcColMng");
        body.set("params", params);
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create("http://127.0.0.1:" + port + "/oasis/lgcColMng/" + action))
                .header("Content-Type", "application/json")
                .header("X-Client-Key", effectiveClientKey())
                .header("X-Authenticated-User", role.equals(STD_ADMIN) ? "stdadmin" : "steward")
                .header("X-Authenticated-Role", role)
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
                .build();
        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
        assertEquals(200, response.statusCode(), response.body());
        return json.readTree(response.body());
    }

    private int count(String table) {
        return jdbc.queryForObject("SELECT COUNT(*) FROM " + table, Integer.class);
    }

    private void insertTerm(String name, String abbr) {
        jdbc.update("INSERT INTO TB_MDM_TERM (TERM_NAME, SENSE_NO, DEFINITION, ENG_ABBR, VER) VALUES (?, 1, ?, ?, 0)",
                name, name + " 정의", abbr);
    }

    private static String effectiveClientKey() {
        String env = System.getenv("BACKEND_CLIENT_KEY");
        return (env != null && !env.isBlank()) ? env : TEST_CLIENT_KEY;
    }
}
