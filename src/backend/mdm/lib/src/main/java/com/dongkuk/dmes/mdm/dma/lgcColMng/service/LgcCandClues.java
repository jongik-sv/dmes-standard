package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * 용어 대상 단서(순수) — 옛 약어 단서·주변 말·설명 안 낱말 자리. LLM 유추 입력({@code infer/LgcInferJdbcStore.abbrHints})과 화면
 * ({@code candView}·{@code candSearch})이 같은 계산을 쓴다(2026-12-22).
 *
 * <ul>
 *   <li>옛 약어 단서 — 기존 컬럼명을 {@code _} 로 나눈 조각에서 그 행 분해가 이미 아는 용어 약어(용어가 고른 토큰의 {@code abbr})를 한 번씩 빼고
 *       남은 조각. 숫자만인 조각은 뺀다. 많이 나온 순(같으면 먼저 나온 순). 예: 「코일내경링중량」 {@code COIL_SLV_WGT} 에서 코일 = COIL, 내경 =
 *       IDIA, 중량 = WGT → {@code SLV}.</li>
 *   <li>주변 말 — 낱말 토큰과 바로 앞 또는 바로 뒤 토큰을 이은 설명 글(띄어쓰기는 설명 그대로). 행 수로 가장 많은 것. 예: 「링」 → 「내경링」.</li>
 * </ul>
 */
public final class LgcCandClues {

    /** 단서 최대 수. */
    public static final int MAX_HINTS = 5;
    /** 단서마다 예 기존 컬럼명 최대 수. */
    public static final int MAX_SAMPLES = 3;
    private static final ObjectMapper JSON = new ObjectMapper();

    private LgcCandClues() {
    }

    /** 분해 토큰 하나 — 순번·표기·용어가 정해졌을 때의 약어(아니면 null). */
    public record Tok(int seq, String surface, String knownAbbr) {
    }

    /**
     * 단서 계산 한 행 — 기존 컬럼명·설명·낱말 토큰 순번(모르면 0)·분해 토큰·같은 (컬럼명, 설명) 행 수.
     */
    public record Row(String columnName, String desc, int wordSeq, List<Tok> tokens, int cnt) {

        public Row {
            tokens = tokens == null ? List.of() : tokens;
            cnt = Math.max(cnt, 1);
        }
    }

    /** 옛 약어 단서 하나 — 약어, 행 수, 예 기존 컬럼명(최대 {@value #MAX_SAMPLES}). */
    public record AbbrHint(String abbr, int rows, List<String> samples) {

        public Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("abbr", abbr);
            m.put("rows", rows);
            m.put("samples", samples);
            return m;
        }
    }

    // ── 분해 토큰 ───────────────────────────────────────────────────

    /** {@code SPLIT_JSON} 의 토큰. 없거나 깨졌으면 빈 목록. */
    public static List<Tok> tokensOf(String splitJson) {
        List<Tok> out = new ArrayList<>();
        if (splitJson == null || splitJson.isBlank()) {
            return out;
        }
        try {
            for (JsonNode t : JSON.readTree(splitJson).path("tokens")) {
                String abbr = t.hasNonNull("termId") && t.hasNonNull("abbr") ? t.get("abbr").asText() : null;
                out.add(new Tok(t.path("seq").asInt(0), t.hasNonNull("surface") ? t.get("surface").asText() : null, abbr));
            }
        } catch (Exception e) {
            return new ArrayList<>();
        }
        return out;
    }

    /** 용어가 정해진 토큰 약어(대문자, {@code _} 로 나눈 조각). */
    static List<String> knownAbbrs(List<Tok> tokens) {
        List<String> out = new ArrayList<>();
        for (Tok t : tokens) {
            if (t.knownAbbr() == null) {
                continue;
            }
            for (String a : t.knownAbbr().toUpperCase(Locale.ROOT).split("_+")) {
                if (!a.isEmpty()) {
                    out.add(a);
                }
            }
        }
        return out;
    }

    // ── 옛 약어 단서 ─────────────────────────────────────────────────

    /** 한 행의 단서 조각 — 컬럼명 조각(대문자)에서 아는 약어를 한 번씩 빼고, 숫자만인 조각을 뺀 나머지(나온 순서, 겹침 그대로). */
    public static List<String> hintParts(Row r) {
        List<String> out = new ArrayList<>();
        if (r.columnName() == null || r.columnName().isBlank()) {
            return out;
        }
        List<String> known = knownAbbrs(r.tokens());
        for (String part : r.columnName().toUpperCase(Locale.ROOT).split("_+")) {
            if (part.isEmpty() || part.chars().allMatch(Character::isDigit)) {
                continue;
            }
            if (known.remove(part)) {
                continue;
            }
            out.add(part);
        }
        return out;
    }

    /** 옛 약어 단서 — 행 수 많은 순(같으면 먼저 나온 순), 최대 {@code max}개. 예 컬럼명은 먼저 나온 행 순. */
    public static List<AbbrHint> abbrHints(List<Row> rows, int max) {
        Map<String, Integer> count = new LinkedHashMap<>();
        Map<String, LinkedHashSet<String>> samples = new LinkedHashMap<>();
        for (Row r : rows) {
            for (String part : hintParts(r)) {
                count.merge(part, r.cnt(), Integer::sum);
                LinkedHashSet<String> s = samples.computeIfAbsent(part, k -> new LinkedHashSet<>());
                if (s.size() < MAX_SAMPLES) {
                    s.add(r.columnName().trim());
                }
            }
        }
        List<String> order = new ArrayList<>(count.keySet());
        List<String> sorted = new ArrayList<>(order);
        sorted.sort((a, b) -> {
            int c = Integer.compare(count.get(b), count.get(a));
            return c != 0 ? c : Integer.compare(order.indexOf(a), order.indexOf(b));
        });
        List<AbbrHint> out = new ArrayList<>();
        for (String a : sorted.size() > max ? sorted.subList(0, max) : sorted) {
            out.add(new AbbrHint(a, count.get(a), List.copyOf(samples.get(a))));
        }
        return out;
    }

    // ── 낱말 자리·주변 말 ─────────────────────────────────────────────

    /**
     * 낱말 토큰 위치 — 순번이 맞고 표기가 낱말로 시작하면 그 토큰, 아니면 표기가 낱말과 같은 첫 토큰(대소문자 무시). 없으면 -1.
     */
    static int wordIndex(List<Tok> tokens, int wordSeq, String word) {
        if (word == null || word.isBlank()) {
            return -1;
        }
        String w = word.trim().toUpperCase(Locale.ROOT);
        if (wordSeq > 0) {
            for (int i = 0; i < tokens.size(); i++) {
                Tok t = tokens.get(i);
                if (t.seq() == wordSeq && t.surface() != null && t.surface().trim().toUpperCase(Locale.ROOT).startsWith(w)) {
                    return i;
                }
            }
        }
        for (int i = 0; i < tokens.size(); i++) {
            String s = tokens.get(i).surface();
            if (s != null && s.trim().equalsIgnoreCase(w)) {
                return i;
            }
        }
        return -1;
    }

    /** 토큰마다 설명 안 자리 [시작, 끝) — 앞에서부터 차례로 찾는다. 못 찾은 토큰은 null(다음 토큰은 그 자리부터 다시 찾는다). */
    static int[][] spans(String desc, List<Tok> tokens) {
        int[][] out = new int[tokens.size()][];
        if (desc == null) {
            return out;
        }
        int cursor = 0;
        for (int i = 0; i < tokens.size(); i++) {
            String s = tokens.get(i).surface() == null ? "" : tokens.get(i).surface().trim();
            if (s.isEmpty()) {
                continue;
            }
            int at = indexOfIgnoreCase(desc, s, cursor);
            if (at >= 0) {
                out[i] = new int[] {at, at + s.length()};
                cursor = at + s.length();
            }
        }
        return out;
    }

    /** 설명 안 낱말 자리 [시작, 끝) — 분해 토큰 자리, 없으면 처음 나온 자리(대소문자 무시). 못 찾으면 null. */
    public static int[] wordSpan(String desc, List<Tok> tokens, int wordSeq, String word) {
        if (desc == null || word == null || word.isBlank()) {
            return null;
        }
        int i = wordIndex(tokens, wordSeq, word);
        if (i >= 0) {
            int[] s = spans(desc, tokens)[i];
            if (s != null) {
                return s;
            }
        }
        String w = word.trim();
        int at = indexOfIgnoreCase(desc, w, 0);
        return at < 0 ? null : new int[] {at, at + w.length()};
    }

    /**
     * 주변 말 — 행마다 낱말 토큰과 바로 앞·바로 뒤 토큰(숫자만인 토큰은 뺌)을 이은 설명 글에 행 수만큼 표를 주고, 가장 많은 것(같으면 먼저 나온
     * 것). 설명에서 자리를 못 찾으면 표기를 그대로 잇는다. 없으면 null.
     */
    public static String context(List<Row> rows, String word) {
        Map<String, Integer> votes = new LinkedHashMap<>();
        for (Row r : rows) {
            List<Tok> toks = r.tokens();
            int i = wordIndex(toks, r.wordSeq(), word);
            if (i < 0) {
                continue;
            }
            int[][] sp = spans(r.desc(), toks);
            for (int j : new int[] {i - 1, i + 1}) {
                if (j < 0 || j >= toks.size()) {
                    continue;
                }
                String sj = toks.get(j).surface() == null ? "" : toks.get(j).surface().trim();
                if (sj.isEmpty() || sj.chars().allMatch(Character::isDigit)) {
                    continue;
                }
                String text;
                if (sp[i] != null && sp[j] != null) {
                    text = r.desc().substring(Math.min(sp[i][0], sp[j][0]), Math.max(sp[i][1], sp[j][1])).trim();
                } else {
                    String si = toks.get(i).surface().trim();
                    text = j < i ? sj + si : si + sj;
                }
                votes.merge(text, r.cnt(), Integer::sum);
            }
        }
        String best = null;
        int bestN = 0;
        for (Map.Entry<String, Integer> e : votes.entrySet()) {
            if (e.getValue() > bestN) {
                best = e.getKey();
                bestN = e.getValue();
            }
        }
        return best;
    }

    private static int indexOfIgnoreCase(String text, String part, int from) {
        int n = part.length();
        for (int at = Math.max(from, 0); at + n <= text.length(); at++) {
            if (text.regionMatches(true, at, part, 0, n)) {
                return at;
            }
        }
        return -1;
    }
}
