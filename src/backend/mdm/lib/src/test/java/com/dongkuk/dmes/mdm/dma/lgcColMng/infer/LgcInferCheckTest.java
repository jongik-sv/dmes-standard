package com.dongkuk.dmes.mdm.dma.lgcColMng.infer;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** 답 읽기·항목 검사(설계 §9.3) — 모양, 대표 용어 있음, 약어 규칙. */
class LgcInferCheckTest {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final LgcInferCheck.Dict DICT = new LgcInferCheck.Dict(Set.of(10L, 11L),
            Map.of("SHT", List.of(20L), "CNT", List.of(21L), "CD", List.of(22L, 23L), "DMD", List.of(24L)));

    // ── 답 읽기 ──────────────────────────────────────────────────

    @Test
    void 코드_울타리와_생각_글을_떼고_배열을_읽는다() {
        String text = "<think>음…[생각]</think>\n여기 있습니다:\n```json\n[{\"word\":\"가\",\"action\":\"NOT_TERM\"}]\n```\n끝";
        Map<String, JsonNode> m = LgcInferReply.parse(text, List.of("가"));
        assertEquals("NOT_TERM", m.get("가").get("action").asText());
    }

    @Test
    void 항목은_순서가_아니라_word_로_맞춘다() {
        String text = "[{\"word\":\"나\",\"action\":\"NOT_TERM\"},{\"word\":\" 가 \",\"action\":\"NEW_TERM\"}]";
        Map<String, JsonNode> m = LgcInferReply.parse(text, List.of("가", "나", "다"));
        assertEquals("NEW_TERM", m.get("가").get("action").asText());
        assertEquals("NOT_TERM", m.get("나").get("action").asText());
        assertFalse(m.containsKey("다"));
    }

    @Test
    void 객체_하나나_items_로_감싼_답도_받는다() {
        assertEquals(1, LgcInferReply.parse("{\"word\":\"가\",\"partAbbrs\":[\"A\",\"B\"]}", List.of("가")).size());
        assertEquals(1, LgcInferReply.parse("{\"items\":[{\"word\":\"가\"}]}", List.of("가")).size());
        // 낱말 하나에 항목 하나면 word 가 달라도 받는다
        assertEquals(1, LgcInferReply.parse("[{\"word\":\"다른말\"}]", List.of("가")).size());
    }

    @Test
    void 읽을_수_없는_답은_BadReply() {
        assertThrows(LgcInferReply.BadReply.class, () -> LgcInferReply.parse("", List.of("가")));
        assertThrows(LgcInferReply.BadReply.class, () -> LgcInferReply.parse("모르겠습니다", List.of("가")));
        assertThrows(LgcInferReply.BadReply.class, () -> LgcInferReply.parse("[{\"word\": \"가\",", List.of("가")));
        assertThrows(LgcInferReply.BadReply.class, () -> LgcInferReply.parse("\"글자\"", List.of("가")));
    }

    // ── 항목 검사 ────────────────────────────────────────────────

    @Test
    void 맞는_새_용어는_그대로_두고_checks_가_비었다() throws Exception {
        Map<String, Object> out = check("{\"word\":\"가\",\"action\":\"new_term\",\"termName\":\"수요가\",\"engAbbr\":\"cust\","
                + "\"engName\":\"Customer\",\"definition\":\"정의\",\"repTermId\":null,\"partAbbrs\":[],\"confidence\":\"h\",\"reason\":\"근거\"}");
        assertEquals("NEW_TERM", out.get("action"));
        assertEquals("CUST", out.get("engAbbr"));
        assertEquals("H", out.get("confidence"));
        assertEquals("m1", out.get("model"));
        assertEquals("2026-12-21 10:00:00", out.get("at"));
        assertEquals(List.of(), out.get("checks"));
        // AI_JSON 은 IS JSON STRICT — Jackson 으로 쓴 값이 다시 읽혀야 한다
        assertTrue(JSON.readTree(JSON.writeValueAsString(out)).isObject());
    }

    @Test
    void 없는_대표_용어는_비우고_별칭은_대표_용어_필요_경고() {
        Map<String, Object> out = check("{\"action\":\"ALIAS\",\"repTermId\":\"999\"}");
        assertNull(out.get("repTermId"));
        assertEquals(List.of("REP_TERM_NOT_FOUND", "REP_TERM_REQUIRED"), codes(out));

        Map<String, Object> ok = check("{\"action\":\"SYNONYM\",\"repTermId\":\"10\"}");
        assertEquals(10L, ok.get("repTermId"));
        assertEquals(List.of(), codes(ok));

        assertEquals(List.of("BAD_TYPE", "REP_TERM_REQUIRED"), codes(check("{\"action\":\"ALIAS\",\"repTermId\":\"열\"}")));
    }

    @Test
    void 약어_규칙_어기면_비운다() {
        assertEquals(List.of("ABBR_RULE"), codes(check("{\"action\":\"NEW_TERM\",\"engAbbr\":\"수요\"}")));
        assertEquals(List.of("ABBR_UNDERSCORE"), codes(check("{\"action\":\"NEW_TERM\",\"engAbbr\":\"DMD_CD\"}")));
        assertEquals(List.of("ABBR_RULE"), codes(check("{\"action\":\"NEW_TERM\",\"engAbbr\":\"" + "A".repeat(51) + "\"}")));
        Map<String, Object> dup = check("{\"action\":\"NEW_TERM\",\"engAbbr\":\"DMD\"}");
        assertEquals("DMD", dup.get("engAbbr"), "겹침은 경고만");
        assertEquals(List.of("ABBR_DUP"), codes(dup));
    }

    @Test
    void 합성어_약어는_구성_약어를_이은_값이고_구성_용어_ID_를_채운다() {
        Map<String, Object> out = check("{\"action\":\"COMPOUND\",\"termName\":\"매수\",\"engAbbr\":\"SHTCNT\",\"partAbbrs\":[\"sht\",\"CNT\"]}");
        assertEquals("SHT_CNT", out.get("engAbbr"));
        assertEquals(List.of("SHT", "CNT"), out.get("partAbbrs"));
        assertEquals(List.of(20L, 21L), out.get("partTermIds"));
        assertEquals(List.of("ABBR_DERIVED"), codes(out));

        Map<String, Object> str = check("{\"action\":\"COMPOUND\",\"partAbbrs\":\"SHT_CNT\"}");
        assertEquals("SHT_CNT", str.get("engAbbr"));
        assertEquals(List.of(), codes(str));
    }

    @Test
    void 사전에_없는_구성_약어나_하나뿐인_구성은_비운다() {
        Map<String, Object> missing = check("{\"action\":\"COMPOUND\",\"partAbbrs\":[\"SHT\",\"ZZZ\"]}");
        assertEquals(List.of(), missing.get("partAbbrs"));
        assertEquals(List.of(), missing.get("partTermIds"));
        assertEquals(List.of("PART_NOT_FOUND"), codes(missing));

        assertEquals(List.of("PART_TOO_FEW"), codes(check("{\"action\":\"COMPOUND\",\"partAbbrs\":[\"SHT\"]}")));
        assertEquals(List.of("PART_AMBIGUOUS"), codes(check("{\"action\":\"COMPOUND\",\"partAbbrs\":[\"SHT\",\"CD\"]}")));
    }

    @Test
    void 모양이_틀린_칸은_비운다() {
        Map<String, Object> out = check("{\"action\":\"MAYBE\",\"termName\":{\"x\":1},\"confidence\":\"아마\",\"definition\":\""
                + "가".repeat(1200) + "\"}");
        assertNull(out.get("action"));
        assertNull(out.get("termName"));
        assertNull(out.get("confidence"));
        assertEquals(LgcInferCheck.DEFINITION_MAX, ((String) out.get("definition")).length());
        assertEquals(List.of("BAD_ACTION", "BAD_TYPE", "TOO_LONG", "BAD_CONFIDENCE"), codes(out));
        assertEquals(List.of("MISSING"), codes(check("{\"word\":\"가\"}")));
        assertEquals("M", check("{\"action\":\"NOT_TERM\",\"confidence\":\"중\"}").get("confidence"));
    }

    @Test
    void 항목의_word_대신_보낸_낱말을_쓴다() {
        assertEquals("가", check("{\"word\":\"딴말\",\"action\":\"NOT_TERM\"}").get("word"));
    }

    @Test
    void 사전_조회용_대표_ID_와_약어를_모은다() throws Exception {
        List<JsonNode> items = List.of(JSON.readTree("{\"repTermId\":10,\"engAbbr\":\"cd\",\"partAbbrs\":[\"SHT\"]}"),
                JSON.readTree("{\"repTermId\":\"11\",\"partAbbrs\":\"A_B\"}"), JSON.readTree("{\"repTermId\":\"x\"}"));
        assertEquals(Set.of(10L, 11L), LgcInferCheck.repTermIds(items));
        assertEquals(Set.of("CD", "SHT", "A", "B"), LgcInferCheck.abbrs(items));
    }

    private static Map<String, Object> check(String json) {
        try {
            return LgcInferCheck.check(JSON.readTree(json), "가", DICT, "m1", "2026-12-21 10:00:00");
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    @SuppressWarnings("unchecked")
    private static List<String> codes(Map<String, Object> out) {
        return ((List<Map<String, Object>>) out.get("checks")).stream().map(c -> (String) c.get("code")).toList();
    }
}
