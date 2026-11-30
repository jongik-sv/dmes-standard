package com.dongkuk.dmes.mcm.security.perm;

import java.time.LocalDateTime;
import java.time.LocalTime;

/**
 * 사람-역할 그룹 소속 기간.
 *
 * <p>작성자: @jongik-sv
 * <p>작성일: 2026-11-30
 * <p>내용: 소속의 시작·종료 시각과 사유. 판정 규칙은 {@code PermEvaluator.active} 와 같다(사용 여부 칸은 없음).
 */
public record UserGroupPeriod(String userId, String roleGroupId, LocalDateTime start, LocalDateTime end, String rsn) {

    /** now 가 기간 안인가. null = 그쪽 제한 없음. 종료가 자정(날짜만 저장)이면 그날 끝까지다. */
    public static boolean active(LocalDateTime start, LocalDateTime end, LocalDateTime now) {
        if (start != null && now.isBefore(start)) {
            return false;
        }
        if (end == null) {
            return true;
        }
        if (end.toLocalTime().equals(LocalTime.MIDNIGHT)) {
            return now.isBefore(end.plusDays(1));
        }
        return !now.isAfter(end);
    }
}
