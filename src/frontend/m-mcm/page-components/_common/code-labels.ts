/**
 * 공통관리(m-mcm) 화면이 함께 쓰는 코드 이름 상수 — 같은 뜻을 화면마다 다른 글자로 보이던 것을 한 곳에 모은다(2026-12-15 마스터코드 전환 5단계).
 *
 * - 마스터 코드로 옮긴 것(USE_YN 등)은 여기 값을 조회 실패 때의 기본 이름으로만 쓴다. 조회는 같은 폴더의 훅이 맡는다.
 * - 값(코드)은 바꾸지 않는다. 화면에 보이는 이름만 맞춘다.
 * - @dk-oasis/shared 를 런타임 import 하지 않는다(순수 모델 파일과 시험이 그대로 불러 쓴다).
 */

// ── 사용 여부(USE_YN) ─────────────────────────────────────────────

/** 사용 여부 열 머리·칸 이름. 화면마다 사용구분·사용 유무·사용여부·사용으로 달랐다. */
export const USE_YN_HEADER = "사용 여부";

/** 마스터 코드 USE_YN 조회 실패 때 쓸 이름. 모듈 상수로 둔다(useMasterCode fallback 규칙). */
export const USE_YN_FALLBACK: Readonly<Record<string, string>> = { Y: "사용", N: "미사용" };

// ── 모듈(MODULE) ──────────────────────────────────────────────────

/**
 * 마스터 코드 MODULE 조회 실패 때 쓸 이름 — 값은 대문자 모듈 코드.
 * 화면마다 MCM · MCM 공통 · 공통 · mcm (공통관리)로 달랐던 표시를 이 이름 하나로 맞춘다.
 */
export const MODULE_NAME_FALLBACK: Readonly<Record<string, string>> = {
  MCM: "공통",
  MDM: "기준정보",
  MPP: "생산",
  MLS: "물류",
  MQC: "품질",
  MPN: "APS",
};

/** 모듈 코드 → 이름. 대소문자를 맞춰 찾고(위젯·MDM 캐시는 소문자 값), 모르는 코드는 그대로, 빈 값은 빈 문자열. */
export function moduleNameOf(labels: Readonly<Record<string, string>>, code: string | null | undefined): string {
  if (!code) return "";
  return labels[code.toUpperCase()] ?? code;
}

/**
 * 모듈 값 목록 → 선택지. 값은 화면 상수 그대로(작업 경로·URL 이 값을 쓴다 — 소문자 값도 그대로), 이름만 `nameOf` 로 고른다.
 * `nameOf` 는 useModuleNames 가 준다.
 */
export function moduleOptions(codes: readonly string[], nameOf: (code: string) => string): { value: string; label: string }[] {
  return codes.map((value) => ({ value, label: nameOf(value) }));
}

// ── 메뉴 표시 여부(MENU_VIEW_YN) ─────────────────────────────────

/** 메뉴 표시 여부 이름 — 메뉴 관리는 표시/미표시, OBJECT 관리는 보임/숨김이었다 → 표시/미표시. */
export const MENU_VIEW_YN_LABEL: Readonly<Record<string, string>> = { Y: "표시", N: "미표시" };

/** 메뉴 표시 여부 선택지. */
export const MENU_VIEW_YN_OPTIONS: { value: string; label: string }[] = [
  { value: "Y", label: MENU_VIEW_YN_LABEL.Y },
  { value: "N", label: MENU_VIEW_YN_LABEL.N },
];

/** 메뉴 표시 여부 이름. 'N'(대소문자 무관)만 미표시, 그 밖(빈 값 포함)은 표시 — 사이드바와 같은 규칙(commMenuMng menu-folder normalizeViewYn). */
export function menuViewYnLabel(v: unknown): string {
  return String(v ?? "").trim().toUpperCase() === "N" ? MENU_VIEW_YN_LABEL.N : MENU_VIEW_YN_LABEL.Y;
}

// ── 메뉴 셋(MENU_TP) ─────────────────────────────────────────────

/** 메뉴 셋 선택지 — 「WEB」만 보이던 화면도 「웹 (WEB)」으로 맞춘다. */
export const MENU_SET_OPTIONS: { value: string; label: string }[] = [
  { value: "WEB", label: "웹 (WEB)" },
  { value: "MOBIL", label: "모바일 (MOBIL)" },
];

const MENU_SET_LABEL: Readonly<Record<string, string>> = Object.fromEntries(MENU_SET_OPTIONS.map((o) => [o.value, o.label]));

/** 메뉴 셋 이름. 모르는 값은 그대로. */
export function menuSetLabel(v: unknown): string {
  const s = String(v ?? "");
  return MENU_SET_LABEL[s] ?? s;
}

// ── 인사 정보 구분(EVT_TP) ───────────────────────────────────────

/** ERP 인사 정보 구분 이름(6종). 팀 기본 권한은 INFO 없이 5종을 따로 두었다 → 이 표 하나를 쓴다. */
export const HR_EVT_TP_LABEL: Readonly<Record<string, string>> = {
  HIRE: "입사",
  LEAVE: "휴직",
  RETURN: "복직",
  RETIRE: "퇴직",
  MOVE: "부서 이동",
  INFO: "이름·연락처 변경",
};

// ── 버튼 권한(BTN_PERM) ──────────────────────────────────────────

/**
 * 버튼 action 코드 → 이름. 역할 관리·권한 작업대가 따로 두던 표(엑셀/내보내기·올리기/가져오기·인쇄/출력)를 하나로 모았고,
 * 퍼미션 관리는 코드만 보이던 것을 이름으로 바꾼다. 모르는 코드는 코드 그대로(칩 title 에는 늘 코드).
 * 엑셀·출력은 실제 화면 단추 글자(화면 사용 통계 [엑셀], 부재료 [성적서출력])에 맞춘다.
 */
export const BTN_PERM_LABEL: Readonly<Record<string, string>> = {
  search: "조회",
  find: "찾기",
  save: "저장",
  delete: "삭제",
  import: "가져오기",
  export: "엑셀",
  print: "출력",
  copy: "복사",
  confirm: "확정",
  cancel: "취소",
  approve: "승인",
  reject: "반려",
  close: "마감",
  order: "생산지시",
  send: "전송",
  read: "사용자 도움말 보기",
  readIt: "IT 도움말 보기",
};

/** 버튼 action 코드 → 이름. 모르는 코드는 그대로. */
export const btnPermLabel = (code: string): string => BTN_PERM_LABEL[code] ?? code;

// ── OBJECT 유형(OBJECT_TYPE) ─────────────────────────────────────

/**
 * 오브젝트 유형 (2026-11-28) — BE `SecObjType`(SCREEN·POPUP·SUB·WIDGET)과 같다. 값을 바꾸면 BE 도 함께 고친다.
 * 메뉴 화면 코드는 V29 에서 WEB → SCREEN(메뉴 셋 WEB 과 이름이 겹쳐서). 옛 값 WEB 은 SCREEN 으로 읽는다.
 * OBJECT 관리는 이름, 메뉴 관리는 코드로 보이던 것을 이름으로 맞춘다.
 */
export const OBJECT_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: "SCREEN", label: "메뉴 화면" },
  { value: "POPUP", label: "팝업" },
  { value: "SUB", label: "화면 안 기능" },
  { value: "WIDGET", label: "도구 위젯" },
];

/** 저장된 유형을 선택 값으로 — 빈 값과 옛 값 WEB 은 SCREEN(BE 와 같다), 대소문자는 맞춘다. 목록에 없는 값은 그대로 둔다. */
export function objectTypeValue(raw: unknown): string {
  const v = String(raw ?? "").trim().toUpperCase();
  return v === "" || v === "WEB" ? "SCREEN" : v;
}

/** 오브젝트 유형 이름. 모르는 값은 그대로. */
export function objectTypeLabel(raw: unknown): string {
  const v = objectTypeValue(raw);
  return OBJECT_TYPE_OPTIONS.find((o) => o.value === v)?.label ?? v;
}

// ── 본문 형식(CONTENT_FORMAT) ────────────────────────────────────

/** 본문 형식 이름 — 공지(TEXT/MD/HTML)와 메모 위젯(text/md/html)의 값은 그대로 두고 이름만 맞춘다. 키는 대문자 값. */
export const BODY_FORMAT_LABEL: Readonly<Record<"TEXT" | "MD" | "HTML", string>> = {
  TEXT: "텍스트",
  MD: "마크다운",
  HTML: "HTML",
};

// ── 분류 없음 ────────────────────────────────────────────────────

/** 분류가 없는 행·선택지 이름 — 없음·미분류·빈칸이 섞여 있었다. */
export const UNCATEGORIZED_LABEL = "미분류";
