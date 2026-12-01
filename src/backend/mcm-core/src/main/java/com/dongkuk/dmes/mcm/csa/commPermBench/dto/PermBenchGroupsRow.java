/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: commPermBench 응답 grid 'groups' 의 행 — 칸 이름은 decompose.md §0.3 그대로
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.dto;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 응답 grid {@code groups} 의 한 행. {@link #toRow()} 가 내려주는 키 = 칸 이름(SNAKE_CASE) 그대로, 넣은 순서 유지.
 * ROLE_GROUP_DESC = 그룹 설명(없으면 null) — 작업대 그룹 수정 창이 지금 값을 보이고 견준다.
 * TEAM_STD_BLOCK_YN = 팀 표준에 넣을 수 없는 민감 그룹이면 Y(4단계 — 작업대 팀 모드가 비활성 처리).
 * Y/N 칸은 문자열 "Y"·"N", 코드 목록 칸은 쉼표 구분 문자열(PermTokens.join).
 */
public record PermBenchGroupsRow(
        String roleGroupId,
        String roleGroupNm,
        String useTp,
        long userCnt,
        String roleGroupDesc,
        String teamStdBlockYn) {

    /** 팀 표준에 넣을 수 있는 그룹(시험용). */
    public PermBenchGroupsRow(String roleGroupId, String roleGroupNm, String useTp, long userCnt, String roleGroupDesc) {
        this(roleGroupId, roleGroupNm, useTp, userCnt, roleGroupDesc, "N");
    }

    /** 설명 없이 만든다(시험용). */
    public PermBenchGroupsRow(String roleGroupId, String roleGroupNm, String useTp, long userCnt) {
        this(roleGroupId, roleGroupNm, useTp, userCnt, null);
    }

    public Map<String, Object> toRow() {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("ROLE_GROUP_ID", roleGroupId);
        row.put("ROLE_GROUP_NM", roleGroupNm);
        row.put("USE_TP", useTp);
        row.put("USER_CNT", userCnt);
        row.put("ROLE_GROUP_DESC", roleGroupDesc);
        row.put("TEAM_STD_BLOCK_YN", teamStdBlockYn);
        return row;
    }
}
