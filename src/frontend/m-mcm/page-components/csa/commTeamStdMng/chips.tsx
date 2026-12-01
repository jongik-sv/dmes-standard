import { Badge, type BadgeTone } from "@dk-oasis/shared/form";
import { GridBadge } from "@dk-oasis/shared/grid";
import type { Chip, ChipTone } from "./model";

/** 칩 뜻 → Badge tone. 「고침·보조 팀」 은 primary, 「그 밖」 은 윤곽. */
const TONE: Record<ChipTone, BadgeTone> = { ok: "success", warn: "warning", bad: "danger", edit: "primary", line: "neutral" };

const GRID_COLOR: Record<Exclude<ChipTone, "line">, { bg: string; color: string }> = {
  ok: { bg: "var(--color-success-soft)", color: "var(--color-success)" },
  warn: { bg: "var(--color-warning-soft)", color: "var(--color-warning)" },
  bad: { bg: "var(--color-danger-soft)", color: "var(--color-danger)" },
  edit: { bg: "var(--color-primary-soft)", color: "var(--color-primary)" },
};

/** 그리드 밖 칩. */
export function ChipBadge({ chip }: { chip: Chip }) {
  return <Badge tone={TONE[chip.tone]} variant={chip.tone === "line" ? "outline" : "soft"} label={chip.label} />;
}

/** 그리드 셀 안 칩. */
export function CellChip({ chip }: { chip: Chip }) {
  return chip.tone === "line" ? <GridBadge label={chip.label} muted /> : <GridBadge label={chip.label} {...GRID_COLOR[chip.tone]} />;
}
