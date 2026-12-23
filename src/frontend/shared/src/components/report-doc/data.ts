/**
 * 보고서 문서를 그리기 좋은 모양으로 푼다 — 엑셀·파워포인트·화면이 같은 결과를 쓴다.
 * 모르는 자료 id·열 key 는 오류를 내지 않고 뺀다. 그릴 것이 남지 않은 블록은 `empty` 로 바꿔 안내 글을 보인다.
 */
import { MAX_SERIES } from "./palette";
import { cleanText, oneLine } from "./text";
import type { ReportChartKind, ReportColumn, ReportDataset, ReportDoc, ReportFmt } from "./types";

export const NO_ROWS = "자료가 없습니다";
export const NO_DATA = "자료 없음";

/** `maxRows` 를 주지 않았을 때 그리는 행 수. */
const DEFAULT_POINTS: Record<ReportChartKind, number> = { bar: 15, hbar: 15, stacked: 15, line: 120, pie: 6, doughnut: 6 };
/** `maxRows` 로도 넘지 못하는 행 수. */
const MAX_POINTS: Record<ReportChartKind, number> = { bar: 30, hbar: 30, stacked: 30, line: 400, pie: 6, doughnut: 6 };
const DEFAULT_TABLE_ROWS = 20;
const MAX_TABLE_ROWS = 100;

export interface ChartSeries {
  key: string;
  label: string;
  fmt: ReportFmt;
  values: (number | null)[];
}

export interface ChartData {
  kind: ReportChartKind;
  title: string;
  dataset: ReportDataset;
  x: ReportColumn;
  labels: string[];
  series: ChartSeries[];
  /** 자료의 전체 행 수. */
  total: number;
  /** 뺀 계열 수. */
  hiddenSeries: number;
}

export interface TableData {
  title: string;
  dataset: ReportDataset;
  columns: ReportColumn[];
  rows: Record<string, unknown>[];
  total: number;
}

export interface KpiItem {
  label: string;
  text: string;
  unit: string;
  note: string;
}

export type ResolvedBlock =
  | { type: "text"; items: string[] }
  | { type: "kpi"; items: KpiItem[] }
  | { type: "chart"; chart: ChartData }
  | { type: "table"; table: TableData }
  | { type: "empty"; title: string; message: string };

export interface ResolvedPage {
  title: string;
  lead: string;
  blocks: ResolvedBlock[];
}

export interface ResolvedDoc {
  title: string;
  subtitle: string;
  asOf: string;
  author: string;
  datasets: ReportDataset[];
  pages: ResolvedPage[];
  notes: string[];
}

export const isNumericFmt = (fmt: ReportFmt): boolean => fmt === "int" || fmt === "dec1" || fmt === "dec2" || fmt === "pct";

/** 수로 읽는다. 천 단위 쉼표를 받는다. 유효 숫자가 15자리를 넘으면 값이 바뀌므로 수로 보지 않는다. */
export function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!/^[+-]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?(e[+-]?\d+)?$/i.test(text) || !/\d/.test(text)) return null;
  if (text.replace(/e.*$/i, "").replace(/\D/g, "").replace(/^0+/, "").length > 15) return null;
  const n = Number(text.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

const DIGITS: Partial<Record<ReportFmt, number>> = { int: 0, dec1: 1, dec2: 2, pct: 1 };

/** 화면·슬라이드에 보일 글. 빈 값은 빈 글이다. */
export function formatValue(value: unknown, fmt: ReportFmt): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "boolean") return value ? "예" : "아니요";
  if (isNumericFmt(fmt)) {
    const n = toNumber(value);
    if (n !== null) {
      const digits = DIGITS[fmt] ?? 0;
      const text = n.toLocaleString("ko-KR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
      return `${/^-0(\.0+)?$/.test(text) ? text.slice(1) : text}${fmt === "pct" ? "%" : ""}`;
    }
  }
  const text = cleanText(value);
  if (fmt !== "date") return text;
  // 2026-12-23T00:00:00.000Z → 2026-12-23, 시각이 있으면 분까지
  return text.replace(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/, (_m, d: string, t: string) => (t === "00:00" ? d : `${d} ${t}`));
}

const list = <T,>(value: readonly T[] | undefined | null): T[] => (Array.isArray(value) ? value.filter((v) => v !== null && v !== undefined) : []);
const FMTS: readonly string[] = ["int", "dec1", "dec2", "pct", "text", "date"];

function cleanDataset(ds: ReportDataset): ReportDataset {
  const columns = list(ds.columns).map((c) => ({
    key: String(c.key),
    label: oneLine(c.label) || oneLine(c.key),
    fmt: FMTS.includes(c.fmt) ? c.fmt : ("text" as const),
  }));
  return { id: String(ds.id), title: oneLine(ds.title) || oneLine(ds.id) || "자료", columns, rows: list(ds.rows), truncated: ds.truncated === true };
}

const clampRows = (value: number | undefined, fallback: number, max: number): number =>
  typeof value === "number" && Number.isFinite(value) && value >= 1 ? Math.min(Math.floor(value), max) : fallback;

/** 이보다 작은 조각은 보이지 않는다. */
const MIN_SLICE = 0.03;

/** 원형 차트로 그려도 되는가 — 전체를 다 담고, 음수가 없고, 합이 0보다 커야 비율이 맞다. 아주 작은 조각이 있으면 막대가 읽기 쉽다. */
function pieFits(values: readonly (number | null)[], total: number): boolean {
  return values.length === total && values.every((v) => v === null || v >= 0) && pieReadable(values.map((v) => v ?? 0));
}

function pieReadable(values: readonly number[]): boolean {
  const sum = values.reduce((a, b) => a + b, 0);
  return sum > 0 && values.every((v) => v / sum >= MIN_SLICE);
}

function resolveChart(block: { chart: ReportChartKind; title: string; x: string; series: string[]; maxRows?: number }, ds: ReportDataset): ResolvedBlock {
  const title = oneLine(block.title) || ds.title;
  const empty = (message: string): ResolvedBlock => ({ type: "empty", title, message });
  const x = ds.columns.find((c) => c.key === block.x);
  const keys = [...new Set(list(block.series))];
  let columns = keys.map((k) => ds.columns.find((c) => c.key === k)).filter((c): c is ReportColumn => c !== undefined);
  if (!x || columns.length === 0) return empty(NO_DATA);
  if (ds.rows.length === 0) return empty(NO_ROWS);

  let kind: ReportChartKind = block.chart in DEFAULT_POINTS ? block.chart : "bar";
  const valuesOf = (key: string, n: number) => ds.rows.slice(0, n).map((r) => toNumber(r[key]));
  if (kind === "pie" || kind === "doughnut") {
    columns = columns.slice(0, 1);
    const limit = clampRows(block.maxRows, DEFAULT_POINTS[kind], MAX_POINTS[kind]);
    if (!pieFits(valuesOf(columns[0].key, limit), ds.rows.length)) kind = "hbar"; // 일부만 담은 원은 비율이 틀리고, 0에 가까운 조각은 보이지 않으므로 막대로 바꾼다
  }
  const limit = clampRows(block.maxRows, DEFAULT_POINTS[kind], MAX_POINTS[kind]);
  const shown = columns.slice(0, MAX_SERIES);
  const series = shown.map((c) => ({ key: c.key, label: c.label, fmt: c.fmt, values: valuesOf(c.key, limit) }));
  if (series.every((s) => s.values.every((v) => v === null))) return empty(NO_DATA);
  const labels = ds.rows.slice(0, limit).map((r) => oneLine(formatValue(r[x.key], x.fmt)) || "(빈 값)");
  return {
    type: "chart",
    chart: { kind, title, dataset: ds, x, labels, series, total: ds.rows.length, hiddenSeries: columns.length - shown.length },
  };
}

/** 앞에서 n 개 항목만 남긴다. */
export function capChart(chart: ChartData, n: number): ChartData {
  if (chart.labels.length <= n) return chart;
  return { ...chart, labels: chart.labels.slice(0, n), series: chart.series.map((s) => ({ ...s, values: s.values.slice(0, n) })) };
}

/** 차트 대체 글 — 제목, 계열 이름, 앞의 다섯 값. */
export function chartSummary(chart: ChartData): string {
  const first = chart.series[0];
  const points = chart.labels.slice(0, 5).map((l, i) => `${l} ${formatValue(first.values[i], first.fmt) || "-"}`);
  return `${chart.title}. ${chart.series.map((s) => s.label).join(", ")}. ${points.join(", ")}${chart.labels.length > 5 ? " 외" : ""}`;
}

/** 빠진 행·계열·열 안내. `where` 는 전체 자료가 있는 곳이다. */
export function omittedNote(shown: number, total: number, where: string, hiddenColumns = 0, unit = "열"): string {
  const parts = [
    total > shown ? `${(total - shown).toLocaleString("ko-KR")}행` : "",
    hiddenColumns > 0 ? `${hiddenColumns}개 ${unit}` : "",
  ].filter(Boolean);
  return parts.length === 0 ? "" : `외 ${parts.join("·")}은 ${where} 참고하세요`;
}

/** 조회 상한에 걸린 자료의 안내. */
export function truncatedNote(ds: ReportDataset): string {
  return ds.truncated ? `앞의 ${ds.rows.length.toLocaleString("ko-KR")}행만 조회한 자료입니다` : "";
}

export function resolveDoc(doc: ReportDoc): ResolvedDoc {
  const datasets = list(doc.datasets).map(cleanDataset);
  const texts = (items: readonly unknown[] | undefined) => list(items).map((t) => cleanText(t).trim()).filter(Boolean);
  const pages = list(doc.pages).map((page) => ({
    title: oneLine(page.title),
    lead: oneLine(page.lead),
    blocks: list(page.blocks).flatMap((block): ResolvedBlock[] => {
      if (block.type === "text") {
        const items = texts(block.items);
        return items.length ? [{ type: "text", items }] : [];
      }
      if (block.type === "kpi") {
        const items = list(block.items).map((k) => ({ label: oneLine(k.label), text: oneLine(k.text) || "-", unit: oneLine(k.unit), note: oneLine(k.note) }));
        return items.length ? [{ type: "kpi", items }] : [];
      }
      if (block.type !== "chart" && block.type !== "table") return [];
      const ds = datasets.find((d) => d.id === String(block.dataset));
      if (!ds) return [{ type: "empty", title: oneLine(block.title), message: NO_DATA }];
      if (block.type === "chart") return [resolveChart(block, ds)];
      const columns = [...new Set(list(block.columns))].map((k) => ds.columns.find((c) => c.key === k)).filter((c): c is ReportColumn => c !== undefined);
      const title = oneLine(block.title) || ds.title;
      if (columns.length === 0) return [{ type: "empty", title, message: NO_DATA }];
      if (ds.rows.length === 0) return [{ type: "empty", title, message: NO_ROWS }];
      const rows = ds.rows.slice(0, clampRows(block.maxRows, DEFAULT_TABLE_ROWS, MAX_TABLE_ROWS));
      return [{ type: "table", table: { title, dataset: ds, columns, rows, total: ds.rows.length } }];
    }),
  }));
  return {
    title: oneLine(doc.title) || "보고서",
    subtitle: oneLine(doc.subtitle),
    asOf: oneLine(doc.asOf),
    author: oneLine(doc.author),
    datasets,
    pages,
    notes: texts(doc.notes),
  };
}
