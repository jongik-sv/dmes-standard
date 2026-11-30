/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: 역할 이름 금지어 경고(D23). FE roleRules.ts 와 같은 목록 — 한쪽을 고치면 다른 쪽도 고친다
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 막지 않는 경고만 만든다. */
public final class RoleNameRules {

    static final List<String> NAME_WORDS = List.of("복사", "사본", "(신)", "(옛)");

    private static final Pattern TRAILING_DIGITS = Pattern.compile("[0-9]+$");

    private RoleNameRules() {
    }

    /** 이름에 걸린 것들 = 든 금지어(목록 순) 다음에 끝 숫자. 걸린 것이 없거나 이름이 없으면 빈 목록. 앞뒤 공백은 뺀다. */
    public static List<String> check(String roleNm) {
        List<String> out = new ArrayList<>();
        if (roleNm == null) {
            return out;
        }
        String name = roleNm.trim();
        for (String word : NAME_WORDS) {
            if (name.contains(word)) {
                out.add(word);
            }
        }
        Matcher digits = TRAILING_DIGITS.matcher(name);
        if (digits.find()) {
            out.add(digits.group());
        }
        return out;
    }
}
