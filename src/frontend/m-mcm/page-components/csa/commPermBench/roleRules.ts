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
