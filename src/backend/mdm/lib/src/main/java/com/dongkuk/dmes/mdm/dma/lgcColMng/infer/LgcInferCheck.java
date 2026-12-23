package com.dongkuk.dmes.mdm.dma.lgcColMng.infer;

import com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcCandRules;
import com.dongkuk.dmes.mdm.dma.support.TermSurfaces;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * LLM 항목 서버 검사(설계 §8.1 ⑤·§9.3, 순수). 모양·대표 용어 있음·약어 규칙을 보고, 어긋난 칸만 비운 뒤 검사 결과를 {@code checks} 에 남긴다.
 * 결과는 {@code AI_JSON} 에 그대로 쓰는 맵이다.
 *
 * <p>{@code AI_JSON} 모양: {@code word, action, termName, engAbbr, engName, definition, aliases, synonyms, repTermId, partAbbrs,
 * partTermIds, confidence, reason, model, at, checks[{field, code, level, message}]}. {@code level} = {@code ERROR}(칸을 비움)·{@code WARN}
 * (값은 둠).
 *
 * <p>별칭({@code aliases}) = MES 안 같은 뜻의 다른 말(소둔 ↔ 어닐링), 동의어({@code synonyms}) = 다른 시스템의 말(ANN·Annealing). 둘 다 글자
 * 목록이다 — 다듬고, 쉼표로 나누고, {@value #WORDS_MAX}개·{@value #WORD_MAX}자까지 두고, 용어명과 같은 말·{@code {N}} 이 든 말은 뺀다. 사전의 다른
 * 용어(대표 용어 빼고) 표기·별칭·동의어와 겹치면 {@code ALIAS_CLASH}·{@code SYNONYM_CLASH}(WARN) 를 남긴다.
 */
public final class LgcInferCheck {

    public static final Set<String> ACTIONS = Set.of("ALIAS", "SYNONYM", "NEW_TERM", "COMPOUND", "NOT_TERM", "SPLIT");
    /** 나누기 조각 최대 수. */
    static final int SPLIT_PARTS_MAX = 20;
    public static final Set<String> CONFIDENCES = Set.of("H", "M", "L");
    static final int ABBR_MAX = 50;
    static final int TERM_NAME_MAX = 200;
    static final int ENG_NAME_MAX = 400;
    static final int DEFINITION_MAX = 1000;
    static final int REASON_MAX = 500;
    /** 별칭·동의어 목록 상한 — 개수·한 말 글자 수. */
    public static final int WORDS_MAX = 10;
    public static final int WORD_MAX = 100;
    /** 단일 약어 — 대문자·숫자. */
    static final Pattern SINGLE_ABBR = Pattern.compile("[A-Z0-9]+");
    /** 약어 전체 — 대문자·숫자를 _ 로 이음. */
    static final Pattern ABBR = Pattern.compile("[A-Z0-9]+(_[A-Z0-9]+)*");

    private LgcInferCheck() {
    }

    /**
     * 사전 조회 결과 — 쓰기 트랜잭션에서 묶음 항목 전체를 한 번에 읽는다.
     *
     * @param surfaces 말의 비교 열쇠({@link TermSurfaces#key}) → 그 말을 표기·별칭·동의어로 가진 용어
     * @param peers    대문자 약어 → 그 약어를 쓰는 확인함(등록 전) 용어 「용어명 (약어)」
     */
    public record Dict(Set<Long> termIds, Map<String, List<Long>> abbrToTermIds, Map<String, List<SurfaceHit>> surfaces,
                       Map<String, String> peers) {

        public Dict {
            termIds = termIds == null ? Set.of() : termIds;
            abbrToTermIds = abbrToTermIds == null ? Map.of() : abbrToTermIds;
            surfaces = surfaces == null ? Map.of() : surfaces;
            peers = peers == null ? Map.of() : peers;
        }

        public Dict(Set<Long> termIds, Map<String, List<Long>> abbrToTermIds, Map<String, List<SurfaceHit>> surfaces) {
            this(termIds, abbrToTermIds, surfaces, Map.of());
        }

        public Dict(Set<Long> termIds, Map<String, List<Long>> abbrToTermIds) {
            this(termIds, abbrToTermIds, Map.of());
        }
    }

    /** 말 하나를 가진 사전 용어 — {@code via} = {@code NAME}·{@code ALIAS}·{@code SYNONYM}. */
    public record SurfaceHit(long termId, String termName, String via) {
    }

    /**
     * 담당자가 조치를 합성어로 정한 낱말의 답(2026-12-23) — LLM 이 다른 조치를 답해도 합성어로 둔다. 한글이 든 낱말은 낱말이 용어명이다. 서버가
     * 나눈 구성 용어({@code parts})가 있으면 그 약어를 쓰고, 없으면 LLM 의 {@code partAbbrs}(비면 나누기 조각의 약어)를 쓴다.
     */
    public static JsonNode forceCompound(JsonNode item, String word, List<LgcCandRules.CompoundPart> parts) {
        com.fasterxml.jackson.databind.node.ObjectNode o = item.deepCopy();
        o.put("action", "COMPOUND");
        o.putNull("repTermId");
        if (text(o.get("termName")) == null || word.codePoints().anyMatch(c -> Character.UnicodeScript.of(c) == Character.UnicodeScript.HANGUL)) {
            o.put("termName", word);
        }
        List<String> abbrs = new ArrayList<>();
        if (!parts.isEmpty()) {
            parts.forEach(p -> abbrs.addAll(List.of(p.abbr().split("_")))); // 합성어 조각은 그 구성 약어로 편다
        } else {
            abbrs.addAll(partList(o.get("partAbbrs")));
            if (abbrs.isEmpty() && o.path("parts").isArray()) {
                o.path("parts").forEach(p -> {
                    String a = p.isObject() ? upper(text(p.get("engAbbr"))) : null;
                    if (a != null) {
                        abbrs.addAll(List.of(a.split("_")));
                    }
                });
            }
        }
        com.fasterxml.jackson.databind.node.ArrayNode arr = o.putArray("partAbbrs");
        abbrs.forEach(arr::add);
        o.putNull("engAbbr"); // 약어는 구성 약어를 이은 값
        return o;
    }

    /** 합성어로 정한 유추의 안내 — 낱말을 나누지 못했거나, 조각에 맞는 용어가 여럿이다. */
    static List<Map<String, Object>> compoundIssues(List<LgcCandRules.CompoundPart> parts) {
        if (parts.isEmpty()) {
            return List.of(issue("partAbbrs", "COMPOUND_PARTS", "WARN",
                    "낱말을 등록·확인함 용어만으로 나누지 못했습니다. 없는 조각을 용어 대상에서 먼저 확인하거나 구성 용어를 직접 넣으세요"));
        }
        return parts.stream().filter(p -> !p.homonyms().isEmpty()).map(p -> issue("partAbbrs", "PART_AMBIGUOUS", "WARN",
                "조각 「" + p.piece() + "」 에 맞는 용어가 여럿입니다. 고른 용어 " + p.termName() + " (" + p.abbr() + "), 다른 용어 "
                        + String.join(", ", p.homonyms()))).toList();
    }

    /** 항목들의 별칭·동의어 말(다듬기 전, 겹침 조회용). */
    public static Set<String> surfaceWords(Collection<JsonNode> items) {
        Set<String> out = new LinkedHashSet<>();
        for (JsonNode n : items) {
            for (String f : List.of("aliases", "synonyms")) {
                JsonNode arr = n.get(f);
                if (arr != null && arr.isArray()) {
                    arr.forEach(e -> {
                        if (e.isTextual()) {
                            splitComma(e.asText()).forEach(out::add);
                        }
                    });
                } else if (arr != null && arr.isTextual()) {
                    out.addAll(splitComma(arr.asText()));
                }
            }
        }
        return out;
    }

    /** 항목들이 가리키는 대표 용어 ID(숫자로 읽히는 것만). */
    public static Set<Long> repTermIds(Collection<JsonNode> items) {
        Set<Long> out = new LinkedHashSet<>();
        for (JsonNode n : items) {
            Long id = longOf(n.get("repTermId"));
            if (id != null) {
                out.add(id);
            }
        }
        return out;
    }

    /** 항목들의 약어·구성 약어(대문자, 조각 단위). 사전 겹침·구성 용어 조회용. */
    public static Set<String> abbrs(Collection<JsonNode> items) {
        Set<String> out = new LinkedHashSet<>();
        for (JsonNode n : items) {
            String a = upper(text(n.get("engAbbr")));
            if (a != null) {
                out.add(a);
            }
            out.addAll(partList(n.get("partAbbrs")));
        }
        return out;
    }

    /**
     * 항목 하나 검사.
     *
     * @param item  LLM 항목(JSON 객체)
     * @param word  보낸 낱말 — 항목의 {@code word} 대신 이 값을 쓴다
     * @param dict  사전 조회 결과
     * @param model 모델 이름
     * @param at    유추 일시(문자열)
     */
    public static Map<String, Object> check(JsonNode item, String word, Dict dict, String model, String at) {
        List<Map<String, Object>> checks = new ArrayList<>();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("word", word);

        String action = upper(text(item.get("action")));
        if (action != null && !ACTIONS.contains(action)) {
            checks.add(issue("action", "BAD_ACTION", "ERROR", "조치 값이 아닙니다: " + cut(action, 40)));
            action = null;
        } else if (action == null) {
            checks.add(issue("action", "MISSING", "ERROR", "조치가 없습니다"));
        }
        out.put("action", action);
        if ("SPLIT".equals(action)) {
            return split(item, word, out, checks, model, at);
        }
        out.put("termName", str(item, "termName", TERM_NAME_MAX, checks));

        String engAbbr = str(item, "engAbbr", ABBR_MAX * 2, checks);
        if (engAbbr != null) {
            engAbbr = engAbbr.replace(' ', '_').toUpperCase(Locale.ROOT);
            if (!ABBR.matcher(engAbbr).matches() || engAbbr.length() > ABBR_MAX) {
                checks.add(issue("engAbbr", "ABBR_RULE", "ERROR", "약어는 대문자·숫자(합성어는 _ 로 이음), " + ABBR_MAX + "자 이하입니다"));
                engAbbr = null;
            } else if (!"COMPOUND".equals(action) && engAbbr.contains("_")) {
                checks.add(issue("engAbbr", "ABBR_UNDERSCORE", "ERROR", "단일어 약어에는 _ 를 넣지 않습니다"));
                engAbbr = null;
            }
        }
        out.put("engAbbr", engAbbr);
        out.put("engName", str(item, "engName", ENG_NAME_MAX, checks));
        out.put("definition", str(item, "definition", DEFINITION_MAX, checks));
        String termName = (String) out.get("termName");
        List<String> aliases = words(item, "aliases", "별칭", termName, checks);
        List<String> synonyms = words(item, "synonyms", "동의어", termName, checks);
        Set<String> aliasKeys = new LinkedHashSet<>();
        aliases.forEach(a -> aliasKeys.add(TermSurfaces.key(a)));
        synonyms = new ArrayList<>(synonyms.stream().filter(x -> !aliasKeys.contains(TermSurfaces.key(x))).toList());
        if ("NOT_TERM".equals(action)) {
            aliases = List.of();
            synonyms = List.of();
        }
        out.put("aliases", aliases);
        out.put("synonyms", synonyms);

        // 대표 용어 — 별칭·동의어에 필요, 사전에 있어야 한다
        JsonNode repNode = item.get("repTermId");
        Long repTermId = longOf(repNode);
        if (repTermId == null && repNode != null && !repNode.isNull() && !(repNode.isTextual() && repNode.asText().isBlank())) {
            checks.add(issue("repTermId", "BAD_TYPE", "ERROR", "대표 용어 ID 가 숫자가 아닙니다"));
        } else if (repTermId != null && !dict.termIds().contains(repTermId)) {
            checks.add(issue("repTermId", "REP_TERM_NOT_FOUND", "ERROR", "사전에 없는 대표 용어 ID 입니다: " + repTermId));
            repTermId = null;
        }
        if (repTermId == null && ("ALIAS".equals(action) || "SYNONYM".equals(action))) {
            checks.add(issue("repTermId", "REP_TERM_REQUIRED", "WARN", "별칭·동의어에는 대표 용어가 필요합니다"));
        }
        out.put("repTermId", repTermId);
        clash(aliases, "aliases", "ALIAS_CLASH", "별칭", repTermId, dict, checks);
        clash(synonyms, "synonyms", "SYNONYM_CLASH", "동의어", repTermId, dict, checks);

        // 구성 용어 — 사전 약어로 찾는다. 합성어 약어는 구성 약어를 _ 로 이은 값(결정 10)
        List<String> parts = partList(item.get("partAbbrs"));
        List<Long> partTermIds = new ArrayList<>();
        boolean partsOk = true;
        for (String p : parts) {
            if (!SINGLE_ABBR.matcher(p).matches()) {
                checks.add(issue("partAbbrs", "ABBR_RULE", "ERROR", "구성 약어 형식이 아닙니다: " + cut(p, 60)));
                partsOk = false;
                continue;
            }
            List<Long> ids = dict.abbrToTermIds().get(p);
            if ((ids == null || ids.isEmpty()) && dict.peers().containsKey(p)) {
                // 확인함 대상은 등록한 용어처럼 본다 — 용어 ID 는 등록할 때 정해진다
                checks.add(issue("partAbbrs", "PART_PENDING", "WARN", "구성 용어 「" + dict.peers().get(p) + "」 확인함(등록 전) — 함께 등록하거나 먼저 등록하세요"));
            } else if (ids == null || ids.isEmpty()) {
                checks.add(issue("partAbbrs", "PART_NOT_FOUND", "ERROR", "사전에 없는 구성 약어입니다: " + p));
                partsOk = false;
            } else {
                if (ids.size() > 1) {
                    checks.add(issue("partAbbrs", "PART_AMBIGUOUS", "WARN", "약어 " + p + " 를 쓰는 용어가 " + ids.size() + "개입니다 — 사람이 고릅니다"));
                }
                partTermIds.add(ids.get(0));
            }
        }
        if (!partsOk) {
            parts = List.of();
            partTermIds = List.of();
        }
        if ("COMPOUND".equals(action)) {
            if (parts.size() < 2) {
                if (partsOk) {
                    checks.add(issue("partAbbrs", "PART_TOO_FEW", "ERROR", "합성어에는 구성 약어가 2개 이상 필요합니다"));
                }
                parts = List.of();
                partTermIds = List.of();
            } else {
                String derived = String.join("_", parts);
                if (derived.length() > ABBR_MAX) {
                    checks.add(issue("engAbbr", "ABBR_RULE", "ERROR", "구성 약어를 이은 약어가 " + ABBR_MAX + "자를 넘습니다"));
                    out.put("engAbbr", null);
                } else {
                    if (out.get("engAbbr") != null && !derived.equals(out.get("engAbbr"))) {
                        checks.add(issue("engAbbr", "ABBR_DERIVED", "WARN", "합성어 약어를 구성 약어로 바꿨습니다: " + derived));
                    }
                    out.put("engAbbr", derived);
                }
            }
        }
        out.put("partAbbrs", parts);
        out.put("partTermIds", partTermIds);

        // 새 단일어 약어가 사전 약어와 겹치면 경고(저장은 사람이 정한다, 용어 관리 I8 과 같다)
        String finalAbbr = (String) out.get("engAbbr");
        if ("NEW_TERM".equals(action) && finalAbbr != null) {
            List<Long> dup = dict.abbrToTermIds().get(finalAbbr);
            if (dup != null && !dup.isEmpty()) {
                checks.add(issue("engAbbr", "ABBR_DUP", "WARN", "사전에 같은 약어를 쓰는 용어가 있습니다: " + dup));
            }
        }

        String confidence = upper(text(item.get("confidence")));
        if ("상".equals(confidence) || "중".equals(confidence) || "하".equals(confidence)) {
            confidence = switch (confidence) {
                case "상" -> "H";
                case "중" -> "M";
                default -> "L";
            };
        }
        if (confidence != null && !CONFIDENCES.contains(confidence)) {
            checks.add(issue("confidence", "BAD_CONFIDENCE", "ERROR", "신뢰도는 H·M·L 입니다"));
            confidence = null;
        }
        out.put("confidence", confidence);
        out.put("reason", str(item, "reason", REASON_MAX, checks));
        out.put("model", model);
        out.put("at", at);
        out.put("checks", checks);
        return out;
    }

    /**
     * 나누기 항목(2026-12-21) — 붙여 쓴 덩어리를 조각으로 자르자는 제안. {@code parts} 는 {@code [{word, termName?, engAbbr?, known}]} 또는
     * 글자 목록이다. 조각 경계만 믿는다 — 이은 글자가 낱말과 다르면(빈칸·대소문자 무시) 조각을 비우고 {@code SPLIT_MISMATCH}(ERROR).
     * 조각마다 모델이 본 용어({@code termName}·{@code engAbbr}·{@code known})는 {@code partNotes} 에 참고로만 남긴다(사전 여부는 화면이 다시 본다).
     * 용어 칸은 모두 비운다.
     */
    private static Map<String, Object> split(JsonNode item, String word, Map<String, Object> out, List<Map<String, Object>> checks,
                                             String model, String at) {
        List<String> parts = new ArrayList<>();
        List<Map<String, Object>> notes = new ArrayList<>();
        JsonNode arr = item.get("parts");
        if (arr != null && arr.isArray()) {
            for (JsonNode p : arr) {
                String w = p.isObject() ? text(p.get("word")) : p.isTextual() ? p.asText() : null;
                w = w == null ? null : w.replaceAll("\\s+", "");
                if (w == null || w.isEmpty()) {
                    continue;
                }
                parts.add(cut(w, TERM_NAME_MAX));
                Map<String, Object> n = new LinkedHashMap<>();
                n.put("word", parts.get(parts.size() - 1));
                n.put("termName", p.isObject() ? cut(text(p.get("termName")), TERM_NAME_MAX) : null);
                n.put("engAbbr", p.isObject() ? upper(cut(text(p.get("engAbbr")), ABBR_MAX)) : null);
                n.put("known", p.isObject() && p.path("known").asBoolean(false));
                notes.add(n);
            }
        } else if (arr != null && !arr.isNull()) {
            checks.add(issue("parts", "BAD_TYPE", "ERROR", "나눌 조각은 목록이어야 합니다"));
        }
        String joined = String.join("", parts).toUpperCase(Locale.ROOT);
        String w = word == null ? "" : word.replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
        if (parts.size() < 2 || parts.size() > SPLIT_PARTS_MAX || !joined.equals(w)) {
            checks.add(issue("parts", "SPLIT_MISMATCH", "ERROR", parts.size() < 2 ? "나눌 조각이 2개 이상이어야 합니다"
                    : "조각을 이은 글자가 낱말과 다릅니다: " + cut(String.join("/", parts), 200)));
            parts = List.of();
            notes = List.of();
        }
        out.put("termName", null);
        out.put("engAbbr", null);
        out.put("engName", null);
        out.put("definition", null);
        out.put("aliases", List.of());
        out.put("synonyms", List.of());
        out.put("repTermId", null);
        out.put("partAbbrs", List.of());
        out.put("partTermIds", List.of());
        out.put("parts", parts);
        out.put("partNotes", notes);
        String confidence = upper(text(item.get("confidence")));
        out.put("confidence", confidence != null && CONFIDENCES.contains(confidence) ? confidence : null);
        out.put("reason", str(item, "reason", REASON_MAX, checks));
        out.put("model", model);
        out.put("at", at);
        out.put("checks", checks);
        return out;
    }

    /** 글자 칸 — 없거나 null 이면 null, 글자가 아니면 비우고 검사 결과, 길면 자른다. */
    private static String str(JsonNode item, String field, int max, List<Map<String, Object>> checks) {
        JsonNode n = item.get(field);
        if (n == null || n.isNull()) {
            return null;
        }
        if (!n.isTextual() && !n.isNumber()) {
            checks.add(issue(field, "BAD_TYPE", "ERROR", "글자가 아닙니다"));
            return null;
        }
        String s = n.asText().strip();
        if (s.isEmpty()) {
            return null;
        }
        if (s.length() > max) {
            checks.add(issue(field, "TOO_LONG", "WARN", max + "자로 잘랐습니다"));
            return s.substring(0, max);
        }
        return s;
    }

    /**
     * 별칭·동의어 칸 — 배열(또는 쉼표 글)의 글자 원소를 다듬고 쉼표로 나눈다. 글자가 아닌 원소·{@value #WORD_MAX}자 넘는 말·{@code {N}} 이 든 말은
     * 빼고 WARN, {@value #WORDS_MAX}개 넘으면 앞 {@value #WORDS_MAX}개만 두고 WARN. 용어명과 같은 말·겹친 말은 조용히 뺀다.
     */
    private static List<String> words(JsonNode item, String field, String label, String termName, List<Map<String, Object>> checks) {
        JsonNode n = item.get(field);
        List<String> raw = new ArrayList<>();
        if (n == null || n.isNull()) {
            return raw;
        }
        if (n.isTextual()) {
            raw.addAll(splitComma(n.asText()));
        } else if (n.isArray()) {
            boolean badType = false;
            for (JsonNode e : n) {
                if (e.isTextual()) {
                    raw.addAll(splitComma(e.asText()));
                } else if (!e.isNull()) {
                    badType = true;
                }
            }
            if (badType) {
                checks.add(issue(field, "BAD_TYPE", "WARN", label + " 중 글자가 아닌 값을 뺐습니다"));
            }
        } else {
            checks.add(issue(field, "BAD_TYPE", "ERROR", label + "은(는) 글자 목록이어야 합니다"));
            return raw;
        }
        String nameKey = termName == null ? null : TermSurfaces.key(termName);
        Set<String> seen = new LinkedHashSet<>();
        List<String> out = new ArrayList<>();
        List<String> tooLong = new ArrayList<>();
        List<String> slot = new ArrayList<>();
        for (String w : raw) {
            if (w.length() > WORD_MAX) {
                tooLong.add(cut(w, 20) + "…");
                continue;
            }
            if (w.contains("{")) {
                slot.add(w);
                continue;
            }
            String k = TermSurfaces.key(w);
            if (k.isEmpty() || k.equals(nameKey) || !seen.add(k)) {
                continue;
            }
            out.add(w);
        }
        if (!tooLong.isEmpty()) {
            checks.add(issue(field, "TOO_LONG", "WARN", WORD_MAX + "자 넘는 " + label + "을(를) 뺐습니다: " + String.join(", ", tooLong)));
        }
        if (!slot.isEmpty()) {
            checks.add(issue(field, "BAD_WORD", "WARN", "{N} 이 든 " + label + "은(는) 넣지 않습니다: " + String.join(", ", slot)));
        }
        if (out.size() > WORDS_MAX) {
            checks.add(issue(field, "TOO_MANY", "WARN", label + "은(는) " + WORDS_MAX + "개까지 둡니다(" + out.size() + "개 중 앞 " + WORDS_MAX + "개)"));
            return new ArrayList<>(out.subList(0, WORDS_MAX));
        }
        return out;
    }

    /** 사전의 다른 용어(대표 용어 빼고) 표기·별칭·동의어와 같은 말 — WARN 하나에 모아 남긴다. 값은 둔다. */
    private static void clash(List<String> words, String field, String code, String label, Long repTermId, Dict dict,
                              List<Map<String, Object>> checks) {
        List<String> found = new ArrayList<>();
        for (String w : words) {
            for (SurfaceHit h : dict.surfaces().getOrDefault(TermSurfaces.key(w), List.of())) {
                if (repTermId != null && repTermId == h.termId()) {
                    continue;
                }
                found.add("「" + w + "」 → 용어 「" + h.termName() + "」(" + h.termId() + ")" + viaText(h.via()));
            }
        }
        if (!found.isEmpty()) {
            checks.add(issue(field, code, "WARN", label + "이(가) 사전의 다른 용어와 겹칩니다: " + String.join(", ", found)));
        }
    }

    static String viaText(String via) {
        return switch (via == null ? "" : via) {
            case "NAME" -> " 표기";
            case "ALIAS" -> " 별칭";
            case "SYNONYM" -> " 동의어";
            default -> "";
        };
    }

    /** 쉼표(전각 포함)로 나누고 다듬는다. 빈 조각 뺌. */
    static List<String> splitComma(String s) {
        List<String> out = new ArrayList<>();
        if (s == null) {
            return out;
        }
        for (String p : s.split("[,，]")) {
            String t = p.strip();
            if (!t.isEmpty()) {
                out.add(t);
            }
        }
        return out;
    }

    /** 구성 약어 — 배열이면 원소, 글자면 {@code _}·쉼표·공백으로 나눔. 대문자. */
    static List<String> partList(JsonNode n) {
        List<String> out = new ArrayList<>();
        if (n == null || n.isNull()) {
            return out;
        }
        if (n.isArray()) {
            for (JsonNode e : n) {
                String s = upper(text(e));
                if (s != null) {
                    out.add(s);
                }
            }
        } else if (n.isTextual()) {
            for (String s : n.asText().split("[_,\\s]+")) {
                if (!s.isBlank()) {
                    out.add(s.trim().toUpperCase(Locale.ROOT));
                }
            }
        }
        return out;
    }

    static Long longOf(JsonNode n) {
        if (n == null || n.isNull()) {
            return null;
        }
        if (n.isIntegralNumber()) {
            return n.asLong();
        }
        if (n.isTextual() && n.asText().strip().matches("\\d{1,18}")) {
            return Long.parseLong(n.asText().strip());
        }
        return null;
    }

    private static String text(JsonNode n) {
        if (n == null || n.isNull() || !(n.isTextual() || n.isNumber())) {
            return null;
        }
        String s = n.asText().strip();
        return s.isEmpty() ? null : s;
    }

    private static String upper(String s) {
        return s == null ? null : s.toUpperCase(Locale.ROOT);
    }

    private static String cut(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }

    private static Map<String, Object> issue(String field, String code, String level, String message) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("field", field);
        m.put("code", code);
        m.put("level", level);
        m.put("message", message);
        return m;
    }
}
