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
    void H6_다듬기와_분해_배치는_done_까지_돌고_사전은_건드리지_않으며_모르는_낱말만_용어_대상으로_모은다() throws Exception {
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
        assertEquals(1, s.path("newCands").asInt(), "모르는 낱말 「편차」가 용어 대상이 된다(P2)");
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
        assertEquals("편차", jdbc.queryForObject("SELECT WORD FROM TB_MDM_TERM_CAND", String.class), "모르는 낱말만 용어 대상(P2)");
        assertEquals(1, count("TB_MDM_TERM_CAND_SRC"));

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
        assertEquals("COIL_THK", first.path("columnName").asText(), "컬럼명 순");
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
        // 띄어 쓴 검색어(논리명 가안 모양)도 붙여 쓴 설명을 찾는다
        JsonNode spaced = result(post("search", STEWARD, json.createObjectNode().put("keyword", "코일 두께")));
        assertTrue(spaced.path("rows").findValuesAsText("columnName").contains("COIL_THK"), spaced.toString());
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

    @Test
    void H17_용어_대조는_체크한_컬럼명의_행만_다시_분해하고_보류_행은_건너뛰며_체크가_없으면_전체_수를_센다() throws Exception {
        uploadAll(row("MESAPUSER", "TB_M47_A", "COIL_DEV", "코일편차"), row("MESAPUSER", "TB_M47_B", "COIL_DEV", "코일편차"),
                row("MESAPUSER", "TB_M47_A", "COIL_GAP", "코일간격"), row("MESAPUSER", "TB_M47_A", "COIL_THK", "코일두께"));
        runCleanAndSplit();
        assertEquals("TERM_WAIT", stat("MESAPUSER", "COIL_DEV"));
        assertEquals(2, count("TB_MDM_TERM_CAND"), "편차·간격");
        insertTerm("편차", "DEV");
        insertTerm("간격", "GAP");
        ObjectNode hold = json.createObjectNode().put("reason", "담당 확인");
        hold.putArray("columnNames").add("COIL_THK");
        result(post("hold", STD_ADMIN, hold));

        // 체크가 없으면 확인 창 수 — 미처리·용어 대기·분해 끝 행(보류 뺌)
        JsonNode all = result(post("split", STD_ADMIN, json.createObjectNode().put("dryRun", true)));
        assertEquals(3, all.path("targetRows").asInt(), all.toString());

        ObjectNode p = json.createObjectNode();
        p.putArray("columnNames").add("coil_dev").add("COIL_THK");
        JsonNode dry = result(post("split", STD_ADMIN, p.deepCopy().put("dryRun", true)));
        assertEquals(2, dry.path("targetRows").asInt(), dry.toString());
        assertEquals("TERM_WAIT", stat("MESAPUSER", "COIL_DEV"), "미리 세기는 쓰지 않는다");

        // 담당자는 못 한다(편집 동작)
        assertFalse(post("split", STEWARD, p.deepCopy()).path("meta").path("success").asBoolean(true));

        JsonNode r = result(post("split", STD_ADMIN, p));
        assertTrue(r.path("checked").asBoolean(false), r.toString());
        assertEquals(3, r.path("checkedRows").asInt());
        assertEquals(2, r.path("processed").asInt());
        assertEquals(2, r.path("splitRows").asInt());
        assertEquals(0, r.path("termWaitRows").asInt());
        assertEquals(1, r.path("skippedRows").asInt());
        assertEquals(1, r.path("skipped").path("HOLD").asInt(), r.toString());
        assertTrue(r.path("done").asBoolean(false));
        assertEquals(1, r.path("orphansRemoved").asInt(), "편차 — 걸린 행이 풀려 빈 대상 정리");

        assertEquals("SPLIT", stat("MESAPUSER", "COIL_DEV"));
        assertEquals("HOLD", stat("MESAPUSER", "COIL_THK"));
        assertEquals("TERM_WAIT", stat("MESAPUSER", "COIL_GAP"), "체크하지 않은 행은 그대로");
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND WHERE WORD = '편차'", Integer.class));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM_CAND_SRC S JOIN TB_MDM_TERM_CAND C ON C.CAND_ID = S.CAND_ID "
                + "WHERE C.WORD = '간격'", Integer.class));
    }

    // ── 사람 맵핑(mapSave·mapCancel·dictSearch) ───────────────────────

    @Test
    void H10_사전_찾기와_사전에_있는_컬럼_강제_연결은_행_단위다() throws Exception {
        uploadAll(row("MESAPUSER", "TB_M47_A", "COIL_THK", "코일두께"), row("MESAPUSER", "TB_M47_B", "COIL_THK", "코일두께"),
                row("MESAPUSER", "TB_M47_A", "COIL_DEV", "코일편차"));
        runCleanAndSplit();
        long mother = insertColumn("모코일 두께", "MOTHER_COIL_THK");
        long coil = insertColumn("코일 두께", "COIL_THK");

        JsonNode found = result(post("dictSearch", STEWARD, json.createObjectNode().put("keyword", "coil_thk")));
        assertEquals(2, found.path("rows").size(), found.toString());
        assertEquals("COIL_THK", found.path("rows").get(0).path("physName").asText(), "물리명이 같은 컬럼이 맨 앞");

        long a = lgcId("TB_M47_A", "COIL_THK");
        long b = lgcId("TB_M47_B", "COIL_THK");
        ObjectNode p = json.createObjectNode();
        p.putArray("lgcColIds").add(b);
        p.putObject("target").put("colId", mother);
        JsonNode saved = result(post("mapSave", STD_ADMIN, p));
        assertEquals(mother, saved.path("colId").asLong());
        assertFalse(saved.path("created").asBoolean(true));
        assertEquals(1, saved.path("mapped").asInt());
        assertEquals("NAMED", statOf(b));
        assertEquals("SPLIT", statOf(a), "고른 행만 바뀐다");

        // 용어 대기 행도 사람이 고르면 잇는다(강제)
        long dev = lgcId("TB_M47_A", "COIL_DEV");
        ObjectNode pd = json.createObjectNode();
        pd.putArray("lgcColIds").add(dev);
        pd.putObject("target").put("colId", coil);
        result(post("mapSave", STD_ADMIN, pd));
        assertEquals("NAMED", statOf(dev));

        ObjectNode pa = json.createObjectNode();
        pa.putArray("lgcColIds").add(a);
        pa.putObject("target").put("colId", coil);
        result(post("mapSave", STD_ADMIN, pa));
        Map<String, Object> rule = jdbc.queryForMap("SELECT COL_ID, RULE_STAT, RULE_TP, C_USR_ID FROM TB_MDM_COL_MAP_RULE WHERE LGC_COL_ID = ?", a);
        assertEquals(coil, ((Number) rule.get("COL_ID")).longValue());
        assertEquals("DRAFT", rule.get("RULE_STAT"));
        assertNull(rule.get("RULE_TP"));
        assertEquals("stdadmin", rule.get("C_USR_ID"), "누가 맵핑했는지 감사 칸에 남는다");

        // 같은 COLUMN_NAME 이 서로 다른 사전 컬럼 — 「여러 개」
        JsonNode view = result(post("view", STEWARD, json.createObjectNode().put("columnName", "COIL_THK")));
        assertTrue(view.path("mapMulti").asBoolean(false), view.toString());
        assertEquals(2, view.path("maps").size());
        assertEquals("COIL_THK", view.path("suggest").path("phys").asText());
        assertEquals(coil, view.path("suggest").path("dictColId").asLong());
        JsonNode search = result(post("search", STEWARD, json.createObjectNode().put("keyword", "COIL_THK")));
        JsonNode grp = search.path("rows").get(0);
        assertEquals(2, grp.path("mapColCnt").asInt(), grp.toString());
        assertTrue(grp.path("mapMulti").asBoolean(false));
        JsonNode tables = result(post("tables", STEWARD, json.createObjectNode().put("columnName", "COIL_THK")));
        assertEquals("MOTHER_COIL_THK", tables.path("rows").get(1).path("colPhys").asText(), tables.toString());
        assertEquals("DRAFT", tables.path("rows").get(1).path("mapStat").asText());

        // 다시 맵핑하면 바뀐다(초안) — 같은 행에 규칙은 하나
        ObjectNode remap = json.createObjectNode();
        remap.putArray("lgcColIds").add(b);
        remap.putObject("target").put("colId", coil);
        result(post("mapSave", STD_ADMIN, remap));
        assertEquals(1, count("TB_MDM_COL_MAP_RULE WHERE LGC_COL_ID = " + b));
        assertEquals(coil, jdbc.queryForObject("SELECT COL_ID FROM TB_MDM_COL_MAP_RULE WHERE LGC_COL_ID = ?", Long.class, b));
        assertEquals(2, jdbc.queryForObject("SELECT RULE_VER FROM TB_MDM_COL_MAP_RULE WHERE LGC_COL_ID = ?", Integer.class, b));
    }

    @Test
    void H11_새_이름은_사전_컬럼을_만들지_않고_사람_지정_이름으로_등록_대상에_담고_탭3_등록이_만든다() throws Exception {
        uploadAll(row("MESAPUSER", "TB_M47_A", "COIL_THK", "코일두께"), row("MESAPUSER", "TB_M47_B", "COIL_THK", "코일두께"),
                row("MESAPUSER", "TB_M47_A", "COIL_DEV", "코일편차"));
        runCleanAndSplit();
        int dictBefore = count("TB_MDM_COLUMN");

        // 새 이름 — 사전 컬럼·맵핑 없이 사람 지정 이름과 등록 대상만 남는다(이름 확정 아님)
        ObjectNode p = json.createObjectNode().put("columnName", "coil_thk");
        p.putObject("target").put("logical", "코일  두께").put("phys", "coil_thk");
        JsonNode staged = result(post("mapSave", STD_ADMIN, p));
        assertTrue(staged.path("colId").isNull(), staged.toString());
        assertFalse(staged.path("created").asBoolean(true));
        assertEquals(0, staged.path("mapped").asInt());
        assertEquals(2, staged.path("staged").asInt());
        assertEquals("코일 두께", staged.path("regLogical").asText());
        assertEquals("COIL_THK", staged.path("regPhys").asText());
        assertEquals(0, staged.path("warnings").size(), staged.toString());
        assertEquals(dictBefore, count("TB_MDM_COLUMN"), "사전 컬럼을 만들지 않는다");
        assertEquals(0, count("TB_MDM_COL_MAP_RULE"));
        assertEquals("SPLIT", stat("MESAPUSER", "COIL_THK"), "이름 확정 아님");
        assertEquals(2, count("TB_MDM_LGC_COL WHERE COLUMN_NAME = 'COIL_THK' AND REG_TGT_YN = 'Y' AND REG_LOGICAL = '코일 두께'"
                + " AND REG_PHYS = 'COIL_THK' AND REG_TGT_BY = 'stdadmin'"));
        JsonNode view = result(post("view", STEWARD, json.createObjectNode().put("columnName", "COIL_THK")));
        assertEquals("코일 두께", view.path("regName").path("logical").asText(), view.toString());
        assertEquals(2, view.path("regName").path("rowCnt").asInt());

        // 모르는 낱말이 있어도 담는다(만들 때 탭 ③ 에서 XV-201)
        ObjectNode dev = json.createObjectNode().put("columnName", "COIL_DEV");
        dev.putObject("target").put("logical", "코일 편차값").put("phys", "COIL_DEV_VAL");
        assertEquals(1, result(post("mapSave", STD_ADMIN, dev)).path("staged").asInt());

        // 탭 ③ 목록 — 사람 지정 이름을 싣는다
        JsonNode list = result(post("targetSearch", STEWARD, json.createObjectNode()));
        assertEquals(2, list.path("totalCount").asInt(), list.toString());
        JsonNode thk = list.path("rows").get(1);
        assertEquals("코일 두께", thk.path("regLogical").asText(), thk.toString());
        assertEquals("COIL_THK", thk.path("regPhys").asText());
        assertEquals(2, thk.path("regCnt").asInt());
        assertTrue(thk.path("dictColId").isNull(), thk.toString());
        JsonNode devRow = list.path("rows").get(0);
        assertEquals("COIL_DEV_VAL", devRow.path("regPhys").asText(), devRow.toString());
        assertEquals("COIL_***", devRow.path("propPhys").asText(), "가안은 그대로(편차는 미등록)");

        // 탭 ③ [모두 등록] — 사전 컬럼을 만들고 맵핑, 사람 지정 이름은 비운다. 모르는 낱말 항목은 XV-201 로 실패
        ObjectNode batch = json.createObjectNode();
        ArrayNode items = batch.putArray("items");
        ObjectNode i1 = items.addObject();
        i1.set("lgcColIds", thk.path("lgcColIds"));
        i1.putObject("target").put("logical", thk.path("regLogical").asText()).put("phys", thk.path("regPhys").asText());
        ObjectNode i2 = items.addObject();
        i2.set("lgcColIds", devRow.path("lgcColIds"));
        i2.putObject("target").put("logical", devRow.path("regLogical").asText()).put("phys", devRow.path("regPhys").asText());
        JsonNode r = result(post("mapSaveBatch", STD_ADMIN, batch));
        assertEquals(1, r.path("okCount").asInt(), r.toString());
        assertTrue(r.path("results").get(0).path("created").asBoolean(false), r.toString());
        assertTrue(r.path("results").get(1).path("message").asText().contains("편차"), r.toString());
        long colId = r.path("results").get(0).path("colId").asLong();
        assertEquals("COIL_THK", jdbc.queryForObject("SELECT PHYS_NAME FROM TB_MDM_COLUMN WHERE COLUMN_ID = ?", String.class, colId));
        assertNull(jdbc.queryForObject("SELECT DOMAIN_ID FROM TB_MDM_COLUMN WHERE COLUMN_ID = ?", Long.class, colId));
        assertEquals(2, count("TB_MDM_COL_MAP_RULE WHERE COL_ID = " + colId));
        assertEquals("NAMED", stat("MESAPUSER", "COIL_THK"));
        assertEquals(0, count("TB_MDM_LGC_COL WHERE COLUMN_NAME = 'COIL_THK' AND REG_PHYS IS NOT NULL"), "바로 맵핑하면 이름을 비운다");
        assertEquals(1, count("TB_MDM_LGC_COL WHERE COLUMN_NAME = 'COIL_DEV' AND REG_PHYS = 'COIL_DEV_VAL'"), "실패 항목은 그대로");

        // 같은 물리명·다른 논리명 — 담고 MDM019 경고. force 면 그 컬럼에 바로 잇는다
        ObjectNode other = json.createObjectNode().put("columnName", "COIL_DEV");
        other.putObject("target").put("logical", "코일 두께값").put("phys", "COIL_THK");
        JsonNode warned = result(post("mapSave", STD_ADMIN, other));
        assertEquals(1, warned.path("staged").asInt(), warned.toString());
        assertEquals("MDM019", warned.path("warnings").get(0).path("code").asText(), warned.toString());
        assertEquals(colId, warned.path("warnings").get(0).path("dictColId").asLong());
        assertEquals("TERM_WAIT", stat("MESAPUSER", "COIL_DEV"));
        other.put("force", true);
        JsonNode forced = result(post("mapSave", STD_ADMIN, other));
        assertEquals(colId, forced.path("colId").asLong(), forced.toString());
        assertEquals(1, forced.path("mapped").asInt());
        assertEquals("NAMED", stat("MESAPUSER", "COIL_DEV"));
        assertEquals(0, count("TB_MDM_LGC_COL WHERE COLUMN_NAME = 'COIL_DEV' AND REG_PHYS IS NOT NULL"));

        // 이름이 사전 컬럼과 같으면(물리명·논리명) 바로 잇는다
        ObjectNode same = json.createObjectNode().put("columnName", "COIL_DEV");
        same.putObject("target").put("logical", "코일 두께").put("phys", "COIL_THK");
        assertEquals(colId, result(post("mapSave", STD_ADMIN, same)).path("colId").asLong());

        // 담으면 그 행의 초안 맵핑은 지우고 이름 확정을 되돌린다
        ObjectNode restage = json.createObjectNode().put("columnName", "COIL_DEV");
        restage.putObject("target").put("logical", "코일 편차값").put("phys", "COIL_DEV_VAL");
        result(post("mapSave", STD_ADMIN, restage));
        assertEquals(0, count("TB_MDM_COL_MAP_RULE WHERE LGC_COL_ID = " + lgcId("TB_M47_A", "COIL_DEV")));
        assertEquals("TERM_WAIT", stat("MESAPUSER", "COIL_DEV"));

        // 대상에서 빼면 사람 지정 이름도 비운다
        ObjectNode rm = json.createObjectNode();
        rm.putArray("columnNames").add("COIL_DEV");
        assertEquals(1, result(post("targetRemove", STD_ADMIN, rm)).path("removed").asInt());
        assertEquals(0, count("TB_MDM_LGC_COL WHERE COLUMN_NAME = 'COIL_DEV' AND (REG_LOGICAL IS NOT NULL OR REG_PHYS IS NOT NULL)"));

        // 물리명 길이·*** 는 담을 때 막는다
        ObjectNode longPhys = json.createObjectNode().put("columnName", "COIL_DEV");
        longPhys.putObject("target").put("logical", "코일 편차").put("phys", "C".repeat(51));
        assertFalse(post("mapSave", STD_ADMIN, longPhys).path("meta").path("success").asBoolean(true));
        ObjectNode mark = json.createObjectNode().put("columnName", "COIL_DEV");
        mark.putObject("target").put("logical", "코일 ***").put("phys", "COIL_***");
        assertFalse(post("mapSave", STD_ADMIN, mark).path("meta").path("success").asBoolean(true));

        // 담당자는 맵핑 못 한다
        JsonNode steward = post("mapSave", STEWARD, p);
        assertFalse(steward.path("meta").path("success").asBoolean(true));
    }

    @Test
    void H12_해제는_초안을_지우고_상태를_되돌리며_사전_컬럼은_남기고_확정이면_막는다() throws Exception {
        uploadAll(row("MESAPUSER", "TB_M47_A", "COIL_THK", "코일두께"), row("MESAPUSER", "TB_M47_B", "COIL_THK", "코일두께"),
                row("MESAPUSER", "TB_M47_A", "COIL_DEV", "코일편차"));
        runCleanAndSplit();
        long colId = insertColumn("코일 두께", "COIL_THK");
        ObjectNode p = json.createObjectNode().put("columnName", "COIL_THK");
        p.putObject("target").put("colId", colId);
        result(post("mapSave", STD_ADMIN, p));
        ObjectNode pd = json.createObjectNode().put("columnName", "COIL_DEV");
        pd.putObject("target").put("colId", colId);
        result(post("mapSave", STD_ADMIN, pd));

        // 보류·되돌리기 — 맵핑은 남고 되돌리면 이름 확정
        ObjectNode hold = json.createObjectNode();
        hold.putArray("columnNames").add("COIL_DEV");
        result(post("hold", STD_ADMIN, hold));
        assertEquals(1, count("TB_MDM_COL_MAP_RULE WHERE LGC_COL_ID = " + lgcId("TB_M47_A", "COIL_DEV")));
        result(post("release", STD_ADMIN, hold));
        assertEquals("NAMED", stat("MESAPUSER", "COIL_DEV"));

        // 다시 분해(사람 수정)해도 이름 확정·맵핑 그대로
        long a = lgcId("TB_M47_A", "COIL_THK");
        ObjectNode edit = json.createObjectNode().put("cleanCmt", "코일 폭");
        edit.putArray("ids").add(a);
        JsonNode edited = result(post("editClean", STD_ADMIN, edit));
        assertEquals("NAMED", edited.path("rows").get(0).path("procStat").asText(), edited.toString());
        assertEquals("COIL_WTH", jdbc.queryForObject("SELECT PROP_PHYS FROM TB_MDM_LGC_COL WHERE LGC_COL_ID = ?", String.class, a));
        assertEquals(1, count("TB_MDM_COL_MAP_RULE WHERE LGC_COL_ID = " + a));

        JsonNode canceled = result(post("mapCancel", STD_ADMIN, json.createObjectNode().put("columnName", "COIL_THK")));
        assertEquals(2, canceled.path("canceled").asInt(), canceled.toString());
        assertEquals("SPLIT", stat("MESAPUSER", "COIL_THK"));
        assertEquals(1, count("TB_MDM_COLUMN WHERE COLUMN_ID = " + colId), "사전 컬럼은 지우지 않는다");
        ObjectNode devIds = json.createObjectNode();
        devIds.putArray("lgcColIds").add(lgcId("TB_M47_A", "COIL_DEV"));
        result(post("mapCancel", STD_ADMIN, devIds));
        assertEquals("TERM_WAIT", stat("MESAPUSER", "COIL_DEV"), "분해 결과 상태로");

        // 확정된 맵핑은 바꾸지도 풀지도 못한다
        result(post("mapSave", STD_ADMIN, p));
        jdbc.update("UPDATE TB_MDM_COL_MAP_RULE SET RULE_STAT = 'CONFIRMED' WHERE LGC_COL_ID = ?", a);
        JsonNode noCancel = post("mapCancel", STD_ADMIN, json.createObjectNode().put("columnName", "COIL_THK"));
        assertFalse(noCancel.path("meta").path("success").asBoolean(true), noCancel.toString());
        assertTrue(noCancel.path("meta").path("message").asText().contains("확정된 맵핑"), noCancel.toString());
        JsonNode noSave = post("mapSave", STD_ADMIN, p);
        assertFalse(noSave.path("meta").path("success").asBoolean(true));
        assertEquals(2, count("TB_MDM_COL_MAP_RULE WHERE COL_ID = " + colId));
    }

    // ── 등록 대상·여러 건 맵핑·의미 유사도 ───────────────────────────

    @Test
    void H13_등록_대상을_넣고_목록에서_보며_여러_건을_항목마다_저장한다() throws Exception {
        uploadAll(row("MESAPUSER", "TB_M47_A", "COIL_THK", "코일두께"), row("MESAPUSER", "TB_M47_B", "COIL_THK", "코일두께"),
                row("MESAPUSER", "TB_M47_A", "COIL_DEV", "코일 편차"), row("MESAPUSER", "TB_M47_A", "COIL_WTH", "코일폭"));
        runCleanAndSplit();
        ObjectNode exclude = json.createObjectNode();
        exclude.putArray("columnNames").add("COIL_WTH");
        result(post("exclude", STD_ADMIN, exclude));

        ObjectNode add = json.createObjectNode();
        add.putArray("columnNames").add("COIL_THK").add("COIL_DEV").add("COIL_WTH");
        assertEquals(3, result(post("targetAdd", STD_ADMIN, add)).path("added").asInt(), "제외 행은 건너뛴다");
        assertEquals("stdadmin", jdbc.queryForObject("SELECT MAX(REG_TGT_BY) FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'COIL_THK'", String.class));
        JsonNode searchY = result(post("search", STEWARD, json.createObjectNode().put("regTarget", "Y")));
        assertEquals(2, searchY.path("totalCount").asInt(), searchY.toString());
        assertEquals("Y", searchY.path("rows").get(0).path("regTarget").asText());

        JsonNode list = result(post("targetSearch", STEWARD, json.createObjectNode()));
        assertEquals(2, list.path("totalCount").asInt(), list.toString());
        assertEquals(2, list.path("counts").path("UNMAPPED").asInt());
        JsonNode thk = list.path("rows").get(1);
        assertEquals("COIL_THK", thk.path("columnName").asText(), "행 수가 많아도 컬럼명 순");
        assertEquals(2, thk.path("lgcColIds").size());
        JsonNode dev = list.path("rows").get(0);
        assertEquals("편차", dev.path("unknownWords").get(0).asText(), dev.toString());
        assertEquals("코일:TERM 편차:UNKNOWN", marks(dev.path("tokens")), dev.toString());

        // 기존 컬럼 목록도 대표 설명의 분해로 사전에 없는 낱말을 싣는다
        for (JsonNode g : searchY.path("rows")) {
            if ("COIL_DEV".equals(g.path("columnName").asText())) {
                assertEquals("편차", g.path("unknownWords").get(0).asText(), g.toString());
                assertEquals("코일:TERM 편차:UNKNOWN", marks(g.path("tokens")));
            } else {
                assertEquals(0, g.path("unknownWords").size(), g.toString());
                assertEquals("코일:TERM 두께:TERM", marks(g.path("tokens")));
            }
        }

        long colId = insertColumn("코일 두께", "COIL_THK");
        ObjectNode batch = json.createObjectNode();
        ArrayNode items = batch.putArray("items");
        ObjectNode i1 = items.addObject();
        i1.set("lgcColIds", thk.path("lgcColIds"));
        i1.putObject("target").put("colId", colId);
        ObjectNode i2 = items.addObject();
        i2.set("lgcColIds", dev.path("lgcColIds"));
        i2.putObject("target").put("logical", "코일 편차").put("phys", "COIL_DEV");
        JsonNode r = result(post("mapSaveBatch", STD_ADMIN, batch));
        assertEquals(1, r.path("okCount").asInt(), r.toString());
        assertEquals(1, r.path("failCount").asInt());
        assertTrue(r.path("results").get(0).path("ok").asBoolean(false));
        assertTrue(r.path("results").get(1).path("message").asText().contains("편차"), r.toString());
        assertTrue(r.path("results").get(0).path("code").isNull(), r.toString());
        assertEquals("MDM017", r.path("results").get(1).path("code").asText(), r.toString());
        assertEquals("NAMED", stat("MESAPUSER", "COIL_THK"), "앞 항목은 저장된 채 남는다");
        assertEquals("TERM_WAIT", stat("MESAPUSER", "COIL_DEV"));

        JsonNode draft = result(post("targetSearch", STEWARD, json.createObjectNode().put("mapStat", "DRAFT")));
        assertEquals(1, draft.path("totalCount").asInt(), draft.toString());
        assertEquals("코일 두께", draft.path("rows").get(0).path("mapColName").asText());

        JsonNode removed = result(post("targetRemove", STD_ADMIN, add));
        assertEquals(3, removed.path("removed").asInt());
        assertEquals(0, result(post("targetSearch", STEWARD, json.createObjectNode())).path("totalCount").asInt());
        assertEquals(2, count("TB_MDM_COL_MAP_RULE"), "대상에서 빼도 맵핑은 남는다");
    }

    @Test
    void H16_등록_대상_행은_같은_물리명_사전_컬럼_이름을_싣고_여러_건_실패는_오류_코드를_싣는다() throws Exception {
        uploadAll(row("MESAPUSER", "TB_M47_A", "COIL_THK", "코일두께"));
        runCleanAndSplit();
        long colId = insertColumn("코일 두께", "COIL_THK");
        ObjectNode add = json.createObjectNode();
        add.putArray("columnNames").add("COIL_THK");
        result(post("targetAdd", STD_ADMIN, add));

        JsonNode row = result(post("targetSearch", STEWARD, json.createObjectNode())).path("rows").get(0);
        assertEquals(colId, row.path("dictColId").asLong(), row.toString());
        assertEquals("코일 두께", row.path("dictColName").asText(), row.toString());
        assertEquals("코일:TERM 두께:TERM", marks(row.path("tokens")), row.toString());

        ObjectNode batch = json.createObjectNode();
        ObjectNode item = batch.putArray("items").addObject();
        item.set("lgcColIds", row.path("lgcColIds"));
        item.putObject("target").put("logical", "코일 두께값").put("phys", "COIL_THK");
        JsonNode r = result(post("mapSaveBatch", STD_ADMIN, batch));
        assertEquals(1, r.path("failCount").asInt(), r.toString());
        assertEquals("MDM019", r.path("results").get(0).path("code").asText(), r.toString());
    }

    @Test
    void H14_분해_낱말_유사도는_인코더가_꺼져도_토큰을_돌려준다() throws Exception {
        uploadAll(row("MESAPUSER", "TB_M47_A", "COIL_DEV", "코일 편차"));
        runCleanAndSplit();
        JsonNode r = result(post("tokenSim", STEWARD, json.createObjectNode().put("columnName", "COIL_DEV")));
        assertEquals(2, r.path("tokens").size(), r.toString());
        assertEquals("코일", r.path("tokens").get(0).path("surface").asText());
        assertTrue(r.has("encoderEnabled"));
        if (!r.path("encoderEnabled").asBoolean(true)) {
            assertTrue(r.path("tokens").get(0).path("candidates").isEmpty());
            assertTrue(r.path("tokens").get(0).path("matchScore").isNull());
        }
    }

    @Test
    void H15_여러_건_맵핑은_항목마다_새_사전_컬럼을_만들어_잇는다() throws Exception {
        uploadAll(row("MESAPUSER", "TB_M47_A", "COIL_WTH", "코일폭"), row("MESAPUSER", "TB_M47_B", "COIL_WTH", "코일폭"),
                row("MESAPUSER", "TB_M47_A", "COIL_THK", "코일두께"));
        runCleanAndSplit();
        ObjectNode batch = json.createObjectNode();
        ArrayNode items = batch.putArray("items");
        ObjectNode i1 = items.addObject();
        i1.putArray("lgcColIds").add(lgcId("TB_M47_A", "COIL_WTH")).add(lgcId("TB_M47_B", "COIL_WTH"));
        i1.putObject("target").put("logical", "코일 폭").put("phys", "COIL_WTH");
        ObjectNode i2 = items.addObject();
        i2.putArray("lgcColIds").add(lgcId("TB_M47_A", "COIL_THK"));
        i2.putObject("target").put("logical", "코일 두께").put("phys", "COIL_THK");

        JsonNode r = result(post("mapSaveBatch", STD_ADMIN, batch));

        assertEquals(2, r.path("okCount").asInt(), r.toString());
        for (int i = 0; i < 2; i++) {
            JsonNode one = r.path("results").get(i);
            assertTrue(one.path("created").asBoolean(false), one.toString());
            long colId = one.path("colId").asLong();
            assertEquals(i == 0 ? "COIL_WTH" : "COIL_THK",
                    jdbc.queryForObject("SELECT PHYS_NAME FROM TB_MDM_COLUMN WHERE COLUMN_ID = ?", String.class, colId));
            assertEquals(i == 0 ? 2 : 1, count("TB_MDM_COL_MAP_RULE WHERE COL_ID = " + colId));
        }
        assertEquals("NAMED", stat("MESAPUSER", "COIL_WTH"));
        assertEquals("NAMED", stat("MESAPUSER", "COIL_THK"));
    }

    // ── helpers ─────────────────────────────────────────────────────────

    private long insertColumn(String name, String phys) {
        jdbc.update("INSERT INTO TB_MDM_COLUMN (COLUMN_NAME, PHYS_NAME) VALUES (?, ?)", name, phys);
        return jdbc.queryForObject("SELECT COLUMN_ID FROM TB_MDM_COLUMN WHERE PHYS_NAME = ?", Long.class, phys);
    }

    private long lgcId(String table, String column) {
        return jdbc.queryForObject("SELECT LGC_COL_ID FROM TB_MDM_LGC_COL WHERE TABLE_NAME = ? AND COLUMN_NAME = ?", Long.class,
                table, column);
    }

    private static String marks(JsonNode tokens) {
        StringBuilder sb = new StringBuilder();
        for (JsonNode t : tokens) {
            sb.append(sb.isEmpty() ? "" : " ").append(t.path("surface").asText()).append(':').append(t.path("status").asText());
        }
        return sb.toString();
    }

    private String statOf(long id) {
        return jdbc.queryForObject("SELECT PROC_STAT FROM TB_MDM_LGC_COL WHERE LGC_COL_ID = ?", String.class, id);
    }

    // ── 원천 시스템 이름(2026-12-22) ──────────────────────────────────────

    @Test
    void 올릴_때_적은_원천_시스템으로_저장하고_다른_시스템의_스키마면_거절한다() throws Exception {
        uploadAll(row("MESAPUSER", "TB_A", "COIL_THK", "코일두께"), row("SAPR3", "MARA", "MATNR", "자재번호"));
        assertEquals("ETC", srcSys("MATNR"));

        // 이름 없이(ETC) 올렸던 스키마를 이름을 적어 다시 올리면 이번 파일에 없는 행까지 그 이름으로 바꾼다
        ObjectNode erp = uploadParams(null, true, row("SAPR3", "MARA", "MTART", "자재유형")).put("srcSys", " erp ");
        result(post("upload", STD_ADMIN, erp));
        assertEquals("ERP", srcSys("MATNR"));
        assertEquals("ERP", srcSys("MTART"));

        // 다음에 이름을 비워도 그 스키마의 값을 따른다
        uploadAll(row("SAPR3", "MARA", "MEINS", "단위"));
        assertEquals("ERP", srcSys("MEINS"));

        // 이미 다른 시스템으로 올라온 스키마·모양이 틀린 이름은 거절하고 아무것도 바꾸지 않는다
        for (String bad : new String[] {"ERP", "E R P"}) {
            JsonNode body = post("upload", STD_ADMIN, uploadParams(null, true, row("MESAPUSER", "TB_A", "NEW_COL", "새")).put("srcSys", bad));
            assertFalse(body.path("meta").path("success").asBoolean(true), body.toString());
        }
        assertEquals("MES", srcSys("COIL_THK"));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = 'NEW_COL'", Integer.class));

        JsonNode found = result(post("search", STD_ADMIN, json.createObjectNode().put("srcSys", "ERP")));
        assertEquals(3, found.path("totalCount").asInt());
        assertEquals("MES", found.path("srcSystems").path(0).path("srcSys").asText());
        assertEquals("ERP", found.path("srcSystems").path(1).path("srcSys").asText());
    }

    private String srcSys(String column) {
        return jdbc.queryForObject("SELECT SRC_SYS FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = ?", String.class, column);
    }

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
