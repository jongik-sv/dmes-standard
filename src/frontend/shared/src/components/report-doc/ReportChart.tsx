"use client";

/**
 * 보고서 화면의 차트 한 장 — 차트 라이브러리 없이 SVG 로 그린다. 놓인 폭을 재서 px 로 배치하므로 좁은 자리에서도 글자 크기가 같다.
 * 이름표·축·눕히기 규칙은 파일 차트와 같은 `planChart` 를 쓴다. 색은 `.rd` 안의 `--rd-s1..6`(ReportDocView 의 스타일)이다.
 */
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type ChartPlan, niceCeil, planChart } from "./chart-plan";
import { type ChartData, chartSummary, formatValue } from "./data";
import { DARK_LABEL } from "./palette";
import { ellipsize, textEm, wrapText } from "./text";

const FONT = 12;
const LINE = 15;
const GAP = 6;
const HEIGHT = 240;
/** 막대·원이 넓은 자리에서 지나치게 커지지 않게 한다. */
const MAX_BAR = 64;
const ROUND_SIZE = 220;
/** 이보다 많은 점은 선만 그린다. */
const MAX_MARKERS = 60;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Scale {
  min: number;
  max: number;
  ticks: number[];
}

const isRound = (chart: ChartData) => chart.kind === "pie" || chart.kind === "doughnut";
const widthOf = (text: string) => textEm(text) * FONT;
const widest = (texts: readonly string[]) => Math.max(0, ...texts.map(widthOf));
const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/** 값 축의 범위와 눈금. 축을 숨기면 자료 범위를 그대로 쓴다. 막대는 늘 0에서 시작한다. */
export function valueScale(chart: ChartData, axis: boolean): Scale {
  const columns = chart.labels.map((_, p) => chart.series.map((s) => s.values[p] ?? 0));
  const all = chart.kind === "stacked" ? columns.flatMap((v) => [sum(v.filter((n) => n > 0)), sum(v.filter((n) => n < 0))]) : chart.series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  let min = Math.min(...all);
  let max = Math.max(...all);
  // 선은 값이 좁은 구간에 몰려 있으면 0에서 시작하지 않는다(엑셀 자동 축과 같은 기준).
  const zoom = chart.kind === "line" && min > 0 && (max - min) / max < 1 / 6 && max > min;
  if (!zoom) {
    min = Math.min(0, min);
    max = Math.max(0, max);
  }
  if (max === min) max = min + 1;
  if (!axis) return { min, max, ticks: [] };
  const whole = chart.series.every((s) => s.fmt === "int");
  const step = Math.max(niceCeil((max - min) / 4), whole ? 1 : 0);
  const from = Math.floor(min / step + 1e-9);
  const to = Math.ceil(max / step - 1e-9);
  const ticks = Array.from({ length: to - from + 1 }, (_, i) => Number(((from + i) * step).toPrecision(12)));
  return { min: ticks[0], max: ticks[ticks.length - 1], ticks };
}

function chartHeight(chart: ChartData, width: number): number {
  if (isRound(chart)) return Math.min(ROUND_SIZE, width);
  const flat = planChart(chart, width, HEIGHT, FONT).horizontal;
  if (!flat) return HEIGHT;
  const bars = chart.kind === "stacked" ? 1 : chart.series.length;
  return Math.max(90, Math.min(900, chart.labels.length * (bars * LINE + 9) + LINE * 2));
}

/** 글을 가운데에 두되 그림 밖으로 나가지 않게 민다. */
const clampCenter = (x: number, text: string, width: number) => Math.min(Math.max(x, widthOf(text) / 2), width - widthOf(text) / 2);

function Mark({ label, series, value, children }: { label: string; series: string; value: string; children: ReactNode }) {
  return (
    <g>
      <title>{`${label} · ${series}: ${value}`}</title>
      {children}
    </g>
  );
}

/** 가로줄(또는 세로줄)·눈금 글·0 선. */
function Axis({ scale, plot, horizontal, at, format, zero }: { scale: Scale; plot: Rect; horizontal: boolean; at: (v: number) => number; format: (v: number) => string; zero: boolean }) {
  const line = (v: number, name: string) => {
    const p = at(v);
    return horizontal ? <line key={`${name}${v}`} className={name} x1={p} x2={p} y1={plot.y} y2={plot.y + plot.h} /> : <line key={`${name}${v}`} className={name} x1={plot.x} x2={plot.x + plot.w} y1={p} y2={p} />;
  };
  // 눕힌 막대의 눈금 글은 좁으면 겹치므로 건너뛴다.
  const step = horizontal && scale.ticks.length > 1 ? Math.max(1, Math.ceil((widest(scale.ticks.map(format)) + 10) / (plot.w / (scale.ticks.length - 1)))) : 1;
  return (
    <>
      {scale.ticks.map((t) => line(t, "rd-grid"))}
      {scale.ticks.map((t, i) =>
        i % step !== 0 ? null : horizontal ? (
          <text key={t} className="rd-tick" x={at(t)} y={plot.y + plot.h + LINE} textAnchor="middle">{format(t)}</text>
        ) : (
          <text key={t} className="rd-tick" x={plot.x - GAP} y={at(t)} dy="0.35em" textAnchor="end">{format(t)}</text>
        ),
      )}
      {zero && line(0, "rd-zero")}
    </>
  );
}

function CartesianChart({ chart, plan, width, height }: { chart: ChartData; plan: ChartPlan; width: number; height: number }) {
  const { labels, series, kind } = chart;
  const { horizontal } = plan;
  const fmt = series[0].fmt;
  const count = labels.length;
  const stacked = kind === "stacked";
  const texts = series.map((s) => s.values.map((v) => (v === null ? "" : formatValue(v, s.fmt))));
  const scale = valueScale(chart, plan.valueAxis);
  const format = (v: number) => formatValue(v, fmt);

  // 그림 자리 — 축 글, 항목 이름, 막대 끝 이름표 자리를 뺀다.
  const names = labels.map((l) => (horizontal ? ellipsize(l, plan.nameEm) : l));
  const outside = plan.labels && !stacked;
  const labelW = outside && horizontal ? widest(texts.flat()) + GAP : 0;
  const tickW = plan.valueAxis ? widest(scale.ticks.map(format)) : 0;
  const x = horizontal ? widest(names) + GAP + (scale.min < 0 ? labelW : 0) : plan.valueAxis ? tickW + GAP : 0;
  const slotW = Math.max(1, (width - x) / count);
  const wrapped = names.map((n) => {
    if (horizontal || plan.labelEvery > 1 || kind === "line") return [ellipsize(n, (width * 0.5) / FONT)];
    const lines = wrapText(n, (slotW - 4) / FONT);
    return lines.length <= 2 ? lines : [lines[0], ellipsize(lines.slice(1).join(" "), (slotW - 4) / FONT)];
  });
  const nameLines = Math.max(1, ...wrapped.map((l) => l.length));
  const top = horizontal ? 2 : outside ? LINE + 2 : 8;
  const bottom = horizontal ? (plan.valueAxis ? LINE + GAP : 2) : nameLines * LINE + GAP + (outside && scale.min < 0 ? LINE : 0);
  const right = horizontal ? Math.max(labelW, tickW / 2) : 0;
  const plot: Rect = { x, y: top, w: Math.max(1, width - x - right), h: Math.max(1, height - top - bottom) };
  const span = scale.max - scale.min;
  const at = (v: number) => (horizontal ? plot.x + ((v - scale.min) / span) * plot.w : plot.y + plot.h - ((v - scale.min) / span) * plot.h);

  const slot = (horizontal ? plot.h : plot.w) / count;
  const lanes = stacked || kind === "line" ? 1 : series.length;
  const bar = Math.min(MAX_BAR, (slot * (count > 12 ? 0.76 : 0.68)) / lanes);
  const middle = (p: number) => (horizontal ? plot.y : plot.x) + slot * (p + 0.5);

  const bars = labels.flatMap((label, p) => {
    let up = 0;
    let down = 0;
    return series.map((s, i) => {
      const v = s.values[p];
      if (v === null || kind === "line") return null;
      const from = stacked ? (v >= 0 ? up : down) : 0;
      if (stacked && v >= 0) up += v;
      else if (stacked) down += v;
      const a = at(from);
      const b = at(from + v);
      const start = Math.min(a, b);
      const length = Math.abs(a - b);
      const side = middle(p) - (bar * lanes) / 2 + (stacked ? 0 : bar * i);
      const thick = Math.max(1, bar - (lanes > 1 && bar > 5 ? 1 : 0));
      const rect: Rect = horizontal ? { x: start, y: side, w: length, h: thick } : { x: side, y: start, w: thick, h: length };
      const text = texts[i][p];
      let caption: ReactNode = null;
      if (plan.labels && stacked) {
        const fits = horizontal ? rect.w >= widthOf(text) + 6 && rect.h >= FONT : rect.h >= LINE && rect.w >= widthOf(text);
        if (fits) caption = <text className={DARK_LABEL[i] ? "rd-in-dark" : "rd-in"} x={rect.x + rect.w / 2} y={rect.y + rect.h / 2} dy="0.35em" textAnchor="middle">{text}</text>;
      } else if (plan.labels) {
        caption = horizontal ? (
          <text className="rd-value" x={v < 0 ? rect.x - 4 : rect.x + rect.w + 4} y={rect.y + rect.h / 2} dy="0.35em" textAnchor={v < 0 ? "end" : "start"}>{text}</text>
        ) : (
          <text className="rd-value" x={rect.x + rect.w / 2} y={v < 0 ? rect.y + rect.h + FONT : rect.y - 4} textAnchor="middle">{text}</text>
        );
      }
      return (
        <Mark key={`${p}-${s.key}`} label={label} series={s.label} value={text}>
          <rect className={plan.focus !== null && plan.focus !== p ? "rd-dim" : `rd-s${i + 1}${stacked ? " rd-cut" : ""}`} x={rect.x} y={rect.y} width={rect.w} height={rect.h} />
          {caption}
        </Mark>
      );
    });
  });

  const lines = kind !== "line" ? null : series.map((s, i) => {
    const points = s.values.map((v, p) => (v === null ? null : { x: middle(p), y: at(v) }));
    // 값이 없는 곳에서 선을 끊는다.
    const path = points.map((pt, p) => (pt ? `${points[p - 1] ? "L" : "M"}${pt.x.toFixed(1)} ${pt.y.toFixed(1)}` : "")).join("");
    return (
      <g key={s.key}>
        <path className={`rd-line rd-l${i + 1}`} d={path} />
        {points.map((pt, p) =>
          pt && (count <= MAX_MARKERS || (!points[p - 1] && !points[p + 1])) ? (
            <Mark key={p} label={labels[p]} series={s.label} value={texts[i][p]}>
              <circle className={`rd-s${i + 1}`} cx={pt.x} cy={pt.y} r={3} />
              {plan.labels && <text className="rd-value" x={clampCenter(pt.x, texts[i][p], width)} y={pt.y - 8} textAnchor="middle">{texts[i][p]}</text>}
            </Mark>
          ) : null,
        )}
      </g>
    );
  });

  return (
    <>
      <Axis scale={scale} plot={plot} horizontal={horizontal} at={at} format={format} zero={scale.min <= 0 && scale.max >= 0} />
      {bars}
      {lines}
      {wrapped.map((parts, p) => {
        if (p % plan.labelEvery !== 0) return null;
        if (horizontal) return <text key={p} className="rd-name" x={widest(names)} y={middle(p)} dy="0.35em" textAnchor="end">{parts[0]}</text>;
        const y = height - bottom + (outside && scale.min < 0 ? LINE : 0) + LINE + 3;
        return parts.map((part, i) => <text key={`${p}-${i}`} className="rd-name" x={clampCenter(middle(p), part, width)} y={y + i * LINE} textAnchor="middle">{part}</text>);
      })}
    </>
  );
}

/** 부채꼴(안쪽 반지름이 있으면 고리 조각) 경로. 각도는 12시에서 시계 방향 비율(0~1)이다. */
function slicePath(cx: number, cy: number, r: number, inner: number, from: number, to: number): string {
  const end = Math.min(to, from + 0.9999);
  const pt = (radius: number, t: number) => `${(cx + radius * Math.sin(t * 2 * Math.PI)).toFixed(2)} ${(cy - radius * Math.cos(t * 2 * Math.PI)).toFixed(2)}`;
  const large = end - from > 0.5 ? 1 : 0;
  return inner > 0
    ? `M${pt(r, from)}A${r} ${r} 0 ${large} 1 ${pt(r, end)}L${pt(inner, end)}A${inner} ${inner} 0 ${large} 0 ${pt(inner, from)}Z`
    : `M${cx} ${cy}L${pt(r, from)}A${r} ${r} 0 ${large} 1 ${pt(r, end)}Z`;
}

const percent = (part: number, total: number) => formatValue((part / total) * 100, "pct");

function RoundChart({ chart, plan, size }: { chart: ChartData; plan: ChartPlan; size: number }) {
  const values = chart.series[0].values.map((v) => v ?? 0);
  const total = sum(values);
  const c = size / 2;
  const r = c - 2;
  const inner = chart.kind === "doughnut" ? r * 0.55 : 0;
  const single = values.filter((v) => v > 0).length === 1;
  return (
    <>
      {values.map((v, i) => {
        if (v <= 0) return null;
        const from = sum(values.slice(0, i)) / total;
        const to = from + v / total;
        const mid = (from + to) * Math.PI;
        const reach = inner ? (r + inner) / 2 : r * 0.65;
        return (
          <Mark key={i} label={chart.labels[i]} series={chart.series[0].label} value={`${formatValue(v, chart.series[0].fmt)} (${percent(v, total)})`}>
            <path className={`rd-s${i + 1}${single ? "" : " rd-cut"}`} d={slicePath(c, c, r, inner, from, to)} />
            {!plan.hideLabel(0, i) && (
              <text className={DARK_LABEL[i] ? "rd-in-dark" : "rd-in"} x={single && !inner ? c : c + reach * Math.sin(mid)} y={single && !inner ? c : c - reach * Math.cos(mid)} dy="0.35em" textAnchor="middle">{percent(v, total)}</text>
            )}
          </Mark>
        );
      })}
    </>
  );
}

/** 차트가 놓인 폭. 탭이 숨겨져 0이 되면 마지막 폭을 둔다. 재기 전(서버 그리기)에는 `initial` 이다. */
function useWidth(initial: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const apply = () => {
      const next = Math.floor(node.clientWidth);
      if (next > 0) setWidth(next);
    };
    apply();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(apply);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

export function ReportChart({ chart, initialWidth = 560 }: { chart: ChartData; initialWidth?: number }) {
  const { ref, width: measured } = useWidth(initialWidth);
  const width = Math.max(120, measured);
  const height = chartHeight(chart, width);
  const round = isRound(chart);
  // 원은 `planChart` 가 폭의 60%까지 쓴다고 보므로 그만큼 되돌려 준다.
  const plan = planChart(chart, round ? height / 0.6 : width, height, FONT);
  const total = round ? sum(chart.series[0].values.map((v) => v ?? 0)) : 0;
  const keys = round ? chart.labels : chart.series.map((s) => s.label);
  return (
    <div ref={ref} className={round ? "rd-chart rd-round" : "rd-chart"}>
      {!round && plan.legend && (
        <ul className="rd-legend">
          {keys.map((k, i) => <li key={i}><i className={`rd-b${i + 1}`} />{k}</li>)}
        </ul>
      )}
      <svg role="img" aria-label={chartSummary(chart)} width={round ? height : width} height={height} viewBox={`0 0 ${round ? height : width} ${height}`}>
        {round ? <RoundChart chart={chart} plan={plan} size={height} /> : <CartesianChart chart={chart} plan={plan} width={width} height={height} />}
      </svg>
      {round && (
        <ul className="rd-legend">
          {keys.map((k, i) => (
            <li key={i}>
              <i className={`rd-b${i + 1}`} />
              <span>{k}</span>
              <b>{formatValue(chart.series[0].values[i], chart.series[0].fmt) || "-"}</b>
              <em>{percent(chart.series[0].values[i] ?? 0, total)}</em>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
