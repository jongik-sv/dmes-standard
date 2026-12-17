package com.dongkuk.dmes.mdm.dma.termMng;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import com.dongkuk.dmes.mdm.dma.support.TermRecommendationCache;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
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
 * 2026-12-17 결정 8·4 — [동의어로 등록](termMng.save 에 {@code synonymOf})과 동의어 겹침 경고가 BPMN·HTTP 를 거쳐서도
 * 그대로 오가는지 본다. 서비스 시험({@code TermMngServiceTest})은 서비스를 바로 부르므로, {@code termMng.bpmn} 의 saveTask 가
 * 요청 본문을 {@code TermSaveRequest} 로 바꿀 때 {@code synonymOf} 가 살아남는지, 응답에 {@code synonymWarnings} 가 실리는지는
 * 여기서만 확인된다.
 *
 * <p>클라이언트 키 속성은 {@code DmaOasisHttpTest} 와 같은 값으로 둬 Spring 시험 컨텍스트를 함께 쓴다.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT,
        properties = "cactus.security.client-key=" + TermMngSynonymOasisHttpTest.TEST_CLIENT_KEY)
@ActiveProfiles("local")
class TermMngSynonymOasisHttpTest extends AbstractMdmSharedDbTest {

    static final String TEST_CLIENT_KEY = "mdm-dma-test-client-key";
    private static final String STD_ADMIN = "MDM_STD_ADMIN";

    @LocalServerPort
    int port;

    @Autowired
    DataSource dataSource;

    @Autowired
    TermRecommendationCache recommendationCache;

    private final HttpClient client = HttpClient.newHttpClient();
    private final ObjectMapper json = new ObjectMapper();
    private JdbcTemplate jdbc;

    @BeforeEach
    void seed() {
        jdbc = new JdbcTemplate(dataSource);
        jdbc.update("DELETE FROM TB_MDM_COLUMN_SYSTEM");
        jdbc.update("DELETE FROM TB_MDM_COLUMN");
        jdbc.update("DELETE FROM TB_MDM_TERM");
        insertTerm("근로자", null);
        insertTerm("형태", "SHP");
        // JDBC 로 넣은 행은 앱 기동 때 적재한 추천 캐시에 없다 — 겹침 검사가 캐시를 보므로 다시 싣는다.
        recommendationCache.reloadAll();
    }

    @Test
    void synonymOf_를_주면_새_용어없이_대상의_동의어에_더하고_겹침_경고를_응답에_싣는다() throws Exception {
        long worker = termId("근로자");

        JsonNode added = save(json.createObjectNode().put("synonymOf", worker).put("termName", "작업자"));
        assertTrue(added.path("meta").path("success").asBoolean(false), added.toString());
        assertEquals(worker, added.path("data").path("result").path("termId").asLong(), added.toString());
        assertEquals(2, count(), "새 용어가 생겼다");
        assertEquals("[\"작업자\"]", synonymsJson(worker));

        // 다른 용어의 표기와 같은 말을 더하면 저장은 하고 경고 문장을 돌려준다(결정 4).
        JsonNode clash = save(json.createObjectNode().put("synonymOf", worker).put("termName", "형태"));
        assertTrue(clash.path("meta").path("success").asBoolean(false), clash.toString());
        JsonNode result = clash.path("data").path("result");
        assertTrue(result.path("warnings").toString().contains("SYNONYM_CLASH"), result.toString());
        assertEquals("동의어 「형태」은(는) 용어 「형태」(SHP)에도 등록되어 있습니다. 같은 뜻이면 한쪽을 삭제하세요.",
                result.path("synonymWarnings").path(0).asText(), result.toString());
        assertEquals(2, count());
        assertEquals("[\"작업자\",\"형태\"]", synonymsJson(worker));
    }

    @Test
    void 이미_있는_동의어면_쓰지_않고_SYNONYM_EXISTS_를_돌려준다() throws Exception {
        long worker = termId("근로자");
        save(json.createObjectNode().put("synonymOf", worker).put("termName", "작업자"));

        JsonNode again = save(json.createObjectNode().put("synonymOf", worker).put("termName", "작업자"));
        assertTrue(again.path("meta").path("success").asBoolean(false), again.toString());
        assertTrue(again.path("data").path("result").path("warnings").toString().contains("SYNONYM_EXISTS"), again.toString());
        assertEquals("[\"작업자\"]", synonymsJson(worker));
    }

    @Test
    void 대상_표기와_같은_말은_거절한다() throws Exception {
        long worker = termId("근로자");
        JsonNode rejected = save(json.createObjectNode().put("synonymOf", worker).put("termName", "근로자"));
        assertFalse(rejected.path("meta").path("success").asBoolean(true), rejected.toString());
        assertTrue(rejected.path("meta").path("message").asText().contains("동의어로 더하지 않습니다"), rejected.toString());
    }

    // ── helpers ─────────────────────────────────────────────────────────────

    private JsonNode save(ObjectNode params) throws Exception {
        ObjectNode body = json.createObjectNode();
        body.putObject("meta").put("menuId", "termMng");
        body.set("params", params);
        String env = System.getenv("BACKEND_CLIENT_KEY");
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/oasis/termMng/save"))
                .header("Content-Type", "application/json")
                .header("X-Client-Key", env != null && !env.isBlank() ? env : TEST_CLIENT_KEY)
                .header("X-Authenticated-User", "stdadmin")
                .header("X-Authenticated-Role", STD_ADMIN)
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body)))
                .build();
        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
        assertEquals(200, response.statusCode(), response.body());
        return json.readTree(response.body());
    }

    private int count() {
        return jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_TERM", Integer.class);
    }

    private long termId(String name) {
        return jdbc.queryForObject("SELECT TERM_ID FROM TB_MDM_TERM WHERE TERM_NAME = ? AND SENSE_NO = 1", Long.class, name);
    }

    /** 저장된 SYNONYMS 를 다시 직렬화한 값 — 저장 방식(이스케이프 여부)과 관계없이 원소만 비교한다. */
    private String synonymsJson(long termId) throws Exception {
        String raw = jdbc.queryForObject("SELECT SYNONYMS FROM TB_MDM_TERM WHERE TERM_ID = ?", String.class, termId);
        return raw == null ? null : json.writeValueAsString(json.readTree(raw));
    }

    private void insertTerm(String name, String abbr) {
        jdbc.update("INSERT INTO TB_MDM_TERM (TERM_NAME, SENSE_NO, DEFINITION, ENG_ABBR, VER) VALUES (?, 1, ?, ?, 0)",
                name, name + " 정의", abbr);
    }
}
