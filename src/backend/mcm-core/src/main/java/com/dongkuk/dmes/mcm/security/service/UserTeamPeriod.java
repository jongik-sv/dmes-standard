/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-01
 * 내용: 사람-팀 소속 줄의 살아 있음 · 인사 제외 판정(D46 · A6 · A7) — 런타임 · 그래프 로더 · 수 세기가 같이 쓴다
 */
package com.dongkuk.dmes.mcm.security.service;

import com.dongkuk.dmes.mcm.entity.SecUserTeam;
import com.dongkuk.dmes.mcm.security.perm.UserGroupPeriod;

import java.time.Clock;
import java.time.LocalDateTime;
import java.time.ZoneId;

/**
 * 팀 소속 기간 규칙 한 곳.
 *
 * <ul>
 *   <li>시계 = KST 하나(A7). 로더(JVM 시각) · SysadminGuard(KST)가 섞여 있어 팀 소속은 KST 로 못 박는다</li>
 *   <li>살아 있음 = 시작 ≤ 지금, 종료 없음 또는 (종료가 자정이면 그날 끝까지) — {@link UserGroupPeriod#active} 와 같다</li>
 *   <li>인사 제외 = HR_ST 가 LEAVE · RETIRED. NULL(관리자 · 협력사 계정) · ACTIVE 는 포함(A6, {@code SysadminGuard.activeByDay} 와 같다)</li>
 * </ul>
 */
public final class UserTeamPeriod {

    public static final ZoneId KST = ZoneId.of("Asia/Seoul");
    public static final String HR_LEAVE = "LEAVE";
    public static final String HR_RETIRED = "RETIRED";

    private static final Clock CLOCK = Clock.system(KST);

    private UserTeamPeriod() {
    }

    /** 지금(KST). */
    public static LocalDateTime now() {
        return LocalDateTime.now(CLOCK);
    }

    /** 소속 줄이 now 에 살아 있는가. */
    public static boolean live(SecUserTeam t, LocalDateTime now) {
        return t != null && live(t.getStartActiveDate(), t.getEndActiveDate(), now);
    }

    /** 시작 · 종료로 본 살아 있음. 시작 null = 제한 없음(DB 는 NOT NULL 이지만 그래프 초안 값은 비어 올 수 있다). */
    public static boolean live(LocalDateTime start, LocalDateTime end, LocalDateTime now) {
        return UserGroupPeriod.active(start, end, now);
    }

    /** 인사 상태가 팀 경로를 막는가 — LEAVE · RETIRED 만 true. */
    public static boolean hrExcluded(String hrSt) {
        if (hrSt == null) {
            return false;
        }
        String s = hrSt.trim();
        return HR_LEAVE.equals(s) || HR_RETIRED.equals(s);
    }
}
