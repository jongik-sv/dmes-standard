/** 「점검」 화면 공용 모양 — 색 이름(Tone) → shared Badge 색 · 상자 바탕. */
import type { CSSProperties } from "react";
import type { BadgeTone } from "@dk-oasis/shared/form";
import type { Tone } from "./check";

export const BADGE_TONE: Readonly<Record<Tone, BadgeTone>> = {
  bad: "danger",
  warn: "warning",
  line: "neutral",
  ok: "success",
  acc: "primary",
};

const VAR: Readonly<Record<Tone, string>> = {
  bad: "danger",
  warn: "warning",
  line: "border",
  ok: "success",
  acc: "primary",
};

/** 안내 상자(권장 · 저장 전 확인) 모양. */
export function boxStyle(tone: Tone): CSSProperties {
  const v = VAR[tone];
  return {
    padding: "6px 8px",
    border: `1px solid var(--color-${v})`,
    background: tone === "line" ? "transparent" : `var(--color-${v}-soft)`,
    borderRadius: 4,
  };
}

/** 일치율 칸 글 색 — 90% 이상 주황 · 100% 빨강. */
export function pctColor(pct: number | null | undefined): string | undefined {
  if (pct == null) return undefined;
  if (pct >= 100) return "var(--color-danger)";
  if (pct >= 90) return "var(--color-warning)";
  return undefined;
}
