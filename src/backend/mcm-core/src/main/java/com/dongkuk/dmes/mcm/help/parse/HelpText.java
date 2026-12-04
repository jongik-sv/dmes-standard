package com.dongkuk.dmes.mcm.help.parse;

import java.util.regex.Pattern;

/** 글자 다듬기 — 공백 판정을 생성기(JS)의 {@code \s}·{@code trim} 과 맞춘다(U+00A0·U+3000·U+FEFF 포함). */
final class HelpText {

    /** 정규식 글자 모음 안에 쓰는 공백 글자들. */
    static final String WS_CLASS = "\\s\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff";
    static final Pattern WHITESPACE = Pattern.compile("[" + WS_CLASS + "]+");
    private static final Pattern HEAD = Pattern.compile("\\A[" + WS_CLASS + "]+");

    private HelpText() {}

    static String trim(String s) {
        return trimEnd(HEAD.matcher(s).replaceFirst(""));
    }

    static String trimEnd(String s) {
        int end = s.length();
        while (end > 0 && WHITESPACE.matcher(s.substring(end - 1, end)).matches()) end--;
        return s.substring(0, end);
    }

    /** BOM 을 빼고 CRLF 를 LF 로. */
    static String normalize(String s) {
        String noBom = s.startsWith("﻿") ? s.substring(1) : s;
        return noBom.replace("\r\n", "\n");
    }
}
