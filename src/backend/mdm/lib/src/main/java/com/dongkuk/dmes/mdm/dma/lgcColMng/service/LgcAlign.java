package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * 직접 맞춤(순수, 2026-12-23) — 사람이 정한 설명의 낱말 나누기와 낱말마다 기존 컬럼명 조각. 기존 컬럼 행의 {@code MANUAL_ALIGN} 에 둔다.
 *
 * <pre>[{"s":"엠보싱","at":[]},{"s":"무늬","at":[0]},{"s":"코드","at":[1]}]</pre>
 *
 * {@code at} 은 컬럼명을 {@code _} 로 나눈 빈 아닌 조각 순번(0부터)이다. 비면 「약어 없음」이고, 어느 낱말에도 없는 조각은 「설명에 없는 조각」이다.
 * 낱말을 이은 글이 다듬은 설명과 다르면(설명을 나중에 고침) 쓰지 않는다({@link #valid}).
 */
public final class LgcAlign {

    private static final ObjectMapper JSON = new ObjectMapper();
    /** 저장 칸 길이(바이트). */
    static final int MAX_BYTES = 4000;

    private LgcAlign() {
    }

    /** 낱말 하나 — 표기와 컬럼명 조각 자리. */
    public record Part(String surface, List<Integer> at) {

        public Part {
            at = at == null ? List.of() : at.stream().distinct().sorted().toList();
        }
    }

    /** 저장 글 → 낱말 목록. 없거나 깨졌으면 null. */
    public static List<Part> parse(String json) {
        if (json == null || json.isBlank()) {
            return null;
        }
        try {
            List<Part> out = new ArrayList<>();
            for (JsonNode n : JSON.readTree(json)) {
                List<Integer> at = new ArrayList<>();
                n.path("at").forEach(a -> at.add(a.asInt()));
                out.add(new Part(n.path("s").asText(""), at));
            }
            return out.isEmpty() ? null : out;
        } catch (Exception e) {
            return null;
        }
    }

    /** 낱말 목록 → 저장 글. */
    public static String toJson(List<Part> parts) {
        List<Map<String, Object>> list = new ArrayList<>();
        for (Part p : parts) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("s", p.surface());
            m.put("at", p.at());
            list.add(m);
        }
        try {
            return JSON.writeValueAsString(list);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    /** 이 행에 쓸 수 있는 직접 맞춤이면 그대로, 아니면(설명·컬럼명과 어긋남) null. */
    public static List<Part> valid(List<Part> parts, String desc, String columnName) {
        return parts != null && problem(parts, desc, columnName) == null ? parts : null;
    }

    /** 어긋난 까닭. 맞으면 null. */
    static String problem(List<Part> parts, String desc, String columnName) {
        StringBuilder joined = new StringBuilder();
        Set<Integer> used = new HashSet<>();
        int pieces = LgcCandClues.pieces(columnName).size();
        for (Part p : parts) {
            if (key(p.surface()).isEmpty()) {
                return "빈 낱말이 있습니다";
            }
            joined.append(key(p.surface()));
            for (int i : p.at()) {
                if (i < 0 || i >= pieces) {
                    return "컬럼명에 없는 조각입니다";
                }
                if (!used.add(i)) {
                    return "조각 하나를 두 낱말에 넣을 수 없습니다";
                }
            }
        }
        return joined.toString().equals(key(desc)) ? null : "나눈 낱말을 이으면 설명과 같아야 합니다";
    }

    /** 견주기 열쇠 — 빈칸을 빼고 대문자. */
    static String key(String s) {
        return s == null ? "" : s.replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
    }

    /** 이 행에서 낱말이 맡은 조각 — 표기가 같은 낱말(순번이 맞는 것 먼저), 없으면 이어서 낱말이 되는 낱말들. 못 찾으면 빈 목록. */
    static List<Integer> atOf(List<Part> parts, int wordSeq, String word) {
        String w = key(word);
        if (w.isEmpty()) {
            return List.of();
        }
        if (wordSeq > 0 && wordSeq <= parts.size() && key(parts.get(wordSeq - 1).surface()).equals(w)) {
            return parts.get(wordSeq - 1).at();
        }
        for (Part p : parts) {
            if (key(p.surface()).equals(w)) {
                return p.at();
            }
        }
        for (int i = 0; i < parts.size(); i++) {
            StringBuilder b = new StringBuilder();
            List<Integer> at = new ArrayList<>();
            for (int j = i; j < parts.size() && b.length() < w.length(); j++) {
                b.append(key(parts.get(j).surface()));
                at.addAll(parts.get(j).at());
                if (b.toString().equals(w)) {
                    return at.stream().sorted().toList();
                }
            }
        }
        return List.of();
    }
}
