// 보고서 문서(shared report-doc) — 글자 처리, 시트·파일 이름, 자료 풀기, 슬라이드 배치 규칙.
import { describe, expect, it } from "vitest";
import type { ReportBlock, ReportDoc } from "../../src/components/report-doc";
import { planChart } from "../../src/components/report-doc/chart-plan";
import { type ChartData, formatValue, resolveDoc, toNumber } from "../../src/components/report-doc/data";
import { BODY_BOTTOM, type Box, MARGIN, SLIDE_W, type SlideItem, layoutReport } from "../../src/components/report-doc/layout";
import { cleanText, ellipsize, escapeXml, reportFileName, sheetNames, textEm, wrapText } from "../../src/components/report-doc/text";
import { valueScale } from "../../src/components/report-doc/ReportChart";

const NUL = String.fromCharCode(0);
const BELL = String.fromCharCode(7);

const rowsOf = (n: number, name: (i: number) => string) => Array.from({ length: n }, (_, i) => ({ K: name(i), A: 1000 * (i + 1), B: i * 7, P: i % 9 }));
const COLUMNS = [
  { key: "K", label: "항목", fmt: "text" as const },
  { key: "A", label: "생산량", fmt: "int" as const },
  { key: "B", label: "불량 수", fmt: "int" as const },
  { key: "P", label: "불량률", fmt: "pct" as const },
];
const docOf = (blocks: ReportBlock[], extra: Partial<ReportDoc> = {}): ReportDoc => ({
  title: "시험 보고서",
  asOf: "2026-12-23 21:03",
  datasets: [
    { id: "few", title: "적은 자료", columns: COLUMNS, rows: rowsOf(5, (i) => `품목 ${i + 1}`) },
    { id: "many", title: "많은 자료", columns: COLUMNS, rows: rowsOf(60, (i) => `알루미늄 판재 A${5000 + i} 1.${i}T x 1219 x 2438`), truncated: true },
    { id: "none", title: "빈 자료", columns: COLUMNS, rows: [] },
    {
      id: "wide", title: "열이 많은 자료",
      columns: Array.from({ length: 24 }, (_, i) => ({ key: `C${i}`, label: `긴 머리글 ${i}`, fmt: "int" as const })),
      rows: Array.from({ length: 12 }, (_, r) => Object.fromEntries(Array.from({ length: 24 }, (_v, i) => [`C${i}`, r * i * 123456]))),
    },
  ],
  pages: [{ title: "첫 쪽", lead: "요점", blocks }],
  ...extra,
});

describe("글자", () => {
  it("XML 이 못 담는 글자를 빼고 특수 글자를 바꾼다", () => {
    expect(escapeXml(`<a & "b" 'c'>${NUL}${BELL}\ud800끝😀`)).toBe("&lt;a &amp; &quot;b&quot; &apos;c&apos;&gt;끝😀");
    expect(cleanText("가\r\n나\r다")).toBe("가\n나\n다");
    expect([cleanText(null), cleanText(undefined), cleanText(false)]).toEqual(["", "", "false"]);
  });

  it("한글을 영문보다 넓게 세고 폭에 맞춰 줄을 나눈다", () => {
    expect(textEm("가")).toBe(1);
    expect(textEm("a")).toBeLessThan(1);
    const lines = wrapText("가나다 라마바 사아자차카타파하", 7);
    expect(lines.join("").replace(/\s/g, "")).toBe("가나다라마바사아자차카타파하");
    expect(lines.every((l) => textEm(l) <= 7)).toBe(true);
    expect(textEm(ellipsize("가나다라마바사", 4))).toBeLessThanOrEqual(4);
    expect(ellipsize("가나", 4)).toBe("가나");
  });

  it("시트 이름은 엑셀 규칙을 지키고 겹치지 않는다", () => {
    const long = "가".repeat(40);
    const names = sheetNames(["생산/실적:[1]*?\\", "보고서", "'따옴표'", "", long, long, "ABC", "abc", "History", `${"나".repeat(30)}😀`], ["보고서"]);
    expect(names[0]).toBe("생산 실적 1");
    expect(names[1]).toBe("보고서 (2)");
    expect(names[2]).toBe("따옴표");
    expect(names[3]).toBe("자료");
    expect(names[8]).toBe("History (2)");
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(names.length);
    for (const n of names) {
      expect(n.length).toBeLessThanOrEqual(31);
      expect(n).not.toMatch(/[[\]:*?/\\]|^'|'$|[\ud800-\udbff]$/);
    }
  });

  it("파일 이름에서 못 쓰는 글자를 뺀다", () => {
    expect(reportFileName("생산/불량: <12월>", "2026-12-23 21:03", "xlsx")).toBe("생산불량 12월_2026-12-23 2103.xlsx");
    expect(reportFileName("..", "", "pptx")).toBe("보고서.pptx");
  });
});

describe("값", () => {
  it("수로 읽을 수 있는 것만 수로 본다", () => {
    expect([toNumber("1,234.5"), toNumber(" -3 "), toNumber("1e3"), toNumber(0)]).toEqual([1234.5, -3, 1000, 0]);
    for (const v of ["", "=1+1", "12개", "1,23", "12345678901234567", null, true, NaN, Infinity]) expect(toNumber(v)).toBeNull();
  });

  it("서식대로 적는다", () => {
    expect(formatValue("1234567", "int")).toBe("1,234,567");
    expect(formatValue(19.84, "pct")).toBe("19.8%");
    expect(formatValue(-0.2, "int")).toBe("0");
    expect(formatValue(2, "dec2")).toBe("2.00");
    expect(formatValue("2026-12-23T00:00:00.000Z", "date")).toBe("2026-12-23");
    expect(formatValue("정상", "int")).toBe("정상");
    expect([formatValue(null, "int"), formatValue(true, "text")]).toEqual(["", "예"]);
  });
});

const typesOf = (blocks: ReportBlock[]) => resolveDoc(docOf(blocks)).pages[0].blocks.map((b) => (b.type === "empty" ? b.message : b.type === "chart" ? b.chart.kind : b.type));

describe("resolveDoc", () => {
  it("모르는 자료·열은 빼고 남는 것이 없으면 안내 글로 바꾼다", () => {
    expect(typesOf([
      { type: "chart", chart: "bar", title: "가", dataset: "x", x: "K", series: ["A"] },
      { type: "chart", chart: "bar", title: "나", dataset: "few", x: "K", series: ["없음"] },
      { type: "chart", chart: "bar", title: "다", dataset: "few", x: "없음", series: ["A"] },
      { type: "chart", chart: "bar", title: "라", dataset: "none", x: "K", series: ["A"] },
      { type: "table", title: "마", dataset: "few", columns: ["없음"] },
      { type: "table", title: "바", dataset: "none", columns: ["K"] },
      { type: "chart", chart: "bar", title: "사", dataset: "few", x: "K", series: ["A", "없음"] },
      { type: "text", items: [] },
      { type: "무엇" } as unknown as ReportBlock,
    ])).toEqual(["자료 없음", "자료 없음", "자료 없음", "자료가 없습니다", "자료 없음", "자료가 없습니다", "bar"]);
  });

  it("비율이 틀리게 되는 원은 막대로 바꾼다", () => {
    const pie = (dataset: string, series: string, maxRows?: number): ReportBlock => ({ type: "chart", chart: "pie", title: "원", dataset, x: "K", series: [series], maxRows });
    expect(typesOf([pie("few", "A"), pie("few", "A", 3), pie("many", "A")])).toEqual(["pie", "hbar", "hbar"]);
  });

  it("필드가 빠진 문서도 오류를 내지 않는다", () => {
    const empty = resolveDoc({} as ReportDoc);
    expect(empty).toMatchObject({ title: "보고서", datasets: [], pages: [], notes: [] });
    expect(layoutReport(empty)).toHaveLength(1);
    expect(() => resolveDoc({ pages: [{ blocks: [{ type: "kpi" }, { type: "table" }] }] } as unknown as ReportDoc)).not.toThrow();
  });
});

const chartOf = (block: Partial<Extract<ReportBlock, { type: "chart" }>>): ChartData => {
  const found = resolveDoc(docOf([{ type: "chart", chart: "bar", title: "차트", dataset: "few", x: "K", series: ["A"], ...block }])).pages[0].blocks[0];
  if (found.type !== "chart") throw new Error("차트가 아니다");
  return found.chart;
};

describe("차트 규칙", () => {
  it("이름이 길면 막대를 눕히고, 날짜 차례는 눕히지 않는다", () => {
    const long = chartOf({ dataset: "many" });
    expect(planChart(long, 500, 240, 12).horizontal).toBe(true);
    expect(planChart({ ...long, labels: long.labels.map((_, i) => `2026-${i + 10}`) }, 500, 240, 12)).toMatchObject({ horizontal: false });
    expect(planChart(chartOf({}), 500, 240, 12)).toMatchObject({ horizontal: false, labels: true, valueAxis: false });
  });

  it("말하려는 막대 하나만 진하게 칠한다 — 정렬한 자료는 첫째, 아니면 가장 큰 값", () => {
    const of = (values: number[], over: Partial<ChartData> = {}) => {
      const chart = chartOf({});
      return planChart({ ...chart, labels: values.map((_, i) => `항목${i}`), series: [{ ...chart.series[0], values }], ...over }, 500, 240, 12).focus;
    };
    expect([of([9, 5, 1]), of([17.9, 24.7, 32.4]), of([9, 6372, 1572]), of([5, 5, 5]), of([5, 1, 5]), of([-1, 3])]).toEqual([0, 0, 1, null, null, null]);
    expect(of([1, 2, 3], { labels: ["2026-01", "2026-02", "2026-03"] })).toBeNull();
    expect(planChart(chartOf({ series: ["A", "B"] }), 500, 240, 12).focus).toBeNull();
  });

  it("값 축은 자료를 다 담고 0을 포함한다", () => {
    const chart = chartOf({ series: ["A", "B"] });
    const minus = { ...chart, series: [{ ...chart.series[0], values: [-7, 12, null, 0, 3] }] };
    const scale = valueScale(minus, true);
    expect(scale.min).toBeLessThanOrEqual(-7);
    expect(scale.max).toBeGreaterThanOrEqual(12);
    expect(scale.ticks).toContain(0);
    const zero = valueScale({ ...minus, series: [{ ...chart.series[0], values: [0, 0] }] }, true);
    expect(zero.max).toBeGreaterThan(zero.min);
    const stacked = valueScale({ ...chart, kind: "stacked" }, false);
    expect(stacked.max).toBe(5028);
  });
});

/* ───────── 슬라이드 배치 ───────── */

const T = (n: number, long = 1): ReportBlock => ({ type: "text", items: Array.from({ length: n }, (_, i) => `${i + 1}번째 문장은 생산량이 늘었다는 내용입니다. `.repeat(long)) });
const K = (n: number, text = "1,234"): ReportBlock => ({ type: "kpi", items: Array.from({ length: n }, (_, i) => ({ label: `지표 ${i}`, text, unit: "톤", note: i % 2 ? "전월보다 3.1% 늘었고 계획보다 적습니다" : undefined })) });
const C = (chart: "bar" | "hbar" | "stacked" | "line" | "pie" | "doughnut", dataset = "few", series = ["A", "B"], maxRows?: number): ReportBlock => ({ type: "chart", chart, title: `${chart} 차트`, dataset, x: "K", series, maxRows });
const G = (dataset = "few", maxRows?: number): ReportBlock => ({ type: "table", title: "표", dataset, columns: dataset === "wide" ? Array.from({ length: 24 }, (_, i) => `C${i}`) : ["K", "A", "B", "P"], maxRows });

const KINDS: Record<string, ReportBlock> = {
  문장: T(3), 긴문장: T(9, 6), 지표: K(4), 지표여섯: K(6, "98,765,432,100"), 막대: C("bar"), 가로막대: C("hbar", "many", ["A", "B", "P"], 30),
  쌓은막대: C("stacked", "many"), 선: C("line", "many", ["A"], 60), 원: C("pie", "few", ["A"]), 표: G(), 긴표: G("many", 60), 넓은표: G("wide"), 빈표: G("none"),
};
const names = Object.keys(KINDS);
const combos: string[][] = [[], ...names.map((n) => [n])];
for (const a of names) for (const b of names) combos.push([a, b]);
// 셋·넷은 모든 순서 대신 간격을 두고 고른다.
for (let i = 0; i < names.length ** 2; i += 1) {
  const pick = (k: number) => names[(i * k + Math.floor(i / names.length) + k) % names.length];
  combos.push([pick(1), pick(3), pick(5)], [pick(1), pick(2), pick(4), pick(7)]);
}

const overlaps = (a: Box, b: Box) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.005 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.005;

function problems(blocks: ReportBlock[], notes?: string[]): string[] {
  const found: string[] = [];
  layoutReport(resolveDoc(docOf(blocks, { notes }))).forEach((slide, s) => {
    const boxes: { name: string; box: Box }[] = [{ name: "title", box: slide.titleBox }, ...(slide.kickerBox ? [{ name: "kicker", box: slide.kickerBox }] : []), ...(slide.leadBox ? [{ name: "lead", box: slide.leadBox }] : []), ...slide.items.map((i: SlideItem) => ({ name: i.type, box: i.box }))];
    boxes.forEach(({ name, box }, i) => {
      if (box.x < MARGIN - 0.005 || box.x + box.w > SLIDE_W - MARGIN + 0.005 || box.y < 0 || box.y + box.h > BODY_BOTTOM + 0.005 || box.w <= 0 || box.h <= 0) found.push(`${s}:${name} 밖`);
      for (const other of boxes.slice(i + 1)) if (overlaps(box, other.box)) found.push(`${s}:${name}/${other.name} 겹침`);
    });
    // 흰 카드끼리 겹치지 않고, 지표를 뺀 내용은 카드 하나 안에 들어간다.
    slide.panels.forEach((panel, i) => {
      if (panel.y + panel.h > BODY_BOTTOM + 0.005 || panel.x + panel.w > SLIDE_W - MARGIN + 0.005) found.push(`${s}:카드 밖`);
      if (slide.panels.slice(i + 1).some((other) => overlaps(panel, other))) found.push(`${s}:카드 겹침`);
    });
    for (const { type, box } of slide.items) {
      const inside = slide.panels.some((p) => box.x >= p.x && box.y >= p.y && box.x + box.w <= p.x + p.w + 0.005 && box.y + box.h <= p.y + p.h + 0.005);
      if (type !== "card" && !inside) found.push(`${s}:${type} 카드 밖`);
    }
    for (const item of slide.items) {
      if (item.type === "table") {
        const { table, box } = item;
        if (table.rows.length === 0) found.push(`${s}:표에 행이 없음`);
        if (Math.abs(table.headH + table.rowH * table.rows.length - box.h) > 0.01) found.push(`${s}:표 높이`);
        if (Math.abs(table.widths.reduce((a, b) => a + b, 0) - box.w) > 0.01) found.push(`${s}:표 폭`);
        table.right.forEach((right, c) => {
          if (right && table.rows.some((r) => r[c].includes("…"))) found.push(`${s}:수가 잘림`);
        });
      }
      if (item.type === "chart" && item.box.h < 1) found.push(`${s}:차트가 낮음`);
      if (item.type === "text") {
        const lines = item.text.paragraphs.reduce((n, p) => n + wrapText(p, ((item.box.w - 0.27) * 72) / item.text.size).length, 0);
        if ((lines * item.text.line + item.text.paragraphs.length * item.text.after) / 72 > item.box.h + 0.05) found.push(`${s}:글이 넘침`);
      }
    }
  });
  return found;
}

describe("슬라이드 배치", () => {
  // 한 번에 돌리면 다른 시험과 겹칠 때 제한 시간(5초)을 넘으므로 나눠 돌린다.
  const PARTS = 6;
  it.each(Array.from({ length: PARTS }, (_, i) => i + 1))(`블록 조합 ${combos.length}가지에서 겹치거나 넘치지 않는다 (%i/${PARTS})`, (part) => {
    const mine = combos.filter((_, i) => i % PARTS === part - 1);
    expect(mine.length).toBeGreaterThan(0);
    const bad = mine.flatMap((c) => problems(c.map((n) => KINDS[n])).map((p) => `${c.join("+")} ${p}`));
    expect(bad).toEqual([]);
  }, 20_000);

  it("참고 글이 길어도 넘치지 않는다", () => {
    expect(problems([G("many", 60), T(3)], Array.from({ length: 30 }, () => "참고 사항입니다. ".repeat(12)))).toEqual([]);
    expect(problems([T(2)], ["짧은 참고"])).toEqual([]);
  });

  it("다 못 담은 블록은 「(계속)」 장으로 넘기고, 넘친 행 수를 적는다", () => {
    const slides = layoutReport(resolveDoc(docOf([T(9, 6), G("many", 60), C("bar")])));
    expect(slides.length).toBeGreaterThan(1);
    expect(slides[1].title).toBe("첫 쪽 (계속)");
    const captions = slides.flatMap((s) => s.items).flatMap((i) => (i.type === "caption" ? [i.text] : []));
    expect(captions.some((t) => /^외 \d+행은 엑셀 자료를 참고하세요 · 앞의 60행만 조회한 자료입니다$/.test(t))).toBe(true);
  });

  it("결론의 첫 문장이 제목이 되고 쪽 이름은 분류 이름이 된다. 결론이 없으면 쪽 이름이 제목이다", () => {
    const page = (title: string, lead?: string) => layoutReport(resolveDoc({ ...docOf([]), pages: [{ title, lead, blocks: [T(1)] }] }))[0];
    expect(page("1. 요약", "진행률은 19.8%입니다. 용어 대기가 가장 많습니다.")).toMatchObject({ kicker: "요약", title: "진행률은 19.8%입니다", lead: ["용어 대기가 가장 많습니다."] });
    expect(page("요약")).toMatchObject({ kicker: "", kickerBox: null, title: "요약", lead: [] });
  });

  it("첫 쪽의 첫 지표만 강조하고, 전체 가운데 얼마인지를 뜻하는 비율에만 막대를 붙인다", () => {
    const cards = (blocks: ReportBlock[]) => layoutReport(resolveDoc({ ...docOf([]), pages: [{ title: "가", blocks }, { title: "나", blocks }] })).map((slide) => slide.items.flatMap((i) => (i.type === "card" ? [{ hero: i.hero, progress: i.progress }] : [])));
    const kpi: ReportBlock = { type: "kpi", items: [{ label: "진행률", text: "19.8%" }, { label: "전월 대비 증가율", text: "12.0%" }, { label: "건수", text: "7,954" }] };
    expect(cards([kpi])).toEqual([
      [{ hero: true, progress: 0.198 }, { hero: false, progress: null }, { hero: false, progress: null }],
      [{ hero: false, progress: 0.198 }, { hero: false, progress: null }, { hero: false, progress: null }],
    ]);
  });

  it("할 일은 번호와 글로 나눠 놓는다", () => {
    const steps: ReportBlock = { type: "text", items: ["1순위: 용어를 등록합니다.", "우선순위 2: 보류를 정합니다.", "3. 다시 대조합니다."] };
    const texts = (blocks: ReportBlock[]) => layoutReport(resolveDoc(docOf(blocks)))[0].items.flatMap((i) => (i.type === "badge" ? [i.text] : i.type === "text" ? i.text.paragraphs : []));
    expect(texts([steps])).toEqual(["1", "용어를 등록합니다.", "2", "보류를 정합니다.", "3", "다시 대조합니다."]);
    expect(texts([C("bar"), steps])).toContain("용어를 등록합니다.");
    expect(texts([{ type: "text", items: ["근거: 보류가 9건입니다.", "2순위: 사유를 확인합니다."] }])).toEqual(["근거: 보류가 9건입니다.", "2", "사유를 확인합니다."]);
    expect(texts([{ type: "text", items: ["1.5배로 늘었습니다.", "19.8%입니다."] }])).toEqual(["1.5배로 늘었습니다.", "19.8%입니다."]);
  });

  it("같은 문서는 같은 배치가 된다", () => {
    const doc = docOf([K(4), C("bar"), G(), T(3)]);
    expect(layoutReport(resolveDoc(doc))).toEqual(layoutReport(resolveDoc(doc)));
  });
});
