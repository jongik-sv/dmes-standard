package com.dongkuk.dmes.mdm.dma.lgcColMng.infer;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * LLM 답 글 → 낱말별 항목(순수). 모델마다 군더더기가 다르다 — 생각 글({@code <think>…</think>})·코드 울타리(```json)를 떼고 첫 {@code [}
 * 부터 마지막 {@code ]} 까지를 JSON 배열로 읽는다. {@code {"items":[…]}} 처럼 객체로 감싼 답도 받는다.
 *
 * <p>항목은 {@code word} 로 낱말에 맞춘다(순서로 맞추지 않는다). 낱말 하나만 보냈고 항목도 하나면 {@code word} 가 달라도 그 낱말 것으로 본다.
 */
public final class LgcInferReply {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Pattern THINK = Pattern.compile("(?is)<think>.*?</think>");

    private LgcInferReply() {
    }

    /** 답 전체를 읽을 수 없음 — 묶음의 낱말 모두 실패로 남긴다. */
    public static class BadReply extends RuntimeException {

        private static final long serialVersionUID = 1L;

        BadReply(String message) {
            super(message);
        }
    }

    /**
     * @param text  LLM 답 글
     * @param words 보낸 낱말(순서대로)
     * @return 낱말 → 항목(JSON 객체). 답에 없는 낱말은 빠진다.
     * @throws BadReply JSON 배열을 찾지 못하거나 깨졌을 때
     */
    public static Map<String, JsonNode> parse(String text, List<String> words) {
        JsonNode arr = array(text);
        Map<String, JsonNode> byWord = new LinkedHashMap<>();
        for (JsonNode item : arr) {
            if (item.isObject() && item.hasNonNull("word")) {
                byWord.putIfAbsent(norm(item.get("word").asText()), item);
            }
        }
        Map<String, JsonNode> out = new LinkedHashMap<>();
        for (String w : words) {
            JsonNode item = byWord.get(norm(w));
            if (item != null) {
                out.put(w, item);
            }
        }
        if (words.size() == 1 && out.isEmpty() && arr.size() == 1 && arr.get(0).isObject()) {
            out.put(words.get(0), arr.get(0));
        }
        return out;
    }

    static JsonNode array(String text) {
        if (text == null || text.isBlank()) {
            throw new BadReply("빈 답");
        }
        String s = THINK.matcher(text).replaceAll("");
        int think = s.toLowerCase(java.util.Locale.ROOT).lastIndexOf("</think>"); // 여는 표시 없이 닫는 표시만 오는 모델
        if (think >= 0) {
            s = s.substring(think + "</think>".length());
        }
        s = s.replace("```json", "").replace("```JSON", "").replace("```", "").trim();
        // 답 전체 → 첫 [ ~ 마지막 ] → 첫 { ~ 마지막 } 순으로 읽어 본다(앞뒤에 말이 붙은 답)
        JsonNode node = read(s);
        if (node == null) {
            node = read(slice(s, '[', ']'));
        }
        if (node == null) {
            node = read(slice(s, '{', '}'));
        }
        if (node == null) {
            throw new BadReply("JSON 깨짐");
        }
        if (node != null && node.isObject()) {
            JsonNode items = node.path("items");
            node = items.isArray() ? items : JSON.createArrayNode().add(node);
        }
        if (node == null || !node.isArray()) {
            throw new BadReply("JSON 배열이 아님");
        }
        return node;
    }

    private static JsonNode read(String s) {
        if (s == null || s.isBlank()) {
            return null;
        }
        try {
            JsonNode n = JSON.readTree(s);
            return n != null && (n.isArray() || n.isObject()) ? n : null;
        } catch (Exception e) {
            return null;
        }
    }

    private static String slice(String s, char open, char close) {
        int a = s.indexOf(open);
        int b = s.lastIndexOf(close);
        return a >= 0 && b > a ? s.substring(a, b + 1) : null;
    }

    private static String norm(String w) {
        return w == null ? "" : w.strip();
    }
}
