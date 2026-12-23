package com.dongkuk.dmes.mdm.dma.lgcColMng;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.mdm.common.embedding.DeterministicHashTermEmbeddingEncoder;
import com.dongkuk.dmes.mdm.common.embedding.ScoreGuide;
import com.dongkuk.dmes.mdm.common.embedding.TermEmbeddingEncoder;
import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.test.context.ActiveProfiles;

/**
 * 유사도 점수 기준이 BPMN 을 지나 화면 응답까지 실리는지 — 빠지면 화면은 오류 없이 KURE-v1 기준으로 보므로(v3 에서 맞는 후보가 흐려진다)
 * 화면이 쓰는 세 응답을 KURE-v3 기준으로 확인한다(docs/mdm/term-embedding.md §8.3).
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT,
        properties = "cactus.security.client-key=" + LgcColMngOasisHttpTest.TEST_CLIENT_KEY)
@ActiveProfiles("local")
class ScoreGuideOasisHttpTest extends AbstractMdmSharedDbTest {

    @TestConfiguration
    static class V3GuideEncoder {
        @Bean
        @Primary
        TermEmbeddingEncoder v3GuideEncoder() {
            return new DeterministicHashTermEmbeddingEncoder() {
                @Override
                public ScoreGuide scoreGuide() {
                    return ScoreGuide.KURE_V3;
                }
            };
        }
    }

    @LocalServerPort
    int port;

    private final HttpClient client = HttpClient.newHttpClient();
    private final ObjectMapper json = new ObjectMapper();

    @Test
    void 세_응답에_지금_모델의_점수_기준이_실린다() throws Exception {
        ObjectNode upload = json.createObjectNode().put("fileName", "조회결과.xlsx").put("last", true);
        upload.putArray("rows").addObject()
                .put("OWNER", "A").put("TABLE_NAME", "TB_A").put("COLUMN_NAME", "COIL_DEV").put("COMMENTS", "코일 편차");
        post("lgcColMng", "upload", upload);
        assertGuide(post("lgcColMng", "tokenSim", json.createObjectNode().put("columnName", "COIL_DEV")).path("scoreGuide"));

        long candId = post("lgcColMng", "candAdd", json.createObjectNode().set("words", json.createArrayNode().add("점수기준확인")))
                .path("candIds").get(0).asLong();
        assertGuide(post("lgcColMng", "candView", json.createObjectNode().put("candId", candId)).path("kureGuide"));

        assertGuide(post("termMng", "compare", json.createObjectNode().put("termName", "점수기준확인")).path("scoreGuide"));
    }

    private static void assertGuide(JsonNode g) {
        assertEquals(0.65, g.path("wordSame").asDouble(), 1e-9, g.toString());
        assertEquals(0.45, g.path("wordNear").asDouble(), 1e-9, g.toString());
        assertEquals(0.55, g.path("termNear").asDouble(), 1e-9, g.toString());
        assertEquals(0.65, g.path("termSame").asDouble(), 1e-9, g.toString());
    }

    private JsonNode post(String menuId, String action, ObjectNode params) throws Exception {
        ObjectNode body = json.createObjectNode();
        body.putObject("meta").put("menuId", menuId);
        body.set("params", params);
        String env = System.getenv("BACKEND_CLIENT_KEY");
        HttpResponse<String> response = client.send(HttpRequest.newBuilder()
                .uri(URI.create("http://127.0.0.1:" + port + "/oasis/" + menuId + "/" + action))
                .header("Content-Type", "application/json")
                .header("X-Client-Key", env != null && !env.isBlank() ? env : LgcColMngOasisHttpTest.TEST_CLIENT_KEY)
                .header("X-Authenticated-User", "stdadmin")
                .header("X-Authenticated-Role", "MDM_STD_ADMIN")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
                .build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(200, response.statusCode(), response.body());
        JsonNode res = json.readTree(response.body());
        assertTrue(res.path("meta").path("success").asBoolean(false), res.toString());
        return res.path("data").path("result");
    }
}
