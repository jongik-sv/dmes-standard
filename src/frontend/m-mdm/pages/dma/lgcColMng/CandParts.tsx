"use client";

/**
 * 탭 ② 의 작은 부품 — 다음 단계 단추(비활성 + 툴팁)와 용어 대상 상태 표지.
 * 막힌 단추는 마우스 이벤트를 받지 않는 브라우저가 있어, 툴팁(`title`)은 단추를 감싼 칸에 단다.
 */
import { memo } from "react";

import { Badge, Button, type ButtonVariant } from "@dk-oasis/shared/form";

import { CAND_STAT_BADGE, CAND_TAB_LABEL, NEXT_PHASE_TIP, type CandStatKey } from "./CandTypes";

export interface NextPhaseButtonProps {
  label: string;
  variant?: ButtonVariant;
  size?: "sm" | "mini";
  testId?: string;
}

/** P2 서버 동작이 붙기 전까지 늘 막힌 단추. */
export const NextPhaseButton = memo(function NextPhaseButton({ label, variant, size, testId }: NextPhaseButtonProps) {
  return (
    <span title={NEXT_PHASE_TIP} style={{ display: "inline-flex" }} data-testid={testId ? `${testId}-tip` : undefined}>
      <Button variant={variant} size={size} disabled data-testid={testId}>
        {label}
      </Button>
    </span>
  );
});

export function CandStatBadge({ stat }: { stat: CandStatKey | null | undefined }) {
  if (!stat) return null;
  const spec = CAND_STAT_BADGE[stat];
  return <Badge label={CAND_TAB_LABEL[stat]} tone={spec.tone} variant={spec.variant} />;
}

/** 점수 표시 — 소수 셋째 자리. 없으면 빈 글. */
export function kureScoreText(score: number | null | undefined): string {
  return typeof score === "number" && Number.isFinite(score) ? score.toFixed(3) : "";
}
