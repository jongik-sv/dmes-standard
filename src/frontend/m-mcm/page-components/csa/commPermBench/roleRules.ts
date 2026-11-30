/**
 * 역할·소속 이름 규칙(2단계) — 서버 `RoleNameRules` 와 같은 목록을 FE 에서 먼저 보여 주기 위한 복사본.
 * 서버가 최종이다. 어긋나면 서버 규칙을 따른다(phase2-contract.md §3.5).
 */
import type { RoleKindTp } from "./types";

/** D23 금지어(이름에 들어 있으면 경고). */
export const NAME_WORDS: readonly string[] = ["복사", "사본", "(신)", "(옛)"];

/** D6 새 역할 목적 최소 글자 수. */
export const DESC_MIN = 10;

/** D26 소속 종료일 최대 개월 수(오늘 기준). */
export const PERIOD_MAX_MONTHS = 3;

/** 역할 ID 최대 길이(서버 `PERM_BAD_VALUE` 규칙). */
export const ROLE_ID_MAX = 30;

/** 칸 길이 상한(서버 PERM_BAD_VALUE 규칙): 이름 100, 설명·사유 300. */
export const NAME_MAX = 100;
export const TEXT_MAX = 300;

/** SYSADMIN ID(대소문자 무시) — 만들기·고치기를 서버가 PERM_FORBIDDEN 으로 막는다. 민감 역할(SYSADMIN 전용 화면을 가진 역할)은 서버만 알아 FE 는 서버 답에 맡긴다. */
export const isSysadminId = (id: string | null | undefined): boolean => (id ?? "").trim().toUpperCase() === "SYSADMIN";
export const SYSADMIN_LOCK_TEXT = "시스템 관리자(SYSADMIN) ID 로는 역할을 만들거나 고칠 수 없습니다.";

/** 길이 초과 글(글자 수, 앞뒤 공백 뺌). 넘지 않으면 null. */
export const lenError = (label: string, s: string | null | undefined, max: number): string | null =>
  [...(s ?? "").trim()].length > max ? `${label}은(는) ${max}자까지 적습니다.` : null;

/** 시작일 > 종료일이면 글(서버 PERM_PERIOD). 하나라도 비면 null. */
export const periodOrderError = (start: string | null | undefined, end: string | null | undefined): string | null =>
  start && end && start > end ? "시작일이 종료일보다 뒤입니다." : null;

export const ROLE_KIND_DEFAULT: RoleKindTp = "B";

/** D23 — 이름 경고 글. 문제 없으면 null. 막지 않는 경고다. */
export function nameWarn(nm: string | null | undefined): string | null {
  const s = (nm ?? "").trim();
  if (!s) return null;
  const word = NAME_WORDS.find((w) => s.includes(w));
  if (word) return `이름에 「${word}」 가 들어 있습니다. 역할이 하는 일을 이름에 적습니다.`;
  if (/[0-9]+$/.test(s)) return "이름이 숫자로 끝납니다. 번호 대신 구분되는 말을 씁니다.";
  return null;
}

/** D6 — 목적 글자 수가 모자라면 오류 글, 아니면 null. 앞뒤 공백은 세지 않는다. */
export function descError(desc: string | null | undefined): string | null {
  const n = [...(desc ?? "").trim()].length;
  return n >= DESC_MIN ? null : `목적을 ${DESC_MIN}자 이상 적습니다. (지금 ${n}자)`;
}

/** 역할·그룹 ID 모양 오류 글. 비면 "ID 를 적습니다.", 길면 길이 안내, 공백 있으면 안내. 문제 없으면 null. */
export function idError(id: string | null | undefined): string | null {
  const s = (id ?? "").trim();
  if (!s) return "ID 를 적습니다.";
  if ([...s].length > ROLE_ID_MAX) return `ID 는 ${ROLE_ID_MAX}자 이하로 적습니다.`;
  if (/\s/.test(s)) return "ID 에 공백을 넣지 않습니다.";
  return null;
}

/** ID 중복(대소문자 무시, 역할 관리 화면과 같은 규칙). 있으면 true. */
export const idTaken = (id: string, existing: Iterable<string>): boolean => {
  const k = id.trim().toLowerCase();
  for (const e of existing) if (e.toLowerCase() === k) return true;
  return false;
};

const pad2 = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/** 오늘 + n개월(말일 넘치면 그 달 말일). yyyy-MM-dd. */
export function addMonthsYmd(today: string, n: number): string {
  const [y, m, d] = today.split("-").map(Number);
  const first = new Date(y, m - 1 + n, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return ymd(new Date(first.getFullYear(), first.getMonth(), Math.min(d, last)));
}

/** 팀 이동 종료일 기본값 = 오늘 + 1개월. */
export const defaultEndDate = (today: string): string => addMonthsYmd(today, 1);

/** D26 — 종료일 오류 글(형식·범위 오늘 ~ +3개월). 문제 없으면 null. 같은 줄 형식 비교라 문자열 비교로 충분하다. */
export function endDateError(end: string, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) return "종료일을 yyyy-MM-dd 로 적습니다.";
  const max = addMonthsYmd(today, PERIOD_MAX_MONTHS);
  if (end < today) return "종료일이 오늘보다 앞입니다.";
  if (end > max) return `종료일은 ${max} 까지입니다. (최대 ${PERIOD_MAX_MONTHS}개월)`;
  return null;
}

// ── 소속 기간 표시(2단계 ⑦) ───────────────────────────────────

/** 서버 날짜 글(yyyy-MM-dd 또는 ISO) → yyyy-MM-dd. 모르는 모양·빈 값은 null. */
export function ymdOf(s: string | null | undefined): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s ?? "");
  return m ? m[1] : null;
}

/** 소속이 끝났는가 — 종료일이 오늘보다 앞(종료일 당일은 그날 끝까지 유효). */
export const periodEnded = (end: string | null | undefined, today: string): boolean => {
  const e = ymdOf(end);
  return !!e && e < today;
};

/** 칩 글 「~2027-02-28」. 종료일이 없으면 null(상시). */
export const periodChipText = (end: string | null | undefined): string | null => {
  const e = ymdOf(end);
  return e ? `~${e}` : null;
};

/** 오늘 + n일(yyyy-MM-dd). */
export function addDaysYmd(today: string, n: number): string {
  const [y, m, d] = today.split("-").map(Number);
  return ymd(new Date(y, m - 1, d + n));
}

/** 종료일이 오늘부터 days 일 안(오늘 포함)인가 — 곧 끝나는 소속 강조. 이미 끝났거나 종료일이 없으면 false. */
export function periodSoon(end: string | null | undefined, today: string, days = 7): boolean {
  const e = ymdOf(end);
  return !!e && e >= today && e <= addDaysYmd(today, days);
}

/** 시작일 형식 오류 글(비어 있으면 null — 시작일은 선택). */
export const startDateError = (start: string | null | undefined): string | null =>
  !start ? null : /^\d{4}-\d{2}-\d{2}$/.test(start) ? null : "시작일을 yyyy-MM-dd 로 적습니다.";

/** SYSADMIN 역할을 주는 그룹에는 기간 소속을 줄 수 없다(권한이 기간 동안만 풀리면 마지막 시스템 관리자 보호가 깨진다). */
export const SYSADMIN_GROUP_PERIOD_TEXT = "시스템 관리자(SYSADMIN) 역할을 주는 그룹에는 기간을 줄 수 없습니다.";

/** 시작일이 오늘보다 뒤인 소속의 칩 글 「2026-12-05 부터」. 이미 시작했거나 시작일이 없으면 null. */
export function periodStartChipText(start: string | null | undefined, today: string): string | null {
  const s = ymdOf(start);
  return s && s > today ? `${s} 부터` : null;
}
