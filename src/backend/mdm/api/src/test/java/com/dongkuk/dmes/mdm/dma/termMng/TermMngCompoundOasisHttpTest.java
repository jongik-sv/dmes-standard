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
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

/**
 * 합성어(D-172) — BPMN·HTTP·Oracle 을 거쳐서도 그대로 되는지 본다. 서비스 단위 시험({@code TermMngCompoundTest})은 저장소를 흉내 내므로
 * 여기서만 확인되는 것:
 * <ul>
 *   <li>V20 의 {@code PART_TERM_IDS} 칸(JSON 배열)에 구성 용어가 저장된다. 요청의 쉼표 구분 {@code partIds} 가 saveTask DTO 를 거쳐 살아남는다.</li>
 *   <li>약어 변경 영향의 컬럼 조회({@code JSON_EXISTS}) — 옛 데이터처럼 띄어 쓴 {@code [12, 34]} 도 찾고, 12 가 112 에 걸리지 않는다.</li>
 *   <li>{@code saved=false}·{@code impact} 가 응답에 실리고, {@code impactConfirmed} 로 다시 보내면 합성어 약어와 그 용어를 쓰는 컬럼 이름이
 *       함께 바뀐다(D-174). 손으로 고친 물리명은 「자동 변경 불가」로 남고, 바뀐 컬럼은 메타 변경 기록에 남는다.</li>
 *   <li>새 컬럼 이름이 다른 컬럼과 겹치면 저장을 막고 {@code meta.message} 로 알린다.</li>
 *   <li>합성어에 쓰이는 용어 삭제 거부, compare 의 {@code compound} 응답.</li>
 * </ul>
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT,
        properties = "cactus.security.client-key=" + TermMngCompoundOasisHttpTest.TEST_CLIENT_KEY)
@ActiveProfiles("local")
class TermMngCompoundOasisHttpTest extends AbstractMdmSharedDbTest {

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
        insertTerm("작업", "WK");
        insertTerm("사번", "UID");
        insertTerm("번호", "NO");
        recommendationCache.reloadAll();
    }

    @Test
    void 합성어를_저장하고_약어_변경_영향을_확인한_뒤_연쇄로_바꾼다() throws Exception {
        long work = termId("작업");
        long empNo = termId("사번");
        long no = termId("번호");

        JsonNode saved = call("save", params("작업자사번").put("engAbbr", "X").put("partIds", work + "," + empNo));
        assertTrue(saved.path("meta").path("success").asBoolean(false), saved.toString());
        long compound = saved.path("data").path("result").path("termId").asLong();
        assertEquals("WK_UID", jdbc.queryForObject("SELECT ENG_ABBR FROM TB_MDM_TERM WHERE TERM_ID = ?", String.class, compound));
        assertEquals(List.of(work, empNo), partIds(compound));

        // 옛 데이터처럼 띄어 쓴 TERM_IDS, 그리고 ID 가 숫자로 겹치는 다른 용어(번호)만 쓰는 컬럼
        insertColumn("작업자 사번", "WK_UID", "[" + compound + " ]");
        insertColumn("작업 번호", "WK_NO", "[" + work + ", " + no + "]");
        insertColumn("작업 사번", "WK_EMP", "[" + work + "," + empNo + "]"); // 손으로 고친 물리명
        insertColumn("번호", "NO", "[" + no + "]");

        JsonNode first = call("save", params("작업").put("termId", work).put("engAbbr", "WRK"));
        assertTrue(first.path("meta").path("success").asBoolean(false), first.toString());
        JsonNode result = first.path("data").path("result");
        assertFalse(result.path("saved").asBoolean(true), result.toString());
        JsonNode impact = result.path("impact");
        assertEquals("WK_UID", impact.path("compounds").path(0).path("oldAbbr").asText(), result.toString());
        assertEquals("WRK_UID", impact.path("compounds").path(0).path("newAbbr").asText(), result.toString());
        assertEquals(2, impact.path("columnTotal").asInt(), result.toString());
        assertEquals("작업 번호 WK_NO → 작업 번호 WRK_NO", columnLine(impact.path("columns").path(0)), result.toString());
        assertEquals("작업자 사번 WK_UID → 작업자 사번 WRK_UID", columnLine(impact.path("columns").path(1)), result.toString());
        assertEquals(1, impact.path("autoFailTotal").asInt(), result.toString());
        assertEquals("WK_EMP", impact.path("autoFail").path(0).path("physName").asText(), result.toString());
        assertEquals(0, impact.path("followUpTotal").asInt(), result.toString());
        assertEquals("WK", abbr(work), "확인 전에는 쓰지 않는다");
        assertEquals("WK_NO", phys("작업 번호"), "확인 전에는 쓰지 않는다");

        JsonNode second = call("save", params("작업").put("termId", work).put("engAbbr", "WRK").put("impactConfirmed", true));
        assertTrue(second.path("data").path("result").path("saved").asBoolean(false), second.toString());
        String warnings = second.path("data").path("result").path("warnings").toString();
        assertTrue(warnings.contains("COMPOUND_ABBR_CHANGED") && warnings.contains("COLUMNS_RENAMED"), second.toString());
        assertEquals("WRK", abbr(work));
        assertEquals("WRK_UID", abbr(compound));
        assertEquals("WRK_UID", phys("작업자 사번"), "합성어를 쓰는 컬럼도 함께 바뀐다");
        assertEquals("WRK_NO", phys("작업 번호"));
        assertEquals("WK_EMP", phys("작업 사번"), "자동 변경 불가는 그대로");
        assertEquals("NO", phys("번호"));
        assertTrue(jdbc.queryForObject("SELECT COUNT(*) FROM TB_MDM_META_REV WHERE TARGET_TYPE = 'COLUMN' AND TARGET_KEY = 'WRK_NO'",
                Integer.class) > 0, "메타 변경 기록");
    }

    @Test
    void 새_컬럼_이름이_다른_컬럼과_겹치면_저장을_막는다() throws Exception {
        long work = termId("작업");
        long no = termId("번호");
        insertTerm("직무", "JOB");
        insertColumn("작업 번호", "WK_NO", "[" + work + "," + no + "]");
        insertColumn("직무 번호", "JOB_NO", "[" + termId("직무") + "," + no + "]");

        JsonNode blocked = call("save", params("작업").put("termId", work).put("engAbbr", "JOB").put("impactConfirmed", true));
        assertFalse(blocked.path("meta").path("success").asBoolean(true), blocked.toString());
        assertTrue(blocked.path("meta").path("message").asText().contains("새 물리명 JOB_NO 이(가) 컬럼 「직무 번호」(JOB_NO)와 겹칩니다"),
                blocked.toString());
        assertEquals("WK", abbr(work));
        assertEquals("WK_NO", phys("작업 번호"));
    }

    @Test
    void 구성_용어_삭제_거부와_구성_후보_응답() throws Exception {
        long work = termId("작업");
        long empNo = termId("사번");
        call("save", params("작업자사번").put("partIds", work + "," + empNo));

        JsonNode deleted = call("delete", json.createObjectNode().put("termId", work));
        assertFalse(deleted.path("meta").path("success").asBoolean(true), deleted.toString());
        assertEquals("「작업」은(는) 합성어 「작업자사번」의 구성 용어라 삭제할 수 없습니다. 합성어에서 먼저 빼세요.",
                deleted.path("meta").path("message").asText(), deleted.toString());

        JsonNode compare = call("compare", json.createObjectNode().put("termName", "작업사번번호").put("engAbbr", "WK_UID_NO")
                .put("withCompound", true).put("partIds", work + "," + empNo));
        JsonNode compound = compare.path("data").path("result").path("compound");
        assertEquals("WK_UID", compound.path("derivedAbbr").asText(), compare.toString());
        assertEquals("작업자사번", compound.path("sameCompound").path("termName").asText(), compare.toString());
        // 이름에서는 작업 + 사번 + 번호, 옛 약어에서는 가장 긴 약어로 작업자사번 + 번호 — 둘 다 보이고 사람이 고른다(결정 16)
        JsonNode suggestions = compound.path("suggestions");
        assertEquals("NAME", suggestions.path(0).path("source").asText(), compare.toString());
        assertEquals(3, suggestions.path(0).path("parts").size(), compare.toString());
        assertEquals("WK_UID_NO", suggestions.path(0).path("abbr").asText(), compare.toString());
        assertEquals("ABBR", suggestions.path(1).path("source").asText(), compare.toString());
        assertEquals("작업자사번", suggestions.path(1).path("parts").path(0).path("termName").asText(), compare.toString());
        assertTrue(suggestions.path(1).path("sameAsAbbr").asBoolean(false), compare.toString());

        JsonNode single = call("save", params("사원번호").put("engAbbr", "EMP_NO"));
        assertFalse(single.path("meta").path("success").asBoolean(true), single.toString());
        assertTrue(single.path("meta").path("message").asText().contains("단일어 약어에는 _ 를 넣을 수 없습니다"), single.toString());
    }

    // ── helpers ─────────────────────────────────────────────────────────────

    private ObjectNode params(String name) {
        return json.createObjectNode().put("termName", name).put("senseNo", 1).put("definition", name + " 정의");
    }

    private JsonNode call(String action, ObjectNode params) throws Exception {
        ObjectNode body = json.createObjectNode();
        body.putObject("meta").put("menuId", "termMng");
        body.set("params", params);
        String env = System.getenv("BACKEND_CLIENT_KEY");
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/oasis/termMng/" + action))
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

    private long termId(String name) {
        return jdbc.queryForObject("SELECT TERM_ID FROM TB_MDM_TERM WHERE TERM_NAME = ? AND SENSE_NO = 1", Long.class, name);
    }

    private String abbr(long termId) {
        return jdbc.queryForObject("SELECT ENG_ABBR FROM TB_MDM_TERM WHERE TERM_ID = ?", String.class, termId);
    }

    private List<Long> partIds(long termId) throws Exception {
        String raw = jdbc.queryForObject("SELECT PART_TERM_IDS FROM TB_MDM_TERM WHERE TERM_ID = ?", String.class, termId);
        List<Long> out = new java.util.ArrayList<>();
        json.readTree(raw).forEach(n -> out.add(n.asLong()));
        return out;
    }

    private void insertTerm(String name, String abbr) {
        jdbc.update("INSERT INTO TB_MDM_TERM (TERM_NAME, SENSE_NO, DEFINITION, ENG_ABBR, VER) VALUES (?, 1, ?, ?, 0)",
                name, name + " 정의", abbr);
    }

    private String phys(String columnName) {
        return jdbc.queryForObject("SELECT PHYS_NAME FROM TB_MDM_COLUMN WHERE COLUMN_NAME = ?", String.class, columnName);
    }

    private static String columnLine(JsonNode c) {
        return c.path("columnName").asText() + " " + c.path("physName").asText() + " → " + c.path("newColumnName").asText() + " "
                + c.path("newPhysName").asText();
    }

    private void insertColumn(String name, String phys, String termIds) {
        jdbc.update("INSERT INTO TB_MDM_COLUMN (COLUMN_NAME, PHYS_NAME, TERM_IDS) VALUES (?, ?, ?)", name, phys, termIds);
    }
}
