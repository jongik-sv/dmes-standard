package com.dongkuk.dmes.mdm.dmc.codeRegPop;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import com.dongkuk.dmes.mdm.dmc.MasterCodeSeeds;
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

/**
 * D-168 — BPMN {@code services/dmc/codeRegPop.bpmn}·{@code services/dma/domainRegPop.bpmn} 까지 태우는 HTTP 시험. 화면이 보내는 모양
 * 그대로(머리는 params, 코드값은 그리드 {@code items}) 바인딩되는지 본다. 사용자는 실제 필터 경로의 헤더로 준다.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT,
        properties = "cactus.security.client-key=" + CodeRegPopOasisHttpTest.TEST_CLIENT_KEY)
@ActiveProfiles("local")
class CodeRegPopOasisHttpTest extends AbstractMdmSharedDbTest {

    static final String TEST_CLIENT_KEY = "mdm-coderegpop-test-client-key";
    private static final String ID = "HTTP_DFCT_GRD";

    @LocalServerPort
    int port;
    @Autowired
    DataSource dataSource;

    private final HttpClient client = HttpClient.newHttpClient();
    private final ObjectMapper json = new ObjectMapper();
    private JdbcTemplate jdbc;

    @BeforeEach
    void clear() {
        jdbc = new JdbcTemplate(dataSource);
        new MasterCodeSeeds(jdbc).clear();
    }

    private ObjectNode body(String menuId, ObjectNode params) {
        ObjectNode body = json.createObjectNode();
        body.putObject("meta").put("menuId", menuId);
        body.set("params", params);
        return body;
    }

    private ObjectNode regBody(String... codes) {
        ObjectNode params = json.createObjectNode().put("maruCodeId", ID).put("maruCodeName", "HTTP 결함 등급");
        ObjectNode body = body("codeRegPop", params);
        ArrayNode rows = body.putObject("grids").putObject("items").putArray("rows");
        for (String c : codes) {
            rows.addObject().put("code", c).put("name", "이름 " + c).put("alterName", "");
        }
        return body;
    }

    private JsonNode post(String service, String action, ObjectNode body, String role) throws IOException, InterruptedException {
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create("http://127.0.0.1:" + port + "/oasis/" + service + "/" + action))
                .header("Content-Type", "application/json")
                .header("X-Client-Key", clientKey())
                .header("X-Authenticated-User", "kim")
                .header("X-Authenticated-Role", role)
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
                .build();
        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
        assertEquals(200, response.statusCode(), response.body());
        return json.readTree(response.body());
    }

    private static String clientKey() {
        String env = System.getenv("BACKEND_CLIENT_KEY");
        return (env != null && !env.isBlank()) ? env : TEST_CLIENT_KEY;
    }

    @Test
    void 담당자의_confirm_은_items_그리드를_받아_바로_확정한다() throws Exception {
        JsonNode res = post("codeRegPop", "confirm", regBody("A", "BB"), "MDM_STEWARD");

        assertTrue(res.path("meta").path("success").asBoolean(false), res.toString());
        JsonNode result = res.path("data").path("result");
        assertEquals("CONFIRMED", result.path("outcome").asText(), result.toString());
        assertEquals(2, result.path("code").path("codeLen").asInt());
        assertEquals("RELEASED", jdbc.queryForObject("SELECT STATUS FROM TB_MDM_CODE_VER WHERE MARU_CODE_ID = ?", String.class, ID));
    }

    @Test
    void reg_는_DRAFT_로_남기고_search_는_그_코드를_확정_대기로_찾는다() throws Exception {
        JsonNode reg = post("codeRegPop", "reg", regBody("A"), "MDM_STD_ADMIN");
        assertEquals("DRAFT", reg.path("data").path("result").path("outcome").asText(), reg.toString());

        JsonNode search = post("codeRegPop", "search", body("codeRegPop", json.createObjectNode().put("maruCodeId", "X_DFCT_GRD")),
                "MDM_STD_ADMIN");
        JsonNode similar = search.path("data").path("result").path("similar");
        boolean found = false;
        for (JsonNode row : similar) {
            if (ID.equals(row.path("maruCodeId").asText())) {
                found = row.path("pending").asBoolean(false);
            }
        }
        assertTrue(found, similar.toString());
    }

    @Test
    void 새_도메인_search_는_빈_조건에도_응답한다() throws Exception {
        JsonNode res = post("domainRegPop", "search", body("domainRegPop", json.createObjectNode().put("stdName", "NO_SUCH_STD")),
                "MDM_STD_ADMIN");

        assertTrue(res.path("meta").path("success").asBoolean(false), res.toString());
        assertTrue(res.path("data").path("result").path("similar").isArray(), res.toString());
    }
}
