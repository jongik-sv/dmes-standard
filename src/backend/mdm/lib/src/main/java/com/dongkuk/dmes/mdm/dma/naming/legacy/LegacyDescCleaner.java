package com.dongkuk.dmes.mdm.dma.naming.legacy;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 기존 컬럼 설명 다듬기(기존 컬럼 이관 설계 §7.1, {@code CLEAN_CMT}). 분해 엔진에 넣기 전에 설명의 겉모양만 고친다.
 *
 * <p>규칙은 아래 순서로 적용한다. 원문은 호출하는 쪽이 따로 보관한다.
 * <ol>
 *   <li>깨진 글자 떼기: 깨진 글자(U+FFFD)가 든 낱말을 뺀다. 인코딩이 깨진 설명은 되살릴 수 없다.</li>
 *   <li>첫 줄만 남기기: 여러 줄 설명은 첫 줄만 쓴다.</li>
 *   <li>괄호 떼기: {@code (mm)}·{@code [참고]} 같은 괄호 주석을 뺀다(겹친 괄호 포함). 닫히지 않은 괄호는 끝까지 뺀다.
 *       괄호 안이 숫자뿐이면 숫자를 남긴다(괄호 숫자 풀기, {@code TEMP(1)} → {@code TEMP 1}).
 *       설명 전체가 괄호 안이면 괄호 글자만 뺀다(괄호 풀기).</li>
 *   <li>코드 목록 떼기: 괄호 없이 붙은 코드 값 목록({@code 구분 T:강제종결 X:전환종결})을 뺀다.</li>
 *   <li>번호 바꾸기: {@code #숫자} → {@code 번호숫자}. 앞 낱말에 붙은 {@code FLT#1} 은 {@code FLT 번호1} 이다.</li>
 *   <li>꼬리표 분리: 끝의 {@code _L2} 같은 꼬리표(밑줄 + 영문 대문자 1~2글자 + 숫자 1~2글자)를 낱말 하나로 띄운다.
 *       꼬리표 안의 숫자 경계는 띄우지 않는다({@code L2} 그대로). {@code _DS}·{@code _MAX} 같은 낱말은 밑줄 띄우기로 띄운다.</li>
 *   <li>영문 낱말 분리: 빗금 약어 잇기({@code D/S} → {@code DS}), 밑줄 띄우기, 낙타 표기 띄우기({@code FurnaceStartTime} →
 *       {@code Furnace Start Time}), 한영 경계 띄우기({@code SPM사용여부} → {@code SPM 사용여부}),
 *       숫자 경계 띄우기({@code Std2Oven} → {@code Std 2 Oven}). 한글과 숫자 사이는 띄우지 않는다({@code 번호1}·{@code 1급}).</li>
 *   <li>공백 정리·앞뒤 기호 떼기: 탭·줄바꿈·겹친 빈칸을 한 칸으로 하고, 앞뒤의 기호({@code ,}·{@code %} 등)를 뺀다.</li>
 * </ol>
 * 붙여 쓴 한글의 띄어쓰기 경계 제안(§7.1 규칙 5)은 LLM 몫이라 여기서 하지 않는다.
 *
 * <p>{@link CleanResult#appliedRules()} 는 실제로 글자를 바꾼 규칙의 이름이다(적용 순서, 중복 없음).
 * 공백 정리는 원문의 공백이 고르지 않을 때만 넣는다. 다른 규칙이 넣은 빈칸을 정리한 것은 넣지 않는다.
 */
public final class LegacyDescCleaner {

    public static final String RULE_BROKEN = "깨진 글자 떼기";
    public static final String RULE_FIRST_LINE = "첫 줄만 남기기";
    public static final String RULE_CODE_LIST = "코드 목록 떼기";
    public static final String RULE_BRACKET = "괄호 떼기";
    public static final String RULE_BRACKET_NUMBER = "괄호 숫자 풀기";
    public static final String RULE_BRACKET_UNWRAP = "괄호 풀기";
    public static final String RULE_HASH_NUMBER = "번호 바꾸기";
    public static final String RULE_TAG = "꼬리표 분리";
    public static final String RULE_SLASH_ABBR = "빗금 약어 잇기";
    public static final String RULE_UNDERSCORE = "밑줄 띄우기";
    public static final String RULE_CAMEL = "낙타 표기 띄우기";
    public static final String RULE_HANGUL_LATIN = "한영 경계 띄우기";
    public static final String RULE_DIGIT = "숫자 경계 띄우기";
    public static final String RULE_SPACE = "공백 정리";
    public static final String RULE_EDGE = "앞뒤 기호 떼기";

    /** 다듬은 설명과 적용한 규칙 이름. */
    public record CleanResult(String cleaned, List<String> appliedRules) {
    }

    private static final char BROKEN = '\uFFFD';
    private static final String OPENERS = "([（［";
    private static final String CLOSERS = ")]）］";

    /** 공백 — 자바 {@code \s} 에 없는 전각 빈칸·줄 바꿈 없는 빈칸도 넣는다. */
    private static final Pattern SPACES = Pattern.compile("[\\s\\u3000\\u00A0]+");
    private static final Pattern UNEVEN_SPACE = Pattern.compile("[\\t\\n\\r\\u3000\\u00A0]|\\s{2,}|^\\s|\\s$");
    private static final Pattern HASH_NUMBER = Pattern.compile("#\\s*(\\d+)");
    private static final Pattern TAG = Pattern.compile("(?<=[^\\s_])_([A-Z]{1,2}[0-9]{1,2})\\s*$");
    /** 한 글자 / 한 글자 약어(D/S·I/F). 세 글자 넘게 이은 {@code V/H/C/M} 은 값 나열이라 잇지 않는다. */
    private static final Pattern SLASH_ABBR = Pattern.compile("(?<![A-Za-z0-9/])([A-Za-z])/([A-Za-z])(?![A-Za-z0-9/])");
    /**
     * 괄호 없이 붙은 코드 값 목록 — 앞 설명 뒤의 「T:강제종결 X:전환종결」. 1~3글자 코드 + 쌍점(또는 =)부터 끝까지다.
     * 코드 앞은 빈칸이거나 한글이다(「구분E:ERP」).
     */
    private static final Pattern CODE_LIST = Pattern.compile("(?:(?<=\\S)\\s+|(?<=[가-힣]))[A-Za-z0-9]{1,3}\\s*[:=].*$");
    private static final Pattern CAMEL = Pattern.compile("(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])");
    private static final Pattern HANGUL_LATIN = Pattern.compile("(?<=[가-힣])(?=[A-Za-z])|(?<=[A-Za-z])(?=[가-힣])");
    private static final Pattern LATIN_DIGIT = Pattern.compile("(?<=[A-Za-z])(?=[0-9])|(?<=[0-9])(?=[A-Za-z])");
    /** 앞뒤에서 뺄 기호 — 한글·영숫자가 아니고, 분해 엔진이 쓰는 따옴표·숫자 자리({N})도 아닌 글자. */
    private static final Pattern EDGE = Pattern.compile("^[^가-힣A-Za-z0-9{\"'「]+|[^가-힣A-Za-z0-9}\"'」]+$");

    private LegacyDescCleaner() {
    }

    /** 설명 하나를 다듬는다. null·빈 설명은 빈 문자열과 빈 규칙 목록이다. */
    public static CleanResult clean(String raw) {
        if (raw == null || raw.isBlank()) {
            return new CleanResult("", List.of());
        }
        Set<String> rules = new LinkedHashSet<>();
        String s = dropBrokenWords(raw, rules);
        s = firstLine(s, rules);
        s = stripBrackets(s, rules);
        s = replace(s, CODE_LIST, "", RULE_CODE_LIST, rules);
        s = replace(s, HASH_NUMBER, " 번호$1 ", RULE_HASH_NUMBER, rules);

        String tag = null;
        Matcher tagMatch = TAG.matcher(s);
        if (tagMatch.find()) {
            tag = tagMatch.group(1);
            s = s.substring(0, tagMatch.start());
            rules.add(RULE_TAG);
        }
        s = replace(s, SLASH_ABBR, "$1$2", RULE_SLASH_ABBR, rules);
        if (s.indexOf('_') >= 0) {
            s = s.replace('_', ' ');
            rules.add(RULE_UNDERSCORE);
        }
        s = replace(s, CAMEL, " ", RULE_CAMEL, rules);
        s = replace(s, HANGUL_LATIN, " ", RULE_HANGUL_LATIN, rules);
        s = replace(s, LATIN_DIGIT, " ", RULE_DIGIT, rules);
        if (tag != null) {
            s = s + " " + tag;
        }

        if (UNEVEN_SPACE.matcher(raw).find()) {
            rules.add(RULE_SPACE);
        }
        s = SPACES.matcher(s).replaceAll(" ").trim();
        s = replace(s, EDGE, "", RULE_EDGE, rules).trim();
        return new CleanResult(s, List.copyOf(rules));
    }

    /** 바뀐 글자가 있을 때만 규칙 이름을 남긴다. */
    private static String replace(String s, Pattern pattern, String replacement, String rule, Set<String> rules) {
        Matcher m = pattern.matcher(s);
        if (!m.find()) {
            return s;
        }
        String out = m.replaceAll(replacement);
        if (!out.equals(s)) {
            rules.add(rule);
        }
        return out;
    }

    /** 깨진 글자가 든 낱말(빈칸으로 나눈 조각)을 뺀다. */
    private static String dropBrokenWords(String s, Set<String> rules) {
        if (s.indexOf(BROKEN) < 0) {
            return s;
        }
        rules.add(RULE_BROKEN);
        List<String> kept = new ArrayList<>();
        for (String word : SPACES.split(s.trim())) {
            if (word.indexOf(BROKEN) < 0) {
                kept.add(word);
            }
        }
        return String.join(" ", kept);
    }

    /** 여러 줄 설명은 첫 줄(빈 줄 제외)만 남긴다. 둘째 줄부터는 대개 코드 값 설명이다. */
    private static String firstLine(String s, Set<String> rules) {
        String[] lines = s.strip().split("\\R");
        if (lines.length <= 1) {
            return s;
        }
        rules.add(RULE_FIRST_LINE);
        return lines[0];
    }

    /**
     * 괄호 주석을 뺀다. 뺀 자리에는 빈칸을 둬 앞뒤 낱말이 붙지 않게 한다({@code 경도(HL)CTR2} → {@code 경도 CTR2}).
     * 여는 괄호와 닫는 괄호의 종류는 따지지 않는다. 짝 없는 닫는 괄호는 빈칸으로 바꾼다.
     */
    private static String stripBrackets(String s, Set<String> rules) {
        StringBuilder out = new StringBuilder();
        StringBuilder inner = new StringBuilder();
        int depth = 0;
        boolean stripped = false;
        boolean number = false;
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            if (OPENERS.indexOf(ch) >= 0) {
                if (depth > 0) {
                    inner.append(ch);
                }
                depth++;
                continue;
            }
            if (CLOSERS.indexOf(ch) >= 0) {
                if (depth == 0) {
                    out.append(' ');
                    stripped = true;
                    continue;
                }
                depth--;
                if (depth > 0) {
                    inner.append(ch);
                    continue;
                }
                String content = inner.toString().trim();
                inner.setLength(0);
                if (!content.isEmpty() && content.chars().allMatch(c -> c >= '0' && c <= '9')) {
                    out.append(' ').append(content).append(' ');
                    number = true;
                } else {
                    out.append(' ');
                    stripped = true;
                }
                continue;
            }
            if (depth > 0) {
                inner.append(ch);
            } else {
                out.append(ch);
            }
        }
        if (depth > 0) {
            stripped = true; // 닫히지 않은 괄호 — 여는 괄호부터 끝까지 뺀다
        }
        if (!stripped && !number) {
            return s;
        }
        if (out.toString().isBlank()) {
            // 설명 전체가 괄호 안이다 — 괄호 글자만 뺀다.
            StringBuilder unwrapped = new StringBuilder();
            for (int i = 0; i < s.length(); i++) {
                char ch = s.charAt(i);
                unwrapped.append(OPENERS.indexOf(ch) >= 0 || CLOSERS.indexOf(ch) >= 0 ? ' ' : ch);
            }
            rules.add(RULE_BRACKET_UNWRAP);
            return unwrapped.toString();
        }
        if (stripped) {
            rules.add(RULE_BRACKET);
        }
        if (number) {
            rules.add(RULE_BRACKET_NUMBER);
        }
        return out.toString();
    }
}
