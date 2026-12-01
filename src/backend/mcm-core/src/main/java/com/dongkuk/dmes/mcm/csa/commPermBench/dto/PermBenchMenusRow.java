/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: commPermBench 응답 grid 'menus' 의 행 — 칸 이름은 decompose.md §0.3 그대로
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.dto;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 응답 grid {@code menus} 의 한 행. {@link #toRow()} 가 내려주는 키 = 칸 이름(SNAKE_CASE) 그대로, 넣은 순서 유지.
 * OBJ_USE_TP(perm-fe 요청) = 오브젝트의 USE_TP — 폴더·OBJECT_ID 없는 행·그래프에 없는 오브젝트는 null.
 * 2026-11-29 m23 끝 칸 셋: MENU_TP = 화면 줄의 메뉴 셋(빈 값 = WEB, 폴더 null) · MENU_CNT = 그 오브젝트를 가리키는 화면 줄 수(모든 셋 합, 폴더 null) ·
 * MENU_PLACES = 두 곳 이상일 때 자리 목록「폴더 › … › 화면 (셋)」을 「 · 」로 이은 것(한 곳이면 null).
 * 2026-12-01 MENU_DESC = 화면 줄의 메뉴 설명(비면 오브젝트 PROGRAM_DESC), 폴더 null — 작업대 메뉴 칸 툴팁.
 * Y/N 칸은 문자열 "Y"·"N", 코드 목록 칸은 쉼표 구분 문자열(PermTokens.join).
 */
public record PermBenchMenusRow(
        String menuId,
        String parentMenuId,
        String menuNm,
        String objectId,
        String sortSeq,
        String showTp,
        String useTp,
        String visible,
        String reason,
        String objUseTp,
        String menuTp,
        Integer menuCnt,
        String menuPlaces,
        String menuDesc) {

    /** 설명 칸이 없는 호출 — MENU_DESC null. */
    public PermBenchMenusRow(String menuId, String parentMenuId, String menuNm, String objectId, String sortSeq,
                             String showTp, String useTp, String visible, String reason, String objUseTp,
                             String menuTp, Integer menuCnt, String menuPlaces) {
        this(menuId, parentMenuId, menuNm, objectId, sortSeq, showTp, useTp, visible, reason, objUseTp, menuTp, menuCnt, menuPlaces, null);
    }

    /** 메뉴 셋·자리 칸이 없는 옛 호출 — 셋 칸 null. */
    public PermBenchMenusRow(String menuId, String parentMenuId, String menuNm, String objectId, String sortSeq,
                             String showTp, String useTp, String visible, String reason, String objUseTp) {
        this(menuId, parentMenuId, menuNm, objectId, sortSeq, showTp, useTp, visible, reason, objUseTp, null, null, null, null);
    }

    public Map<String, Object> toRow() {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("MENU_ID", menuId);
        row.put("PARENT_MENU_ID", parentMenuId);
        row.put("MENU_NM", menuNm);
        row.put("OBJECT_ID", objectId);
        row.put("SORT_SEQ", sortSeq);
        row.put("SHOW_TP", showTp);
        row.put("USE_TP", useTp);
        row.put("VISIBLE", visible);
        row.put("REASON", reason);
        row.put("OBJ_USE_TP", objUseTp);
        row.put("MENU_TP", menuTp);
        row.put("MENU_CNT", menuCnt);
        row.put("MENU_PLACES", menuPlaces);
        row.put("MENU_DESC", menuDesc);
        return row;
    }
}
