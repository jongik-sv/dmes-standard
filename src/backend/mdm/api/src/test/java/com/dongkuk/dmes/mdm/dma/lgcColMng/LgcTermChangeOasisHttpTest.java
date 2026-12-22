package com.dongkuk.dmes.mdm.dma.lgcColMng;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

/** 용어 관리({@code termMng}) 저장·삭제 뒤 기존 컬럼이 저절로 다시 분해되는지 — BPMN 까지 태우는 HTTP 시험(복제 PDB). */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT,
        properties = "cactus.security.client-key=" + LgcColMngOasisHttpTest.TEST_CLIENT_KEY)
@ActiveProfiles("local")
class LgcTermChangeOasisHttpTest extends AbstractMdmSharedDbTest {

    private static final String STD_ADMIN = "MDM_STD_ADMIN";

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
        insertTerm("출고", "SHIP");
        insertTerm("수량", "QTY");
    }

    @Test
    void 용어_관리에서_별칭을_넣고_빼고_약어를_바꾸고_지우면_그_말이_든_기존_컬럼만_다시_분해한다() throws Exception {
        insertTerm("수", "CNT");
        load(row("A", "TB_A", "COIL_CNT", "코일갯수"), row("A", "TB_A", "COIL_THK", "코일두께"));
        assertEquals("TERM_WAIT", stat("COIL_CNT"));
        long su = jdbc.queryForObject("SELECT TERM_ID FROM TB_MDM_TERM WHERE TERM_NAME = '수'", Long.class);
        String thk = split("COIL_THK");

        ObjectNode term = json.createObjectNode().put("termId", su).put("termName", "수").put("senseNo", 1).put("definition", "수 정의")
                .put("engAbbr", "CNT").put("aliases", "갯수");
        result(post("termMng", "save", STD_ADMIN, term));
        assertEquals("SPLIT", stat("COIL_CNT"));
        assertTrue(split("COIL_CNT").contains("\"phys\":\"COIL_CNT\""), split("COIL_CNT"));
        assertEquals(thk, split("COIL_THK"));

        // 약어를 바꾸면 그 용어의 말이 든 행도 새 약어로
        result(post("termMng", "save", STD_ADMIN, term.put("engAbbr", "NUM").put("impactConfirmed", true)));
        assertTrue(split("COIL_CNT").contains("\"phys\":\"COIL_NUM\""), split("COIL_CNT"));

        // 별칭을 빼면 다시 미등록
        result(post("termMng", "save", STD_ADMIN, term.put("aliases", "")));
        assertEquals("TERM_WAIT", stat("COIL_CNT"));

        // 용어를 지우면 그 용어가 든 행도 미등록
        long thkId = jdbc.queryForObject("SELECT TERM_ID FROM TB_MDM_TERM WHERE TERM_NAME = '두께'", Long.class);
        assertEquals("SPLIT", stat("COIL_THK"));
        result(post("termMng", "delete", STD_ADMIN, json.createObjectNode().put("termId", thkId)));
        assertEquals("TERM_WAIT", stat("COIL_THK"));
    }

    private String stat(String column) {
        return jdbc.queryForObject("SELECT PROC_STAT FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = ?", String.class, column);
    }

    private String split(String column) {
        return jdbc.queryForObject("SELECT SPLIT_JSON FROM TB_MDM_LGC_COL WHERE COLUMN_NAME = ?", String.class, column);
    }

    private void load(ObjectNode... rows) throws Exception {
        ObjectNode p = json.createObjectNode().put("fileName", "조회결과.xlsx").put("last", true);
        ArrayNode arr = p.putArray("rows");
        for (ObjectNode r : rows) {
            arr.add(r);
        }
        result(post("lgcColMng", "upload", STD_ADMIN, p));
        for (String action : new String[] {"clean", "split"}) {
            for (int i = 0; i < 10; i++) {
                JsonNode b = result(post("lgcColMng", action, STD_ADMIN, json.createObjectNode().put("chunkSize", 500)));
                if (b.path("done").asBoolean(false)) {
                    break;
                }
            }
        }
    }

    private ObjectNode row(String owner, String table, String column, String comments) {
        return json.createObjectNode().put("OWNER", owner).put("TABLE_NAME", table).put("COLUMN_NAME", column).put("COMMENTS", comments);
    }

    private JsonNode result(JsonNode body) {
        assertTrue(body.path("meta").path("success").asBoolean(false), body.toString());
        return body.path("data").path("result");
    }

    private void insertTerm(String name, String abbr) {
        jdbc.update("INSERT INTO TB_MDM_TERM (TERM_NAME, SENSE_NO, DEFINITION, ENG_ABBR, VER) VALUES (?, 1, ?, ?, 0)",
                name, name + " 정의", abbr);
    }

    private static String effectiveClientKey() {
        String env = System.getenv("BACKEND_CLIENT_KEY");
        return (env != null && !env.isBlank()) ? env : LgcColMngOasisHttpTest.TEST_CLIENT_KEY;
    }

    private JsonNode post(String service, String action, String role, ObjectNode params) throws IOException, InterruptedException {
        ObjectNode body = json.createObjectNode();
        body.putObject("meta").put("menuId", service);
        body.set("params", params);
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create("http://127.0.0.1:" + port + "/oasis/" + service + "/" + action))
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
}
