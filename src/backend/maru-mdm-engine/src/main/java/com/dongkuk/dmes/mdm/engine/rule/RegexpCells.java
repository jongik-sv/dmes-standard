package com.dongkuk.dmes.mdm.engine.rule;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import com.dongkuk.dmes.mdm.engine.expr.RegexPolicy;

/**
 * 조건 셀 {@code REGEXP}·{@code NOT_REGEXP} 의 정규식(D-167). 결과는 Oracle {@code [NOT] REGEXP_LIKE(변수, 값)} 과 같다 — 값의 일부만 맞아도
 * 참이고({@code ^}·{@code $} 로 처음과 끝을 정한다) 대소문자를 가린다.
 *
 * <p>Oracle·Java·화면 JS 가 다르게 읽는 문법은 저장 때 막는다({@link #violations}). 화면({@code shared/evalex/regexp-cell.ts})이 같은 규칙으로
 * JS 정규식을 만든다.
 */
public final class RegexpCells {

    private RegexpCells() {}

    /** {@code \} 로 막을 수 있는 기호. */
    private static final String ESCAPABLE = "^$\\.*+?()[]{}|/-_%&#@!~,:;<>='\" ";

    public static boolean isRegexpOp(String op) {
        return "REGEXP".equals(op) || "NOT_REGEXP".equals(op);
    }

    /** 위반 설명 목록. 비었으면 통과다. */
    public static List<String> violations(String p) {
        Set<String> out = new LinkedHashSet<>();
        boolean quantifierEnd = false;
        for (int i = 0; i < p.length(); i++) {
            char c = p.charAt(i);
            if (c == '\\') {
                char n = i + 1 < p.length() ? p.charAt(i + 1) : 0;
                if (i + 1 < p.length() && n != 'd' && n != 'D' && ESCAPABLE.indexOf(n) < 0) {
                    out.add("\\" + n + " 는 쓸 수 없다([0-9]·[A-Za-z0-9_] 처럼 글자를 적는다)");
                }
                i++;
            } else if (c == '(' && p.startsWith("(?", i)) {
                out.add("(? 로 시작하는 묶음은 쓸 수 없다");
            } else if (c == '[') {
                i = charClass(p, i, out);
            } else if ((c == '{' || c == '*') && quantifierEnd) {
                out.add("반복 기호를 이어 쓸 수 없다");
            }
            quantifierEnd = c != '\\' && i < p.length() && "*+?}".indexOf(p.charAt(i)) >= 0;
        }
        out.addAll(RegexPolicy.violations(p));
        return new ArrayList<>(out);
    }

    /** 문자 클래스의 닫는 자리. Oracle 은 안의 {@code \} 를 글자로, {@code [:이름:]} 을 POSIX 클래스로 읽어 Java 와 갈리므로 막는다. */
    private static int charClass(String p, int at, Set<String> out) {
        int i = at + 1;
        if (i < p.length() && p.charAt(i) == '^') {
            i++;
        }
        if (i < p.length() && p.charAt(i) == ']') {
            out.add("[ ] 안의 첫 글자로 ] 를 쓸 수 없다");
            i++;
        }
        for (; i < p.length() && p.charAt(i) != ']'; i++) {
            char c = p.charAt(i);
            if (c == '\\' || c == '[') {
                out.add("[ ] 안에 " + c + " 를 쓸 수 없다");
            }
        }
        return i;
    }

    /**
     * {@code STR_MATCHES}(전체 일치)에 넣을 Java 정규식. {@code (?d)} 는 {@code .}·{@code $} 가 {@code \n} 만 줄 끝으로 보게 하고(Oracle 과 같다)
     * {@code \d} 는 Oracle 처럼 모든 문자의 숫자다.
     */
    static String toJava(String p) {
        StringBuilder sb = new StringBuilder("(?d)[\\s\\S]*(?:");
        for (int i = 0; i < p.length(); i++) {
            char c = p.charAt(i);
            if (c == '\\' && i + 1 < p.length()) {
                char n = p.charAt(++i);
                sb.append(n == 'd' ? "\\p{Nd}" : n == 'D' ? "\\P{Nd}" : "\\" + n);
            } else {
                sb.append(c);
            }
        }
        return sb.append(")[\\s\\S]*").toString();
    }
}
