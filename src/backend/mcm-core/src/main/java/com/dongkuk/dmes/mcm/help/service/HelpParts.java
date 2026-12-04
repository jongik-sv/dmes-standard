package com.dongkuk.dmes.mcm.help.service;

import java.util.ArrayList;
import java.util.List;

/** 긴 글을 줄 단위 조각으로 나눈다. 조각은 끝의 「이어서: …」 줄을 넣어 상한을 넘지 않는다. */
final class HelpParts {

    static final String NEXT = "이어서: ";

    private HelpParts() {}

    /** @param ref 조각 번호를 뺀 주소 */
    static List<String> split(String text, String ref, int limit) {
        List<String> out = new ArrayList<>();
        String rest = text;
        while (rest.length() > limit) {
            String pointer = "\n" + NEXT + ref + "~" + (out.size() + 2);
            int budget = limit - pointer.length();
            if (budget < 1) throw new IllegalArgumentException("주소가 상한보다 깁니다");
            int eol = rest.lastIndexOf('\n', budget);
            int cut = eol > 0 ? eol : hardCut(rest, budget);
            out.add(rest.substring(0, cut) + pointer);
            rest = rest.substring(eol > 0 ? cut + 1 : cut);
        }
        out.add(rest);
        return out;
    }

    /** 카드처럼 이어 읽지 않는 글 — 넘치면 줄 단위로 자르고 이어 볼 주소를 적는다. */
    static String clip(String text, String ref, int limit) {
        if (text.length() <= limit) return text;
        String pointer = "\n" + NEXT + ref;
        int budget = limit - pointer.length();
        int eol = text.lastIndexOf('\n', budget);
        return text.substring(0, eol > 0 ? eol : hardCut(text, budget)) + pointer;
    }

    /** 한 줄이 상한보다 길면 글자 수로 자른다(짝 글자는 가르지 않는다). */
    private static int hardCut(String text, int budget) {
        return budget > 1 && Character.isHighSurrogate(text.charAt(budget - 1)) ? budget - 1 : budget;
    }
}
