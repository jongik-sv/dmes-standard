/**
 * 네이티브 차트 부품(drawingml chart XML) — 엑셀 시트와 파워포인트 슬라이드가 같이 쓴다.
 * 값은 `refs` 의 셀 범위를 가리키고, 열기 전에도 보이도록 같은 값을 캐시로 함께 적는다.
 * 요소 순서는 ECMA-376 스키마를 그대로 따른다. 순서가 어긋나면 오피스가 복구를 묻는다.
 */
import type { ChartData } from "./data";
import { formatValue, isNumericFmt } from "./data";
import type { ChartPlan } from "./chart-plan";
import { DARK_LABEL, PALETTE, REPORT_FONT, SERIES_COLORS } from "./palette";
import { ellipsize, escapeXml } from "./text";
import type { ReportFmt } from "./types";

export interface ChartRefs {
  /** 항목 이름 범위(예: `'자료'!$A$4:$A$10`). */
  category: string;
  /** 계열 이름 셀. */
  name: (series: number) => string;
  /** 계열 값 범위. */
  value: (series: number) => string;
}

/** 엑셀 표시 형식 코드. */
export const NUM_FMT: Record<ReportFmt, string> = {
  int: "#,##0",
  dec1: "#,##0.0",
  dec2: "#,##0.00",
  pct: '0.0"%"',
  text: "@",
  date: "@",
};

const numFmt = (fmt: ReportFmt) => escapeXml(isNumericFmt(fmt) ? NUM_FMT[fmt] : "General");
const fill = (hex: string) => `<a:solidFill><a:srgbClr val="${hex}"/></a:solidFill>`;
const line = (hex: string, pt: number) => `<a:ln w="${Math.round(pt * 12700)}" cap="flat">${fill(hex)}<a:round/></a:ln>`;
const NO_LINE = "<a:ln><a:noFill/></a:ln>";

const FLAT = ' rot="0" vert="horz"';
/** 값 이름표용 — 수가 두 줄로 끊기지 않게 한다. */
const NO_WRAP = `${FLAT} wrap="none"`;

function textProps(size: number, hex: string, body = FLAT): string {
  const font = `<a:latin typeface="${REPORT_FONT}"/><a:ea typeface="${REPORT_FONT}"/>`;
  return `<c:txPr><a:bodyPr${body}/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${Math.round(size * 100)}" b="0">${fill(hex)}${font}</a:defRPr></a:pPr><a:endParaRPr lang="ko-KR"/></a:p></c:txPr>`;
}

function strCache(values: readonly string[]): string {
  return `<c:strCache><c:ptCount val="${values.length}"/>${values.map((v, i) => `<c:pt idx="${i}"><c:v>${escapeXml(v)}</c:v></c:pt>`).join("")}</c:strCache>`;
}

function numCache(values: readonly (number | null)[], fmt: ReportFmt): string {
  const points = values.map((v, i) => (v === null ? "" : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)).join("");
  return `<c:numCache><c:formatCode>${numFmt(fmt)}</c:formatCode><c:ptCount val="${values.length}"/>${points}</c:numCache>`;
}

export interface ChartXmlOptions {
  /** 글자 크기(pt). */
  font: number;
  /** 편집용 통합 문서의 관계 id. 파워포인트만 쓴다. */
  externalRel?: string;
}

export function chartXml(chart: ChartData, plan: ChartPlan, refs: ChartRefs, { font, externalRel }: ChartXmlOptions): string {
  const { kind, series, labels } = chart;
  const round = kind === "pie" || kind === "doughnut";
  const names = labels.map((l) => ellipsize(l, plan.nameEm));
  const color = (i: number) => SERIES_COLORS[i % SERIES_COLORS.length];
  const labelColor = (i: number) => (DARK_LABEL[i % DARK_LABEL.length] ? PALETTE.ink : PALETTE.white);
  const shows = (percent: boolean) =>
    `<c:showLegendKey val="0"/><c:showVal val="${percent ? 0 : 1}"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="${percent ? 1 : 0}"/><c:showBubbleSize val="0"/>`;

  const dataLabels = (s: number): string => {
    if (!plan.labels) return "";
    const format = round ? "0.0%" : numFmt(series[s].fmt);
    const position = kind === "bar" || kind === "hbar" ? "outEnd" : kind === "line" ? "t" : kind === "doughnut" ? "" : "ctr"; // 도넛은 위치를 받지 않는다
    const body = (hex: string) =>
      `<c:numFmt formatCode="${format}" sourceLinked="0"/><c:spPr><a:noFill/>${NO_LINE}</c:spPr>${textProps(font, hex, NO_WRAP)}${position ? `<c:dLblPos val="${position}"/>` : ""}${shows(round)}`;
    const points = labels
      .map((_, p) => {
        if (plan.hideLabel(s, p)) return `<c:dLbl><c:idx val="${p}"/><c:delete val="1"/></c:dLbl>`;
        return round ? `<c:dLbl><c:idx val="${p}"/>${body(labelColor(p))}</c:dLbl>` : "";
      })
      .join("");
    const base = round ? PALETTE.ink : kind === "stacked" ? labelColor(s) : PALETTE.sub;
    return `<c:dLbls>${points}${body(base)}${round ? '<c:showLeaderLines val="0"/>' : ""}</c:dLbls>`;
  };

  const ser = series
    .map((item, i) => {
      const head = `<c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:strRef><c:f>${escapeXml(refs.name(i))}</c:f>${strCache([item.label])}</c:strRef></c:tx>`;
      const data =
        `<c:cat><c:strRef><c:f>${escapeXml(refs.category)}</c:f>${strCache(names)}</c:strRef></c:cat>` +
        `<c:val><c:numRef><c:f>${escapeXml(refs.value(i))}</c:f>${numCache(item.values, item.fmt)}</c:numRef></c:val>`;
      if (round) {
        const points = labels
          .map((_, p) => `<c:dPt><c:idx val="${p}"/><c:bubble3D val="0"/><c:spPr>${fill(color(p))}${line(PALETTE.white, 1.5)}</c:spPr></c:dPt>`)
          .join("");
        return `<c:ser>${head}${points}${dataLabels(i)}${data}</c:ser>`;
      }
      if (kind === "line") {
        const size = labels.length > 24 ? "" : '<c:size val="6"/>';
        const marker = size
          ? `<c:marker><c:symbol val="circle"/>${size}<c:spPr>${fill(color(i))}${line(PALETTE.white, 0.75)}</c:spPr></c:marker>`
          : '<c:marker><c:symbol val="none"/></c:marker>';
        return `<c:ser>${head}<c:spPr><a:ln w="28575" cap="rnd">${fill(color(i))}<a:round/></a:ln></c:spPr>${marker}${dataLabels(i)}${data}<c:smooth val="0"/></c:ser>`;
      }
      const edge = kind === "stacked" ? line(PALETTE.white, 0.75) : NO_LINE;
      const point =
        plan.focus === null
          ? ""
          : `<c:dPt><c:idx val="${plan.focus}"/><c:invertIfNegative val="0"/><c:bubble3D val="0"/><c:spPr>${fill(PALETTE.accent)}${NO_LINE}</c:spPr></c:dPt>`;
      return `<c:ser>${head}<c:spPr>${fill(plan.focus === null ? color(i) : PALETTE.soft)}${edge}</c:spPr><c:invertIfNegative val="0"/>${point}${dataLabels(i)}${data}</c:ser>`;
    })
    .join("");

  const plot = round
    ? kind === "pie"
      ? `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>`
      : `<c:doughnutChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/><c:holeSize val="62"/></c:doughnutChart>`
    : kind === "line"
      ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${ser}<c:marker val="1"/><c:axId val="111111111"/><c:axId val="222222222"/></c:lineChart>`
      : `<c:barChart><c:barDir val="${plan.horizontal ? "bar" : "col"}"/><c:grouping val="${kind === "stacked" ? "stacked" : "clustered"}"/><c:varyColors val="0"/>${ser}` +
        `<c:gapWidth val="${plan.gap}"/><c:overlap val="${kind === "stacked" ? 100 : series.length > 1 ? -5 : 0}"/><c:axId val="111111111"/><c:axId val="222222222"/></c:barChart>`;

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<c:date1904 val="0"/><c:lang val="ko-KR"/><c:roundedCorners val="0"/>' +
    `<c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/>${plot}${round ? "" : axes(chart, plan, font)}<c:spPr><a:noFill/>${NO_LINE}</c:spPr></c:plotArea>` +
    (plan.legend ? `<c:legend><c:legendPos val="${plan.legend === "right" ? "r" : "t"}"/><c:overlay val="0"/>${textProps(font, PALETTE.sub)}</c:legend>` : "") +
    // 자료 시트에서 필터를 걸어도 보고서 차트는 그대로 둔다(문장·표와 어긋나지 않게).
    '<c:plotVisOnly val="0"/><c:dispBlanksAs val="gap"/></c:chart>' +
    `<c:spPr><a:noFill/>${NO_LINE}</c:spPr>${textProps(font, PALETTE.sub)}` +
    (externalRel ? `<c:externalData r:id="${externalRel}"><c:autoUpdate val="0"/></c:externalData>` : "") +
    "</c:chartSpace>"
  );
}

function axes(chart: ChartData, plan: ChartPlan, font: number): string {
  const { kind, series } = chart;
  const flat = plan.horizontal;
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  // 막대는 0 에서 시작해야 길이가 값과 맞는다. 엑셀 자동 축은 값이 비슷하면 0 이 아닌 곳에서 시작한다.
  const fromZero = kind !== "line" && all.every((v) => v >= 0);
  const category =
    `<c:catAx><c:axId val="111111111"/><c:scaling><c:orientation val="${flat ? "maxMin" : "minMax"}"/></c:scaling><c:delete val="0"/>` +
    `<c:axPos val="${flat ? "l" : "b"}"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>` +
    `<c:spPr>${line(PALETTE.lineStrong, 0.75)}</c:spPr>${textProps(font, PALETTE.sub, plan.labelEvery > 1 ? "" : FLAT)}<c:crossAx val="222222222"/><c:crosses val="autoZero"/><c:auto val="0"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/>` +
    `<c:tickLblSkip val="${plan.labelEvery}"/>` +
    '<c:noMultiLvlLbl val="1"/></c:catAx>';
  const value =
    `<c:valAx><c:axId val="222222222"/><c:scaling><c:orientation val="minMax"/>${fromZero ? '<c:min val="0"/>' : ""}</c:scaling><c:delete val="${plan.valueAxis ? 0 : 1}"/>` +
    `<c:axPos val="${flat ? "b" : "l"}"/>${plan.valueAxis ? `<c:majorGridlines><c:spPr>${line(PALETTE.line, 0.75)}</c:spPr></c:majorGridlines>` : ""}` +
    `<c:numFmt formatCode="${numFmt(series[0].fmt)}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr>${NO_LINE}</c:spPr>${textProps(font, PALETTE.muted)}` +
    `<c:crossAx val="111111111"/><c:crosses val="${flat ? "max" : "autoZero"}"/><c:crossBetween val="between"/></c:valAx>`;
  return category + value;
}
