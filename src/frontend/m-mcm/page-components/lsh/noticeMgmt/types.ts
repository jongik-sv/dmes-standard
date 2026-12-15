/**
 * noticeMgmt (공지사항 관리) 화면 타입·코드 상수.
 *
 * 정본: docs/mcm/design/noticeMgmt/noticeMgmt_기능설계서.md §3 / §3.2 / §4 / §10
 * 코드값 정본: mcm lib `NoticeCodes.java` (LV-001~LV-004 는 코드 마스터가 아닌 화면 인라인 상수 — §10).
 * 단 LV-003 공지 분류는 2026-12-15 부터 MDM 마스터코드 `NOTICE_CTG`(mdm V18)가 정본이다. 이 파일의 분류 이름은 받지 못할 때 쓸 값이다.
 *
 * DB 컬럼은 SNAKE_CASE 대문자, 조회조건 DTO 키는 camelCase 다(식별자 사전 A.4).
 * 그리드 행은 BE 가 DB 컬럼명 그대로 내려주므로 행 타입만 SNAKE_CASE 를 유지한다.
 */

import type { FormScreenField } from "@dk-oasis/shared/screen-ops";
import { BODY_FORMAT_LABEL } from "../../_common/code-labels";

/** 화면 ID — PageLayout screenId·objId, 요청 meta.menuId 공용. */
export const SCREEN_ID = "noticeMgmt";

/** 조건 없는 [조회] 의 첫 조회 행 수 상한 — 화면 성능 가이드 R1. 잘리면 GridLimitNotice 의 [전체 보기] 로 상한 없이 다시 받는다. */
export const FIRST_SEARCH_LIMIT = 1000;

/** 좌우 분할 크기 저장 키(`<모듈>.<그룹>.<screenId>`). 2026-10-07 mcm 이전 뒤에도 사용자가 맞춘 값을 잃지 않게 옛 mls 키를 그대로 쓴다. */
export const SPLIT_STORAGE_KEY = "mls.lsh.noticeMgmt";

/** 마크다운 편집 방식(서식·MD) 기억 키 — 이 화면의 편집기는 모두 같은 키를 쓴다. mcm 이전 뒤에도 옛 키를 유지한다(위와 같은 이유). */
export const MD_MODE_STORAGE_KEY = "mls:noticeBodyEditMode";

/** 제목 최대 길이(V-002). */
export const TITLE_MAX = 200;

/** 본문 최대 길이(서버 검증 예정 상한과 같은 값). */
export const CONTENT_MAX = 200_000;

// ── LV-001 게시상태 ─────────────────────────────────────────────

export const NOTICE_STATUS = {
  DRAFT: "DRAFT",
  POSTED: "POSTED",
  STOPPED: "STOPPED",
} as const;

export const NOTICE_STATUS_LABEL: Record<string, string> = {
  [NOTICE_STATUS.DRAFT]: "작성중",
  [NOTICE_STATUS.POSTED]: "게시중",
  [NOTICE_STATUS.STOPPED]: "게시중지",
};

// ── LV-002 본문 형식 ────────────────────────────────────────────

export type ContentFormat = "TEXT" | "MD" | "HTML";

export const CONTENT_FORMATS: ContentFormat[] = ["TEXT", "MD", "HTML"];

/** 본문 형식 이름 — 메모 위젯과 같은 공통 상수(_common/code-labels BODY_FORMAT_LABEL). */
export const CONTENT_FORMAT_LABEL: Readonly<Record<ContentFormat, string>> = BODY_FORMAT_LABEL;

/** 홈 공지 뷰어의 형식 표지와 같은 글자(m-mcm home NOTICE_FORMAT_LABEL). */
export const CONTENT_FORMAT_SHORT: Record<ContentFormat, string> = {
  TEXT: "TXT",
  MD: "MD",
  HTML: "HTML",
};

/** 형식별 안내 문구 — 본문 편집 영역 머리에 보인다. */
export const CONTENT_FORMAT_HINT: Record<ContentFormat, string> = {
  TEXT: "입력한 그대로 줄바꿈만 살려 보여 줍니다.",
  MD: "제목·굵게·목록·할 일·인용·링크를 쓸 수 있습니다. 표는 지원하지 않으니, 표가 필요하면 HTML 형식을 쓰세요.",
  HTML: "스크립트·이벤트 속성·인라인 style 은 저장 시 제거됩니다. 상대 경로·#anchor 링크도 지워집니다.",
};

// ── LV-003 공지 분류 (MDM 마스터코드 NOTICE_CTG) ─────────────────

/** 공지 분류 코드 — MDM 마스터코드 NOTICE_CTG 의 값. MDM 에서 값을 더할 수 있어 문자열로 둔다. */
export type NoticeCategory = string;

/** 공지 분류 마루 코드(MDM V18). 선택지·이름은 useNoticeCategories 가 받는다. */
export const NOTICE_CATEGORY_CODE = "NOTICE_CTG";

/** 빈 분류의 기본값 — 서버 저장 기본값과 같다(MDM 고정 값). */
export const NOTICE_CATEGORY_DEFAULT = "NORMAL";

/** 분류 이름 — 마스터코드를 받지 못할 때 쓸 값(V18 과 같다). */
export const NOTICE_CATEGORY_LABEL: Readonly<Record<string, string>> = {
  NORMAL: "일반",
  MAINT: "점검",
  URGENT: "긴급",
};

/** 분류 배지 색 이름 — shared Badge tone 중 공지 분류가 쓰는 셋. */
export type NoticeCategoryTone = "neutral" | "warning" | "danger";

/** 분류 배지 색을 담은 마스터 코드 속성 칸 — NOTICE_CTG 의 ATTR01(「배지 색」, mdm V18). */
export const NOTICE_CATEGORY_TONE_ATTR = "ATTR01";

const NOTICE_TONES: ReadonlySet<string> = new Set<NoticeCategoryTone>(["neutral", "warning", "danger"]);

/**
 * 분류 배지 색 — MDM 속성을 받지 못할 때 쓸 값(V18 ATTR01 과 같다). 홈 공지 카드(m-mcm home NOTICE_CATEGORY_TONE)와 같은 뜻.
 * 모르는 코드는 neutral(noticeCategoryTone).
 */
export const NOTICE_CATEGORY_TONE: Readonly<Record<string, NoticeCategoryTone>> = {
  NORMAL: "neutral",
  MAINT: "warning",
  URGENT: "danger",
};

/**
 * 분류 코드 → 배지 색. 마스터 코드 NOTICE_CTG 「배지 색」(ATTR01) 값 `attr` 이 neutral·warning·danger 중 하나면 그 값,
 * 아니면(받지 못함·빈 칸·다른 값) NOTICE_CATEGORY_TONE, 거기도 없으면 neutral.
 */
export function noticeCategoryTone(code: string, attr?: string | null): NoticeCategoryTone {
  const fromMdm = attr?.trim();
  if (fromMdm && NOTICE_TONES.has(fromMdm)) return fromMdm as NoticeCategoryTone;
  return NOTICE_CATEGORY_TONE[code] ?? "neutral";
}

// ── LV-004 게시 대상 ────────────────────────────────────────────

export type TargetScope = "ALL" | "ROLE";

export const TARGET_SCOPE_LABEL: Record<TargetScope, string> = {
  ALL: "전체 사용자",
  ROLE: "역할 지정",
};

// ── 콤보·라디오 옵션 ────────────────────────────────────────────

type Option = { value: string; label: string };

const ALL_OPTION: Option = { value: "", label: "전체" };

/** 조회조건 콤보(S-002·S-005·S-006). 맨 앞 "전체" 는 조건 미적용을 뜻하는 빈 값이다. */
export const NOTICE_STATUS_OPTIONS: Option[] = [
  ALL_OPTION,
  ...Object.entries(NOTICE_STATUS_LABEL).map(([value, label]) => ({
    value,
    label,
  })),
];
/** 조회조건 맨 앞 "전체" — 분류 콤보는 useNoticeCategories 가 이 뒤에 마스터코드 선택지를 붙인다. */
export const NOTICE_ALL_OPTION: Option = ALL_OPTION;
export const CONTENT_FORMAT_OPTIONS: Option[] = [
  ALL_OPTION,
  ...CONTENT_FORMATS.map((value) => ({
    value,
    label: CONTENT_FORMAT_LABEL[value],
  })),
];

/** 상세 폼 콤보(D-004) — "전체" 가 없다. 분류(D-008)는 useNoticeCategories().formOptions. */
export const NOTICE_STATUS_FORM_OPTIONS = NOTICE_STATUS_OPTIONS.slice(1);

/** 본문 형식 세그먼트(D-007). */
export const CONTENT_FORMAT_SEGMENTS = CONTENT_FORMATS.map((value) => ({
  value,
  label: CONTENT_FORMAT_LABEL[value],
}));

/** 게시 대상 라디오(D-010). */
export const TARGET_SCOPE_RADIO = (
  Object.keys(TARGET_SCOPE_LABEL) as TargetScope[]
).map((value) => ({
  value,
  label: TARGET_SCOPE_LABEL[value],
}));

/** AI 도우미가 채울 수 있는 상세 칸(screen-ops). 분류(마스터코드 NOTICE_CTG)·대상 역할의 선택지는 화면이 넣는다. */
export const NOTICE_FORM_FIELDS: FormScreenField[] = [
  { key: "TITLE", label: "제목", maxLength: TITLE_MAX },
  { key: "NOTICE_CATEGORY", label: "분류", type: "select" },
  {
    key: "PIN_YN",
    label: "상단 고정",
    type: "select",
    options: [
      { value: "Y", label: "고정" },
      { value: "N", label: "고정 안 함" },
    ],
  },
  { key: "NOTICE_STATUS", label: "게시상태", type: "select", options: NOTICE_STATUS_FORM_OPTIONS },
  { key: "POST_START_DT", label: "게시시작일", type: "date" },
  { key: "POST_END_DT", label: "게시종료일", type: "date" },
  { key: "TARGET_SCOPE", label: "게시 대상", type: "select", options: TARGET_SCOPE_RADIO },
  { key: "TARGET_ROLES", label: "대상 역할", type: "multi" },
  { key: "CONTENT_FORMAT", label: "본문 형식", type: "select", options: CONTENT_FORMAT_SEGMENTS },
  { key: "CONTENT", label: "본문", maxLength: CONTENT_MAX },
];

// ── 조회조건·행 ─────────────────────────────────────────────────

/** §3 조회조건 S-001~S-006. 미입력은 빈 문자열로 보낸다(빈 값 = 전체). */
export interface NoticeMgmtFilters {
  /** S-001 제목 — 부분 일치 */
  title: string;
  /** S-002 게시상태 */
  noticeStatus: string;
  /** S-003 게시기간(시작) — yyyy-MM-dd */
  postStartDt: string;
  /** S-004 게시기간(종료) — yyyy-MM-dd */
  postEndDt: string;
  /** S-005 공지 분류 */
  noticeCategory: string;
  /** S-006 본문 형식 */
  contentFormat: string;
}

export function emptyFilters(): NoticeMgmtFilters {
  return {
    title: "",
    noticeStatus: "",
    postStartDt: "",
    postEndDt: "",
    noticeCategory: "",
    contentFormat: "",
  };
}

/** 조회 응답 행(§3.2 G-001~G-010 + 본문·audit). */
export interface NoticeRow {
  NOTICE_ID: string;
  TITLE: string;
  /** 목록 응답에는 없다 — 행을 고를 때 상세 조회(fetchNotice)로 받는다. */
  CONTENT?: string | null;
  NOTICE_STATUS: string;
  CONTENT_FORMAT?: string | null;
  NOTICE_CATEGORY?: string | null;
  PIN_YN?: string | null;
  POST_START_DT: string | null;
  POST_END_DT: string | null;
  TARGET_SCOPE?: string | null;
  /** 역할 ID 배열. ALL 이면 []. */
  TARGET_ROLES?: string[] | null;
  /** audit — 표시 전용 */
  C_USR_ID?: string | null;
  /** audit — UTC Instant 문자열 */
  C_AT?: string | null;
}

/** 상세 폼 값 — 코드값은 정규화해 둔다. */
export interface NoticeForm {
  NOTICE_ID: string;
  TITLE: string;
  CONTENT: string;
  NOTICE_STATUS: string;
  CONTENT_FORMAT: ContentFormat;
  NOTICE_CATEGORY: NoticeCategory;
  PIN_YN: "Y" | "N";
  POST_START_DT: string;
  POST_END_DT: string;
  TARGET_SCOPE: TargetScope;
  TARGET_ROLES: string[];
  /** 표시 전용(미리보기 머리글) */
  C_USR_ID: string;
  C_AT: string;
}

/** 저장 요청 행 — 폼 값 + 행 상태. 화면 관례 inserted/updated/deleted 를 BE 가 C/U/D 로 정규화한다. */
export type NoticeSaveRow = Omit<NoticeForm, "C_USR_ID" | "C_AT"> & {
  rowStatus: "inserted" | "updated" | "deleted";
};

/** 역할 선택 목록 항목(mcm commRoleMng search 의 ds_main). */
export interface RoleOption {
  ROLE_ID: string;
  ROLE_NM: string;
  ROLE_DESC?: string | null;
}
