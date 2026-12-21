package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import static com.dongkuk.dmes.mdm.common.support.MdmErrors.invalid;

import com.dongkuk.dmes.mdm.dma.naming.TermDictionary;
import com.dongkuk.dmes.mdm.dma.naming.TermEntry;
import com.dongkuk.dmes.mdm.dma.naming.TokenStatus;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 용어 대상(P2) 규칙 — 순수 함수(설계 §8, 기능설계서 §4·§8.2). 분해 결과에서 용어 대상 낱말 뽑기, 반려 낱말 빼기, 확정 값 다듬기,
 * 자동 검사(XV-101~107), 추천 합성어 계산, 참고 사전 머리 글자 맞추기.
 */
public final class LgcCandRules {

    public static final String NEW = "NEW";
    public static final String INFERRED = "INFERRED";
    public static final String CONFIRMED = "CONFIRMED";
    public static final String REGISTERED = "REGISTERED";
    public static final String HOLD = "HOLD";
    public static final String REJECTED = "REJECTED";
    /** 화면 상태 탭 순서. */
    public static final List<String> STATS = List.of(NEW, INFERRED, CONFIRMED, REGISTERED, HOLD, REJECTED);
    /** 아직 끝나지 않은 대상 — 분해를 다시 하면 걸린 컬럼 연결을 새로 만든다. */
    public static final List<String> OPEN = List.of(NEW, INFERRED, CONFIRMED, HOLD);

    public static final String ALIAS = "ALIAS";
    public static final String SYNONYM = "SYNONYM";
    public static final String NEW_TERM = "NEW_TERM";
    public static final String COMPOUND = "COMPOUND";
    public static final String NOT_TERM = "NOT_TERM";
    public static final List<String> ACTIONS = List.of(ALIAS, SYNONYM, NEW_TERM, COMPOUND, NOT_TERM);

    /** 확정 값에서 「사람 수정」을 비교하는 칸. */
    static final List<String> FIX_FIELDS = List.of("action", "termName", "engAbbr", "engName", "definition", "repTermId", "partAbbrs");
    /** 낱말 칸 길이(TB_MDM_TERM_CAND.WORD VARCHAR2(200 CHAR)). */
    static final int WORD_MAX = 200;

    private static final Pattern ABBR = Pattern.compile("[A-Z0-9]+");
    private static final Pattern TRAILING_DIGITS = Pattern.compile("\\d+$");
    private static final Pattern PAREN = Pattern.compile("\\([^)]*\\)");

    private LgcCandRules() {
    }

    // ── 용어 대상 낱말 뽑기 ─────────────────────────────────────────

    /** 분해 결과에서 나온 용어 대상 낱말 하나 — 표기와 설명 안 첫 순번. */
    public record Word(String surface, int seq) {
    }

    /**
     * 정방향 분해({@code mode=FORWARD}) 토큰 중 모르는 낱말({@code UNKNOWN}, 숫자만인 낱말 뺌)을 순서대로. 대소문자만 다른 낱말은 하나로 본다
     * (첫 순번). 역분해(설명 없음 — 기존 물리명 조각)는 용어 대상이 아니다(설계 §7.2, 사람이 확정). 약어만 없는 등록 용어({@code NO_ABBR})는
     * 용어 관리에서 약어를 채울 일이라 넣지 않는다.
     */
    public static List<Word> candWords(Object split) {
        if (!(split instanceof Map<?, ?> m) || !"FORWARD".equals(m.get("mode")) || !(m.get("tokens") instanceof List<?> tokens)) {
            return List.of();
        }
        Map<String, Word> out = new LinkedHashMap<>();
        int i = 0;
        for (Object o : tokens) {
            i++;
            if (!(o instanceof Map<?, ?> t) || Boolean.TRUE.equals(t.get("numeric"))
                    || !TokenStatus.UNKNOWN.name().equals(String.valueOf(t.get("status")))) {
                continue;
            }
            String surface = wordOf(t.get("surface") == null ? null : t.get("surface").toString());
            if (surface == null) {
                continue;
            }
            int seq = t.get("seq") instanceof Number n ? n.intValue() : i;
            out.putIfAbsent(surface.toUpperCase(Locale.ROOT), new Word(surface, seq));
        }
        return List.copyOf(out.values());
    }

    /** 낱말 칸에 넣을 값 — 앞뒤 빈칸을 지우고 200자로 자른다. 비면 null. */
    public static String wordOf(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String w = raw.trim();
        return w.length() > WORD_MAX ? w.substring(0, WORD_MAX) : w;
    }

    /**
     * 반려한 낱말(용어 아님, 조치 {@code NOT_TERM})을 분해 입력에서 뺀다(설계 §8.1 ⑦). 앞뒤가 빈칸·처음·끝인 덩어리만 뺀다(대소문자 무시) —
     * 큰 덩어리 먼저 분해는 띄어 쓴 덩어리 전체를 낱말 하나로 올리므로 반려 낱말도 그 덩어리다. 낱말 안쪽 글자는 건드리지 않는다.
     * 다듬은 설명({@code CLEAN_CMT})은 그대로 두고 분해에만 쓴다. 다 빠지면 null.
     */
    public static String dropWords(String text, Collection<String> words) {
        if (text == null || words == null || words.isEmpty()) {
            return text;
        }
        String out = text;
        for (String w : words) {
            if (w == null || w.isBlank()) {
                continue;
            }
            out = Pattern.compile("(?<=^|\\s)" + Pattern.quote(w.trim()) + "(?=\\s|$)", Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE)
                    .matcher(out).replaceAll("");
        }
        out = out.replaceAll("\\s+", " ").trim();
        return out.isEmpty() ? null : out;
    }

    // ── 확정 값 ─────────────────────────────────────────────────────

    /**
     * 화면 확정 값(또는 유추 값)을 저장 모양으로 — 조치는 대문자 5종 중 하나, 약어·구성 약어는 대문자, 대표 용어 ID 는 숫자, 빈 글자는 null.
     * 구성 약어는 목록·{@code A_B}·쉼표 글 모두 받는다. 조치가 없거나 모르는 값이면 막는다.
     */
    public static Map<String, Object> normalizeFix(Map<String, Object> raw) {
        if (raw == null) {
            throw invalid("확정 값이 없습니다");
        }
        String action = upper(str(raw.get("action")));
        if (action == null || !ACTIONS.contains(action)) {
            throw invalid("조치는 ALIAS·SYNONYM·NEW_TERM·COMPOUND·NOT_TERM 중 하나입니다: " + action);
        }
        Map<String, Object> fix = new LinkedHashMap<>();
        fix.put("action", action);
        fix.put("termName", str(raw.get("termName")));
        fix.put("engAbbr", upper(str(raw.get("engAbbr"))));
        fix.put("engName", str(raw.get("engName")));
        fix.put("definition", str(raw.get("definition")));
        fix.put("repTermId", toLong(raw.get("repTermId")));
        fix.put("partAbbrs", partAbbrs(raw.get("partAbbrs")));
        Object sense = raw.get("senseNo");
        if (sense != null && !String.valueOf(sense).isBlank()) {
            Long s = toLong(sense);
            fix.put("senseNo", s == null ? null : s.intValue());
        }
        return fix;
    }

    /** 유추 값과 다른 칸 — 「사람 수정」 표시. 유추 값이 없으면 값이 있는 칸 모두. */
    public static List<String> editedFields(Map<String, Object> fix, Map<String, Object> ai) {
        List<String> out = new ArrayList<>();
        for (String f : FIX_FIELDS) {
            Object v = fix.get(f);
            Object a = ai == null ? null : ai.get(f);
            if ("partAbbrs".equals(f)) {
                a = partAbbrs(a);
                if (((List<?>) v).isEmpty() && ((List<?>) a).isEmpty()) {
                    continue;
                }
            } else if ("repTermId".equals(f)) {
                a = toLong(a);
            } else if (a != null) {
                a = str(a.toString());
                if ("engAbbr".equals(f) || "action".equals(f)) {
                    a = upper((String) a);
                }
            }
            if (!Objects.equals(v, a)) {
                out.add(f);
            }
        }
        return out;
    }

    /** 구성 약어 — 목록·{@code A_B}·쉼표 글. 대문자, 빈 조각 뺌. */
    public static List<String> partAbbrs(Object v) {
        List<String> raw = new ArrayList<>();
        if (v instanceof Collection<?> c) {
            c.forEach(o -> raw.add(o == null ? null : o.toString()));
        } else if (v != null) {
            raw.add(v.toString());
        }
        List<String> out = new ArrayList<>();
        for (String s : raw) {
            if (s == null) {
                continue;
            }
            for (String p : s.split("[,_\\s]+")) {
                String u = upper(str(p));
                if (u != null) {
                    out.add(u);
                }
            }
        }
        return out;
    }

    // ── 자동 검사(XV-101~107) ────────────────────────────────────────

    /** 검사 결과 하나 — {@code level} 은 {@code WARN}(저장·등록 됨) 또는 {@code BLOCK}(등록 막음). */
    public static Map<String, Object> check(String code, boolean ok, String level, String message) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("code", code);
        m.put("ok", ok);
        m.put("level", level);
        m.put("message", message);
        return m;
    }

    /**
     * 대상 값(확정 값, 없으면 유추 값)의 자동 검사(설계 §8.1 ⑤, 기능설계서 §8.2). 조치에 맞는 검사만 낸다.
     *
     * @param v         확정 값 모양({@link #normalizeFix}) — null 이면 「조치 없음」 하나
     * @param dict      지금 용어 사전
     * @param candAbbrs 다른 열린 대상의 약어(대문자) → 대상 ID
     * @param selfId    이 대상 ID(약어 겹침에서 뺀다)
     */
    public static List<Map<String, Object>> checks(Map<String, Object> v, TermDictionary dict, Map<String, Long> candAbbrs, Long selfId) {
        List<Map<String, Object>> out = new ArrayList<>();
        String action = v == null ? null : (String) v.get("action");
        if (action == null) {
            out.add(check("ACTION", false, "BLOCK", "조치가 없습니다. 유추하거나 확정 값을 넣으세요."));
            return out;
        }
        Map<Long, TermEntry> byId = new HashMap<>();
        dict.all().forEach(t -> byId.put(t.termId(), t));
        String termName = (String) v.get("termName");
        String abbr = (String) v.get("engAbbr");
        String engName = (String) v.get("engName");
        switch (action) {
            case ALIAS, SYNONYM -> {
                Long rep = (Long) v.get("repTermId");
                TermEntry t = rep == null ? null : byId.get(rep);
                out.add(check("REP_TERM", t != null, "BLOCK", t != null ? "대표 용어 「" + t.termName() + "」"
                        : rep == null ? "대표 용어가 없습니다." : "대표 용어 " + rep + " 이(가) 사전에 없습니다."));
            }
            case NEW_TERM, COMPOUND -> {
                boolean named = termName != null && !termName.isBlank();
                out.add(check("TERM_NAME", named, "BLOCK", named ? "용어명 「" + termName + "」" : "용어명이 없습니다."));
                String def = (String) v.get("definition");
                if (NEW_TERM.equals(action)) {
                    boolean defined = def != null && !def.isBlank();
                    out.add(check("DEFINITION", defined, "BLOCK", defined ? "정의 있음" : "정의가 없습니다(용어 관리 필수 칸)."));
                    String rule = abbrRuleProblem(abbr);
                    out.add(check("ABBR_RULE", rule == null, "BLOCK", rule == null ? "약어 " + abbr : rule));
                } else {
                    @SuppressWarnings("unchecked")
                    List<String> parts = (List<String>) v.getOrDefault("partAbbrs", List.of());
                    List<String> missing = parts.stream().filter(p -> dict.byAbbr(p) == null).toList();
                    boolean ok = parts.size() >= 2 && missing.isEmpty();
                    out.add(check("PARTS", ok, "BLOCK", parts.size() < 2 ? "구성 약어가 2개 이상이어야 합니다."
                            : ok ? "구성 용어 모두 등록됨" : "사전에 없는 구성 약어: " + String.join("·", missing)));
                    abbr = parts.isEmpty() ? null : String.join("_", parts);
                }
                if (abbr != null) {
                    TermEntry same = dict.byAbbr(abbr);
                    out.add(check("ABBR_DICT", same == null, "WARN", same == null ? "사전에 같은 약어 없음"
                            : "약어 " + abbr + " 이(가) 용어 「" + same.termName() + "」와 같습니다."));
                    Long other = candAbbrs == null ? null : candAbbrs.get(abbr.toUpperCase(Locale.ROOT));
                    boolean candOk = other == null || other.equals(selfId);
                    out.add(check("ABBR_CAND", candOk, "WARN", candOk ? "다른 용어 대상과 약어 겹침 없음"
                            : "약어 " + abbr + " 이(가) 다른 용어 대상(" + other + ")과 같습니다."));
                }
                if (engName != null && !engName.isBlank()) {
                    TermEntry same = dict.all().stream()
                            .filter(t -> t.engName() != null && t.engName().trim().equalsIgnoreCase(engName.trim()))
                            .findFirst().orElse(null);
                    out.add(check("ENG_NAME", same == null, "WARN", same == null ? "사전에 같은 영문명 없음"
                            : "영문명 " + engName + " 이(가) 용어 「" + same.termName() + "」와 같습니다."));
                }
            }
            default -> {
                // NOT_TERM — 검사 없음
            }
        }
        return out;
    }

    /** 단일어 약어 규칙(XV-103, D-172 결정 11) — 비지 않고 대문자·숫자만, {@code _} 없음. 맞으면 null. */
    static String abbrRuleProblem(String abbr) {
        if (abbr == null || abbr.isBlank()) {
            return "약어가 없습니다.";
        }
        if (abbr.contains("_")) {
            return "단일어 약어에는 _ 를 넣을 수 없습니다. 여러 말을 이은 약어는 조치를 합성어로 고르세요.";
        }
        if (!ABBR.matcher(abbr).matches()) {
            return "약어는 영문 대문자·숫자만 씁니다: " + abbr;
        }
        return null;
    }

    /** 막는 검사가 하나라도 걸렸는지. */
    public static boolean blocked(List<Map<String, Object>> checks) {
        return checks.stream().anyMatch(c -> "BLOCK".equals(c.get("level")) && !Boolean.TRUE.equals(c.get("ok")));
    }

    /** 걸린 검사의 문장. */
    public static String failMessage(List<Map<String, Object>> checks) {
        return String.join(" ", checks.stream().filter(c -> "BLOCK".equals(c.get("level")) && !Boolean.TRUE.equals(c.get("ok")))
                .map(c -> (String) c.get("message")).toList());
    }

    // ── 추천 합성어(설계 §8.2) ───────────────────────────────────────

    /** 열린 용어 대상 낱말이 걸린 기존 컬럼 한 행 — 낱말·COLUMN_NAME·그 행의 분해 결과. */
    public record SrcRow(String word, String columnName, Object split) {
    }

    /**
     * 추천 합성어 — 낱말이 걸린 기존 컬럼마다 COLUMN_NAME 에서 다른 낱말의 약어 조각을 빼고 남은 조각 묶음을 낱말의 약어 묶음으로 본다.
     * 묶음이 2조각 이상이고 조각이 모두 사전 용어 약어인 행만 센다(조각 끝 숫자는 뗀다). 다른 모르는 낱말이 있는 행은 누구 조각인지
     * 몰라 세지 않는다(전체 행에는 든다). 가장 많은 묶음이 전체의 {@code minRatio} 이상이고 전체가 {@code minRows} 이상이면 추천한다.
     * 걸린 행 많은 순.
     */
    public static List<Map<String, Object>> compoundSuggest(List<SrcRow> rows, TermDictionary dict, double minRatio, int minRows) {
        Map<String, String> wordByKey = new LinkedHashMap<>();
        Map<String, Integer> totals = new HashMap<>();
        Map<String, Map<String, Integer>> groups = new HashMap<>();
        for (SrcRow r : rows) {
            if (r.word() == null || r.columnName() == null) {
                continue;
            }
            String key = r.word().toUpperCase(Locale.ROOT);
            wordByKey.putIfAbsent(key, r.word());
            totals.merge(key, 1, Integer::sum);
            String group = abbrGroupOf(r.word(), r.columnName(), r.split(), dict);
            if (group != null) {
                groups.computeIfAbsent(key, k -> new HashMap<>()).merge(group, 1, Integer::sum);
            }
        }
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map.Entry<String, Map<String, Integer>> e : groups.entrySet()) {
            int total = totals.get(e.getKey());
            Map.Entry<String, Integer> best = e.getValue().entrySet().stream()
                    .min((a, b) -> b.getValue() - a.getValue() != 0 ? b.getValue() - a.getValue() : a.getKey().compareTo(b.getKey()))
                    .orElse(null);
            if (best == null || total < minRows || best.getValue() < minRatio * total) {
                continue;
            }
            List<Map<String, Object>> parts = new ArrayList<>();
            for (String p : best.getKey().split("_")) {
                TermEntry t = dict.byAbbr(p);
                Map<String, Object> pm = new LinkedHashMap<>();
                pm.put("termId", t.termId());
                pm.put("termName", t.termName());
                pm.put("abbr", t.engAbbr());
                parts.add(pm);
            }
            TermEntry existing = dict.byAbbr(best.getKey());
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("word", wordByKey.get(e.getKey()));
            m.put("abbrGroup", best.getKey());
            m.put("parts", parts);
            m.put("hitRows", best.getValue());
            m.put("totalRows", total);
            m.put("existingTermId", existing == null ? null : existing.termId());
            m.put("existingTermName", existing == null ? null : existing.termName());
            out.add(m);
        }
        out.sort((a, b) -> (Integer) b.get("hitRows") - (Integer) a.get("hitRows") != 0
                ? (Integer) b.get("hitRows") - (Integer) a.get("hitRows")
                : ((String) a.get("word")).compareTo((String) b.get("word")));
        return out;
    }

    /** 한 행에서 낱말의 약어 묶음 — 정할 수 없으면 null. */
    static String abbrGroupOf(String word, String columnName, Object split, TermDictionary dict) {
        if (!(split instanceof Map<?, ?> m) || !(m.get("tokens") instanceof List<?> tokens)) {
            return null;
        }
        List<String> pieces = new ArrayList<>();
        for (String p : columnName.toUpperCase(Locale.ROOT).split("_")) {
            String s = TRAILING_DIGITS.matcher(p).replaceAll("");
            if (!s.isEmpty()) {
                pieces.add(s);
            }
        }
        boolean found = false;
        for (Object o : tokens) {
            if (!(o instanceof Map<?, ?> t) || Boolean.TRUE.equals(t.get("numeric"))) {
                continue;
            }
            String surface = t.get("surface") == null ? null : t.get("surface").toString().trim();
            if (surface != null && surface.equalsIgnoreCase(word)) {
                found = true;
                continue;
            }
            String abbr = t.get("abbr") == null ? null : t.get("abbr").toString();
            if (abbr == null || abbr.isBlank() || abbr.contains("*")) {
                return null; // 다른 모르는 낱말 — 조각 주인을 모른다
            }
            List<String> ap = new ArrayList<>();
            for (String p : abbr.toUpperCase(Locale.ROOT).split("_")) {
                String s = TRAILING_DIGITS.matcher(p).replaceAll("");
                if (!s.isEmpty()) {
                    ap.add(s);
                }
            }
            int at = indexOf(pieces, ap);
            if (at >= 0) {
                pieces.subList(at, at + ap.size()).clear();
            }
        }
        if (!found || pieces.size() < 2) {
            return null;
        }
        for (String p : pieces) {
            if (dict.byAbbr(p) == null) {
                return null;
            }
        }
        return String.join("_", pieces);
    }

    private static int indexOf(List<String> list, List<String> sub) {
        if (sub.isEmpty()) {
            return -1;
        }
        for (int i = 0; i + sub.size() <= list.size(); i++) {
            if (list.subList(i, i + sub.size()).equals(sub)) {
                return i;
            }
        }
        return -1;
    }

    // ── 참고 사전 ───────────────────────────────────────────────────

    /** 참고 사전 머리 글자 → 칸. 「냉연 표준 단어 사전(제미나이)」 시트 MDM_Word_Dictionary 의 머리 글자를 받는다(기능설계서 §4.4). */
    static final Map<String, String> REF_HEADERS = Map.ofEntries(
            Map.entry("WORD", "WORD"), Map.entry("한글 단어명", "WORD"), Map.entry("단어", "WORD"),
            Map.entry("ENG_NAME", "ENG_NAME"), Map.entry("영문 풀네임", "ENG_NAME"), Map.entry("영문명", "ENG_NAME"),
            Map.entry("ABBR", "ABBR"), Map.entry("표준 약어", "ABBR"), Map.entry("약어", "ABBR"),
            Map.entry("CATEGORY", "CATEGORY"), Map.entry("도메인(카테고리)", "CATEGORY"), Map.entry("분류", "CATEGORY"),
            Map.entry("CLASS_WORD_YN", "CLASS_WORD_YN"), Map.entry("분류어 여부", "CLASS_WORD_YN"),
            Map.entry("SYNONYMS", "SYNONYMS"), Map.entry("금지어 / 유의어", "SYNONYMS"), Map.entry("유의어", "SYNONYMS"));

    /** 참고 사전 행 하나 → 칸 값. 단어가 비면 null(건너뜀). 분류어 여부는 Y·N 만, 나머지 값은 null. */
    public static Map<String, String> refRow(Map<String, Object> raw) {
        if (raw == null) {
            return null;
        }
        Map<String, String> out = new HashMap<>();
        raw.forEach((k, v) -> {
            String col = k == null ? null : REF_HEADERS.get(k.trim());
            if (col != null && v != null && !out.containsKey(col)) {
                String s = str(v.toString());
                if (s != null) {
                    out.put(col, s);
                }
            }
        });
        if (out.get("WORD") == null) {
            return null;
        }
        String yn = upper(out.get("CLASS_WORD_YN"));
        out.put("CLASS_WORD_YN", "Y".equals(yn) || "N".equals(yn) ? yn : null);
        return out;
    }

    /** 참고 사전 유의어 글 → 낱말 목록(쉼표·전각 쉼표로 나누고 괄호 주석을 뗀다). */
    public static List<String> refSynonyms(String synonyms) {
        if (synonyms == null) {
            return List.of();
        }
        Set<String> out = new LinkedHashSet<>();
        for (String s : synonyms.split("[,，]")) {
            String w = PAREN.matcher(s).replaceAll("").trim();
            if (!w.isEmpty()) {
                out.add(w);
            }
        }
        return List.copyOf(out);
    }

    // ── 공통 ─────────────────────────────────────────────────────────

    static String str(Object v) {
        if (v == null) {
            return null;
        }
        String s = v.toString().trim();
        return s.isEmpty() ? null : s;
    }

    static String upper(String s) {
        return s == null ? null : s.toUpperCase(Locale.ROOT);
    }

    static Long toLong(Object v) {
        if (v == null) {
            return null;
        }
        if (v instanceof Number n) {
            return n.longValue();
        }
        String s = v.toString().trim();
        if (s.isEmpty()) {
            return null;
        }
        Matcher m = Pattern.compile("-?\\d+").matcher(s);
        if (!m.matches()) {
            throw invalid("숫자가 아닙니다: " + s);
        }
        return Long.valueOf(s);
    }

    /** 숫자 목록(JSON 이 Integer 로 줄 수도 있다) → Long 목록. null·중복 뺌. */
    public static List<Long> longs(Collection<?> values) {
        if (values == null) {
            return List.of();
        }
        Set<Long> out = new LinkedHashSet<>();
        for (Object o : values) {
            Long l = toLong(o);
            if (l != null) {
                out.add(l);
            }
        }
        return List.copyOf(out);
    }
}
