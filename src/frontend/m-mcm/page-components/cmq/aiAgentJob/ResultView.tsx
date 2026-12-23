"use client";

/**
 * 결과 한 건의 두 조각 — 보고서(핵심 숫자·요약·확인할 점)와 대상일의 조회 자료. 엑셀은 그리드 설정 메뉴의 「엑셀 출력」, HTML 파일은 [HTML 저장] 이 맡는다.
 * 상하 분할은 ResultPane 이 한다. 분할 틀(ContentBody)은 자신의 직속 자식만 중첩으로 다루므로 여기서 감싸면 높이가 0 이 된다.
 */
import { memo, useMemo } from "react";

import { Badge, Button, NoticeBox } from "@dk-oasis/shared/form";
import { AgDataGrid, GridPanel } from "@dk-oasis/shared/grid";
import { PanelFrame } from "@dk-oasis/shared/layout";

import { downloadHtml } from "@/lib/utils/download-html";

import { renderCodeBadge } from "../../../widget-types/_query/code-cells";
import { codeGroupsOf, TABLE_ROW_KEY, toColumnDefs, toGridRows } from "../../../widget-types/_query/format";
import { useCodeLabels } from "../../../widget-types/_query/use-code-options";
import { dashDate, headlineFacts, shortDateTime } from "./model";
import { resultFileName, resultHtml } from "./result-html";
import { StatusTag } from "./StatusBadge";
import type { ResultDetail } from "./types";

const STYLE = `
.ai-result { padding: var(--spacing-md); font-size: var(--font-size-sm); color: var(--color-text); }
.ai-result__meta { display: flex; flex-wrap: wrap; align-items: center; gap: var(--spacing-xs) var(--spacing-md); color: var(--color-text-muted); }
.ai-result__tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: var(--spacing-sm); margin: var(--spacing-md) 0; }
.ai-result__tile { border: 1px solid var(--color-border); border-radius: var(--radius-md); padding: var(--spacing-sm) var(--spacing-md); }
.ai-result__tile dt { color: var(--color-text-muted); font-size: var(--font-size-xs); }
.ai-result__tile dd { margin: 0; font-size: var(--font-size-lg); font-weight: 700; font-variant-numeric: tabular-nums; }
.ai-result h4 { display: flex; align-items: center; gap: var(--spacing-sm); margin: var(--spacing-md) 0 var(--spacing-xs); font-size: var(--font-size-md); }
.ai-result ul { margin: 0; padding-left: 1.2em; line-height: 1.7; }
`;

function ResultReportImpl({ detail }: { detail: ResultDetail }) {
  const tiles = headlineFacts(detail);
  const codeLabels = useCodeLabels(useMemo(() => codeGroupsOf(detail.columns), [detail.columns]));
  const right = (
    <div style={{ display: "flex", alignItems: "center", gap: "var(--spacing-sm)" }}>
      <StatusTag status={detail.status} />
      {detail.hasReport ? (
        <Button size="sm" aiPress="direct" onClick={() => downloadHtml(resultFileName(detail), resultHtml(detail, codeLabels))}>
          HTML 저장
        </Button>
      ) : null}
    </div>
  );
  return (
    <PanelFrame title={detail.title} right={right} testId="ai-result-report">
      <style href="mcm-cmq-ai-agent-result" precedence="default">
        {STYLE}
      </style>
      <div className="ai-result">
        <div className="ai-result__meta">
          <span>대상일 {dashDate(detail.baseDd)}</span>
          <span>완료 {shortDateTime(detail.endedAt)}</span>
          <span>등록자 {detail.ownerNm}</span>
        </div>
        {detail.msg ? <NoticeBox tone={detail.status === "FAIL" || detail.status === "BLOCKED" ? "danger" : "warning"}>{detail.msg}</NoticeBox> : null}
        {tiles.length > 0 ? (
          <dl className="ai-result__tiles">
            {tiles.map((f) => (
              <div key={f.key} className="ai-result__tile">
                <dt>{f.label}</dt>
                <dd>{f.text}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {detail.aiWritten ? (
          <>
            <h4>
              요약 <Badge label="AI가 작성한 문장" tone="primary" title={detail.modelNm ? `모델: ${detail.modelNm}` : undefined} />
            </h4>
            <ul>
              {detail.summary.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
            {detail.checks.length > 0 ? (
              <>
                <h4>
                  확인할 점 <Badge label="AI가 작성한 문장" tone="primary" />
                </h4>
                <ul>
                  {detail.checks.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </>
            ) : null}
          </>
        ) : null}
        {detail.facts.length > 0 ? (
          <>
            <h4>계산 값</h4>
            <ul>
              {detail.facts.map((f) => (
                <li key={f.key}>
                  {f.label}: {f.text}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </PanelFrame>
  );
}

export const ResultReport = memo(ResultReportImpl);

function ResultRowsImpl({ detail }: { detail: ResultDetail }) {
  const codeLabels = useCodeLabels(useMemo(() => codeGroupsOf(detail.columns), [detail.columns]));
  const columns = useMemo(
    () => toColumnDefs(Object.keys(detail.rows[0] ?? {}), { sql: "", columns: detail.columns }, detail.rows, { codeLabels, renderBadge: renderCodeBadge }),
    [detail, codeLabels],
  );
  const rows = useMemo(() => toGridRows(detail.rows), [detail.rows]);
  const excelExport = useMemo(() => ({ title: `${detail.jobNm}_${detail.baseDd}`, testId: "ai-result-excel" }), [detail.jobNm, detail.baseDd]);

  return (
    <GridPanel title={`조회 자료 (${dashDate(detail.baseDd)})`} count={detail.rowCnt}>
      <AgDataGrid
        key={detail.runId}
        gridId="ai-result-rows"
        personalize={false}
        rowKey={TABLE_ROW_KEY}
        columns={columns}
        data={rows}
        columnSizing="fit"
        excelExport={excelExport}
      />
    </GridPanel>
  );
}

export const ResultRows = memo(ResultRowsImpl);
