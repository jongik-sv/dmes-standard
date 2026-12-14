"use client";

/** 검사 목록(L-041)과 하위 도메인 재실행 결과 — 도메인검증 응답. 첫 오류에서 멈추지 않고 모두 보인다. */
import { useMemo } from "react";
import { AgDataGrid, type GridColumn } from "@dk-oasis/shared/grid";
import { isFailedResult, issueLevelBadgeCss, issueLevelLabel, resultBadgeCss, resultLabel } from "../change-view";
import type { IssueRow, TestResultRow } from "../types";
import { hint } from "./styles";
import { uiCols } from "@/ui-meta";

const ISSUE_COLUMNS: GridColumn[] = uiCols([
  { key: "CODE", header: "규칙", width: 70, align: "center" },
  { key: "LEVEL", header: "수준", width: 60, align: "center",
    render: (v) => <span style={issueLevelBadgeCss(String(v ?? ""))}>{issueLevelLabel(String(v ?? ""))}</span> },
  { key: "FIELD", header: "필드", width: 110 },
  { key: "MESSAGE", header: "메시지", width: 420,
    render: (v, r) => <span style={{ color: r.LEVEL === "ERROR" ? "var(--color-danger)" : undefined }}>{String(v ?? "")}</span> },
]);

const DESC_COLUMNS: GridColumn[] = uiCols([
  { key: "DOMAIN_NAME", header: "하위 도메인", width: 150 },
  { key: "VALUE", header: "입력", width: 100 },
  { key: "EXPECT", header: "기대", width: 60, render: (v) => String(v) },
  { key: "RESULT", header: "결과", width: 90,
    render: (v) => <span style={resultBadgeCss(String(v ?? ""))}>{resultLabel(String(v ?? ""))}</span> },
  { key: "MESSAGE", header: "메시지", width: 220,
    render: (v, r) => <span style={{ color: isFailedResult(String(r.RESULT ?? "")) ? "var(--color-danger)" : "var(--color-text-muted)" }}>{String(v ?? "")}</span> },
], ["DOMAIN_NAME"]);

export interface DomainCheckListProps {
  validated: boolean;
  ok: boolean | undefined;
  issues: IssueRow[];
  descendantResults: TestResultRow[];
  /** 검사 전 안내 문구. */
  pendingHint?: string;
  /** 그리드 이름의 바탕 — 같은 화면에 두 번 뜨면(부모 연결 모달) 구분 값을 넘긴다. 검사 목록은 `{gridId}Issues`, 하위 결과는 `{gridId}Descendants`. */
  gridId?: string;
}

export function DomainCheckList({ validated, ok, issues, descendantResults, pendingHint, gridId = "check" }: DomainCheckListProps) {
  const issueData = useMemo(() => issues.map((i, idx) => ({ ...i, ROW_KEY: idx })), [issues]);
  const descData = useMemo(() => descendantResults.map((r, idx) => ({ ...r, ROW_KEY: idx })), [descendantResults]);
  if (!validated) return <p style={hint}>{pendingHint ?? "[도메인검증] 을 누르면 검사 목록이 보입니다"}</p>;
  return (
    <div className="domain-mng__checks">
      <p className="domain-mng__check-summary" style={ok ? { color: "var(--color-success)" } : { color: "var(--color-danger)" }}>
        {ok ? "검사 통과" : "검사 실패"} — 오류 {issues.filter((i) => i.LEVEL === "ERROR").length}건 · 경고{" "}
        {issues.filter((i) => i.LEVEL === "WARN").length}건
      </p>
      {issues.length > 0 && (
        <AgDataGrid gridId={`${gridId}Issues`} title="검사 오류·경고" columnSizing="fit" columns={ISSUE_COLUMNS} data={issueData} rowKey="ROW_KEY"
          height={160} />
      )}
      {descendantResults.length > 0 && (
        <AgDataGrid gridId={`${gridId}Descendants`} title="하위 도메인 재실행 결과" columnSizing="fit" columns={DESC_COLUMNS} data={descData}
          rowKey="ROW_KEY" height={140} />
      )}
    </div>
  );
}
