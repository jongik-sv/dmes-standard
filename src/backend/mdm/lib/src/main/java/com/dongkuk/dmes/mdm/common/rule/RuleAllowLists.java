package com.dongkuk.dmes.mdm.common.rule;

import com.dongkuk.dmes.mdm.common.dictionary.DomainJson;
import java.math.BigDecimal;
import java.util.List;
import java.util.Objects;

/**
 * 열 허용 값({@code TB_MDM_RULE_VAR.ALLOW_LIST}, 2026-12-02) — 도메인 없이 열마다 고를 값 목록. 저장 모양은 문자열 JSON 배열이고 비면 제한 없음.
 * 표 칸 값이 목록 밖이면 표 저장을 거부한다(원장 검사 {@code AllowListCheck}). 숫자 열은 값으로 비교한다(1.0 = 1).
 */
public final class RuleAllowLists {

    private RuleAllowLists() {
    }

    /** 저장 JSON → 값 목록. null·빈 배열은 빈 목록(제한 없음). */
    public static List<String> parse(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        return DomainJson.readList(json).stream().filter(Objects::nonNull).map(String::valueOf).toList();
    }

    /** {@code value} 가 목록에 있는가. NUMBER 는 값 비교, 그 밖은 글자 그대로. */
    public static boolean contains(List<String> allowed, String value, String dataType) {
        if ("NUMBER".equals(dataType)) {
            BigDecimal v = number(value);
            return v != null && allowed.stream().map(RuleAllowLists::number).anyMatch(a -> a != null && a.compareTo(v) == 0);
        }
        return allowed.contains(value);
    }

    private static BigDecimal number(String s) {
        try {
            return s == null ? null : new BigDecimal(s.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
