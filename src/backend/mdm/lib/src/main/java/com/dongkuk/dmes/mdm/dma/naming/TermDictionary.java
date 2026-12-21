package com.dongkuk.dmes.mdm.dma.naming;

import com.dongkuk.dmes.mdm.common.naming.NamingRules;
import com.dongkuk.dmes.mdm.common.support.MdmJsonLists;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 용어 목록 → 표면형 색인·약어 색인(TSK-04-04 design.md §6.4).
 *
 * <p>표면형 = 표기(NAME) + 동의어(SYNONYM) + 별칭(ALIAS)(불변 규칙 I5). 키는 {@link NamingRules#normalizeKey}.
 * 동의어·별칭 JSON 은 D3 관대 파서로 읽는다: 문자열 원소는 끝의 {@code (시스템)} 을 떼고, 객체 원소는
 * {@code name}, 없으면 {@code term} 문자열을 쓴다. 그 밖의 모양과 파싱 오류는 조용히 건너뛴다.
 *
 * <p>숫자 틀 용어(표기에 {N}, 2026-12-18)는 표면형·약어 색인에 넣지 않고 틀 색인에 따로 둔다 — {N} 의 중괄호는 구분자라
 * 그대로 넣으면 「{N}번」이 「N번」으로 색인된다. 틀은 {@link #numberMatchAt}·{@link #byAbbrNumber} 로 찾는다.
 *
 * <p>요청마다 새로 만든다(캐시 없음, 불변 규칙 I26).
 */
public final class TermDictionary {

    private static final Pattern TRAILING_PAREN = Pattern.compile("\\s*\\([^()]*\\)\\s*$");

    /** 후보 정렬: via → senseNo → termId(불변 규칙 I6). */
    private static final Comparator<TermCandidate> CANDIDATE_ORDER = Comparator
            .comparing((TermCandidate c) -> c.via().ordinal())
            .thenComparingInt(c -> c.term().senseNo())
            .thenComparing(c -> c.term().termId(), Comparator.nullsLast(Comparator.naturalOrder()));

    private final List<TermEntry> all;
    private final Map<String, List<TermCandidate>> surfaces;
    private final Map<Long, List<String>> synonymAliasKeys;
    private final Map<String, TermEntry> abbrs;
    private final Map<String, TermEntry> engNames;
    private final int maxSurfaceLength;
    private final int maxAbbrParts;
    private final List<NameTemplate> nameTemplates;
    private final List<AbbrTemplate> abbrTemplates;

    /** 숫자 틀 표면형 — {N} 앞·뒤를 각각 정규화한 키. */
    record NameTemplate(TermEntry term, MatchVia via, String prefix, String suffix) {
    }

    /** 숫자 틀 약어 — {N} 앞·뒤(대문자, {@code _} 가 들 수 있다). */
    record AbbrTemplate(TermEntry term, String prefix, String suffix) {
    }

    /** 표면형 숫자 틀 일치 — 키 글자 수, 숫자(입력 숫자 또는 {N}), 숫자를 채운 후보(정렬·중복 제거 끝). */
    public record NumberMatch(int length, String number, List<TermCandidate> candidates) {
    }

    /** 약어 숫자 틀 일치 — 틀 용어(채우기 전)와 숫자. */
    public record AbbrNumberMatch(TermEntry template, String number) {
    }

    private TermDictionary(List<TermEntry> all, Map<String, List<TermCandidate>> surfaces,
                           Map<Long, List<String>> synonymAliasKeys, Map<String, TermEntry> abbrs,
                           Map<String, TermEntry> engNames, int maxSurfaceLength, int maxAbbrParts,
                           List<NameTemplate> nameTemplates, List<AbbrTemplate> abbrTemplates) {
        this.all = all;
        this.surfaces = surfaces;
        this.synonymAliasKeys = synonymAliasKeys;
        this.abbrs = abbrs;
        this.engNames = engNames;
        this.maxSurfaceLength = maxSurfaceLength;
        this.maxAbbrParts = maxAbbrParts;
        this.nameTemplates = nameTemplates;
        this.abbrTemplates = abbrTemplates;
    }

    public static TermDictionary of(List<TermEntry> terms) {
        List<TermEntry> all = terms == null ? List.of() : List.copyOf(terms);
        Map<String, List<TermCandidate>> raw = new HashMap<>();
        Map<Long, List<String>> synonymAliasKeys = new HashMap<>();
        Map<String, TermEntry> abbrs = new HashMap<>();
        Map<String, TermEntry> engNames = new HashMap<>();
        List<NameTemplate> nameTemplates = new ArrayList<>();
        List<AbbrTemplate> abbrTemplates = new ArrayList<>();
        int maxSurface = 0;
        int maxParts = 0;
        for (TermEntry term : all) {
            if (term.numberTemplate()) {
                addNameTemplate(nameTemplates, term.termName(), term, MatchVia.NAME);
                parseSurfaces(term.synonymsJson()).forEach(s -> addNameTemplate(nameTemplates, s, term, MatchVia.SYNONYM));
                parseSurfaces(term.aliasesJson()).forEach(s -> addNameTemplate(nameTemplates, s, term, MatchVia.ALIAS));
                synonymAliasKeys.put(term.termId(), List.of());
                AbbrTemplate abbrTemplate = abbrTemplate(term);
                if (abbrTemplate != null) {
                    abbrTemplates.add(abbrTemplate);
                    maxParts = Math.max(maxParts, NamingRules.physTokens(term.engAbbr().trim()).size());
                }
                continue;
            }
            maxSurface = Math.max(maxSurface, put(raw, NamingRules.normalizeKey(term.termName()), term, MatchVia.NAME));
            List<String> keys = new ArrayList<>();
            for (String synonym : parseSurfaces(term.synonymsJson())) {
                if (NamingRules.hasSlot(synonym)) {
                    continue; // 보통 용어의 {N} 동의어는 저장 검사가 막는다 — 옛 값은 색인하지 않는다
                }
                String key = NamingRules.normalizeKey(synonym);
                maxSurface = Math.max(maxSurface, put(raw, key, term, MatchVia.SYNONYM));
                addKey(keys, key);
            }
            for (String alias : parseSurfaces(term.aliasesJson())) {
                if (NamingRules.hasSlot(alias)) {
                    continue;
                }
                String key = NamingRules.normalizeKey(alias);
                maxSurface = Math.max(maxSurface, put(raw, key, term, MatchVia.ALIAS));
                addKey(keys, key);
            }
            synonymAliasKeys.put(term.termId(), List.copyOf(keys));
            String abbr = term.engAbbr();
            if (abbr != null && !abbr.isBlank() && !NamingRules.hasSlot(abbr)) {
                String upper = abbr.trim().toUpperCase(Locale.ROOT);
                abbrs.merge(upper, term, (a, b) -> smallerId(a, b));
                maxParts = Math.max(maxParts, NamingRules.physTokens(upper).size());
            }
            String engKey = latinKey(term.engName());
            if (!engKey.isEmpty()) {
                engNames.merge(engKey, term, (a, b) -> smallerId(a, b));
            }
        }
        Map<String, List<TermCandidate>> surfaces = new HashMap<>();
        raw.forEach((key, list) -> surfaces.put(key, dedupe(list)));
        abbrTemplates.sort(Comparator.comparing(t -> t.term().termId(), Comparator.nullsLast(Comparator.naturalOrder())));
        return new TermDictionary(all, surfaces, synonymAliasKeys, abbrs, engNames, maxSurface, maxParts,
                List.copyOf(nameTemplates), List.copyOf(abbrTemplates));
    }

    private static void addNameTemplate(List<NameTemplate> out, String surface, TermEntry term, MatchVia via) {
        if (NamingRules.slotCount(surface) != 1) {
            return;
        }
        int at = surface.indexOf(NamingRules.NUMBER_SLOT);
        String prefix = NamingRules.normalizeKey(surface.substring(0, at));
        String suffix = NamingRules.normalizeKey(surface.substring(at + NamingRules.NUMBER_SLOT.length()));
        if (!prefix.isEmpty() || !suffix.isEmpty()) {
            out.add(new NameTemplate(term, via, prefix, suffix));
        }
    }

    private static AbbrTemplate abbrTemplate(TermEntry term) {
        String abbr = term.engAbbr() == null ? "" : term.engAbbr().trim().toUpperCase(Locale.ROOT);
        if (NamingRules.slotCount(abbr) != 1) {
            return null;
        }
        int at = abbr.indexOf(NamingRules.NUMBER_SLOT);
        String prefix = abbr.substring(0, at);
        String suffix = abbr.substring(at + NamingRules.NUMBER_SLOT.length());
        return prefix.isEmpty() && suffix.isEmpty() ? null : new AbbrTemplate(term, prefix, suffix);
    }

    /** 숫자 틀 용어가 하나라도 있는지. */
    boolean hasNumberTemplates() {
        return !nameTemplates.isEmpty();
    }

    /**
     * 정규화 키의 {@code start} 에서 맞는 가장 긴 숫자 틀(2026-12-18). 틀 앞말 + 숫자(아스키 숫자 1개 이상 또는 {N}) + 틀 뒷말이다.
     * 없으면 null. 후보 용어는 {N} 을 그 숫자로 채운 사본이다.
     */
    NumberMatch numberMatchAt(String key, int start) {
        int best = 0;
        String bestNumber = null;
        List<TermCandidate> hits = new ArrayList<>();
        for (NameTemplate t : nameTemplates) {
            if (!key.startsWith(t.prefix(), start)) {
                continue;
            }
            int at = start + t.prefix().length();
            String number = numberAt(key, at);
            if (number == null || !key.startsWith(t.suffix(), at + number.length())) {
                continue;
            }
            int length = at + number.length() + t.suffix().length() - start;
            if (length > best) {
                best = length;
                bestNumber = number;
                hits.clear();
            }
            if (length == best) {
                hits.add(new TermCandidate(t.term().withNumber(number), t.via()));
            }
        }
        return best == 0 ? null : new NumberMatch(best, bestNumber, dedupe(hits));
    }

    /** {@code at} 에서 시작하는 숫자 — {N} 이면 {N}, 아스키 숫자가 이어지면 그 숫자들. 없으면 null. */
    static String numberAt(String s, int at) {
        if (s.startsWith(NamingRules.NUMBER_SLOT, at)) {
            return NamingRules.NUMBER_SLOT;
        }
        int end = at;
        while (end < s.length() && s.charAt(end) >= '0' && s.charAt(end) <= '9') {
            end++;
        }
        return end > at ? s.substring(at, end) : null;
    }

    /** 약어(대문자) 전체가 숫자 틀 약어와 맞으면 그 틀과 숫자, 아니면 null. 여러 틀이 맞으면 termId 가 작은 쪽이다. */
    public AbbrNumberMatch byAbbrNumber(String abbr) {
        if (abbr == null || abbrTemplates.isEmpty()) {
            return null;
        }
        String upper = abbr.trim().toUpperCase(Locale.ROOT);
        for (AbbrTemplate t : abbrTemplates) {
            int middle = upper.length() - t.prefix().length() - t.suffix().length();
            if (middle <= 0 || !upper.startsWith(t.prefix()) || !upper.endsWith(t.suffix())) {
                continue;
            }
            String number = upper.substring(t.prefix().length(), upper.length() - t.suffix().length());
            if (number.equals(NamingRules.NUMBER_SLOT) || number.chars().allMatch(c -> c >= '0' && c <= '9')) {
                return new AbbrNumberMatch(t.term(), number);
            }
        }
        return null;
    }

    /** 표면형 후보. 키는 정규화해서 찾는다. 정렬·termId 중복 제거가 끝난 목록이다. */
    public List<TermCandidate> candidates(String surface) {
        return surfaces.getOrDefault(NamingRules.normalizeKey(surface), List.of());
    }

    /** 이미 정규화된 키로 찾는다(분해 내부용). */
    List<TermCandidate> candidatesByKey(String key) {
        return surfaces.getOrDefault(key, List.of());
    }

    boolean hasKey(String key) {
        return surfaces.containsKey(key);
    }

    /** 약어(대소문자 무시)로 용어를 찾는다. 없으면 null. */
    public TermEntry byAbbr(String abbr) {
        if (abbr == null) {
            return null;
        }
        return abbrs.get(abbr.trim().toUpperCase(Locale.ROOT));
    }

    /** 영문명에서 영문자만 남겨 대문자로 — 「Base」·「BASE」·「base」 가 같은 키다. */
    static String latinKey(String s) {
        return s == null ? "" : s.replaceAll("[^A-Za-z]", "").toUpperCase(Locale.ROOT);
    }

    /**
     * 영문자로만 된 낱말을 대소문자 무시로 찾는다(2026-12-21, 이관 분해의 영문 낱말 통째로). 약어가 먼저, 다음이 영문명이다.
     * 「Coil」 → 약어 COIL 의 코일, 「Base」 → 약어 BASE 의 기준. 없으면 null.
     */
    public TermEntry byLatinWord(String word) {
        String key = latinKey(word);
        if (key.isEmpty()) {
            return null;
        }
        TermEntry byAbbr = abbrs.get(key);
        return byAbbr != null ? byAbbr : engNames.get(key);
    }

    /** 용어의 동의어·별칭 정규화 키. */
    public List<String> synonymAliasKeys(TermEntry term) {
        return synonymAliasKeys.getOrDefault(term.termId(), List.of());
    }

    public Set<String> usedAbbrUpper() {
        return Collections.unmodifiableSet(new HashSet<>(abbrs.keySet()));
    }

    public List<TermEntry> all() {
        return all;
    }

    public int maxSurfaceLength() {
        return maxSurfaceLength;
    }

    public int maxAbbrParts() {
        return maxAbbrParts;
    }

    /**
     * 용어의 별칭 낱말(끝의 {@code (시스템)} 을 뗀 것, 등록 순서). 화면 「사용할 말」 후보에 쓴다(D-170). 2026-12-21 부터 MES 안 다른 말은
     * 별칭 칸에 있다(전에는 동의어 칸).
     */
    public static List<String> aliasWords(TermEntry term) {
        return term == null ? List.of() : parseSurfaces(term.aliasesJson());
    }

    /** D3 관대 파서 — 동의어·별칭 JSON 에서 표면형 문자열만 뽑는다. */
    static List<String> parseSurfaces(String json) {
        List<String> out = new ArrayList<>();
        for (JsonNode element : MdmJsonLists.readArrayElements(json)) {
            String text = null;
            if (element.isTextual()) {
                text = element.asText();
            } else if (element.isObject()) {
                JsonNode name = element.get("name");
                if (name == null || !name.isTextual()) {
                    name = element.get("term");
                }
                if (name != null && name.isTextual()) {
                    text = name.asText();
                }
            }
            if (text != null) {
                String stripped = TRAILING_PAREN.matcher(text).replaceFirst("").trim();
                if (!stripped.isEmpty()) {
                    out.add(stripped);
                }
            }
        }
        return out;
    }

    private static int put(Map<String, List<TermCandidate>> index, String key, TermEntry term, MatchVia via) {
        if (key.isEmpty()) {
            return 0;
        }
        index.computeIfAbsent(key, k -> new ArrayList<>()).add(new TermCandidate(term, via));
        return key.length();
    }

    private static void addKey(List<String> keys, String key) {
        if (!key.isEmpty() && !keys.contains(key)) {
            keys.add(key);
        }
    }

    private static List<TermCandidate> dedupe(List<TermCandidate> list) {
        List<TermCandidate> sorted = new ArrayList<>(list);
        sorted.sort(CANDIDATE_ORDER);
        Map<Long, TermCandidate> byId = new LinkedHashMap<>();
        Set<TermCandidate> noId = new LinkedHashSet<>();
        for (TermCandidate candidate : sorted) {
            Long id = candidate.term().termId();
            if (id == null) {
                noId.add(candidate);
            } else {
                byId.putIfAbsent(id, candidate);
            }
        }
        List<TermCandidate> out = new ArrayList<>(byId.values());
        out.addAll(noId);
        return List.copyOf(out);
    }

    private static TermEntry smallerId(TermEntry a, TermEntry b) {
        if (a.termId() == null) {
            return b;
        }
        if (b.termId() == null) {
            return a;
        }
        return a.termId() <= b.termId() ? a : b;
    }
}
