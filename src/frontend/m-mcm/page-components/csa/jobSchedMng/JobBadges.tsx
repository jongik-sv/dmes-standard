"use client";

/** 예약 작업 그리드 셀 배지 — 최근 결과·사용 여부·유형(코드 없음 포함). 색은 의미 토큰만 쓴다. */
import { GridBadge, GridBadgeGroup } from "@dk-oasis/shared/grid";

import { RUN_STATUS_LABEL, type RunStatus } from "./types";

const STATUS_COLORS: Record<RunStatus, { bg?: string; color?: string; muted?: boolean }> = {
  OK: { bg: "var(--color-success-soft)", color: "var(--color-success)" },
  FAIL: { bg: "var(--color-danger-soft)", color: "var(--color-danger)" },
  RUN: { bg: "var(--color-primary-soft)", color: "var(--color-primary)" },
  SKIP: { muted: true },
  TIMEOUT: { bg: "var(--color-warning-soft)", color: "var(--color-warning)" },
};

export function RunStatusBadge({ status }: { status: string }) {
  if (!(status in STATUS_COLORS)) return null;
  const key = status as RunStatus;
  const style = STATUS_COLORS[key];
  return <GridBadge label={RUN_STATUS_LABEL[key]} bg={style.bg} color={style.color} muted={style.muted} />;
}

/** 사용 여부 배지 — 색은 Y/N 으로 고르고, 글자는 마스터 코드 USE_YN 이름(목록 패널이 한 번 불러 넘긴다). */
export function UseBadge({ useYn, label }: { useYn: string; label: string }) {
  return useYn === "N" ? (
    <GridBadge label={label} muted />
  ) : (
    <GridBadge label={label} bg="var(--color-success-soft)" color="var(--color-success)" />
  );
}

export function KindBadges({ label, codeMissing }: { label: string; codeMissing: boolean }) {
  return (
    <GridBadgeGroup>
      <GridBadge label={label} bg="var(--color-primary-soft)" color="var(--color-primary)" />
      {codeMissing ? <GridBadge label="코드 없음" bg="var(--color-danger-soft)" color="var(--color-danger)" /> : null}
    </GridBadgeGroup>
  );
}
