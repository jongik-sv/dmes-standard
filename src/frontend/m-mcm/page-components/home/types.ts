/**
 * 포털 홈(mcm:home) 타입·상수·순수 함수.
 * 공지 행 키는 BE noticeBoard search 응답(DB 컬럼명 SNAKE_CASE)을 그대로 쓴다.
 */
import type { BadgeTone } from "@dk-oasis/shared/form";

export type NoticeFormat = "TEXT" | "MD" | "HTML";
/** 공지 분류 코드 — MDM 마스터코드 NOTICE_CTG(mdm V18)의 값. MDM 에서 값을 더할 수 있어 문자열로 둔다. */
export type NoticeCategory = string;

/** 공지 분류 마루 코드(MDM V18). 이름은 NoticeCard 가 useMasterCode 로 받는다. */
export const NOTICE_CATEGORY_CODE = "NOTICE_CTG";

/** POST /api/mcm/oasis/noticeBoard/search 응답 `list` 의 한 행. 서버가 고정 → 긴급 → 최신순으로 정렬해 준다. */
export interface NoticeBoardRow {
  NOTICE_ID: string | number;
  TITLE: string;
  /** 목록 응답에는 없다(undefined) — 고른 공지의 본문은 상세 조회로 받는다. */
  CONTENT?: string | null;
  CONTENT_FORMAT: string | null;
  NOTICE_CATEGORY: string | null;
  PIN_YN: string | null;
  POST_START_DT: string | null;
  POST_END_DT: string | null;
  C_USR_ID: string | null;
  /** 등록 시각 — UTC Instant 문자열(예 "2026-10-01T08:20:00Z"). 화면은 로컬 시각으로 바꿔 보인다. */
  C_AT: string | null;
}

export type NoticeLoadState =
  { status: "loading" } | { status: "error" } | { status: "ok"; rows: NoticeBoardRow[] };

/** 고른 공지 본문 조회 상태 — 목록은 본문 없이 오므로 선택할 때 따로 받는다. */
export type NoticeDetailState =
  { status: "loading" } | { status: "error" } | { status: "ok"; content: string | null; format: string | null };

/** 분류 이름 — 마스터코드를 받지 못할 때 쓸 값(V18 과 같다). */
export const NOTICE_CATEGORY_LABEL: Readonly<Record<string, string>> = {
  NORMAL: "일반",
  MAINT: "점검",
  URGENT: "긴급",
};

/** 분류 배지 색을 담은 마스터 코드 속성 칸 — NOTICE_CTG 의 ATTR01(「배지 색」, mdm V18). */
export const NOTICE_CATEGORY_TONE_ATTR = "ATTR01";

/** 배지 색으로 받아 주는 값 — MDM 속성 값이 이 셋이 아니면 쓰지 않는다. */
const NOTICE_TONES: ReadonlySet<string> = new Set<BadgeTone>(["neutral", "warning", "danger"]);

/**
 * 분류 배지 색 — MDM 속성을 받지 못할 때 쓸 값(V18 ATTR01 과 같다). 모르는 코드는 neutral(noticeCategoryTone).
 */
export const NOTICE_CATEGORY_TONE: Readonly<Record<string, BadgeTone>> = {
  NORMAL: "neutral",
  MAINT: "warning",
  URGENT: "danger",
};

/**
 * 분류 코드 → 배지 색. 마스터 코드 NOTICE_CTG 「배지 색」(ATTR01) 값 `attr` 이 neutral·warning·danger 중 하나면 그 값,
 * 아니면(받지 못함·빈 칸·다른 값) NOTICE_CATEGORY_TONE, 거기도 없으면 neutral.
 */
export function noticeCategoryTone(code: string, attr?: string | null): BadgeTone {
  const fromMdm = attr?.trim();
  if (fromMdm && NOTICE_TONES.has(fromMdm)) return fromMdm as BadgeTone;
  return NOTICE_CATEGORY_TONE[code] ?? "neutral";
}

export const NOTICE_FORMAT_LABEL: Record<NoticeFormat, string> = {
  TEXT: "TXT",
  MD: "MD",
  HTML: "HTML",
};

/** 공지 조회 실패 안내(예외 원문을 싣지 않는다 — Local-Rules §13). */
export const NOTICE_LOAD_ERROR = "공지사항을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.";

/** 공지 관리 화면 — 홈 카드의 "공지 관리 ›" 가 탭으로 연다. */
export const NOTICE_MGMT_PAGE_ID = "mcm:lsh/noticeMgmt";

/** 공지 카드 목록·본문 분할 크기 저장 키(사용자별). */
export const NOTICE_SPLIT_STORAGE_KEY = "mcm.home.notice";

/**
 * 공지 카드가 이 폭(px)보다 좁으면 목록·본문을 위아래로 쌓는다.
 * 근거: 가로 분할의 두 판 minSize(목록 200 + 본문 240) = 440 + 좌우 여백 20 + 판 사이 간격·끌기 막대 여유 → 480.
 */
export const NOTICE_NARROW_WIDTH = 480;
/**
 * 세로로 쌓은 뒤 가로로 돌아오는 폭의 여유(px). 경계 폭에서 스크롤바 등으로 폭이 몇 px 흔들릴 때 방향이 오락가락(떨림)하지 않게
 * 쌓을 때는 NOTICE_NARROW_WIDTH 미만, 돌아올 때는 NOTICE_NARROW_WIDTH + 이 값 이상이어야 한다.
 */
export const NOTICE_NARROW_HYSTERESIS = 24;

export function noticeFormat(v: string | null | undefined): NoticeFormat {
  return v === "MD" || v === "HTML" ? v : "TEXT";
}

/** 분류 코드 정리 — 빈 값만 일반(NORMAL)으로 본다. MDM 에서 더한 코드는 그대로 둔다. */
export function noticeCategory(v: string | null | undefined): NoticeCategory {
  const s = (v ?? "").trim();
  return s || "NORMAL";
}

export function noticeKey(row: NoticeBoardRow): string {
  return String(row.NOTICE_ID);
}

/** 게시 중 공지 중 첫 긴급 공지(서버 정렬 순서 그대로). */
export function firstUrgent(rows: NoticeBoardRow[]): NoticeBoardRow | null {
  return rows.find((r) => noticeCategory(r.NOTICE_CATEGORY) === "URGENT") ?? null;
}

/** 게시 기간(yyyy-MM-dd) — 앞 10자만 쓴다. */
export function toDate(v: string | null | undefined): string {
  return v ? v.replace("T", " ").slice(0, 10) : "";
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * 등록 시각(C_AT, UTC Instant 예 "2026-10-01T08:20:00Z") → 로컬 "yyyy-MM-dd HH:mm".
 * 읽지 못하는 값은 글자 그대로 앞 16자를 보인다.
 */
export function toLocalDateTime(v: string | null | undefined): string {
  if (!v) return "";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v.replace("T", " ").slice(0, 16);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** 등록 시각(C_AT, UTC) → 로컬 날짜 "yyyy-MM-dd". */
export function toLocalDate(v: string | null | undefined): string {
  return toLocalDateTime(v).slice(0, 10);
}

export function noticeAuthor(row: NoticeBoardRow): string {
  // 작성자 이름(C_USR_NM)은 계약에 없다 — 사용자 원장이 다른 DB 라 서버가 조인하지 못한다. 등록자 ID 를 보인다.
  return row.C_USR_ID?.trim() || "";
}

/** 지금 선택이 목록에 없으면 첫 행으로 바꾼다(목록이 비면 null). */
export function keepSelection(rows: NoticeBoardRow[], selectedId: string | null): string | null {
  if (selectedId && rows.some((r) => noticeKey(r) === selectedId)) return selectedId;
  return rows[0] ? noticeKey(rows[0]) : null;
}

/** 탭으로 화면을 연다(포털 셸이 `portal-open-tab` 을 듣는다). */
export function openPortalTab(pageId: string): void {
  window.dispatchEvent(new CustomEvent("portal-open-tab", { detail: { pageId } }));
}

const WEEKDAYS = "일월화수목금토";

/** 2026-10-02 → "2026.10.02 (금)". */
export function formatToday(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}.${m}.${day} (${WEEKDAYS[d.getDay()]})`;
}
