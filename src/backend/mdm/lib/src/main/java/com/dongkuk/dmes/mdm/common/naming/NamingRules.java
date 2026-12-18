package com.dongkuk.dmes.mdm.common.naming;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/** 명명 규칙 상수·정규화 유틸(TSK-04-04 design.md §6.3). */
public final class NamingRules {

    /** 미등록·약어 없는 자리(불변 규칙 I1). 글자 그대로 {@code ***} 다. */
    public static final String PLACEHOLDER = "***";

    /** 덩어리 구분자 — 공백과 한글 음절·영숫자 밖의 모든 문자(불변 규칙 I4). */
    public static final Pattern CHUNK_SEPARATOR = Pattern.compile("[^가-힣A-Za-z0-9]+");

    public static final Pattern STD_PHYS_NAME = Pattern.compile("^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$");
    public static final Pattern ENG_ABBR = STD_PHYS_NAME;
    public static final Pattern TERM_NAME = Pattern.compile("^[가-힣A-Za-z0-9]+$");

    /**
     * 숫자 자리(2026-12-18 결정). 용어의 표기·약어에 한 번씩 넣으면 숫자 틀 용어가 된다 — 「{N}번」(NO{N}) 하나로 1번 → NO1,
     * 12번 → NO12 를 만든다. 오라클 식별자에 쓸 수 없는 글자라 틀이 DDL 로 새면 ORA-00911 로 바로 실패한다.
     */
    public static final String NUMBER_SLOT = "{N}";

    /** 컬럼 사전 물리명 — 표준 물리명에 숫자 자리 {N} 을 허용한다(여러 번 가능). 룰·세트 ID 는 {@link #STD_PHYS_NAME} 그대로다. */
    public static final Pattern COLUMN_PHYS_NAME = Pattern.compile("^[A-Z](?:[A-Z0-9]|\\{N\\})*(?:_(?:[A-Z0-9]|\\{N\\})+)*$");

    public static final int LABEL_LONG_MAX = 24;
    public static final int LABEL_MID_MAX = 12;
    public static final int LABEL_SHORT_MAX = 6;
    public static final int COLUMN_NAME_MAX = 100;
    /** 물리명·시스템 필드명·기본값·REF_TARGET·REF_CATE_ID·TRANSFORM. */
    public static final int CODE_MAX = 50;
    public static final int TERM_NAME_MAX = 100;
    public static final int CONTEXT_MAX = 100;
    public static final int ENG_NAME_MAX = 100;
    /**
     * 컬럼 설명·활용처 메모(D-150). 메모 위젯 {@code WidgetMemoService.CONTENT_MAX} 와 같은 값이다. 다른 칸처럼 {@link #length}(코드 포인트)로
     * 소독 전 원문을 센다 — 큰 입력은 소독기에 닿기 전에 거른다. 소독 결과는 엔티티 때문에 조금 길어질 수 있다(칸은 TEXT 라 문제없다).
     */
    public static final int DESCRIPTION_MAX = 20_000;

    private NamingRules() {
    }

    /** 구분자 문자를 모두 없애고 영문 대문자화한 비교 키. null 은 빈 문자열. */
    public static String normalizeKey(String s) {
        if (s == null) {
            return "";
        }
        return CHUNK_SEPARATOR.matcher(s).replaceAll("").toUpperCase(Locale.ROOT);
    }

    /** 트림 + 연속 공백을 한 칸으로. null 은 빈 문자열. */
    public static String normalizeLogicalName(String s) {
        if (s == null) {
            return "";
        }
        return s.trim().replaceAll("\\s+", " ");
    }

    /** 숫자 자리 {N} 개수. null 은 0. */
    public static int slotCount(String s) {
        if (s == null) {
            return 0;
        }
        int n = 0;
        for (int i = s.indexOf(NUMBER_SLOT); i >= 0; i = s.indexOf(NUMBER_SLOT, i + NUMBER_SLOT.length())) {
            n++;
        }
        return n;
    }

    /** 숫자 자리 {N} 이 들어 있는지. */
    public static boolean hasSlot(String s) {
        return s != null && s.contains(NUMBER_SLOT);
    }

    /**
     * 숫자 틀 용어 검사(2026-12-18). 문제가 없으면 null, 있으면 화면에 보일 문장 하나.
     * <ul>
     *   <li>중괄호는 {N} 모양으로만 쓴다.</li>
     *   <li>표기·약어에 {N} 은 한 번씩, 둘 다 넣거나 둘 다 뺀다. 숫자 틀 용어는 약어가 필요하다.</li>
     *   <li>{N} 만으로는 용어가 아니다(앞뒤에 말), {N} 바로 앞뒤에 숫자를 두지 않는다(숫자가 어디까지인지 모른다).</li>
     *   <li>숫자 틀 용어의 동의어·별칭은 {N} 을 한 번 넣고, 보통 용어의 동의어·별칭에는 {N} 을 넣지 않는다.</li>
     * </ul>
     */
    public static String numberSlotProblem(String termName, String engAbbr, List<String> synonyms, List<String> aliases) {
        List<String> others = new ArrayList<>();
        if (synonyms != null) {
            others.addAll(synonyms);
        }
        if (aliases != null) {
            others.addAll(aliases);
        }
        List<String> all = new ArrayList<>();
        all.add(termName);
        all.add(engAbbr);
        all.addAll(others);
        for (String s : all) {
            if (s != null && s.replace(NUMBER_SLOT, "").matches(".*[{}].*")) {
                return "숫자 자리는 {N} 으로만 씁니다(「" + s + "」).";
            }
        }
        boolean template = hasSlot(termName);
        if (slotCount(termName) > 1 || slotCount(engAbbr) > 1) {
            return "숫자 자리 {N} 은 용어 하나에 한 번만 씁니다.";
        }
        if (template && (engAbbr == null || engAbbr.isBlank())) {
            return "숫자 틀 용어는 약어가 필요합니다(예: 「{N}번」 → NO{N}).";
        }
        if (engAbbr != null && !engAbbr.isBlank() && template != hasSlot(engAbbr)) {
            return "표기와 약어에 {N} 을 함께 넣거나 둘 다 빼세요.";
        }
        if (!template) {
            for (String s : others) {
                if (hasSlot(s)) {
                    return "{N} 은 숫자 틀 용어에만 씁니다(「" + s + "」). 표기와 약어에도 {N} 을 넣으세요.";
                }
            }
            return null;
        }
        List<String> templates = new ArrayList<>(List.of(termName, engAbbr));
        for (String s : others) {
            if (slotCount(s) != 1) {
                return "숫자 틀 용어의 동의어·별칭에도 {N} 을 한 번 넣으세요(「" + s + "」).";
            }
            templates.add(s);
        }
        for (String s : templates) {
            if (s.replace(NUMBER_SLOT, "").isBlank()) {
                return "{N} 만으로는 용어가 될 수 없습니다. 앞이나 뒤에 말을 붙이세요(예: {N}번).";
            }
            int at = s.indexOf(NUMBER_SLOT);
            int after = at + NUMBER_SLOT.length();
            if ((at > 0 && Character.isDigit(s.charAt(at - 1))) || (after < s.length() && Character.isDigit(s.charAt(after)))) {
                return "{N} 바로 앞뒤에는 숫자를 둘 수 없습니다(「" + s + "」).";
            }
        }
        return null;
    }

    /** 글자 수 = code point 수. null 은 0. */
    public static int length(String s) {
        return s == null ? 0 : s.codePointCount(0, s.length());
    }

    /** 물리명을 {@code _} 로 나눈 대문자 조각(빈 조각 제외). */
    public static List<String> physTokens(String s) {
        List<String> tokens = new ArrayList<>();
        if (s == null) {
            return tokens;
        }
        for (String part : s.split("_")) {
            String trimmed = part.trim();
            if (!trimmed.isEmpty()) {
                tokens.add(trimmed.toUpperCase(Locale.ROOT));
            }
        }
        return tokens;
    }
}
