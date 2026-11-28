/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-28
 * 내용: 메뉴 셋(TB_MCM_SEC_MENU.MENU_TP) 상수 — WEB·MOBIL, NULL 은 WEB
 */
package com.dongkuk.dmes.mcm.entity;

/**
 * 메뉴 셋({@code TB_MCM_SEC_MENU.MENU_TP}) 값과 비교 규칙의 한 곳.
 *
 * <p>셋은 {@link #WEB}(웹 포털)·{@link #MOBIL}(모바일) 두 개다. MENU_TP 가 NULL·빈 값인 행은 {@link #WEB} 에 속한다
 * (2026-11-26 사용자 결정). 오브젝트 유형({@link SecObjType})처럼 공통 코드가 아니라 상수다. 웹 포털 사이드바·즐겨찾기·기본 화면은 {@link #WEB} 을 쓰고, 모바일 클라이언트는 나중에 {@link #MOBIL} 을 넘긴다.
 */
public final class MenuSet {

    private MenuSet() {}

    /** 웹 포털 메뉴 셋. */
    public static final String WEB = "WEB";
    /** 모바일 메뉴 셋. */
    public static final String MOBIL = "MOBIL";
    /** MENU_TP 가 비었을 때 속하는 셋. */
    public static final String DEFAULT = WEB;

    /** 셋 값을 고른다. 비었으면 {@link #DEFAULT}, 아니면 앞뒤 공백을 뺀 값. */
    public static String of(String menuTp) {
        return (menuTp == null || menuTp.isBlank()) ? DEFAULT : menuTp.trim();
    }

    /** 메뉴 행이 셋 {@code set} 에 속하는가. {@code set} 이 비면 {@link #DEFAULT}. */
    public static boolean contains(String set, SecMenu menu) {
        return menu != null && of(set).equals(of(menu.getMenuTp()));
    }

    /** MENU_TP 값 {@code menuTp}(빈 값 = WEB)가 셋 {@code set}(빈 값 = WEB)에 속하는가. */
    public static boolean contains(String set, String menuTp) {
        return of(set).equals(of(menuTp));
    }

    /**
     * SQL 조건 — 별칭 {@code alias} 의 메뉴 행이 웹 셋에 속한다. NULL 도 웹이다.
     * 칸에 함수를 씌우지 않는다(sargable): {@code (A.MENU_TP IS NULL OR A.MENU_TP = 'WEB')}.
     */
    public static String sqlIsWeb(String alias) {
        String col = alias + ".MENU_TP";
        return "(" + col + " IS NULL OR " + col + " = '" + WEB + "')";
    }
}
