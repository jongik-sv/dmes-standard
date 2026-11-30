/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: commPermBench 응답 grid 'roles' 의 행 — 칸 이름은 decompose.md §0.3 그대로
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.dto;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 응답 grid {@code roles} 의 한 행. {@link #toRow()} 가 내려주는 키 = 칸 이름(SNAKE_CASE) 그대로, 넣은 순서 유지.
 * Y/N 칸은 문자열 "Y"·"N", 코드 목록 칸은 쉼표 구분 문자열(PermTokens.join).
 * 2026-11-28 m11 — 역할 MENU_ID 칸을 지웠다(TB_MCM_SEC_ROLE.MENU_ID 폐기).
 * 2026-11-30 — 역할 종류·목적·예외 사유(V31)와 퍼미션 화면이 걸친 폴더 수를 더했다.
 */
public record PermBenchRolesRow(
        String roleId,
        String roleNm,
        String useTp,
        long groupCnt,
        long userCnt,
        long permCnt,
        String roleKindTp,
        String roleDesc,
        String exceptRsn,
        int folderCnt) {

    /** 2026-11-30 칸을 더하기 전 모양 — 새 칸은 기본 종류·빈 값·0. */
    public PermBenchRolesRow(String roleId, String roleNm, String useTp, long groupCnt, long userCnt, long permCnt) {
        this(roleId, roleNm, useTp, groupCnt, userCnt, permCnt, "B", null, null, 0);
    }

    public Map<String, Object> toRow() {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("ROLE_ID", roleId);
        row.put("ROLE_NM", roleNm);
        row.put("USE_TP", useTp);
        row.put("GROUP_CNT", groupCnt);
        row.put("USER_CNT", userCnt);
        row.put("PERM_CNT", permCnt);
        row.put("ROLE_KIND_TP", roleKindTp);
        row.put("ROLE_DESC", roleDesc);
        row.put("EXCEPT_RSN", exceptRsn);
        row.put("FOLDER_CNT", folderCnt);
        return row;
    }
}
