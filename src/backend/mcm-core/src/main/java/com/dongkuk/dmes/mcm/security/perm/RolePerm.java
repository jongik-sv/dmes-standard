package com.dongkuk.dmes.mcm.security.perm;

import java.util.List;

/**
 * 역할×오브젝트 퍼미션 한 건.
 *
 * <p>작성자: @jongik-sv
 * <p>작성일: 2026-11-27
 * <p>내용: TB_MCM_SEC_ROLE_PERM 한 행에 해당한다.
 */
public record RolePerm(String roleId, String objectId, List<String> btnPerm, List<String> popupPerm, List<String> aiPerm, String dataPerm) {
    /**
     * {@code aiPerm} = AI 도우미가 누를 action 코드(D48). {@code null} 이면 처음 값 = {@code btnPerm ∪ popupPerm}.
     * 빈 목록은 「AI 는 못 누름」이다 — DB 의 AI_PERM NULL 은 빈 목록으로 넘긴다.
     */
    public RolePerm {
        btnPerm = btnPerm == null ? List.of() : List.copyOf(btnPerm);
        popupPerm = popupPerm == null ? List.of() : List.copyOf(popupPerm);
        if (aiPerm == null) {
            List<String> all = new java.util.ArrayList<>(btnPerm);
            for (String x : popupPerm) if (!all.contains(x)) all.add(x);
            aiPerm = List.copyOf(all);
        } else aiPerm = List.copyOf(aiPerm);
    }

    /** AI 권한 = 버튼 권한 + 팝업 권한(처음 값). */
    public RolePerm(String roleId, String objectId, List<String> btnPerm, List<String> popupPerm, String dataPerm) {
        this(roleId, objectId, btnPerm, popupPerm, null, dataPerm);
    }
}
