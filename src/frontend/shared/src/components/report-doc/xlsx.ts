/**
 * 보고서 → 엑셀. 첫 시트 「보고서」에 제목·지표·문장·차트·작은 표를 놓고, 자료마다 시트를 하나씩 둔다.
 * 차트는 자료 시트의 셀 범위를 가리키는 네이티브 차트라 엑셀에서 그대로 고칠 수 있다.
 */
import { type ChartRefs, NUM_FMT, chartXml } from "./chart-xml";
import { isHorizontal, planChart } from "./chart-plan";
import { type ChartData, NO_ROWS, type KpiItem, type ResolvedDoc, type TableData, chartSummary, formatValue, isNumericFmt, omittedNote, resolveDoc, toNumber, truncatedNote } from "./data";
import { PALETTE } from "./palette";
import { cleanText, quoteSheet, sheetNames, textEm, wrapText } from "./text";
import type { ReportColumn, ReportDataset, ReportDoc, ReportFmt } from "./types";
import { type CellStyle, SheetBuilder, StyleBook, XLSX_MIME, colName, packWorkbook } from "./xlsx-parts";

const REPORT_SHEET = "보고서";
/**
 * 보고서 시트는 같은 폭 24칸을 카드·차트·표가 나눠 쓴다(A4 가로 인쇄 폭에 맞춘 값).
 * 첫 칸만 엑셀 두 열로 쪼갠다 — 문장 앞 글머리표가 앞 열, 문장이 뒤 열에서 시작해 줄이 바뀌어도 들여쓰기가 맞는다.
 */
const UNITS = 24;
const UNIT_WIDTH = 6.1;
const UNIT_PT = 32.2;
const BULLET_WIDTH = 1.9;
/** 24칸이 시작하는 열(0은 왼쪽 여백). */
const FIRST = 1;
/** 칸 번호 → 열 번호. */
const unitCol = (unit: number): number => (unit === 0 ? FIRST : FIRST + unit + 1);
/** A4 가로 한 쪽에 들어가는 행 높이 합(pt). */
const PAGE_PT = 512;
/** 쪽 제목·요점·차트 제목·안내 글과 함께 인쇄 한 쪽에 들어가는 차트 높이(pt). */
const CHART_MAX_PT = 390;
/** 자료 시트의 머리글 행(0부터). 위 두 줄은 제목과 안내다. */
const HEADER_ROW = 2;
const MAX_REPORT_COLUMNS = 12;

const numberCell = (value: unknown, fmt: ReportFmt): string | number => {
  const n = isNumericFmt(fmt) ? toNumber(value) : null;
  return n ?? formatValue(value, fmt);
};
const widthChars = (text: string) => [...text].reduce((n, ch) => n + ((ch.codePointAt(0) ?? 0) > 0xff ? 2 : 1), 0);

/* ───────── 자료 시트 ───────── */

/** 글 칸은 앞 열의 수와 붙어 보이지 않게 한 칸 들여 쓴다. */
const alignOf = (c: ReportColumn): CellStyle => (isNumericFmt(c.fmt) ? { align: "right" } : { align: "left", indent: 1 });
const HEADER_STYLE: CellStyle = { bold: true, color: PALETTE.sub, fill: PALETTE.head, edges: "tb", edgeColor: PALETTE.lineStrong, align: "center" };

function dataSheet(ds: ReportDataset, name: string, asOf: string, styles: StyleBook): SheetBuilder {
  const sheet = new SheetBuilder(name, styles);
  sheet.cell(0, 0, ds.title, { size: 13, bold: true });
  sheet.height(0, 24);
  const info = [asOf ? `기준 시각 ${asOf}` : "", `${ds.rows.length.toLocaleString("ko-KR")}행`, truncatedNote(ds)].filter(Boolean).join(" · ");
  sheet.cell(0, 1, info, { size: 9, color: PALETTE.muted });
  if (ds.columns.length === 0) {
    sheet.cell(0, HEADER_ROW, NO_ROWS, { color: PALETTE.muted });
    return sheet;
  }
  const cellStyles = ds.columns.map((c): CellStyle => ({ ...alignOf(c), numFmt: NUM_FMT[c.fmt], edges: "b" }));
  const textStyles = cellStyles.map((s): CellStyle => ({ ...s, numFmt: "@" }));
  ds.columns.forEach((c, i) => sheet.cell(i, HEADER_ROW, c.label, HEADER_STYLE));
  sheet.height(HEADER_ROW, 21);
  ds.rows.forEach((row, r) => {
    ds.columns.forEach((c, i) => {
      const value = numberCell(row[c.key], c.fmt);
      sheet.cell(i, HEADER_ROW + 1 + r, value === "" ? null : value, typeof value === "number" ? cellStyles[i] : textStyles[i]);
    });
  });
  if (ds.rows.length === 0) sheet.cell(0, HEADER_ROW + 1, NO_ROWS, { color: PALETTE.muted });
  const sample = ds.rows.slice(0, 1000);
  sheet.widths = ds.columns.map((c) => {
    const widest = Math.max(widthChars(c.label) + 3, ...sample.map((r) => widthChars(formatValue(r[c.key], c.fmt).split("\n")[0])));
    return Math.min(60, Math.max(9, widest + 3));
  });
  sheet.freezeRow = HEADER_ROW + 1;
  sheet.autoFilter = `A${HEADER_ROW + 1}:${colName(ds.columns.length - 1)}${HEADER_ROW + 1 + ds.rows.length}`;
  return sheet;
}

/* ───────── 보고서 시트 ───────── */

/** n 조각으로 나눈 폭. 남는 칸은 앞에서부터 하나씩 준다. */
const split = (n: number): number[] => Array.from({ length: n }, (_, i) => Math.floor(UNITS / n) + (i < UNITS % n ? 1 : 0));

/** 위에서 아래로 내려가며 채우는 보고서 시트. `row` 는 다음에 쓸 행이다. */
class ReportSheet {
  readonly sheet: SheetBuilder;
  private row = 0;

  constructor(
    styles: StyleBook,
    private readonly sheetOf: Map<ReportDataset, string>,
  ) {
    this.sheet = new SheetBuilder(REPORT_SHEET, styles);
    this.sheet.widths = [2, BULLET_WIDTH, UNIT_WIDTH - BULLET_WIDTH, ...Array<number>(UNITS - 1).fill(UNIT_WIDTH), 2];
    this.sheet.gridLines = false;
  }

  /** 24칸 가운데 `from` 부터 `cols` 칸을 합쳐 쓴다. */
  private put(from: number, cols: number, row: number, value: string | number | null, style: CellStyle): void {
    this.sheet.merged(unitCol(from), row, unitCol(from + cols) - unitCol(from), 1, value, style);
  }

  private wide(value: string | null, style: CellStyle, height: number, from = 0, cols = UNITS): void {
    this.put(from, cols, this.row, value, style);
    this.sheet.height(this.row, height);
  }

  private gap(points: number): void {
    this.sheet.height(this.row, points);
    this.row += 1;
  }

  cover(doc: ResolvedDoc): void {
    const band: CellStyle = { fill: PALETTE.cover };
    const meta = [doc.asOf ? `기준 시각 ${doc.asOf}` : "", doc.author ? `작성자 ${doc.author}` : ""].filter(Boolean).join("   ");
    const titleLines = wrapText(doc.title, (UNITS * UNIT_PT - 24) / 19).length;
    const line = (value: string | null, style: CellStyle, height: number) => {
      this.sheet.cell(0, this.row, null, band);
      this.wide(value, { ...band, ...style }, height);
      this.sheet.cell(unitCol(UNITS), this.row, null, band);
      this.row += 1;
    };
    line(null, {}, 8);
    line(doc.title, { size: 18, bold: true, color: PALETTE.white, wrap: true }, titleLines * 28 + 4);
    if (doc.subtitle) line(doc.subtitle, { size: 11, color: PALETTE.coverSub, wrap: true }, wrapText(doc.subtitle, (UNITS * UNIT_PT - 24) / 11.5).length * 17 + 2);
    if (meta) line(meta, { size: 10, color: PALETTE.coverSub }, 19);
    line(null, {}, 8);
  }

  section(title: string, lead: string): void {
    this.block();
    this.headed = true;
    this.gap(18);
    this.wide(title || " ", { size: 14, bold: true, edges: "b", edgeColor: PALETTE.ink, wrap: true }, wrapText(title, (UNITS * UNIT_PT - 12) / 14.5).length * 22 + 5);
    this.row += 1;
    if (lead) {
      this.gap(5);
      this.wide(lead, { size: 11, color: PALETTE.accent, bold: true, wrap: true }, wrapText(lead, (UNITS * UNIT_PT - 12) / 11.6).length * 18 + 2);
      this.row += 1;
    }
  }

  kpis(items: readonly KpiItem[]): void {
    this.block();
    this.gap(8);
    for (let start = 0; start < items.length; start += 6) {
      const cards = items.slice(start, start + 6);
      const hasNote = cards.some((k) => k.note);
      let from = 0;
      let noteLines = 1;
      split(cards.length).forEach((cols, i) => {
        const { label, text, unit, note } = cards[i];
        const base: CellStyle = { fill: PALETTE.card, align: "left", indent: 1 };
        const value = kpiValue(text, unit);
        // 수는 칸보다 넓으면 #### 로 보이므로 들어가는 크기를 고른다.
        const width = (textEm(`${text} ${unit}`) + 0.6) * 1.1;
        const size = [18, 16, 14, 12, 10, 9].find((s) => width * s <= cols * UNIT_PT - 12) ?? 8;
        this.put(from, cols, this.row, label, { ...base, size: 10, color: PALETTE.muted, edges: "tlr", valign: "bottom" });
        this.put(from, cols, this.row + 1, value.value, { ...base, size, bold: true, numFmt: value.numFmt, edges: hasNote ? "lr" : "lrb" });
        if (hasNote) {
          this.put(from, cols, this.row + 2, note || null, { ...base, size: 9, color: PALETTE.muted, edges: "lrb", valign: "top", wrap: true });
          noteLines = Math.max(noteLines, wrapText(note, (cols * UNIT_PT - 20) / 9.5).length);
        }
        from += cols;
      });
      this.sheet.height(this.row, 21);
      this.sheet.height(this.row + 1, 30);
      if (hasNote) this.sheet.height(this.row + 2, Math.min(4, noteLines) * 14 + 5);
      this.row += hasNote ? 3 : 2;
    }
  }

  sentences(items: readonly string[], small = false): void {
    if (!small) this.block();
    this.gap(6);
    const size = small ? 9 : 11;
    const color = small ? PALETTE.muted : PALETTE.ink;
    for (const item of items) {
      const lines = wrapText(item, (UNITS * UNIT_PT - 24) / (size + 0.5)).length;
      this.sheet.cell(FIRST, this.row, "•", { size, color: PALETTE.muted, valign: "top" });
      this.sheet.merged(FIRST + 1, this.row, UNITS, 1, item, { size, color, wrap: true, valign: "top" });
      this.sheet.height(this.row, lines * size * 1.6 + 3);
      this.row += 1;
    }
  }

  private heading(title: string, from = 0, cols = UNITS): void {
    this.wide(title, { size: 11, bold: true, color: PALETTE.sub, valign: "bottom" }, 20, from, cols);
  }

  private caption(text: string, from = 0, cols = UNITS): void {
    this.wide(text, { size: 9, color: PALETTE.muted, valign: "top", wrap: true }, wrapText(text, (cols * UNIT_PT - 8) / 9.4).length * 14 + 1, from, cols);
  }

  /** 인쇄할 때 한 쪽에 모아 둘 행 묶음의 첫 행들. */
  private starts: number[] = [];
  private headed = false;

  /** 새 묶음을 시작한다. 쪽 제목 바로 뒤 블록은 제목과 같은 묶음으로 둔다. */
  private block(): void {
    if (!this.headed) this.starts.push(this.row);
    this.headed = false;
  }

  /** 묶음이 쪽 경계에 걸리면 그 앞에서 쪽을 나눈다(차트·표가 두 쪽으로 갈라지지 않게). */
  paginate(): void {
    let used = 0;
    this.starts.forEach((start, i) => {
      const end = this.starts[i + 1] ?? this.row;
      let height = 0;
      for (let r = i === 0 ? 0 : start; r < end; r += 1) height += this.sheet.heightOf(r);
      if (i > 0 && used + height > PAGE_PT && used > 0) {
        this.sheet.breaks.push(start);
        used = 0;
      }
      used = (used + height) % PAGE_PT;
    });
  }

  private where(ds: ReportDataset): string {
    return `「${this.sheetOf.get(ds) ?? ds.title}」 시트를`;
  }

  /** 차트 한두 장을 나란히 놓는다. */
  charts(charts: readonly ChartData[]): void {
    this.block();
    this.gap(10);
    const cols = UNITS / charts.length;
    const points = Math.max(
      ...charts.map((c) => {
        if (!isHorizontal(c, cols * UNIT_PT, 9)) return 235;
        const bars = c.kind === "stacked" ? 1 : c.series.length;
        const long = c.labels.some((l) => textEm(l) * 9 > cols * UNIT_PT * 0.4); // 엑셀은 긴 이름을 두 줄로 접는다
        return Math.min(CHART_MAX_PT, Math.max(180, c.labels.length * (Math.max(bars * 13, long ? 20 : 0) + 8) + (c.series.length > 1 ? 50 : 24)));
      }),
    );
    const rowsCount = Math.ceil(points / 16.5);
    const height = rowsCount * 16.5;
    const notes = charts.map((c) => [omittedNote(c.labels.length, c.total, this.where(c.dataset), c.hiddenSeries, "계열"), truncatedNote(c.dataset)].filter(Boolean).join(" · "));
    charts.forEach((chart, i) => {
      const from = i * cols;
      this.heading(chart.title, from, cols);
      const top = this.row + 1;
      this.sheet.charts.push({
        from: { col: unitCol(from), row: top },
        to: { col: unitCol(from + cols), row: top + rowsCount },
        name: chart.title,
        description: chartSummary(chart),
        xml: chartXml(chart, planChart(chart, cols * UNIT_PT, height, 9), this.refs(chart), { font: 9 }),
      });
      if (notes[i]) {
        this.row += rowsCount + 1;
        this.caption(notes[i], from, cols);
        this.row -= rowsCount + 1;
      }
    });
    for (let r = 1; r <= rowsCount; r += 1) this.sheet.height(this.row + r, 16.5);
    this.row += rowsCount + 1 + (notes.some(Boolean) ? 1 : 0);
  }

  private refs(chart: ChartData): ChartRefs {
    const sheet = quoteSheet(this.sheetOf.get(chart.dataset) ?? "");
    const column = (key: string) => colName(chart.dataset.columns.findIndex((c) => c.key === key));
    const range = (key: string) => `${sheet}!$${column(key)}$${HEADER_ROW + 2}:$${column(key)}$${HEADER_ROW + 1 + chart.labels.length}`;
    return {
      category: range(chart.x.key),
      name: (i) => `${sheet}!$${column(chart.series[i].key)}$${HEADER_ROW + 1}`,
      value: (i) => range(chart.series[i].key),
    };
  }

  table(table: TableData): void {
    this.block();
    this.gap(10);
    this.heading(table.title);
    this.row += 1;
    const columns = fittingColumns(table.columns, table.rows);
    const units = tableUnits(columns, table.rows);
    const place = (values: (string | number | null)[], styles: CellStyle[], height: number) => {
      let from = 0;
      values.forEach((v, i) => {
        this.put(from, units[i], this.row, v, styles[i]);
        from += units[i];
      });
      this.sheet.height(this.row, height);
      this.row += 1;
    };
    const linesOf = (texts: string[]) => Math.min(4, Math.max(...texts.map((t, i) => wrapText(t, (units[i] * UNIT_PT - 18) / 10.4).length)));
    place(columns.map((c) => c.label), columns.map((c) => ({ ...HEADER_STYLE, ...alignOf(c), wrap: true })), linesOf(columns.map((c) => c.label)) * 14.5 + 7);
    const styles = columns.map((c): CellStyle => ({ ...alignOf(c), edges: "b", wrap: !isNumericFmt(c.fmt), numFmt: NUM_FMT[c.fmt] }));
    const textStyles = styles.map((s): CellStyle => ({ ...s, numFmt: "@" }));
    for (const row of table.rows) {
      const values = columns.map((c) => numberCell(row[c.key], c.fmt));
      place(
        values.map((v) => (v === "" ? null : v)),
        values.map((v, i) => (typeof v === "number" ? styles[i] : textStyles[i])),
        linesOf(columns.map((c) => formatValue(row[c.key], c.fmt))) * 14.5 + 5,
      );
    }
    const note = [omittedNote(table.rows.length, table.total, this.where(table.dataset), table.columns.length - columns.length), truncatedNote(table.dataset)].filter(Boolean).join(" · ");
    if (note) {
      this.caption(note);
      this.row += 1;
    }
  }

  message(title: string, text: string): void {
    this.block();
    this.gap(10);
    if (title) {
      this.heading(title);
      this.row += 1;
    }
    this.wide(text, { color: PALETTE.muted, fill: PALETTE.card, edges: "tblr", align: "center" }, 34);
    this.row += 1;
  }

  notes(items: readonly string[]): void {
    this.block();
    this.gap(16);
    this.wide("참고", { size: 10, bold: true, color: PALETTE.muted, edges: "t", edgeColor: PALETTE.lineStrong }, 20);
    this.row += 1;
    this.sentences(items, true);
  }
}

/** 지표 값. 수로 읽히면 수로 적고 단위는 표시 형식에 넣는다. */
function kpiValue(text: string, unit: string): { value: string | number; numFmt?: string } {
  const percent = /%$/.test(text);
  const body = text.replace(/%$/, "").trim();
  const n = toNumber(body);
  const tail = `${percent ? "%" : ""}${unit ? (/^[%℃°]/.test(unit) ? unit : ` ${unit}`) : ""}`.replace(/["\\]/g, "");
  if (n === null) return { value: unit ? `${text} ${unit}` : text };
  const digits = /\.(\d+)$/.exec(body)?.[1].length ?? 0;
  const integer = /^[+-]?0\d/.test(body) ? null : `${body.includes(",") || Math.abs(n) < 1000 ? "#,##0" : "0"}${digits ? `.${"0".repeat(digits)}` : ""}`;
  return integer === null ? { value: unit ? `${text} ${unit}` : text } : { value: n, numFmt: tail ? `${integer}"${tail}"` : integer };
}

/** 표 열마다 쓸 칸 수. 내용 폭에 맞추고, 넘치면 넓은 글 열부터 줄인다. 수 열은 좁으면 #### 로 보이므로 값 폭을 지킨다. */
function tableUnits(columns: readonly ReportColumn[], rows: readonly Record<string, unknown>[]): number[] {
  const units = (em: number) => Math.min(12, Math.max(1, Math.ceil((em * 10.4 + 16) / UNIT_PT)));
  const cells = columns.map((c) => Math.max(0, ...rows.map((r) => Math.max(...cleanText(formatValue(r[c.key], c.fmt)).split("\n").map(textEm)))));
  const floor = columns.map((c, i) => (isNumericFmt(c.fmt) ? units(cells[i]) : 2));
  const out = columns.map((c, i) => Math.max(floor[i], units(Math.max(cells[i], textEm(c.label)))));
  const sum = () => out.reduce((a, b) => a + b, 0);
  while (sum() > UNITS) {
    const open = out.map((w, i) => (w > floor[i] ? w : 0));
    const widest = Math.max(...open);
    if (widest === 0) break;
    out[open.indexOf(widest)] -= 1;
  }
  const target = Math.min(UNITS, columns.length >= 5 ? UNITS : Math.max(12, Math.round(sum() * 1.5)));
  for (let i = 0; sum() < target; i = (i + 1) % out.length) out[i] += 1;
  return out;
}

/** 24칸 안에 들어가는 열 수. */
function fittingColumns(columns: readonly ReportColumn[], rows: readonly Record<string, unknown>[]): ReportColumn[] {
  let shown = columns.slice(0, MAX_REPORT_COLUMNS);
  while (shown.length > 1 && tableUnits(shown, rows).reduce((a, b) => a + b, 0) > UNITS) shown = shown.slice(0, -1);
  return shown;
}

export async function buildReportXlsx(doc: ReportDoc): Promise<Blob> {
  const report = resolveDoc(doc);
  const styles = new StyleBook();
  const names = sheetNames(report.datasets.map((d) => d.title), [REPORT_SHEET]);
  const main = new ReportSheet(styles, new Map(report.datasets.map((d, i) => [d, names[i]])));
  main.cover(report);
  for (const page of report.pages) {
    main.section(page.title, page.lead);
    for (let i = 0; i < page.blocks.length; i += 1) {
      const block = page.blocks[i];
      const next = page.blocks[i + 1];
      if (block.type === "chart") {
        const pair = next?.type === "chart";
        main.charts(pair ? [block.chart, next.chart] : [block.chart]);
        if (pair) i += 1;
      } else if (block.type === "table") main.table(block.table);
      else if (block.type === "kpi") main.kpis(block.items);
      else if (block.type === "text") main.sentences(block.items);
      else main.message(block.title, block.message);
    }
  }
  if (report.pages.length === 0) main.message("", NO_ROWS);
  if (report.notes.length) main.notes(report.notes);
  main.paginate();
  // 머리글·바닥글에서 & 는 명령이므로 두 번 쓴다. 크기 명령 뒤에 수가 바로 오면 크기로 읽히므로 빈칸을 둔다.
  const footer = `&L&8 ${report.title.slice(0, 80).replace(/&/g, "&&")}&R&8 &P / &N`;
  const sheets = [main.sheet, ...report.datasets.map((d, i) => dataSheet(d, names[i], report.asOf, styles))];
  for (const sheet of sheets) sheet.footer = footer;
  const bytes = await packWorkbook(sheets, styles, {
    title: report.title,
    author: report.author,
    printTitleRows: new Map(report.datasets.flatMap((d, i) => (d.columns.length ? [[i + 1, HEADER_ROW + 1] as const] : []))),
  });
  return new Blob([bytes], { type: XLSX_MIME });
}
