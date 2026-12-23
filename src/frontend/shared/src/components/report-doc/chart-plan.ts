/**
 * 차트 한 장의 표시 규칙 — 값 이름표를 붙일지, 값 축을 보일지, 어떤 조각의 이름표를 뺄지를 크기로 정한다.
 * 파일 차트(chart-xml.ts)와 화면 차트(ReportChart.tsx)가 같은 규칙을 쓴다. 길이 단위는 글자 크기와 같으면 된다(pt 또는 px).
 */
import { type ChartData, formatValue } from "./data";
import { textEm } from "./text";

export interface ChartPlan {
  /** 막대를 눕힌다. hbar 이거나, 세운 막대 아래에 항목 이름이 들어가지 않을 때다. */
  horizontal: boolean;
  /** 막대·점에 값을 적는다. */
  labels: boolean;
  /** 값 축 눈금과 가로줄을 보인다(이름표가 있으면 빼서 겹쳐 읽지 않게 한다). */
  valueAxis: boolean;
  legend: "top" | "right" | null;
  /** 항목 이름을 몇 개마다 하나 보이는가. */
  labelEvery: number;
  /** 항목 이름의 최대 폭(em). 눕힌 막대에서 긴 이름이 그림 자리를 다 차지하지 않게 한다. */
  nameEm: number;
  /** 진하게 칠할 막대. 나머지는 흐리게 칠한다. 고를 것이 없으면 null 이고 모두 같은 색이다. */
  focus: number | null;
  /** 막대 사이 간격(막대 두께의 %). 항목이 적을 때 막대가 지나치게 굵어지지 않게 한다. */
  gap: number;
  /** 이 조각의 이름표를 뺀다(좁아서 넘치거나 값이 없음). */
  hideLabel: (series: number, point: number) => boolean;
}

const isRound = (chart: ChartData) => chart.kind === "pie" || chart.kind === "doughnut";
const widestEm = (texts: readonly string[]) => Math.max(1, ...texts.map(textEm));

/** 1·2·5 단위로 올린 값. */
export function niceCeil(value: number): number {
  if (value <= 0) return 0;
  const unit = 10 ** Math.floor(Math.log10(value));
  return unit * ([1, 2, 5, 10].find((m) => value <= unit * m * (1 + 1e-9)) ?? 10);
}

/** 항목 이름이 날짜·시각 차례인가. 차례가 뜻을 가지므로 눕히지 않고 이름을 건너뛰며 적는다. */
const isTimeline = (labels: readonly string[]) => labels.every((l) => /^['’]?\d{1,4}(\s*[-./년월일시:주분기Qq]|$)/.test(l));

/**
 * 말하려는 막대 하나 — 값 순서로 정렬한 자료면 첫째(순위의 1등 또는 가장 뒤처진 것), 아니면 가장 큰 값이다.
 * 시간 차례이거나 여러 계열이거나 값이 비겨 하나를 고를 수 없으면 null.
 */
export function focusOf(chart: ChartData): number | null {
  const { kind, series, labels } = chart;
  if ((kind !== "bar" && kind !== "hbar") || series.length !== 1 || labels.length < 2 || isTimeline(labels)) return null;
  const values = series[0].values.map((v) => v ?? 0);
  if (values.some((v) => v < 0)) return null;
  const sorted = (sign: number) => values.every((v, i) => i === 0 || (values[i - 1] - v) * sign >= 0);
  if ((sorted(1) || sorted(-1)) && values[0] !== values[1]) return 0;
  const top = Math.max(...values);
  return values.filter((v) => v === top).length === 1 ? values.indexOf(top) : null;
}

/** 막대 두께의 위쪽 한계(글자 크기의 배수). */
const BAR_MAX_EM = { flat: 2.6, tall: 5 };

/** 막대를 눕혀 그릴지 — 이름이 두 줄로도 막대 폭에 안 들어가면 눕힌다. */
export function isHorizontal(chart: ChartData, width: number, font: number): boolean {
  if (chart.kind === "hbar") return true;
  if (chart.kind !== "bar" && chart.kind !== "stacked") return false;
  const slot = (width - font * 6) / Math.max(1, chart.labels.length);
  return !isTimeline(chart.labels) && widestEm(chart.labels) * font > slot * 1.8;
}

export function planChart(chart: ChartData, width: number, height: number, font: number): ChartPlan {
  const { kind, series, labels } = chart;
  const count = Math.max(1, labels.length);
  const legend = isRound(chart) ? "right" : series.length > 1 ? "top" : null;
  const plotH = Math.max(1, height - font * (legend === "top" ? 4 : 2));

  if (isRound(chart)) {
    const values = series[0].values.map((v) => v ?? 0);
    const sum = values.reduce((a, b) => a + b, 0) || 1;
    // 조각 가운데의 호 길이가 「12.3%」 글 폭보다 좁으면 뺀다.
    const radius = Math.min(width * 0.6, height) / 2;
    const least = Math.max(0.04, (font * 2.7) / (2 * Math.PI * radius * 0.65));
    return { horizontal: false, labels: true, valueAxis: false, legend, labelEvery: 1, nameEm: Infinity, focus: null, gap: 0, hideLabel: (_s, p) => values[p] / sum < least };
  }

  const horizontal = isHorizontal(chart, width, font);
  const widest = widestEm(series.flatMap((s) => s.values.map((v) => (v === null ? "" : formatValue(v, s.fmt))))) * font;
  const nameW = widestEm(labels) * font;
  const nameEm = horizontal ? (width * 0.4) / font : Infinity;
  const plotW = (axis: boolean) => Math.max(1, width - font * 2 - (horizontal ? Math.min(nameW, width * 0.4) : axis ? widest + font : 0));
  const every = (axis: boolean) => (!horizontal && isTimeline(labels) ? Math.max(1, Math.ceil(((nameW + font * 0.6) * 1.1 * count) / plotW(axis))) : 1);
  const blank = (s: number, p: number) => series[s].values[p] === null;
  const lanes = kind === "stacked" ? 1 : series.length;
  const slot = (horizontal ? plotH : plotW(false)) / count;
  const thick = Math.min((slot * (count > 12 ? 0.72 : 0.62)) / lanes, font * (horizontal ? BAR_MAX_EM.flat : BAR_MAX_EM.tall));
  const gap = Math.round(Math.min(500, Math.max(30, ((slot - thick * lanes) / thick) * 100)));
  const focus = focusOf(chart);

  if (kind === "stacked") {
    const totals = labels.map((_, p) => series.reduce((a, s) => a + Math.abs(s.values[p] ?? 0), 0));
    const max = Math.max(1e-9, ...totals);
    // 눕힌 막대의 값 축은 1·2·5 단위로 넉넉히 끝난다고 보고 조각 길이를 짧게 잡는다.
    const end = horizontal ? niceCeil(max) : max / 0.85;
    const share = (s: number, p: number) => Math.abs(series[s].values[p] ?? 0) / end;
    const slotOk = horizontal ? (plotH / count) * 0.6 >= font * 1.1 : widest <= (plotW(true) / count) * 0.7;
    return {
      horizontal,
      labels: slotOk,
      valueAxis: true,
      legend,
      labelEvery: every(true),
      nameEm,
      focus,
      gap,
      hideLabel: (s, p) => (horizontal ? share(s, p) * plotW(true) < textEm(formatValue(series[s].values[p], series[s].fmt)) * font + font * 0.6 : share(s, p) * plotH < font * 1.5),
    };
  }
  if (kind === "line") {
    const labelsOk = series.length === 1 && widest * 1.2 <= plotW(true) / count;
    return { horizontal, labels: labelsOk, valueAxis: true, legend, labelEvery: Math.max(every(true), Math.ceil(((nameW + font * 0.6) * 1.1 * count) / plotW(true))), nameEm, focus, gap, hideLabel: blank };
  }
  const labelsOk = horizontal ? (plotH / count / series.length) * 0.8 >= font * 0.95 : widest <= (plotW(false) / count / series.length) * 0.95;
  return { horizontal, labels: labelsOk, valueAxis: !labelsOk, legend, labelEvery: every(!labelsOk), nameEm, focus, gap, hideLabel: blank };
}
