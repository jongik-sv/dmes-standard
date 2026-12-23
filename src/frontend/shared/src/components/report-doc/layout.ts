/**
 * 슬라이드 배치 — 보고서 쪽마다 블록을 줄로 묶고, 남는 높이를 나눠 상자 좌표를 정한다. 그리기는 pptx.ts 가 한다.
 *
 * 1. 블록을 줄(1~3칸)로 묶는다(`groupBlocks`). 넓은 표는 한 줄을 다 쓰고, 짝이 없는 차트는 옆에 문장을 둔다.
 * 2. 줄마다 최소 높이를 더해 한 장에 들어가는지 본다. 안 들어가면 더 촘촘한 묶음을 시도하고, 그래도 넘치면 「(계속)」 장으로 넘긴다.
 * 3. 남는 높이를 줄에 나눠 주어 쪽을 채우고, 그 높이에 맞춰 글자 크기·표 행 높이·차트 항목 수를 고른다.
 * 쪽의 결론(`lead`)이 큰 제목이 되고, 쪽 이름은 그 위의 작은 분류 이름이 된다. 차트·표·글은 흰 카드(`panels`) 안에 놓는다.
 * 길이는 인치, 글자 크기는 pt 다. 같은 문서는 늘 같은 배치가 된다.
 */
import { type ChartData, type KpiItem, type ResolvedBlock, type ResolvedDoc, type ResolvedPage, type TableData, NO_ROWS, capChart, formatValue, isNumericFmt, omittedNote, truncatedNote } from "./data";
import { isHorizontal } from "./chart-plan";
import { ellipsize, oneLine, textEm, wrapText } from "./text";

export const SLIDE_W = 13.333;
export const SLIDE_H = 7.5;
export const MARGIN = 0.55;
export const BODY_BOTTOM = 6.86;
const BODY_W = SLIDE_W - MARGIN * 2;
const GAP = 0.2;
/** 카드 안쪽 여백. */
const PAD_X = 0.26;
const PAD_Y = 0.2;
const HEADING_H = 0.38;
const HEADING_EM = 14.4;
const NOTE_H = 0.26;
const EXCEL = "엑셀 자료를";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TextLayout {
  paragraphs: string[];
  size: number;
  /** 줄 높이(pt). */
  line: number;
  /** 문단 뒤 간격(pt). */
  after: number;
  bullet: boolean;
}

export interface TableLayout {
  header: string[];
  rows: string[][];
  right: boolean[];
  widths: number[];
  /** 머리글 행 높이. 머리글이 두 줄이면 본문 행보다 높다. */
  headH: number;
  rowH: number;
  size: number;
}

export type SlideItem =
  /** 지표 카드. `hero` 는 강조색 카드, `progress` 는 비율 막대(0~1)다. */
  | { type: "card"; box: Box; label: string; labelSize: number; value: string; unit: string; note: string[]; valueSize: number; hero: boolean; progress: number | null; /** 같은 줄 카드끼리 숫자 높이를 맞추려고 비워 두는 자리. */ keep: { note: number; progress: boolean } }
  | { type: "heading"; box: Box; text: string }
  | { type: "chart"; box: Box; chart: ChartData; size: number }
  | { type: "table"; box: Box; table: TableLayout; title: string }
  | { type: "text"; box: Box; text: TextLayout; muted: boolean }
  /** 할 일의 번호. 첫째만 진하다. */
  | { type: "badge"; box: Box; text: string; strong: boolean }
  | { type: "caption"; box: Box; text: string }
  | { type: "message"; box: Box; text: string };

export interface SlideLayout {
  /** 제목 위의 분류 이름. 없으면 빈 글. */
  kicker: string;
  kickerBox: Box | null;
  title: string;
  titleSize: number;
  titleBox: Box;
  lead: string[];
  leadSize: number;
  leadBox: Box | null;
  /** 내용 뒤에 까는 흰 카드. */
  panels: Box[];
  items: SlideItem[];
}

interface Placed {
  panels: Box[];
  items: SlideItem[];
}

type Block = ResolvedBlock | { type: "notes"; items: string[] };
interface Row {
  blocks: Block[];
  min: number;
  want: number;
}

const isVisual = (b: Block): boolean => b.type === "chart" || b.type === "table" || b.type === "empty";

/* ───────── 글 ───────── */

const TEXT_SIZES = [20, 18, 17, 16, 15, 14, 13, 12];
const NOTE_SIZE = 14;
const BULLET_W = 0.22;
const lineOf = (size: number) => size * 1.45;
const afterOf = (size: number) => size * 0.6;
const textLayout = (paragraphs: string[], size: number, bullet: boolean): TextLayout => ({ paragraphs, size, line: lineOf(size), after: afterOf(size), bullet });

function textHeight(items: readonly string[], width: number, size: number): number {
  const em = ((width - BULLET_W - 0.05) * 72) / size;
  const lines = items.reduce((n, t) => n + wrapText(t, em).length, 0);
  return (lines * lineOf(size) + items.length * afterOf(size)) / 72 + 0.06;
}

/** 한 장보다 긴 글을 장마다 들어갈 만큼 나눈다. 한 문장이 한 장보다 길면 줄에서 끊는다. */
function splitText(items: readonly string[], width: number, size: number, height: number): string[][] {
  const em = ((width - BULLET_W - 0.05) * 72) / size;
  const maxLines = Math.max(1, Math.floor(((height - 0.1) * 72) / lineOf(size)) - 1);
  const pieces = items.flatMap((item) => {
    const lines = wrapText(item, em);
    if (lines.length <= maxLines) return [item];
    return Array.from({ length: Math.ceil(lines.length / maxLines) }, (_, i) => lines.slice(i * maxLines, (i + 1) * maxLines).join(" "));
  });
  const chunks: string[][] = [[]];
  for (const piece of pieces) {
    const last = chunks[chunks.length - 1];
    if (last.length && textHeight([...last, piece], width, size) > height) chunks.push([piece]);
    else last.push(piece);
  }
  return chunks;
}

/** 줄 수 안에 들어가는 가장 큰 글자 크기를 고른다. 끝까지 안 되면 마지막 줄을 줄임표로 끝낸다. */
function fitLines(text: string, width: number, sizes: readonly number[], maxLines: number, weight = 1): { size: number; lines: string[] } {
  for (const size of sizes) {
    const lines = wrapText(text, (width * 72) / (size * weight));
    if (lines.length <= maxLines) return { size, lines };
  }
  const size = sizes[sizes.length - 1];
  const em = (width * 72) / (size * weight);
  const lines = wrapText(text, em);
  return { size, lines: [...lines.slice(0, maxLines - 1), ellipsize(lines.slice(maxLines - 1).join(" "), em)] };
}

/** 「1순위: …」, 「우선순위 2: …」, 「3단계: …」, 「1. …」 로 시작하는 할 일. */
const STEP = /^\s*(?:우선\s*순위\s*(\d{1,2})|(\d{1,2})\s*(?:순위|단계))\s*[:.)\-–]?\s*|^\s*(\d{1,2})[.)]\s+/;
interface Step {
  no: string;
  text: string;
}
const toStep = (item: string): Step => {
  const m = STEP.exec(item);
  return m ? { no: m[1] ?? m[2] ?? m[3], text: item.slice(m[0].length) || item } : { no: "", text: item };
};
const isSteps = (items: readonly string[]) => items.some((t) => STEP.test(t));

const BADGE = 0.36;
const STEP_X = BADGE + 0.14;
const STEP_GAP = 0.14;
const stepsHeight = (steps: readonly Step[], width: number, size: number) =>
  steps.reduce((h, t) => h + Math.max(BADGE, textHeight([t.text], width - STEP_X, size)), 0) + STEP_GAP * (steps.length - 1);

/** 할 일을 옆으로 늘어놓을 수 있는가 — 넓은 자리에 두세 건일 때. */
const stepColumns = (steps: readonly Step[], width: number) => width > BODY_W * 0.7 && steps.length >= 2 && steps.length <= 3 && steps.every((t) => t.no);
const stepCardHeight = (steps: readonly Step[], width: number, size: number) => {
  const w = (width - GAP * (steps.length - 1)) / steps.length - PAD_X * 2;
  return Math.max(...steps.map((t) => textHeight([t.text], w, size))) + BADGE + 0.12 + PAD_Y * 2;
};

/* ───────── 지표 카드 ───────── */

const CARDS_PER_ROW = 6;
const HERO_WEIGHT = 1.35;
const CARD_PAD = 0.22;
const CARD_MIN = 1.3;
const BAR_H = 0.09;

const cardWidths = (n: number, hero: boolean): number[] => {
  const space = BODY_W - GAP * (n - 1);
  const wide = hero && n > 1 ? HERO_WEIGHT : 1;
  const unit = space / (n - 1 + wide);
  return Array.from({ length: n }, (_, i) => (i === 0 ? unit * wide : unit));
};
const cardNote = (k: KpiItem, w: number) => (k.note ? fitLines(k.note, w - CARD_PAD * 2, [11], 2).lines : []);
/** 같은 줄 카드가 함께 비워 두는 자리 — 설명 줄 수와 막대. */
const cardKeep = (cards: readonly KpiItem[], widths: readonly number[]) => ({
  note: Math.max(0, ...cards.map((k, i) => cardNote(k, widths[i]).length)),
  progress: cards.some((k) => progressOf(k) !== null),
});
/** 카드에서 숫자를 뺀 나머지(이름, 막대, 설명, 여백)의 높이. */
const cardFrame = (keep: { note: number; progress: boolean }) => 0.58 + keep.note * 0.21 + (keep.progress ? 0.24 : 0);
const cardHeight = (cards: readonly KpiItem[], hero: boolean) => Math.max(CARD_MIN, cardFrame(cardKeep(cards, cardWidths(cards.length, hero))) + 0.55);

/** 전체 가운데 얼마인지를 뜻하는 비율이면 0~1. 증감률은 막대로 그리면 잘못 읽힌다. */
export function progressOf(k: KpiItem): number | null {
  const m = /^(\d+(?:\.\d+)?)%$/.exec(k.text);
  if (!m || Number(m[1]) > 100 || /대비|증가|증감|감소|성장|변화|변동/.test(`${k.label} ${k.note}`)) return null;
  return Number(m[1]) / 100;
}

function placeCards(items: readonly KpiItem[], y: number, h: number, hero: boolean): SlideItem[] {
  const widths = cardWidths(items.length, hero);
  const keep = cardKeep(items, widths);
  const room = Math.min(48, ((h - cardFrame(keep)) * 72) / 1.3);
  const labelSize = [12, 11, 10].find((s) => items.every((k, i) => textEm(k.label) * s * 1.05 <= (widths[i] - CARD_PAD * 2) * 72)) ?? 10;
  const fit = (k: KpiItem, w: number, limit: number) => {
    const inner = (w - CARD_PAD * 2) * 72;
    const wants = [48, 44, 40, 36, 32, 28, 24, 20, 17, 14, 12, 11, 10].filter((s) => s <= limit);
    return wants.find((s) => textEm(k.text) * s * 1.06 + (k.unit ? (textEm(k.unit) + 0.4) * 13 : 0) <= inner) ?? 10;
  };
  const all = items.map((k, i) => fit(k, widths[i], hero && i === 0 ? Math.max(28, room) : Math.min(32, Math.max(28, room))));
  const plain = all.slice(hero ? 1 : 0);
  const same = Math.min(...plain) >= 17 ? Math.min(...plain) : 0; // 긴 값 하나 때문에 모두 작아지면 긴 카드만 줄인다
  let x = MARGIN;
  return items.map((k, i) => {
    const w = widths[i];
    const inner = (w - CARD_PAD * 2) * 72;
    const first = hero && i === 0;
    const size = first ? all[i] : same || Math.min(20, all[i]);
    const card: SlideItem = {
      type: "card",
      box: { x, y, w, h },
      label: ellipsize(k.label, inner / (labelSize * 1.05)),
      labelSize,
      value: ellipsize(k.text, Math.max(3, (inner - (k.unit ? (textEm(k.unit) + 0.4) * 13 : 0)) / (size * 1.06))),
      unit: k.unit,
      note: cardNote(k, w),
      valueSize: size,
      hero: first,
      progress: progressOf(k),
      keep,
    };
    x += w + GAP;
    return card;
  });
}

/* ───────── 표 ───────── */

const TABLE_SIZES = [
  { size: 14, rowH: 0.42 },
  { size: 13, rowH: 0.38 },
  { size: 12, rowH: 0.34 },
  { size: 11, rowH: 0.31 },
  { size: 10, rowH: 0.28 },
  { size: 9, rowH: 0.25 },
];
/** 행이 많으면 이 크기에서 멈추고 앞의 행만 보인다. 전체는 엑셀에 있다. */
const TABLE_CUT = 3;
const ROW_MAX = 0.62;
const CELL_PAD = 0.2;
const MIN_TEXT_COL = 0.9;

const cellTexts = (table: TableData) => table.rows.map((r) => table.columns.map((c) => oneLine(formatValue(r[c.key], c.fmt))));
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/** 머리글을 빈칸에서 두 줄로 접었을 때 필요한 폭(em). 한 낱말이면 접지 않는다. */
function foldedEm(label: string): number {
  const words = label.split(" ");
  const folds = words.map((_, i) => Math.max(textEm(words.slice(0, i).join(" ")), textEm(words.slice(i).join(" "))));
  return Math.min(...folds);
}

/** 글 열은 이 폭까지 줄여도 된다. */
const TEXT_COL_KEEP = 1.9;

/** 열마다 필요한 폭. `floor` 는 더 줄이면 안 되는 폭이다 — 수는 잘리면 다른 값으로 읽히고, 머리글이 잘리면 열을 구분할 수 없다. */
function columnNeeds(table: TableData, texts: readonly string[][], size: number, folded: boolean): { natural: number[]; floor: number[] } {
  const inch = (em: number) => (em * size) / 72 + CELL_PAD;
  const cells = table.columns.map((_, i) => inch(Math.max(0, ...texts.map((r) => textEm(r[i])))));
  const natural = table.columns.map((c, i) => Math.max(cells[i], inch((folded ? foldedEm(c.label) : textEm(c.label)) * 1.08)));
  const heads = table.columns.map((c) => inch(foldedEm(c.label) * 1.08));
  return { natural, floor: natural.map((w, i) => (isNumericFmt(table.columns[i].fmt) ? Math.max(cells[i], heads[i]) : Math.min(w, Math.max(MIN_TEXT_COL, heads[i])))) };
}

function tableWidth(table: TableData): number {
  return sum(columnNeeds(table, cellTexts(table), 12, false).natural);
}

/** 넓은 열부터 줄여 합을 `limit` 에 맞춘다. */
function shrink(widths: number[], floor: readonly number[], limit: number): void {
  for (let step = 0; step < 200 && sum(widths) - limit > 1e-6; step += 1) {
    const open = widths.map((w, i) => (w - floor[i] > 1e-6 ? i : -1)).filter((i) => i >= 0);
    if (open.length === 0) return;
    const widest = open.reduce((a, b) => (widths[b] > widths[a] ? b : a));
    widths[widest] -= Math.min(widths[widest] - floor[widest], Math.max(0.05, (sum(widths) - limit) / open.length));
  }
}

function placeTable(table: TableData, box: Box): SlideItem[] {
  const texts = cellTexts(table);
  const needs = (size: number) => {
    const plain = columnNeeds(table, texts, size, false);
    const kept = plain.natural.map((w, i) => (isNumericFmt(table.columns[i].fmt) ? w : Math.min(w, TEXT_COL_KEEP)));
    if (sum(kept) <= box.w) return { natural: plain.natural, floor: kept, folded: false };
    return { ...columnNeeds(table, texts, size, true), folded: true };
  };
  const headOf = (t: { size: number; rowH: number }, folded: boolean) => t.rowH + (folded ? (t.size * 1.35) / 72 : 0);
  const rowsFit = (t: { size: number; rowH: number }, reserve: number, folded: boolean) => Math.floor((box.h - HEADING_H - reserve - headOf(t, folded) + 1e-6) / t.rowH);
  const hasNote = table.total > table.rows.length || table.dataset.truncated === true;
  const fits = (t: { size: number; rowH: number }) => {
    const need = needs(t.size);
    return rowsFit(t, hasNote ? NOTE_H : 0, need.folded) >= texts.length && sum(need.floor) <= box.w;
  };
  const grade =
    TABLE_SIZES.slice(0, TABLE_CUT + 1).find(fits) ??
    TABLE_SIZES.slice(TABLE_CUT).find((t) => sum(needs(t.size).floor) <= box.w && rowsFit(t, NOTE_H, needs(t.size).folded) >= Math.min(3, texts.length)) ??
    TABLE_SIZES[TABLE_SIZES.length - 1];
  const { size } = grade;
  const { natural, floor, folded } = needs(size);

  let count = natural.length;
  while (count > 1 && sum(floor.slice(0, count)) > box.w) count -= 1;
  const widths = natural.slice(0, count);
  shrink(widths, floor, box.w);
  const target = count >= 4 || box.w < BODY_W * 0.7 ? box.w : Math.min(box.w, sum(widths) * 1.7);
  const extra = Math.max(0, (target - sum(widths)) / count);
  const finalWidths = widths.map((w) => w + extra);

  const hidden = table.columns.length - count;
  const all = rowsFit(grade, hasNote || hidden > 0 ? NOTE_H : 0, folded);
  const shown = all >= texts.length ? texts.length : Math.max(1, rowsFit(grade, NOTE_H, folded));
  const note = [omittedNote(shown, table.total, EXCEL, hidden), truncatedNote(table.dataset)].filter(Boolean).join(" · ");
  const em = (i: number, weight = 1) => ((finalWidths[i] - CELL_PAD + 0.02) * 72) / (size * weight);
  const columns = table.columns.slice(0, count);
  // 남는 높이는 행에 나눠 준다.
  const spare = box.h - HEADING_H - (note ? NOTE_H : 0) - headOf(grade, folded) - grade.rowH * shown;
  const add = Math.max(0, Math.min(ROW_MAX - grade.rowH, spare / (shown + 1)));
  const rowH = grade.rowH + add;
  const headH = headOf(grade, folded) + add;
  const h = headH + rowH * shown;
  const items: SlideItem[] = [
    { type: "heading", box: { ...box, h: HEADING_H }, text: ellipsize(table.title, (box.w * 72) / HEADING_EM) },
    {
      type: "table",
      title: table.title,
      box: { x: box.x, y: box.y + HEADING_H, w: sum(finalWidths), h },
      table: {
        header: columns.map((c, i) => {
          const lines = wrapText(c.label, em(i, 1.06));
          if (!folded || lines.length === 1) return ellipsize(c.label, em(i, 1.06));
          return `${lines[0]}\n${ellipsize(lines.slice(1).join(" "), em(i, 1.06))}`;
        }),
        rows: texts.slice(0, shown).map((r) => columns.map((_, i) => ellipsize(r[i], em(i)))),
        right: columns.map((c) => isNumericFmt(c.fmt)),
        widths: finalWidths,
        headH,
        rowH,
        size,
      },
    },
  ];
  if (note) items.push({ type: "caption", box: { x: box.x, y: box.y + HEADING_H + h, w: box.w, h: NOTE_H }, text: note });
  return items;
}

/* ───────── 차트 ───────── */

/** 상자 안에서 읽을 수 있는 항목 수. */
function chartCapacity(chart: ChartData, w: number, h: number): number {
  const n = chart.series.length;
  if (isHorizontal(chart, w * 72, 12)) {
    const bars = chart.kind === "stacked" ? 1 : n;
    return Math.max(3, Math.floor((h - (n > 1 ? 0.4 : 0.1) - (chart.kind === "stacked" ? 0.3 : 0)) / (0.1 + 0.17 * bars)));
  }
  if (chart.kind === "bar") return Math.max(3, Math.floor((w - 0.4) / (0.18 + 0.2 * n)));
  if (chart.kind === "stacked") return Math.max(3, Math.floor((w - 0.5) / 0.4));
  return chart.labels.length;
}

function placeChart(source: ChartData, box: Box): SlideItem[] {
  const inner = box.h - HEADING_H;
  let chart = capChart(source, chartCapacity(source, box.w, inner));
  const noteOf = (c: ChartData) => [omittedNote(c.labels.length, c.total, EXCEL, c.hiddenSeries, "계열"), truncatedNote(c.dataset)].filter(Boolean).join(" · ");
  if (noteOf(chart)) chart = capChart(source, chartCapacity(source, box.w, inner - NOTE_H));
  const note = noteOf(chart);
  const h = inner - (note ? NOTE_H : 0);
  const items: SlideItem[] = [
    { type: "heading", box: { ...box, h: HEADING_H }, text: ellipsize(chart.title, (box.w * 72) / HEADING_EM) },
    { type: "chart", box: { x: box.x, y: box.y + HEADING_H, w: box.w, h }, chart, size: box.w > 4.4 && h > 1.8 ? 12 : 11 },
  ];
  if (note) items.push({ type: "caption", box: { x: box.x, y: box.y + HEADING_H + h, w: box.w, h: NOTE_H }, text: note });
  return items;
}

/* ───────── 줄 묶기 ───────── */

const SIDE_TEXT = 0.38;
const SIDE_TEXT_W = (BODY_W - GAP) * SIDE_TEXT - PAD_X * 2;
const CHART_MIN = 1.9;
const FILL = 9;

/** 한 줄을 다 써야 읽히는가 — 열이 많은 표, 항목이 많은 차트. */
function wantsFull(b: Block): boolean {
  const half = (BODY_W - GAP) / 2 - PAD_X * 2;
  if (b.type === "table") return tableWidth(b.table) > half * 1.15;
  if (b.type === "chart" && (b.chart.kind === "bar" || b.chart.kind === "stacked")) return !isHorizontal(b.chart, half * 72, 12) && chartCapacity(b.chart, half, 3) < b.chart.labels.length;
  return b.type === "chart" && b.chart.kind === "line" && b.chart.labels.length > 40;
}

/** 이웃한 블록을 줄로 묶는다. 짝수 개 차트·표는 둘씩, 남는 하나는 옆 문장과 묶는다. */
export function groupBlocks<T extends Block>(blocks: readonly T[], full: (b: Block) => boolean = wantsFull): T[][] {
  const rows: T[][] = [];
  const pairable = (b: T | undefined): b is T => b !== undefined && isVisual(b) && !full(b);
  const sideText = (b: T | undefined): b is T => b?.type === "text" && textHeight(b.items, SIDE_TEXT_W, 13) <= 3;
  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    const next = blocks[i + 1];
    let run = 0;
    while (pairable(blocks[i + 1 + run])) run += 1;
    if ((pairable(block) && (pairable(next) || sideText(next))) || (sideText(block) && run % 2 === 1)) {
      rows.push([block, next]);
      i += 1;
    } else rows.push([block]);
  }
  return rows;
}

function columnWidths(blocks: readonly Block[]): number[] {
  const space = BODY_W - GAP * (blocks.length - 1);
  if (blocks.length !== 2) return blocks.map(() => space / blocks.length);
  const [a, b] = blocks;
  if (a.type === "text" || b.type === "text") return a.type === "text" ? [space * SIDE_TEXT, space * (1 - SIDE_TEXT)] : [space * (1 - SIDE_TEXT), space * SIDE_TEXT];
  const tableW = (t: TableData) => Math.min(space * 0.6, Math.max(space * 0.42, tableWidth(t) + PAD_X * 2));
  if (a.type === "table" && b.type !== "table") return [tableW(a.table), space - tableW(a.table)];
  if (b.type === "table" && a.type !== "table") return [space - tableW(b.table), tableW(b.table)];
  return [space / 2, space / 2];
}

/** 옆에 그림이 있거나 할 일이면 글에도 작은 제목을 붙인다. */
const textHeading = (items: readonly string[], side: boolean) => (isSteps(items) ? "먼저 할 일" : side ? "요점" : "");

function measure(blocks: Block[], onlyText: boolean, hero: boolean): Row {
  const widths = columnWidths(blocks);
  const side = blocks.length > 1;
  const sizes = blocks.map((b, i): [number, number] => {
    if (b.type === "kpi") {
      const h = cardHeight(b.items, hero);
      return [h, h + (onlyText ? 1.3 : 0.35)];
    }
    const w = widths[i] - PAD_X * 2;
    const pad = PAD_Y * 2;
    if (b.type === "notes") {
      const h = textHeight(b.items, w, NOTE_SIZE) + pad;
      return [h, h];
    }
    if (b.type === "text") {
      const steps = b.items.map(toStep);
      if (stepColumns(steps, widths[i]) && isSteps(b.items)) return [stepCardHeight(steps, widths[i], 13), stepCardHeight(steps, widths[i], onlyText ? 20 : 15) + (onlyText ? 1 : 0)];
      const head = textHeading(b.items, side) ? HEADING_H : 0;
      const at = (size: number) => (isSteps(b.items) ? stepsHeight(steps, w, size) : textHeight(b.items, w, size)) + head + pad;
      return [at(12), side ? at(18) : onlyText ? at(20) + 1 : at(15)];
    }
    if (b.type === "table") {
      const rows = b.table.rows.length;
      const note = b.table.total > rows || b.table.dataset.truncated ? NOTE_H : 0;
      const small = TABLE_SIZES[TABLE_CUT].rowH;
      const needed = HEADING_H + (rows + 1.7) * small + note;
      return [Math.min(needed, HEADING_H + 4.6 * small + NOTE_H) + pad, HEADING_H + (rows + 1.7) * ROW_MAX + note + pad];
    }
    if (b.type === "chart") return [CHART_MIN + pad + 0.1, FILL];
    return [0.95 + pad, 1.2 + pad];
  });
  return { blocks, min: Math.max(...sizes.map((s) => s[0])), want: Math.max(...sizes.map((s) => Math.max(...s))) };
}

const heightOf = (rows: readonly Row[]) => sum(rows.map((r) => r.min)) + GAP * Math.max(0, rows.length - 1);

const textFits = (items: readonly string[], height: number) => measure([{ type: "text", items: [...items] }], false, false).min <= height;

/** 한 장에 들어가는 묶음을 차례로 찾는다. 없으면 읽기 좋은 첫 묶음을 여러 장에 나눠 담는다. */
function arrange(page: ResolvedPage, height: number, hero: boolean): Row[] {
  const kpis = page.blocks.flatMap((b) =>
    b.type === "kpi" ? Array.from({ length: Math.ceil(b.items.length / CARDS_PER_ROW) }, (_, i): Block => ({ type: "kpi", items: b.items.slice(i * CARDS_PER_ROW, (i + 1) * CARDS_PER_ROW) })) : [],
  );
  const rest: Block[] = [];
  for (const block of page.blocks) {
    const last = rest[rest.length - 1];
    if (block.type === "kpi") continue;
    if (block.type === "text" && last?.type === "text") rest[rest.length - 1] = { type: "text", items: [...last.items, ...block.items] };
    else rest.push(block);
  }
  const visuals = rest.filter(isVisual);
  const onlyText = visuals.length === 0;
  const split = rest.flatMap((b): Block[] =>
    b.type === "text" && !textFits(b.items, height) ? splitText(b.items, BODY_W - PAD_X * 2 - STEP_X, 14, height - PAD_Y * 2 - HEADING_H - STEP_GAP * b.items.length).map((items) => ({ type: "text", items })) : [b],
  );
  const wide = visuals.filter(wantsFull);
  const candidates: Block[][][] = [
    groupBlocks(split),
    [...groupBlocks(split.filter((b) => !wide.includes(b))), ...wide.map((b) => [b])],
    groupBlocks(split, () => false),
    ...(visuals.length === 3 ? [[visuals, ...split.filter((b) => !isVisual(b)).map((b) => [b])]] : []),
  ];
  const rowsOf = (groups: Block[][]) => [...kpis.map((b) => [b]), ...groups].map((blocks, i) => measure(blocks, onlyText, hero && i === 0));
  const measured = candidates.map(rowsOf);
  return measured.find((rows) => heightOf(rows) <= height) ?? measured[0];
}

/** 줄을 장마다 나눈다. */
function paginate(rows: readonly Row[], first: number, next: number): Row[][] {
  const slides: Row[][] = [[]];
  for (const row of rows) {
    const current = slides[slides.length - 1];
    const limit = slides.length === 1 ? first : next;
    if (current.length && heightOf([...current, row]) > limit) slides.push([row]);
    else current.push(row);
  }
  return slides;
}

/* ───────── 놓기 ───────── */

const inset = (box: Box): Box => ({ x: box.x + PAD_X, y: box.y + PAD_Y, w: box.w - PAD_X * 2, h: box.h - PAD_Y * 2 });

function placeSteps(steps: readonly Step[], box: Box): Placed {
  const lead = steps.findIndex((t) => t.no !== "");
  if (stepColumns(steps, box.w)) {
    const w = (box.w - GAP * (steps.length - 1)) / steps.length;
    const size = TEXT_SIZES.find((s) => stepCardHeight(steps, box.w, s) <= box.h + 1e-6) ?? 12;
    const panels = steps.map((_, i) => ({ x: box.x + i * (w + GAP), y: box.y, w, h: box.h }));
    const items = steps.flatMap((t, i): SlideItem[] => {
      const inner = inset(panels[i]);
      const top = inner.y + BADGE + 0.12;
      return [
        { type: "badge", box: { x: inner.x, y: inner.y, w: BADGE, h: BADGE }, text: t.no, strong: i === lead },
        { type: "text", box: { x: inner.x, y: top, w: inner.w, h: inner.y + inner.h - top }, text: textLayout([t.text], size, false), muted: false },
      ];
    });
    return { panels, items };
  }
  const inner = inset(box);
  const size = TEXT_SIZES.find((s) => stepsHeight(steps, inner.w, s) + HEADING_H <= inner.h + 1e-6) ?? 12;
  const items: SlideItem[] = [{ type: "heading", box: { ...inner, h: HEADING_H }, text: textHeading(["1순위: "], true) }];
  let y = inner.y + HEADING_H;
  steps.forEach((t, i) => {
    const h = Math.max(BADGE, textHeight([t.text], inner.w - STEP_X, size));
    // 번호가 없는 문장(근거, 확인할 점)은 할 일이 아니므로 글머리표로 둔다.
    if (t.no) items.push({ type: "badge", box: { x: inner.x, y, w: BADGE, h: BADGE }, text: t.no, strong: i === lead });
    items.push({ type: "text", box: { x: inner.x + (t.no ? STEP_X : 0), y, w: inner.w - (t.no ? STEP_X : 0), h }, text: textLayout([t.text], size, !t.no), muted: false });
    y += h + STEP_GAP;
  });
  return { panels: [box], items };
}

function placeBlock(block: Block, box: Box, side: boolean, hero: boolean): Placed {
  if (block.type === "kpi") return { panels: [], items: placeCards(block.items, box.y, box.h, hero) };
  if (block.type === "text" && isSteps(block.items)) return placeSteps(block.items.map(toStep), box);
  const inner = inset(box);
  const card = (items: SlideItem[]): Placed => ({ panels: [box], items });
  const heading = (text: string): SlideItem => ({ type: "heading", box: { ...inner, h: HEADING_H }, text: ellipsize(text, (inner.w * 72) / HEADING_EM) });
  if (block.type === "chart") return card(placeChart(block.chart, inner));
  if (block.type === "table") return card(placeTable(block.table, inner));
  if (block.type === "empty") {
    const top = block.title ? HEADING_H : 0;
    const message: SlideItem = { type: "message", box: { x: inner.x, y: inner.y + top, w: inner.w, h: Math.min(0.62, inner.h - top) }, text: block.message };
    return card(block.title ? [heading(block.title), message] : [message]);
  }
  if (block.type === "notes") return card([{ type: "text", box: inner, text: textLayout(block.items, NOTE_SIZE, true), muted: true }]);
  const title = textHeading(block.items, side);
  const body: Box = title ? { ...inner, y: inner.y + HEADING_H, h: inner.h - HEADING_H } : inner;
  const size = TEXT_SIZES.find((s) => textHeight(block.items, body.w, s) <= body.h + 1e-6) ?? 12;
  const text: SlideItem = { type: "text", box: body, text: textLayout(block.items, size, true), muted: false };
  return card(title ? [heading(title), text] : [text]);
}

function placeRows(rows: readonly Row[], top: number, hero: boolean): Placed {
  const heights = rows.map((r) => r.min);
  let left = BODY_BOTTOM - top - heightOf(rows);
  while (left > 0.01) {
    const open = rows.map((r, i) => (r.want - heights[i] > 1e-6 ? i : -1)).filter((i) => i >= 0);
    if (open.length === 0) break;
    const share = left / open.length;
    for (const i of open) {
      const add = Math.min(share, rows[i].want - heights[i]);
      heights[i] += add;
      left -= add;
    }
  }
  const placed: Placed = { panels: [], items: [] };
  let y = top;
  rows.forEach((row, r) => {
    let x = MARGIN;
    columnWidths(row.blocks).forEach((w, i) => {
      const { panels, items } = placeBlock(row.blocks[i], { x, y, w, h: heights[r] }, row.blocks.length > 1, hero && r === 0);
      placed.panels.push(...panels);
      placed.items.push(...items);
      x += w + GAP;
    });
    y += heights[r] + GAP;
  });
  return placed;
}

const KICKER_Y = 0.36;
const TITLE_Y = 0.62;

/** 결론의 첫 문장이 큰 제목이고 나머지 문장은 그 아래 작은 글이다. 결론이 없으면 쪽 이름이 제목이다. */
function header(name: string, lead: string): Omit<SlideLayout, "items" | "panels"> & { top: number } {
  const [first = "", ...rest] = lead.split(/(?<=[가-힣]\.)\s+/);
  const label = name.replace(/^\d+\s*[.)]\s*/, "");
  const title = (lead ? first.replace(/\.$/, "") : label) || " ";
  const kicker = lead ? ellipsize(label, (BODY_W * 72) / 13) : "";
  // 한 줄에 드는 크기를 먼저 찾고, 20pt 로도 안 되면 두 줄로 쓴다.
  const one = [26, 24, 22, 20].some((size) => textEm(title) * size * 1.06 <= BODY_W * 72);
  const t = one ? fitLines(title, BODY_W, [26, 24, 22, 20], 1, 1.06) : fitLines(title, BODY_W, [22, 20, 18], 2, 1.06);
  const titleH = t.lines.length * ((t.size * 1.35) / 72) + 0.04;
  const more = rest.join(" ");
  const l = more ? fitLines(more, BODY_W, [14, 13], 2, 1.02) : { size: 14, lines: [] };
  const leadH = l.lines.length ? l.lines.length * ((l.size * 1.4) / 72) + 0.06 : 0;
  const titleBox = { x: MARGIN, y: TITLE_Y, w: BODY_W, h: titleH };
  const leadBox = l.lines.length ? { x: MARGIN, y: TITLE_Y + titleH + 0.04, w: BODY_W, h: leadH } : null;
  return {
    kicker,
    kickerBox: kicker ? { x: MARGIN, y: KICKER_Y, w: BODY_W, h: 0.24 } : null,
    title: t.lines.join(" "),
    titleSize: t.size,
    titleBox,
    lead: l.lines,
    leadSize: l.size,
    leadBox,
    top: TITLE_Y + titleH + (leadBox ? leadH + 0.04 : 0) + 0.2,
  };
}

const NOTES_TITLE = "자료 기준과 집계 방법";

/** 표지를 뺀 슬라이드 배치. */
export function layoutReport(doc: ResolvedDoc): SlideLayout[] {
  const slides: SlideLayout[] = [];
  const pages: ResolvedPage[] = doc.pages.length ? doc.pages : [{ title: doc.title, lead: "", blocks: [{ type: "empty", title: "", message: NO_ROWS }] }];
  const add = ({ top, ...head }: ReturnType<typeof header>, rows: readonly Row[], hero: boolean) => slides.push({ ...head, ...placeRows(rows, top, hero) });
  pages.forEach((page, p) => {
    const first = header(page.title, page.lead);
    const more = header(`${page.title} (계속)`, "");
    const hero = p === 0;
    paginate(arrange(page, BODY_BOTTOM - first.top, hero), BODY_BOTTOM - first.top, BODY_BOTTOM - more.top).forEach((part, i) => add(i === 0 ? first : more, part, hero && i === 0));
  });
  if (doc.notes.length) {
    const head = header("참고", NOTES_TITLE);
    for (const items of splitText(doc.notes, BODY_W - PAD_X * 2, NOTE_SIZE, BODY_BOTTOM - head.top - PAD_Y * 2)) add(head, [measure([{ type: "notes", items }], false, false)], false);
  }
  return slides;
}
