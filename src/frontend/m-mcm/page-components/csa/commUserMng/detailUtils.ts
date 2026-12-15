/**
 * commUserMng 화면 루트와 상세 폼(CommUserDetailForm)이 함께 쓰는 순수 값·함수.
 */
import type { GridRow } from "./types";

/** 행 식별 — 신규 행은 그리드 임시 키, 조회 행은 합성 키, 둘 다 없으면 USER_ID. */
export function getRowKey(row: GridRow): string {
  return (
    (row.__gridTempId as string) ||
    (row.__rowId as string) ||
    String((row as { USER_ID?: unknown }).USER_ID ?? "")
  );
}

/** 내부/외부 구분 마루 코드(MDM V18 IN_OUT_EMP_TP). 선택지는 useMasterCode 로 받는다. */
export const IN_OUT_CODE = "IN_OUT_EMP_TP";
/** 내부/외부 구분 — 마스터코드를 받지 못할 때 보일 이름(As-Is ds_inOutEmpTp·V18 과 같은 I=내부 / O=외부). */
export const IN_OUT_FALLBACK: Readonly<Record<string, string>> = { I: "내부", O: "외부" };

/**
 * BE LocalDateTime ISO / "yyyyMMdd" 8자 / "yyyy-MM-dd" / null → DatePicker (`<input type="date">`)
 * 가 받을 수 있는 "yyyy-MM-dd" 문자열로 정규화. invalid → 빈 문자열.
 * As-Is xfdl Calendar dateformat="yyyy-MM-dd" (xfdl:113 / 125) 정합.
 */
export function toDateInputValue(v: unknown): string {
  if (v == null) return "";
  const s = String(v).trim();
  if (!s || s === "null") return "";
  // ISO yyyy-MM-dd[Thh:mm:ss...] → 앞 10자
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.substring(0, 10);
  // yyyyMMdd 8자
  if (/^\d{8}$/.test(s)) return `${s.substring(0, 4)}-${s.substring(4, 6)}-${s.substring(6, 8)}`;
  return "";
}

/** 본인 계정 잠금 막기 문구(perm-crudfix c5 a — 서버 SELF_LOCKOUT 과 같은 문구). */
export const SELF_LOCKOUT_MSG = "본인 계정은 삭제하거나 끌 수 없습니다.";

/** 날짜 값 → yyyyMMdd(못 읽으면 ""). */
function ymd(v: unknown): string {
  const d = toDateInputValue(v);
  return d ? d.replace(/-/g, "") : "";
}

/**
 * 이 줄이 로그인한 본인(me) 계정을 잠그는가 — 삭제이거나, 수정으로 유효 기간이 오늘(today = yyyyMMdd)을 벗어나면 true.
 * 서버(CommUserMngSaveService)와 같은 기준: 끝 날은 그날까지 쓸 수 있다. me 가 비면(로그인 정보 없음) 보지 않는다.
 */
export function locksSelf(row: { USER_ID?: unknown; START_ACTIVE_DATE?: unknown; END_ACTIVE_DATE?: unknown; nativeeditor_status?: string },
                          me: string, today: string): boolean {
  if (!me || String(row.USER_ID ?? "").trim().toLowerCase() !== me.trim().toLowerCase()) return false;
  if (row.nativeeditor_status === "deleted") return true;
  if (row.nativeeditor_status !== "updated") return false;
  const end = ymd(row.END_ACTIVE_DATE);
  const start = ymd(row.START_ACTIVE_DATE);
  return (!!end && end < today) || (!!start && start > today);
}

/** 오늘(KST — 서버 판정과 같은 날짜) yyyyMMdd. */
export function todayYmd(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" })
    .format(now)
    .replace(/-/g, "");
}

/**
 * 고른 사용자의 상세 칸을 목록 행에 덮는다 (2026-11-29 — 목록은 그리드·행 동작이 쓰는 칸만 받는다).
 * 같은 USER_ID 이고 고치지 않은 행(nativeeditor_status 빈 값)에만 덮는다 — 고친 행은 사용자가 고친 값을 지킨다.
 * 행 키(__rowId)는 그대로 둔다. 바뀐 행이 없으면 같은 배열을 돌려준다.
 */
export function mergeDetail<T extends GridRow>(rows: T[], userId: string, detail: Record<string, unknown>): T[] {
  let changed = false;
  const next = rows.map((r) => {
    if (String((r as { USER_ID?: unknown }).USER_ID ?? "") !== userId || r.nativeeditor_status) return r;
    changed = true;
    return { ...r, ...detail, __rowId: r.__rowId } as T;
  });
  return changed ? next : rows;
}
