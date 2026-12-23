"use client";

/** 실행 상태 배지 — 그리드 칸은 GridBadge, 그 밖은 Badge. 색은 의미 토큰만 쓴다. */
import { Badge } from "@dk-oasis/shared/form";
import { GridBadge } from "@dk-oasis/shared/grid";

import { statusOf, type Tone } from "./model";

const GRID_COLORS: Record<Tone, { bg?: string; color?: string; muted?: boolean }> = {
  neutral: { muted: true },
  primary: { bg: "var(--color-primary-soft)", color: "var(--color-primary)" },
  success: { bg: "var(--color-success-soft)", color: "var(--color-success)" },
  warning: { bg: "var(--color-warning-soft)", color: "var(--color-warning)" },
  danger: { bg: "var(--color-danger-soft)", color: "var(--color-danger)" },
};

export function StatusCell({ status }: { status: string }) {
  const s = statusOf(status);
  return s ? <GridBadge label={s.label} {...GRID_COLORS[s.tone]} /> : null;
}

export function StatusTag({ status }: { status: string }) {
  const s = statusOf(status);
  return s ? <Badge label={s.label} tone={s.tone} /> : null;
}
