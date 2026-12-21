"use client";

/**
 * 탭 ③ 컬럼 사전 대응의 작은 부품 — 다음 단계(P3) 단추·빈 수치 표시·구역 머리.
 * 서버 동작(mapSearch·mapSave·groupSame·domainDraft·numReplace·numCancel)은 P3 에서 붙인다. 그때까지 단추는 늘 막고 툴팁으로 까닭을 보인다.
 */
import type { ReactNode } from "react";

import { Button } from "@dk-oasis/shared/form";

/** 막힌 단추의 툴팁. */
export const MAP_NEXT_PHASE_TIP = "다음 단계에서 열립니다";

/** 값이 아직 없는 수치 칸. */
export const MAP_EMPTY_VALUE = "—";

/** 다음 단계 단추 — 늘 비활성. 막힌 단추는 브라우저에 따라 툴팁이 안 뜨므로 감싼 칸에도 같은 툴팁을 둔다. */
export function MapNextPhaseButton({ label, primary, testId }: { label: string; primary?: boolean; testId?: string }) {
  return (
    <span title={MAP_NEXT_PHASE_TIP} data-testid={testId ? `${testId}-wrap` : undefined}>
      <Button variant={primary ? "primary" : "default"} disabled title={MAP_NEXT_PHASE_TIP} data-testid={testId}>
        {label}
      </Button>
    </span>
  );
}

/** 단추 여러 개를 한 줄로. */
export function MapButtonRow({ children }: { children: ReactNode }) {
  return <span style={{ display: "inline-flex", gap: "var(--spacing-xs)", flexWrap: "wrap" }}>{children}</span>;
}

/** 머리 옆 흐린 안내 글. */
export function MapHint({ children }: { children: ReactNode }) {
  return <span style={{ fontSize: "var(--font-size-sm)", color: "var(--color-text-secondary)", fontWeight: 400 }}>{children}</span>;
}

/** 테두리 상자 안 규칙 글 한 칸(제목 + 본문). */
export function MapRuleBox({ title, children, testId }: { title: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <div
      data-testid={testId}
      style={{
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-sm)",
        padding: "var(--spacing-sm) var(--spacing-md)",
        lineHeight: 1.6,
        minWidth: 0,
      }}
    >
      <b>{title}</b>
      <br />
      {children}
    </div>
  );
}
