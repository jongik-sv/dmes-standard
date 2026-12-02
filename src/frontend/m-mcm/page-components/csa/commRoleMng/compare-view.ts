/** 역할 비교 탭(RoleComparePanel) 순수 계산 — 화면 수 세기 · 합치기 순서 · 일치율 색. */
import { pickKeep } from "../commPermBench/clean";
import type { BadgeTone } from "@dk-oasis/shared/form";
import type { CompareObjectLine, CompareStatus } from "../commPermBench/report";

export interface StatusCounts {
  same: number;
  onlyA: number;
  onlyB: number;
  diff: number;
}

/** 화면 수(상태별). 「다른 것만」으로 거르지 않은 전체 줄로 센다. */
export function statusCounts(lines: readonly CompareObjectLine[]): StatusCounts {
  const n: StatusCounts = { same: 0, onlyA: 0, onlyB: 0, diff: 0 };
  for (const l of lines) {
    if (l.status === "SAME") n.same++;
    else if (l.status === "ONLY_A") n.onlyA++;
    else if (l.status === "ONLY_B") n.onlyB++;
    else n.diff++;
  }
  return n;
}

export interface MergePair {
  /** 없앨 역할. */
  retire: string;
  /** 남길 역할. */
  keep: string;
}

/** 합치기 버튼 둘 — 첫째(primary) = 받은 사람 적은 쪽을 없앰. 사람 수가 같으면 B 를 없앤다(pickKeep). */
export function mergeOrder(roleA: string, roleB: string, usersA: number, usersB: number): { primary: MergePair; secondary: MergePair } {
  const k = pickKeep(roleA, roleB, usersA, usersB);
  return { primary: { retire: k.retire, keep: k.keep }, secondary: { retire: k.keep, keep: k.retire } };
}

/** 권한 일치율 칩 색 — 100% 이상 = 같은 역할(danger), 90% 이상 = 거의 같음(warning). */
export function pctTone(pct: number | null | undefined): BadgeTone {
  if (pct == null || Number.isNaN(pct)) return "neutral";
  return pct >= 100 ? "danger" : pct >= 90 ? "warning" : "neutral";
}

/** 머리 줄 안내 글. 「둘 다 가진 사람」은 0 이면 뺀다. */
export function noteText(n: StatusCounts, usersA: number, usersB: number, both: number): string {
  const head = `같음 ${n.same} · 이쪽만 ${n.onlyA} · 저쪽만 ${n.onlyB} · 버튼 다름 ${n.diff} · 받은 사람 ${usersA} / ${usersB}명`;
  return both > 0 ? `${head} · 둘 다 가진 사람 ${both}명` : head;
}

/** 합치기 버튼 글. */
export function mergeLabel(retireName: string, keepName: string, primary: boolean): string {
  return `「${retireName}」를 「${keepName}」로 합치기${primary ? " · 받은 사람 적은 쪽을 없앰" : ""}`;
}

/** 차이 칸 글(머리 줄 안내와 같은 말). */
export const STATUS_LABEL: Readonly<Record<CompareStatus, string>> = { SAME: "같음", ONLY_A: "이쪽만", ONLY_B: "저쪽만", DIFF: "버튼 다름" };
