/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: commPermBench 응답 grid 'userGroups' 의 행 — 칸 이름은 decompose.md §0.3 그대로
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.dto;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 응답 grid {@code userGroups} 의 한 행. {@link #toRow()} 가 내려주는 키 = 칸 이름(SNAKE_CASE) 그대로, 넣은 순서 유지.
 * Y/N 칸은 문자열 "Y"·"N", 코드 목록 칸은 쉼표 구분 문자열(PermTokens.join).
 * 2026-11-30 — 소속 기간·사유(V31). 기간이 지난 줄도 내려간다(화면이 「끝남」을 표시). 날짜 칸은 {@code yyyy-MM-dd}, 없으면 null.
 */
public record PermBenchUserGroupsRow(
        String userId,
        String roleGroupId,
        LocalDateTime startActiveDate,
        LocalDateTime endActiveDate,
        String periodRsn) {

    /** 기간 없는 소속(상시). */
    public PermBenchUserGroupsRow(String userId, String roleGroupId) {
        this(userId, roleGroupId, null, null, null);
    }

    public Map<String, Object> toRow() {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("USER_ID", userId);
        row.put("ROLE_GROUP_ID", roleGroupId);
        row.put("START_ACTIVE_DATE", day(startActiveDate));
        row.put("END_ACTIVE_DATE", day(endActiveDate));
        row.put("PERIOD_RSN", periodRsn);
        return row;
    }

    private static String day(LocalDateTime t) {
        return t == null ? null : t.toLocalDate().toString();
    }
}
