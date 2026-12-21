/**
 * 표시명 폴백(TSK-04-04 design.md I11, 수용 기준 2). 사전은 셋을 다 내려보내고 고르지 않으므로 표시 쪽이
 * 빈 칸을 짧은 → 중간 → 긴 → 논리명 순으로 더 긴 쪽으로 채운다. 공백만 있는 값은 빈 값이다.
 */
import type { LabelSet } from "./types";

export interface LabelSource {
  columnName: string;
  labelLong?: string | null;
  labelMid?: string | null;
  labelShort?: string | null;
}

function present(value: string | null | undefined): string | null {
  if (value == null) return null;
  return value.trim() === "" ? null : value;
}

export function resolveLabels(row: LabelSource): LabelSet {
  const labelLong = present(row.labelLong) ?? row.columnName;
  const labelMid = present(row.labelMid) ?? labelLong;
  const labelShort = present(row.labelShort) ?? labelMid;
  return { labelLong, labelMid, labelShort };
}

/** 목록 표시용 — 긴 / 중간 / 짧은. */
export function formatLabels(row: LabelSource): string {
  const r = resolveLabels(row);
  return `${r.labelLong} / ${r.labelMid} / ${r.labelShort}`;
}

/**
 * 표시명 3종 제안 — 서버 `LabelSuggester.suggest` 와 같은 규칙(TSK-04-04 §6.8, I10). 긴 = 논리명(24자 초과면 빈 값),
 * 중간·짧은 = 논리명 → 공백 제거 → 앞 단어부터 하나씩 떼고 공백 제거 순으로 12·6자 이하인 첫 후보. 길이는 code point 수다.
 * 「사용할 말」을 바꿔 논리명이 서버 분해 결과와 달라졌을 때 화면에서 다시 계산한다(D-170).
 */
export function suggestLabels(logicalName: string): { labelLong: string; labelMid: string; labelShort: string } {
  const name = logicalName.trim().replace(/\s+/g, " ");
  if (!name) return { labelLong: "", labelMid: "", labelShort: "" };
  const len = (s: string) => Array.from(s).length;
  const words = name.split(" ");
  const candidates = [name, name.replace(/ /g, "")];
  for (let k = 1; k < words.length; k++) candidates.push(words.slice(k).join(""));
  const pick = (limit: number) => candidates.find((c) => len(c) <= limit) ?? "";
  return { labelLong: len(name) <= 24 ? name : "", labelMid: pick(12), labelShort: pick(6) };
}
