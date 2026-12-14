/*
 * 작성자: Agent
 * 작성일: 2026-10-02
 * 내용: 공지(TB_MCM_NOTICE) 코드값 상수 — noticeMgmt·noticeBoard 공용 (기능설계서 §10 LV-001~LV-003)
 */
package com.dongkuk.dmes.mcm.notice.common;

import java.util.Set;

/**
 * 공지 코드값 도메인 (기능설계서 §10). 코드 마스터에 등재하지 않은 화면 인라인 상수다. 공지 분류(LV-003)만 2026-12-15 부터
 * MDM 마스터코드 {@code NOTICE_CTG} 가 허용 값을 정한다.
 *
 * <p>FE 의 콤보·뱃지가 같은 문자열을 쓰므로 값을 바꾸면 FE({@code m-mcm/page-components/lsh/noticeMgmt/types.ts})와 함께 바꾼다.
 */
public final class NoticeCodes {

    private NoticeCodes() {
    }

    // ── LV-001 게시상태 ─────────────────────────────────────────────
    public static final String STATUS_DRAFT = "DRAFT";
    public static final String STATUS_POSTED = "POSTED";
    public static final String STATUS_STOPPED = "STOPPED";
    public static final Set<String> STATUS_DOMAIN = Set.of(STATUS_DRAFT, STATUS_POSTED, STATUS_STOPPED);

    // ── LV-002 본문 형식 ────────────────────────────────────────────
    public static final String FORMAT_TEXT = "TEXT";
    public static final String FORMAT_MD = "MD";
    public static final String FORMAT_HTML = "HTML";
    public static final Set<String> FORMAT_DOMAIN = Set.of(FORMAT_TEXT, FORMAT_MD, FORMAT_HTML);

    // ── LV-003 공지 분류 ────────────────────────────────────────────
    // 2026-12-15 — 허용 값은 MDM 마스터코드 NOTICE_CTG(mdm V18)가 정한다. 아래 상수는 프로그램이 읽는 값만 둔다
    // (NORMAL = 저장 기본값, URGENT = 홈 정렬·관리자 잠금 알림). 둘은 MDM 고정 값이라 빠지지 않는다.
    /** 공지 분류 마루 코드 ID(MDM V18). */
    public static final String CATEGORY_CODE = "NOTICE_CTG";
    public static final String CATEGORY_NORMAL = "NORMAL";
    public static final String CATEGORY_MAINT = "MAINT";
    public static final String CATEGORY_URGENT = "URGENT";

    // ── LV-004 게시 대상 범위 (V4) ───────────────────────────────────
    public static final String SCOPE_ALL = "ALL";
    public static final String SCOPE_ROLE = "ROLE";
    public static final Set<String> SCOPE_DOMAIN = Set.of(SCOPE_ALL, SCOPE_ROLE);

    // ── 상단 고정 ──────────────────────────────────────────────────
    public static final String YES = "Y";
    public static final String NO = "N";
    public static final Set<String> YN_DOMAIN = Set.of(YES, NO);
}
