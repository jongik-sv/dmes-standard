/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-07
 * 내용: AI 권한(AI_PERM, D48) 값 규칙 — 처음 값·줄 안 값만 남김·버튼을 켜고 끌 때 따라가기. 작업대·권한 관리·역할 관리 공용
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.security.perm.PermTokens;

import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * AI 권한 값 규칙(D48). 값은 action 코드 목록이고, 늘 그 줄의 {@code BTN ∪ POPUP} 안에만 있다.
 * <ul>
 *   <li>처음 값 = {@code BTN ∪ POPUP}(버튼을 켜면 AI 도 켠다).</li>
 *   <li>줄 밖 값은 버린다(오류 아님 — 버튼을 끄면 AI 도 꺼진다).</li>
 *   <li>DB 값: 빈 목록 = NULL(AI 는 못 누름).</li>
 * </ul>
 */
public final class PermAiRules {

    private PermAiRules() {
    }

    /** 그 줄에서 AI 가 가질 수 있는 값 = BTN 다음 POPUP, 겹친 값은 한 번(처음 값이기도 하다). */
    public static List<String> allowed(Collection<String> btn, Collection<String> popup) {
        Set<String> out = new LinkedHashSet<>();
        if (btn != null) out.addAll(btn);
        if (popup != null) out.addAll(popup);
        return List.copyOf(out);
    }

    /** {@code ai} 중 그 줄의 BTN ∪ POPUP 안 값만(ai 순서, 겹친 값 한 번). */
    public static List<String> keepWithin(Collection<String> ai, Collection<String> btn, Collection<String> popup) {
        if (ai == null || ai.isEmpty()) {
            return List.of();
        }
        Set<String> ok = new LinkedHashSet<>(allowed(btn, popup));
        Set<String> out = new LinkedHashSet<>();
        for (String t : ai) {
            if (ok.contains(t)) out.add(t);
        }
        return List.copyOf(out);
    }

    /**
     * 변경 줄의 AI 값. {@code aiCsv} = 보낸 값(null = 보내지 않음 → 처음 값 BTN ∪ POPUP, 빈 글 = 없음).
     * 보낸 값은 줄 밖 값을 버린다.
     */
    public static List<String> resolve(String aiCsv, Collection<String> btn, Collection<String> popup) {
        return aiCsv == null ? allowed(btn, popup) : keepWithin(PermTokens.parse(aiCsv), btn, popup);
    }

    /**
     * AI 값을 보내지 않은 저장에서 버튼·팝업을 바꿀 때(결정 ③): 옛 AI 중 새 줄 안 값 + 새로 켠 값.
     * 순서 = 새 BTN ∪ POPUP 순서.
     */
    public static List<String> follow(Collection<String> oldBtn, Collection<String> oldPopup, Collection<String> oldAi,
                                      Collection<String> newBtn, Collection<String> newPopup) {
        Set<String> before = new LinkedHashSet<>(allowed(oldBtn, oldPopup));
        Set<String> had = oldAi == null ? Set.of() : new LinkedHashSet<>(oldAi);
        List<String> out = new ArrayList<>();
        for (String t : allowed(newBtn, newPopup)) {
            if (had.contains(t) || !before.contains(t)) out.add(t);
        }
        return List.copyOf(out);
    }

    /** DB 값 — 빈 목록은 NULL. */
    public static String toDb(Collection<String> ai) {
        return ai == null || ai.isEmpty() ? null : PermTokens.join(ai);
    }
}
