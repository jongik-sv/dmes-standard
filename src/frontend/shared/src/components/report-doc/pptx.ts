/**
 * 보고서 → 파워포인트. 자리는 layout.ts 가 정하고, 여기서는 상자마다 네이티브 도형·표·차트를 놓는다.
 *
 * 차트는 pptxgenjs 로 자리를 잡은 뒤 차트 XML 과 편집용 통합 문서를 우리 것으로 바꿔 넣는다. 엑셀 보고서와 같은 모습이 되고,
 * pptxgenjs 가 쓰는 차트 글꼴(한글 글꼴 미지정)·막대 이름표 위치 문제를 피한다.
 */
import type PptxGenJS from "pptxgenjs";

import { chartXml } from "./chart-xml";
import { planChart } from "./chart-plan";
import { type ChartData, type KpiItem, type ResolvedDoc, chartSummary, resolveDoc } from "./data";
import { type Box, MARGIN, SLIDE_H, SLIDE_W, type SlideItem, layoutReport, progressOf } from "./layout";
import { PALETTE, REPORT_FONT } from "./palette";
import { ellipsize, textEm, wrapText } from "./text";
import type { ReportDoc } from "./types";
import { SheetBuilder, StyleBook, colName, packWorkbook } from "./xlsx-parts";

export const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

type Slide = PptxGenJS.Slide;
type TextOptions = PptxGenJS.TextPropsOptions;

/** 제목 글상자 이름. `finish` 가 이 이름을 보고 제목 자리(개요 보기·화면 낭독기가 읽는 이름)로 바꾼다. */
const TITLE_NAME = "제목";
const EDGE_NONE = { type: "none" as const };
const base: TextOptions = { fontFace: REPORT_FONT, lang: "ko-KR", margin: 0, color: PALETTE.ink, valign: "top", align: "left", wrap: true };

const text = (slide: Slide, value: string, box: Box, options: TextOptions) => slide.addText(value, { ...base, ...box, ...options });
const rule = (slide: Slide, x: number, y: number, w: number, color: string) => slide.addShape("line", { x, y, w, h: 0, line: { color, width: 0.75 } });
const RADIUS = 0.07;
const panel = (slide: Slide, box: Box, color: string, edge?: string) =>
  slide.addShape("roundRect", { ...box, rectRadius: RADIUS, fill: { color }, line: edge ? { color: edge, width: 0.75 } : { type: "none" } });
/** 전체 가운데 얼마인지를 보이는 가로 막대. */
function progressBar(slide: Slide, box: Box, share: number, track: string, color: string): void {
  slide.addShape("rect", { ...box, fill: { color: track }, line: { type: "none" } });
  if (share > 0) slide.addShape("rect", { ...box, w: Math.max(0.02, box.w * share), fill: { color }, line: { type: "none" } });
}

function drawItem(slide: Slide, item: SlideItem, charts: { chart: ChartData; box: Box; size: number }[]): void {
  const { box } = item;
  switch (item.type) {
    case "card": {
      const { hero } = item;
      panel(slide, box, hero ? PALETTE.accent : PALETTE.white, hero ? undefined : PALETTE.line);
      const inner = { x: box.x + 0.22, w: box.w - 0.44 };
      const small = hero ? PALETTE.accentPale : PALETTE.muted;
      const ink = hero ? PALETTE.white : PALETTE.ink;
      const noteH = item.keep.note * 0.21;
      const barH = item.keep.progress ? 0.24 : 0;
      const valueTop = box.y + 0.42;
      const valueH = box.h - 0.42 - 0.16 - noteH - barH;
      text(slide, item.label, { ...inner, y: box.y + 0.16, h: 0.26 }, { fontSize: item.labelSize, bold: hero, color: hero ? PALETTE.white : PALETTE.sub, valign: "middle" });
      slide.addText(
        [
          { text: item.value, options: { fontSize: item.valueSize, bold: true, color: ink } },
          ...(item.unit ? [{ text: ` ${item.unit}`, options: { fontSize: 13, color: small } }] : []),
        ],
        { ...base, ...inner, y: valueTop, h: valueH, valign: "middle" },
      );
      if (item.progress !== null) progressBar(slide, { ...inner, y: valueTop + valueH + 0.05, h: 0.09 }, item.progress, hero ? PALETTE.accentDeep : PALETTE.line, hero ? PALETTE.white : PALETTE.accent);
      if (item.note.length) text(slide, item.note.join("\n"), { ...inner, y: box.y + box.h - 0.15 - noteH, h: noteH }, { fontSize: 11, lineSpacing: 15, color: small });
      return;
    }
    case "badge":
      slide.addText(item.text, { ...base, ...box, shape: "ellipse", fill: { color: item.strong ? PALETTE.accent : PALETTE.sub }, fontSize: 14, bold: true, color: PALETTE.white, align: "center", valign: "middle" });
      return;
    case "heading":
      text(slide, item.text, { ...box, h: box.h - 0.12 }, { fontSize: 14, bold: true, color: PALETTE.ink, valign: "middle" });
      return;
    case "caption":
      text(slide, item.text, box, { fontSize: 10, color: PALETTE.muted, valign: "middle" });
      return;
    case "message":
      slide.addText(item.text, { ...base, ...box, fontSize: 13, color: PALETTE.muted, align: "center", valign: "middle", fill: { color: PALETTE.card }, line: { color: PALETTE.line, width: 0.75 }, shape: "rect" });
      return;
    case "text": {
      const { paragraphs, size, line, after, bullet } = item.text;
      const color = item.muted ? PALETTE.sub : PALETTE.ink;
      slide.addText(
        paragraphs.map((p, i) => ({
          text: p.replace(/\n+/g, " "),
          options: { ...(bullet ? { bullet: { indent: 14 } } : {}), fontSize: size, color, lineSpacing: line, paraSpaceAfter: after, breakLine: i < paragraphs.length - 1 },
        })),
        { ...base, ...box },
      );
      return;
    }
    case "chart":
      charts.push({ chart: item.chart, box, size: item.size });
      // 값은 아래 replaceCharts 가 우리 차트로 바꾼다. 여기서는 자리와 관계만 만든다.
      slide.addChart("bar", [{ name: "-", labels: ["-"], values: [0] }], { ...box, altText: chartSummary(item.chart) });
      return;
    case "table": {
      const { header, rows, right, widths, headH, rowH, size } = item.table;
      const edge = (color: string) => ({ type: "solid" as const, pt: 0.75, color });
      const cell = (value: string, i: number, head: boolean): PptxGenJS.TableCell => ({
        text: value,
        options: {
          align: right[i] ? "right" : "left",
          bold: head,
          color: head ? PALETTE.muted : PALETTE.ink,
          border: [EDGE_NONE, EDGE_NONE, edge(head ? PALETTE.ink : PALETTE.line), EDGE_NONE],
        },
      });
      slide.addTable([header.map((h, i) => cell(h, i, true)), ...rows.map((r) => r.map((v, i) => cell(v, i, false)))], {
        ...box,
        colW: widths,
        rowH: [headH, ...rows.map(() => rowH)],
        fontFace: REPORT_FONT,
        fontSize: size,
        lang: "ko-KR",
        valign: "middle",
        margin: [0.02, 0.09, 0.02, 0.09],
        objectName: `표: ${ellipsize(item.title, 60)}`,
      } as PptxGenJS.TableProps);
    }
  }
}

const COVER_X = 0.8;
/** 표지 오른쪽 강조색 면의 왼쪽 끝. */
const COVER_SPLIT = 8.75;

/** 표지 — 왼쪽은 제목, 오른쪽은 첫 쪽의 핵심 수치다. 수치가 없으면 제목만 놓는다. */
function drawCover(slide: Slide, doc: ResolvedDoc): void {
  slide.background = { color: PALETTE.cover };
  const kpi = doc.pages.flatMap((p) => p.blocks).find((b) => b.type === "kpi");
  const facts = kpi?.type === "kpi" ? kpi.items.slice(0, 3) : [];
  const width = (facts.length ? COVER_SPLIT - 0.6 : SLIDE_W - 0.8) - COVER_X;
  const size = [44, 40, 36, 32, 28, 24].find((s) => wrapText(doc.title, (width * 72) / (s * 1.06)).length <= 2) ?? 24;
  const em = (width * 72) / (size * 1.06);
  const lines = wrapText(doc.title, em);
  const shown = lines.length <= 3 ? lines : [...lines.slice(0, 2), ellipsize(lines.slice(2).join(" "), em)];
  const h = (shown.length * size * 1.3) / 72;
  const y = 3.2 - h / 2;
  slide.addText(shown.join(" "), { ...base, x: COVER_X, y, w: width, h, objectName: TITLE_NAME, fontSize: size, lineSpacing: size * 1.3, bold: true, color: PALETTE.white });
  if (doc.subtitle) {
    const all = wrapText(doc.subtitle, (width * 72) / 17);
    const sub = all.length <= 2 ? all : [all[0], ellipsize(all.slice(1).join(" "), (width * 72) / 17)];
    text(slide, sub.join(" "), { x: COVER_X, y: y + h + 0.18, w: width, h: sub.length * 0.36 + 0.05 }, { fontSize: 16, lineSpacing: 25, color: PALETTE.coverSub });
  }
  const meta = [doc.asOf ? ["기준 시각", doc.asOf] : null, doc.author ? ["작성자", doc.author] : null].filter((m): m is string[] => m !== null);
  meta.forEach(([label, value], i) => {
    const x = COVER_X + i * 3.4;
    text(slide, label, { x, y: 6.14, w: 3.2, h: 0.24 }, { fontSize: 11, color: PALETTE.coverSub, valign: "middle" });
    text(slide, ellipsize(value, (3.1 * 72) / 15), { x, y: 6.4, w: 3.2, h: 0.32 }, { fontSize: 14, color: PALETTE.white, valign: "middle" });
  });
  if (!facts.length) return;

  slide.addShape("rect", { x: COVER_SPLIT, y: 0, w: SLIDE_W - COVER_SPLIT, h: SLIDE_H, fill: { color: PALETTE.accent }, line: { type: "none" } });
  const x = COVER_SPLIT + 0.55;
  const w = SLIDE_W - x - 0.55;
  const value = (k: KpiItem, at: number, boxH: number, sizes: readonly number[]) => {
    const unit = k.unit ? (textEm(k.unit) + 0.4) * 16 : 0;
    const big = sizes.find((s) => textEm(k.text) * s * 1.06 + unit <= w * 72) ?? sizes[sizes.length - 1];
    slide.addText(
      [
        { text: ellipsize(k.text, (w * 72 - unit) / (big * 1.06)), options: { fontSize: big, bold: true, color: PALETTE.white } },
        ...(k.unit ? [{ text: ` ${k.unit}`, options: { fontSize: 16, color: PALETTE.accentPale } }] : []),
      ],
      { ...base, x, y: at, w, h: boxH, valign: "middle" },
    );
  };
  const [first, ...others] = facts;
  const share = progressOf(first);
  const top = others.length ? 1.15 : 2.35;
  text(slide, ellipsize(first.label, (w * 72) / 17), { x, y: top, w, h: 0.36 }, { fontSize: 16, bold: true, color: PALETTE.white, valign: "middle" });
  value(first, top + 0.42, 1.15, [66, 60, 54, 48, 40, 32, 24, 18]);
  if (share !== null) progressBar(slide, { x, y: top + 1.72, w, h: 0.12 }, share, PALETTE.accentDeep, PALETTE.white);
  others.forEach((k, i) => {
    const at = 4.05 + i * 1.28;
    rule(slide, x, at - 0.16, w, PALETTE.accentLine);
    text(slide, ellipsize(k.label, (w * 72) / 14), { x, y: at, w, h: 0.28 }, { fontSize: 13, color: PALETTE.accentPale, valign: "middle" });
    value(k, at + 0.3, 0.62, [32, 28, 24, 20, 16, 13]);
  });
}

/** 차트 편집 창에 뜰 통합 문서. 첫 열이 항목, 다음 열부터 계열이다. */
async function chartWorkbook(chart: ChartData): Promise<ArrayBuffer> {
  const styles = new StyleBook();
  const sheet = new SheetBuilder("Sheet1", styles);
  sheet.cell(0, 0, chart.x.label);
  chart.series.forEach((s, i) => sheet.cell(i + 1, 0, s.label));
  chart.labels.forEach((label, r) => {
    sheet.cell(0, r + 1, label);
    chart.series.forEach((s, i) => {
      const value = s.values[r];
      if (value !== null) sheet.cell(i + 1, r + 1, value);
    });
  });
  return packWorkbook([sheet], styles);
}

const fileNo = (path: string) => Number(/(\d+)\.\w+$/.exec(path)?.[1] ?? 0);

/** pptxgenjs 결과의 차트를 우리 차트로 바꾸고, 겹치는 도형 번호와 문단 속성 자리를 바로잡는다. */
async function finish(bytes: ArrayBuffer, charts: readonly { chart: ChartData; box: Box; size: number }[], slideCount: number): Promise<ArrayBuffer> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(bytes);
  const listed = (pattern: RegExp) => Object.keys(zip.files).filter((p) => pattern.test(p)).sort((a, b) => fileNo(a) - fileNo(b));
  // 파일 번호는 놓은 차례대로 커지므로 정렬하면 `charts` 와 짝이 맞는다.
  const parts = listed(/^ppt\/charts\/chart\d+\.xml$/);
  const books = listed(/^ppt\/embeddings\/[^/]+\.xlsx$/);
  for (const [i, { chart, box, size }] of charts.entries()) {
    const last = chart.labels.length + 1;
    const range = (col: number) => `Sheet1!$${colName(col)}$2:$${colName(col)}$${last}`;
    const plan = planChart(chart, box.w * 72, box.h * 72, size);
    zip.file(parts[i], chartXml(chart, plan, { category: range(0), name: (s) => `Sheet1!$${colName(s + 1)}$1`, value: (s) => range(s + 1) }, { font: size, externalRel: "rId1" }));
    zip.file(books[i], await chartWorkbook(chart));
  }
  for (const path of listed(/^ppt\/slides\/slide\d+\.xml$/)) {
    let id = 1;
    const xml = (await zip.file(path)!.async("string"))
      .replace(/(<p:cNvPr id=")\d+"/g, (_m, head: string) => `${head}${id++}"`) // 표 번호가 다른 도형과 겹친다
      .replace(new RegExp(`(name="${TITLE_NAME}".*?<p:nvPr>)(</p:nvPr>)`), '$1<p:ph type="title"/>$2') // pptxgenjs 의 자리 표시자는 위치·크기를 바꿀 수 없어 직접 단다
      .replace(/(<\/a:r>)<a:pPr[^>]*(?:\/>|>.*?<\/a:pPr>)/g, "$1"); // 한 문단의 두 번째 글 조각 앞에 문단 속성이 또 붙는다
    zip.file(path, xml);
  }
  // 제목 자리는 번호가 없어야(0) 제목으로 읽힌다. pptxgenjs 는 100번부터 매긴다.
  for (const path of listed(/^ppt\/slideLayouts\/slideLayout\d+\.xml$/)) {
    zip.file(path, (await zip.file(path)!.async("string")).replace(/<p:ph\b[^>]*type="title"[^>]*>/g, (tag) => tag.replace(/ idx="\d+"/, "")));
  }
  // 있지도 않은 슬라이드 마스터를 목록에 적는다(슬라이드 수만큼).
  const types = await zip.file("[Content_Types].xml")!.async("string");
  const extra = Array.from({ length: slideCount }, (_, i) => `/ppt/slideMasters/slideMaster${i + 1}.xml`).filter((p) => !zip.file(p.slice(1)));
  zip.file("[Content_Types].xml", extra.reduce((xml, p) => xml.replace(new RegExp(`<Override PartName="${p}"[^>]*/>`), ""), types));
  // presentation.xml 의 노트 마스터 자리(슬라이드 목록 바로 뒤)는 옮기지 않는다 — 슬라이드 마스터와 테마를 같이 쓰므로 옮기면 파워포인트가 복구를 묻는다.
  for (const path of Object.keys(zip.files)) if (zip.files[path].dir) delete zip.files[path];
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}

export async function buildReportPptx(doc: ReportDoc): Promise<Blob> {
  const report = resolveDoc(doc);
  const { default: PptxGen } = await import("pptxgenjs");
  const pptx = new PptxGen();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = report.title;
  pptx.author = report.author || "DMES";
  pptx.company = "";
  pptx.theme = { headFontFace: REPORT_FONT, bodyFontFace: REPORT_FONT };
  const title = { name: "title", type: "title" as const, x: MARGIN, y: 0.62, w: SLIDE_W - MARGIN * 2, h: 0.5, margin: 0, fontFace: REPORT_FONT, fontSize: 26, bold: true, align: "left" as const, valign: "middle" as const };
  pptx.defineSlideMaster({ title: "표지", background: { color: PALETTE.cover }, objects: [{ placeholder: { options: { ...title, x: 0.9, y: 2.6, w: SLIDE_W - 1.8, h: 1.5, color: PALETTE.white }, text: "" } }] });
  pptx.defineSlideMaster({ title: "본문", background: { color: PALETTE.head }, objects: [{ placeholder: { options: { ...title, color: PALETTE.ink }, text: "" } }] });

  drawCover(pptx.addSlide({ masterName: "표지" }), report);
  const slides = layoutReport(report);
  const charts: { chart: ChartData; box: Box; size: number }[] = [];
  slides.forEach((layout, i) => {
    const slide = pptx.addSlide({ masterName: "본문" });
    if (layout.kickerBox) text(slide, layout.kicker, layout.kickerBox, { fontSize: 13, bold: true, color: PALETTE.accent, valign: "middle" });
    slide.addText(layout.title, { ...base, ...layout.titleBox, objectName: TITLE_NAME, fontSize: layout.titleSize, lineSpacing: layout.titleSize * 1.3, bold: true, color: PALETTE.ink });
    if (layout.leadBox) text(slide, layout.lead.join(" "), layout.leadBox, { fontSize: layout.leadSize, lineSpacing: layout.leadSize * 1.4, color: PALETTE.sub });
    for (const box of layout.panels) panel(slide, box, PALETTE.white, PALETTE.line);
    for (const item of layout.items) drawItem(slide, item, charts);
    const foot = { y: SLIDE_H - 0.44, h: 0.24 };
    const left = [report.title, report.asOf ? `기준 시각 ${report.asOf}` : ""].filter(Boolean).join("   ");
    text(slide, ellipsize(left, (10.5 * 72) / 9), { x: MARGIN, w: 10.6, ...foot }, { fontSize: 9, color: PALETTE.muted, valign: "middle" });
    text(slide, `${i + 1} / ${slides.length}`, { x: SLIDE_W - MARGIN - 1.2, w: 1.2, ...foot }, { fontSize: 9, color: PALETTE.muted, align: "right", valign: "middle" });
  });
  const bytes = (await pptx.write({ outputType: "arraybuffer" })) as ArrayBuffer;
  return new Blob([await finish(bytes, charts, slides.length + 1)], { type: PPTX_MIME });
}

