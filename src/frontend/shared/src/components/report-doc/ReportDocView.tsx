"use client";

/**
 * 보고서를 화면에 그린다 — 파일과 같은 순서·같은 규칙(`resolveDoc`)으로 쪽을 위에서 아래로 쌓는다.
 *
 * - 높이는 내용만큼이다. 스크롤은 바깥 틀(`ContentPanel scrollY` 등)이 맡는다.
 * - 놓인 폭이 좁으면 나란히 둔 차트·표가 아래로 내려간다. 넓은 표는 표 안에서 가로로 움직인다.
 * - 스타일은 컴포넌트가 직접 넣는다(Part B §18-3). 색은 공통 토큰만 쓴다.
 */
import { memo, useMemo } from "react";
import { AgDataGrid, type GridColumn } from "../grid";
import { type KpiItem, type ResolvedBlock, type TableData, NO_ROWS, formatValue, isNumericFmt, omittedNote, resolveDoc, truncatedNote } from "./data";
import { groupBlocks } from "./layout";
import { ReportChart } from "./ReportChart";
import { oneLine, textEm } from "./text";
import type { ReportDoc } from "./types";

export interface ReportDocViewProps {
  doc: ReportDoc;
}

const series = [1, 2, 3, 4, 5, 6];
export const REPORT_DOC_CSS = `
.rd { --rd-s1: var(--color-chart-1); --rd-s2: var(--color-chart-2); --rd-s3: var(--color-chart-3); --rd-s4: var(--color-chart-4); --rd-s5: var(--color-chart-5); --rd-s6: #6b4fa0;
  box-sizing: border-box; min-width: 0; padding: var(--spacing-xl); background: var(--color-bg); color: var(--color-text); font-size: var(--font-size-lg); line-height: 1.6; word-break: keep-all; overflow-wrap: anywhere; }
.rd :where(h2, h3, h4, p, ul) { margin: 0; padding: 0; }
.rd :where(ul) { list-style: none; }
.rd-title { font-size: 20px; font-weight: 700; line-height: 1.35; }
.rd-sub { color: var(--color-text-secondary); }
.rd-meta { display: flex; flex-wrap: wrap; gap: 0 var(--spacing-xl); font-size: var(--font-size-sm); color: var(--color-text-muted); }
.rd-page { margin-top: 28px; }
.rd-page-title { padding-bottom: var(--spacing-xs); border-bottom: 1px solid var(--color-text); font-size: var(--font-size-title); font-weight: 700; }
.rd-lead { margin-top: var(--spacing-sm); color: var(--color-primary); font-weight: 600; }
.rd-row { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--spacing-xl) 24px; margin-top: var(--spacing-xl); }
.rd-row[data-pair] { grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr)); }
.rd-row > * { min-width: 0; }
.rd-block-title { margin-bottom: var(--spacing-xs); font-size: var(--font-size-lg); font-weight: 600; }
.rd-kpis { display: flex; flex-wrap: wrap; gap: var(--spacing-md); }
.rd-kpi { box-sizing: border-box; flex: 1 1 150px; max-width: 340px; padding: var(--spacing-md) var(--spacing-lg); border: 1px solid var(--color-border-light); background: var(--color-bg-light); }
.rd-kpi-label { font-size: var(--font-size-sm); color: var(--color-text-muted); }
.rd-kpi-value { font-size: 22px; font-weight: 700; line-height: 1.35; }
.rd-kpi-value span { margin-left: 3px; font-size: var(--font-size-sm); font-weight: 400; color: var(--color-text-muted); }
.rd-text li { position: relative; padding-left: 14px; white-space: pre-line; }
.rd-text li + li { margin-top: var(--spacing-xs); }
.rd-text li::before { content: "•"; position: absolute; left: 2px; color: var(--color-text-muted); }
.rd-small, .rd-note { font-size: var(--font-size-sm); color: var(--color-text-muted); }
.rd-note { margin-top: var(--spacing-xs); }
.rd-notes { margin-top: 28px; padding-top: var(--spacing-sm); border-top: 1px solid var(--color-border); }
.rd-notes h3 { font-size: var(--font-size-sm); font-weight: 600; color: var(--color-text-secondary); }
.rd-empty { padding: var(--spacing-lg); border: 1px solid var(--color-border-light); background: var(--color-bg-light); text-align: center; font-size: var(--font-size-sm); color: var(--color-text-muted); }
.rd-chart { min-width: 0; }
.rd-chart svg { display: block; max-width: 100%; font-size: 12px; }
.rd-round { display: flex; flex-wrap: wrap; align-items: center; gap: var(--spacing-md) 24px; }
.rd-round svg { flex: none; }
.rd-legend { display: flex; flex-wrap: wrap; gap: 2px var(--spacing-xl); margin-bottom: var(--spacing-xs); font-size: var(--font-size-sm); color: var(--color-text-secondary); }
.rd-legend li { display: flex; align-items: center; gap: 6px; min-width: 0; }
.rd-legend i { flex: none; width: 10px; height: 10px; }
.rd-round .rd-legend { display: grid; grid-template-columns: auto minmax(0, auto) auto auto; gap: 4px var(--spacing-md); }
.rd-round .rd-legend li { display: contents; }
.rd-round .rd-legend i { align-self: center; }
.rd-round .rd-legend :is(b, em) { font-style: normal; font-weight: 400; text-align: right; font-variant-numeric: tabular-nums; }
.rd-round .rd-legend em { color: var(--color-text-muted); }
.rd-kpi-value, .rd-chart svg { font-variant-numeric: tabular-nums; }
.rd-grid { stroke: var(--color-chart-grid); }
.rd-zero { stroke: var(--color-border); }
.rd-tick { fill: var(--color-text-muted); }
.rd-name, .rd-value { fill: var(--color-text-secondary); }
.rd-in { fill: var(--color-on-primary); }
.rd-in-dark { fill: var(--color-text); }
.rd-cut { stroke: var(--color-bg); stroke-width: 1; }
.rd-dim { fill: color-mix(in srgb, var(--rd-s1) 40%, var(--color-bg)); }
.rd-line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
${series.map((n) => `.rd-s${n} { fill: var(--rd-s${n}); } .rd-b${n} { background: var(--rd-s${n}); } .rd-l${n} { stroke: var(--rd-s${n}); }`).join("\n")}
`;

const EXCEL = "엑셀 자료를";
const ROW_KEY = "rdRow";
const CELL_FONT = 12.5;

function Note({ parts }: { parts: string[] }) {
  const text = parts.filter(Boolean).join(" · ");
  return text ? <p className="rd-note">{text}</p> : null;
}

/** 열 key 는 AI 가 정한 이름이라 점·공백이 있을 수 있어 `c0`, `c1` 로 바꿔 넘긴다. 값은 보고서 서식을 마친 글이다. */
const ReportTable = memo(function ReportTable({ table }: { table: TableData }) {
  const { columns, rows } = useMemo(() => {
    const texts = table.rows.map((r) => table.columns.map((c) => oneLine(formatValue(r[c.key], c.fmt))));
    return {
      columns: table.columns.map((c, i): GridColumn => {
        const right = isNumericFmt(c.fmt);
        const need = Math.max(textEm(c.label) * 1.05, ...texts.map((r) => textEm(r[i]))) * CELL_FONT + 26;
        const width = Math.round(Math.min(right ? 260 : 320, Math.max(72, need)));
        return { key: `c${i}`, header: c.label, meta: false, width, minWidth: width, align: right ? "right" : "left", headerAlign: right ? "right" : "left", tooltip: !right, sortable: false };
      }),
      rows: texts.map((r, n) => ({ [ROW_KEY]: n, ...Object.fromEntries(r.map((t, i) => [`c${i}`, t])) })),
    };
  }, [table]);
  return (
    <AgDataGrid
      columns={columns}
      data={rows}
      rowKey={ROW_KEY}
      height="auto"
      columnSizing="fit"
      ariaLabel={table.title}
      header={false}
      settingsMenu={false}
      filter={false}
      personalize={false}
      excelExport={false}
      publishScreenContext={false}
      acceptScreenApply={false}
    />
  );
});

function Kpis({ items }: { items: readonly KpiItem[] }) {
  return (
    <ul className="rd-kpis">
      {items.map((k, i) => (
        <li key={i} className="rd-kpi">
          <p className="rd-kpi-label">{k.label}</p>
          <p className="rd-kpi-value">{k.text}{k.unit && <span>{k.unit}</span>}</p>
          {k.note && <p className="rd-small">{k.note}</p>}
        </li>
      ))}
    </ul>
  );
}

function Sentences({ items, small = false }: { items: readonly string[]; small?: boolean }) {
  return <ul className={small ? "rd-text rd-small" : "rd-text"}>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>;
}

function Block({ block }: { block: ResolvedBlock }) {
  if (block.type === "kpi") return <Kpis items={block.items} />;
  if (block.type === "text") return <Sentences items={block.items} />;
  if (block.type === "empty") {
    return (
      <div>
        {block.title && <h4 className="rd-block-title">{block.title}</h4>}
        <p className="rd-empty">{block.message}</p>
      </div>
    );
  }
  const { title, dataset, total } = block.type === "chart" ? block.chart : block.table;
  const omitted = block.type === "chart" ? omittedNote(block.chart.labels.length, total, EXCEL, block.chart.hiddenSeries, "계열") : omittedNote(block.table.rows.length, total, EXCEL);
  return (
    <section>
      <h4 className="rd-block-title">{title}</h4>
      {block.type === "chart" ? <ReportChart chart={block.chart} /> : <ReportTable table={block.table} />}
      <Note parts={[omitted, truncatedNote(dataset)]} />
    </section>
  );
}

export function ReportDocView({ doc }: ReportDocViewProps) {
  const report = useMemo(() => resolveDoc(doc), [doc]);
  return (
    <article className="rd" data-testid="report-doc">
      <style href="cm-report-doc" precedence="default">{REPORT_DOC_CSS}</style>
      <header>
        <h2 className="rd-title">{report.title}</h2>
        {report.subtitle && <p className="rd-sub">{report.subtitle}</p>}
        <p className="rd-meta">
          {report.asOf && <span>기준 시각 {report.asOf}</span>}
          {report.author && <span>작성자 {report.author}</span>}
        </p>
      </header>
      {report.pages.length === 0 && <p className="rd-empty rd-page">{NO_ROWS}</p>}
      {report.pages.map((page, p) => (
        <section key={p} className="rd-page">
          {page.title && <h3 className="rd-page-title">{page.title}</h3>}
          {page.lead && <p className="rd-lead">{page.lead}</p>}
          {groupBlocks(page.blocks).map((blocks, i) => (
            <div key={i} className="rd-row" data-pair={blocks.length > 1 || undefined}>
              {blocks.map((b, n) => <Block key={n} block={b} />)}
            </div>
          ))}
        </section>
      ))}
      {report.notes.length > 0 && (
        <section className="rd-notes">
          <h3>참고</h3>
          <Sentences items={report.notes} small />
        </section>
      )}
    </article>
  );
}
