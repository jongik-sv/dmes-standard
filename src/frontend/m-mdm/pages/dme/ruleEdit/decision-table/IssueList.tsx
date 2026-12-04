"use client";

/**
 * 검사 메시지 목록 — 앞 `ISSUE_PAGE`(1,000)줄만 그리고 [더 보기] 로 1,000줄씩 더 그린다(2026-12-04). 2,600행 룰은 메시지가 4,800줄이라
 * 한꺼번에 그리면 룰을 여닫을 때마다 DOM 절반 이상을 이 목록이 차지한다. 줄 순서는 검사 결과 순서 그대로다.
 */
import { useState } from "react";

import { Button } from "@dk-oasis/shared/form";

import type { RuleIssueView } from "../types";

export const ISSUE_PAGE = 1000;

function issueLine(i: RuleIssueView): string {
  const rows = i.rowIds.length > 0 ? ` 행 ${i.rowIds.join(", ")}` : "";
  return `[${i.code}]${rows}${i.message ? ` — ${i.message}` : ""}`;
}

export function IssueList({ issues, testId, withSeverity = true }: { issues: readonly RuleIssueView[]; testId?: string; withSeverity?: boolean }) {
  const [limit, setLimit] = useState(ISSUE_PAGE);
  const rest = issues.length - limit;
  return (
    <>
      <ul data-testid={testId} style={{ margin: "var(--spacing-xs) 0", paddingLeft: "var(--spacing-lg)" }}>
        {issues.slice(0, limit).map((i, idx) => (
          <li
            key={`${i.code}-${idx}`}
            style={{ color: withSeverity && i.severity === "ERROR" ? "var(--color-danger)" : "var(--color-text-secondary)" }}
          >
            {withSeverity && (i.severity === "ERROR" ? "오류 " : "경고 ")}
            {issueLine(i)}
          </li>
        ))}
      </ul>
      {rest > 0 && (
        <Button size="sm" data-testid={testId ? `${testId}-more` : undefined} onClick={() => setLimit((n) => n + ISSUE_PAGE)}>
          {`더 보기 (남은 ${rest.toLocaleString("ko-KR")}건)`}
        </Button>
      )}
    </>
  );
}
