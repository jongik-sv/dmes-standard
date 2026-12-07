/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: commPermBench 응답 grid 'perms' 의 행 — 칸 이름은 decompose.md §0.3 그대로
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.dto;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 응답 grid {@code perms} 의 한 행. {@link #toRow()} 가 내려주는 키 = 칸 이름(SNAKE_CASE) 그대로, 넣은 순서 유지.
 * Y/N 칸은 문자열 "Y"·"N", 코드 목록 칸은 쉼표 구분 문자열(PermTokens.join).
 * 2026-12-07 D48 AI_PERM = 그 역할의 AI 권한(쉼표 구분, POPUP_PERM 다음 칸, 퍼미션 없거나 AI 없음 = null).
 * 2026-11-29 m23 끝 칸 MENU_CNT = 그 오브젝트를 가리키는 화면 줄 수(모든 메뉴 셋 합, 메뉴에 없으면 0). 화면은 MENU_PATH 뒤에 「외 N곳」(N = MENU_CNT − 1)을 붙인다.
 */
public record PermBenchPermsRow(
        String roleId,
        String objectId,
        String objectNm,
        String menuPath,
        String objBtnPerm,
        String objPopupPerm,
        String objReadPerm,
        String btnPerm,
        String popupPerm,
        String aiPerm,
        String dataPerm,
        Integer menuCnt) {

    /** MENU_CNT 가 없는 옛 호출 — AI_PERM·MENU_CNT null. */
    public PermBenchPermsRow(String roleId, String objectId, String objectNm, String menuPath, String objBtnPerm,
                             String objPopupPerm, String objReadPerm, String btnPerm, String popupPerm, String dataPerm) {
        this(roleId, objectId, objectNm, menuPath, objBtnPerm, objPopupPerm, objReadPerm, btnPerm, popupPerm, null, dataPerm, null);
    }

    public Map<String, Object> toRow() {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("ROLE_ID", roleId);
        row.put("OBJECT_ID", objectId);
        row.put("OBJECT_NM", objectNm);
        row.put("MENU_PATH", menuPath);
        row.put("OBJ_BTN_PERM", objBtnPerm);
        row.put("OBJ_POPUP_PERM", objPopupPerm);
        row.put("OBJ_READ_PERM", objReadPerm);
        row.put("BTN_PERM", btnPerm);
        row.put("POPUP_PERM", popupPerm);
        row.put("AI_PERM", aiPerm);
        row.put("DATA_PERM", dataPerm);
        row.put("MENU_CNT", menuCnt);
        return row;
    }
}
