package com.dongkuk.dmes.mcm.security.perm;

/**
 * 메뉴 노드.
 *
 * <p>작성자: @jongik-sv
 * <p>작성일: 2026-11-27
 * <p>내용: 메뉴 트리 한 칸. objectId 가 비면 폴더. visible = 표시 여부(SHOW_YN), useTp = 사용 여부.
 * menuTp = 메뉴 셋(TB_MCM_SEC_MENU.MENU_TP, {@link com.dongkuk.dmes.mcm.entity.MenuSet}). 폴더는 셋을 함께 쓰므로 null(2026-11-29 m23).
 */
public record MenuNode(String menuId, String parentMenuId, String objectId, boolean visible, String useTp, String menuTp) {

    /** 셋을 모르는 줄(폴더·옛 호출) — menuTp = null(WEB 으로 본다). */
    public MenuNode(String menuId, String parentMenuId, String objectId, boolean visible, String useTp) {
        this(menuId, parentMenuId, objectId, visible, useTp, null);
    }
}
