package com.dongkuk.dmes.mdm.dma.support;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * 동의어 표기 비교 열쇠 — 동의어는 {@code 배치(ERP)} 처럼 끝에 쓰는 시스템을 괄호로 붙인다. 겹침 판정은 이 괄호를 떼고 대소문자를
 * 무시한 말로 한다(결정 4·8, 2026-12-17).
 *
 * <p>떼는 규칙은 컬럼 이름 사전({@code naming.TermDictionary.parseSurfaces})과 같다: 끝의 괄호 하나({@code \s*\([^()]*\)\s*$})를
 * 한 번 떼고 앞뒤 공백을 지운다. 그쪽 메서드는 패키지 안에서만 보여 여기 따로 둔다.
 */
public final class TermSurfaces {

    private static final Pattern TRAILING_PAREN = Pattern.compile("\\s*\\([^()]*\\)\\s*$");

    private TermSurfaces() {
    }

    /** 끝의 {@code (시스템)} 을 뗀 말. null 이면 빈 글. */
    public static String strip(String text) {
        return text == null ? "" : TRAILING_PAREN.matcher(text).replaceFirst("").trim();
    }

    /** 비교 열쇠 — 괄호를 떼고 대문자로 바꾼 말. 빈 글이면 비교하지 않는다. */
    public static String key(String text) {
        return strip(text).toUpperCase(Locale.ROOT);
    }
}
