/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-02
 * 내용: 역할 정리 상태 순수 규칙 — 권한 지문(A7) · 달력 분기(A9, KST) · 사유 길이 (5단계 계약 §3.1 · §3.3)
 */
package com.dongkuk.dmes.mcm.csa.commRoleMng.service;

import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermDraftFingerprint;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;

import java.time.LocalDateTime;
import java.util.Map;

/** 역할 정리 상태 계산에 쓰는 순수 규칙(DB · Spring 안 씀). */
public final class RoleCleanRules {

    /** 사유 최소 · 최대 길이(코드 포인트). */
    public static final int REASON_MIN = 5, REASON_MAX = 1000;

    private RoleCleanRules() {
    }

    /**
     * 권한 지문 = SHA-256 16진 64자(A7). 그 역할 퍼미션의 낱개({@link RoleSimilarity#tokens})만 — 이름 · 설명 · 그룹 · DATA_PERM 은 안 본다.
     * 퍼미션이 없으면 빈 줄 목록의 지문.
     */
    public static String permFp(Map<String, RolePerm> perms) {
        return PermDraftFingerprint.hashRows(RoleSimilarity.tokens(perms));
    }

    /** 달력 분기 글 {@code 2026-Q4}(KST 시각을 받는다). */
    public static String quarter(LocalDateTime kst) {
        return kst.getYear() + "-Q" + ((kst.getMonthValue() - 1) / 3 + 1);
    }

    /** 그 시각이 든 분기의 첫 순간(KST, 1 · 4 · 7 · 10월 1일 0시). */
    public static LocalDateTime quarterStart(LocalDateTime kst) {
        int m = ((kst.getMonthValue() - 1) / 3) * 3 + 1;
        return LocalDateTime.of(kst.getYear(), m, 1, 0, 0);
    }

    /** 다음 분기의 첫 순간(이 시각 전까지가 이번 분기). */
    public static LocalDateTime quarterEnd(LocalDateTime kst) {
        return quarterStart(kst).plusMonths(3);
    }

    /** 사유가 5-1,000자(코드 포인트)인가. null = 아니오. */
    public static boolean reasonOk(String reason) {
        if (reason == null) {
            return false;
        }
        int n = reason.codePointCount(0, reason.length());
        return n >= REASON_MIN && n <= REASON_MAX;
    }

    /** 진행률(0-100 정수) = 끝냄 ÷ (할 일 + 끝냄). 둘 다 0 이면 100(A9). */
    public static int progressPct(int todo, int done) {
        int all = todo + done;
        return all == 0 ? 100 : (int) Math.round(done * 100.0 / all);
    }
}
