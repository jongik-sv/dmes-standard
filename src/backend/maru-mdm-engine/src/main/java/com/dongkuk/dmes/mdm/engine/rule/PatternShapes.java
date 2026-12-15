package com.dongkuk.dmes.mdm.engine.rule;

import java.util.ArrayList;
import java.util.List;

/**
 * {@code =}·{@code <>} 패턴(코드 변수가 아닌 STRING 의 EQ·NE 값) 모양 판정 — m-mdm {@code src/evalex/pattern.ts} 의 {@code tokenize}·{@code classify}·{@code succ} 이식
 * (TSK-08-02 design §2.1-E, TS 가 정본). 분석기가 풀지 않는 모양은 {@link #OTHER} 로 묶는다.
 */
final class PatternShapes {

    private PatternShapes() {}

    /** 접은 뒤 {@code %} 개수 상한(TS {@code MAX_PATTERN_WILDCARDS}). */
    static final int MAX_PATTERN_WILDCARDS = 3;

    private static final Object ANY_SEQ = new Object();
    private static final Object ANY_ONE = new Object();

    /** 저장 시 검사가 막는 패턴(홀로 선 {@code \}, 접은 뒤 {@code %} 가 3 개 초과). */
    static final class PatternRejected extends RuntimeException {
        PatternRejected(String message) {
            super(message);
        }
    }

    static final int EXACT = 0;
    static final int PREFIX = 1;
    static final int OTHER = 2;
    /** {@code %} 단독 — NULL·빈 문자열이 아닌 모든 값. */
    static final int ANY = 3;
    /** 앞 글자(없어도 된다) 뒤에 {@code _}·{@code %} 만 온다 — {@code lit} 으로 시작하고 글자 수가 정해진 범위인 값. */
    static final int LENGTH = 4;

    /** 모양. kind 는 {@link #EXACT}·{@link #PREFIX}·{@link #OTHER}·{@link #ANY}·{@link #LENGTH}(enum 으로 두지 않는다 — ValueSets 주석). */
    static final class Shape {
        final int kind;
        final String lit;
        /** {@link #LENGTH} 만 쓴다 — 글자 수(코드 포인트) 범위. 위 끝이 없으면 {@link ValueSets#NO_MAX}. */
        final int minLen;
        final int maxLen;

        Shape(int kind, String lit) {
            this(kind, lit, 0, ValueSets.NO_MAX);
        }

        Shape(int kind, String lit, int minLen, int maxLen) {
            this.kind = kind;
            this.lit = lit;
            this.minLen = minLen;
            this.maxLen = maxLen;
        }
    }

    /** 토큰화: {@code \%}·{@code \_}·{@code \\} 는 글자, 그 밖의 {@code \x} 와 끝의 {@code \} 는 거부. 인접 글자는 합치고 연속 {@code %} 는 접는다. */
    static List<Object> tokenize(String p) {
        List<Object> out = new ArrayList<>();
        StringBuilder lit = new StringBuilder();
        for (int i = 0; i < p.length(); i++) {
            char c = p.charAt(i);
            if (c == '\\') {
                char n = i + 1 < p.length() ? p.charAt(i + 1) : 0;
                if (i + 1 >= p.length() || (n != '%' && n != '_' && n != '\\')) {
                    throw new PatternRejected("홀로 선 \\ 는 쓸 수 없다: " + p);
                }
                lit.append(n);
                i++;
            } else if (c == '%') {
                flush(out, lit);
                if (out.isEmpty() || out.get(out.size() - 1) != ANY_SEQ) {
                    out.add(ANY_SEQ);
                }
            } else if (c == '_') {
                flush(out, lit);
                out.add(ANY_ONE);
            } else {
                lit.append(c);
            }
        }
        flush(out, lit);
        return out;
    }

    private static void flush(List<Object> out, StringBuilder lit) {
        if (!lit.isEmpty()) {
            out.add(lit.toString());
        }
        lit.setLength(0);
    }

    /** 모양 판정. {@code %}·{@code _} 가 없으면 {@code \} 도 글자인 정확 일치다(D-165). 거부 대상이면 {@link PatternRejected}. */
    static Shape classify(String p) {
        if (!CellTextGenerator.hasPatternChar(p)) {
            return new Shape(EXACT, p);
        }
        List<Object> t = tokenize(p);
        if (t.size() == 1 && t.get(0) == ANY_SEQ) {
            return new Shape(ANY, null);
        }
        if (t.stream().filter(x -> x == ANY_SEQ).count() > MAX_PATTERN_WILDCARDS) {
            throw new PatternRejected("% 가 " + MAX_PATTERN_WILDCARDS + " 개를 넘는다: " + p);
        }
        if (t.stream().allMatch(x -> x instanceof String)) {
            return new Shape(EXACT, t.isEmpty() ? "" : (String) t.get(0));
        }
        if (t.size() == 2 && t.get(0) instanceof String s && t.get(1) == ANY_SEQ) {
            return new Shape(PREFIX, s);
        }
        return lengthShape(t);
    }

    /** 앞 글자 뒤가 {@code _}·{@code %} 뿐이면 글자 수 범위로 푼다({@code M_____} → M 으로 시작하는 6글자). 아니면 {@link #OTHER}. */
    private static Shape lengthShape(List<Object> t) {
        String lit = t.get(0) instanceof String s ? s : "";
        List<Object> rest = lit.isEmpty() ? t : t.subList(1, t.size());
        if (rest.stream().anyMatch(x -> x instanceof String)) {
            return new Shape(OTHER, null);
        }
        boolean open = rest.contains(ANY_SEQ);
        int min = lit.codePointCount(0, lit.length()) + (int) rest.stream().filter(x -> x == ANY_ONE).count();
        if (open && lit.isEmpty() && min == 1) {
            return new Shape(ANY, null);
        }
        return new Shape(LENGTH, lit, min, open ? ValueSets.NO_MAX : min);
    }

    /** 접두 구간의 위 끝 — {@code [A, succ(A))}. 마지막 코드 유닛이 0xD7FF–0xDFFF 이거나 0xFFFF 면 못 푼다(null). */
    static String succ(String a) {
        if (a.isEmpty()) {
            return null;
        }
        char u = a.charAt(a.length() - 1);
        if ((u >= 0xD7FF && u <= 0xDFFF) || u == 0xFFFF) {
            return null;
        }
        return a.substring(0, a.length() - 1) + (char) (u + 1);
    }
}
