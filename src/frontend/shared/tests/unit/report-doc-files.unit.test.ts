// 보고서 문서(shared report-doc) — 만든 xlsx·pptx 를 다시 열어 안의 XML 을 확인한다.
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { buildReportPptx, buildReportXlsx, type ReportDoc } from "../../src/components/report-doc";

const EVIL = `=HYPERLINK("http://x","y")&<b>'"]]>${String.fromCharCode(0)}${String.fromCharCode(8)}\ud800끝`;
const EVIL_XML = "=HYPERLINK(&quot;http://x&quot;,&quot;y&quot;)&amp;&lt;b&gt;&apos;&quot;]]&gt;끝";

const DOC: ReportDoc = {
  title: `제목 ${EVIL}`,
  subtitle: "부제",
  asOf: "2026-12-23 21:03",
  author: "+작성자",
  datasets: [
    {
      id: "a", title: "보고서", truncated: true,
      columns: [{ key: "K.1", label: "이름 & 값", fmt: "text" }, { key: "N", label: "건수", fmt: "int" }, { key: "R", label: "비율", fmt: "pct" }],
      rows: [
        { "K.1": EVIL, N: "1,234", R: 12.34 }, { "K.1": "-1+2", N: 5, R: "7.5" }, { "K.1": "@SUM(A1)", N: null, R: null },
        { "K.1": "_x0041_", N: "확인 중", R: 1 }, { "K.1": "00123", N: "12345678901234567890", R: 0 },
      ],
    },
    { id: "b", title: "it's/빈 자료", columns: [{ key: "K", label: "이름", fmt: "text" }], rows: [] },
  ],
  pages: [
    {
      title: "첫 쪽", lead: "=1+1",
      blocks: [
        { type: "kpi", items: [{ label: "건수", text: "1,239", unit: "건", note: "참고" }, { label: "비율", text: "19.8%" }] },
        { type: "text", items: ["=문장", "둘째\n줄"] },
        { type: "chart", chart: "bar", title: `막대 ${EVIL}`, dataset: "a", x: "K.1", series: ["N"] },
        { type: "chart", chart: "line", title: "선", dataset: "a", x: "K.1", series: ["N", "R"] },
        { type: "table", title: `표 ${EVIL}`, dataset: "a", columns: ["K.1", "N", "R"], maxRows: 3 },
      ],
    },
    { title: "둘째 쪽", blocks: [{ type: "table", title: "빈 표", dataset: "b", columns: ["K"] }, { type: "chart", chart: "pie", title: "없음", dataset: "z", x: "K", series: ["N"] }] },
  ],
  notes: ["참고 글"],
};
const EMPTY: ReportDoc = { title: "", asOf: "", datasets: [], pages: [] };

const open = async (blob: Blob) => JSZip.loadAsync(await blob.arrayBuffer());
const text = async (zip: JSZip, path: string) => {
  const file = zip.file(path);
  if (!file) throw new Error(`${path} 없음`);
  return file.async("string");
};
const paths = (zip: JSZip, re: RegExp) => Object.keys(zip.files).filter((p) => re.test(p)).sort();
const cellOf = (xml: string, ref: string) => new RegExp(`<c r="${ref}"[^>]*?(?:/>|>.*?</c>)`).exec(xml)?.[0] ?? "";
// eslint-disable-next-line no-control-regex
const BROKEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]|NaN|undefined|\[object/;

/** 관계 파일이 가리키는 부품이 모두 들어 있는지 본다. 빠지면 엑셀·파워포인트가 복구 창을 띄운다. */
async function missingTargets(zip: JSZip): Promise<string[]> {
  const missing: string[] = [];
  for (const rels of paths(zip, /\.rels$/)) {
    const base = rels.replace(/_rels\/[^/]+$/, "");
    for (const [tag, target] of (await text(zip, rels)).matchAll(/<Relationship\b[^>]*?\bTarget="([^"]+)"[^>]*>/g)) {
      if (tag.includes('TargetMode="External"')) continue;
      const full = target.startsWith("/") ? target.slice(1) : new URL(target, `http://p/${base}`).pathname.slice(1);
      if (!zip.file(decodeURIComponent(full))) missing.push(`${rels} → ${target}`);
    }
  }
  return missing;
}

describe("buildReportXlsx", () => {
  it("보고서 시트와 자료마다 한 시트를 만들고 이름이 겹치지 않는다", async () => {
    const zip = await open(await buildReportXlsx(DOC));
    const names = [...(await text(zip, "xl/workbook.xml")).matchAll(/<sheet [^>]*?name="([^"]*)"/g)].map((m) => m[1]);
    expect(names).toEqual(["보고서", "보고서 (2)", "it&apos;s 빈 자료"]);
    expect(await missingTargets(zip)).toEqual([]);
    for (const p of paths(zip, /\.xml$/)) expect(await text(zip, p), p).not.toMatch(BROKEN);
  });

  it("수는 수로, 글은 수식이 되지 않는 글로 넣는다", async () => {
    const zip = await open(await buildReportXlsx(DOC));
    const xml = await text(zip, "xl/worksheets/sheet2.xml");
    expect(cellOf(xml, "A4")).toContain('t="inlineStr"');
    expect(cellOf(xml, "A4")).toContain(EVIL_XML);
    expect(cellOf(xml, "B4")).toContain("<v>1234</v>");
    expect(cellOf(xml, "C5")).toContain("<v>7.5</v>");
    expect(cellOf(xml, "B6")).not.toContain("<v>");
    expect(cellOf(xml, "B7")).toContain("확인 중");
    expect(cellOf(xml, "A7")).toContain("_x005F_x0041_"); // 엑셀이 「A」 로 풀지 않게 한다
    expect(cellOf(xml, "A8")).toContain("00123");
    expect(cellOf(xml, "B8")).toContain("12345678901234567890"); // 15자리를 넘으면 글로 둔다
    expect(xml).toContain('<autoFilter ref="A3:C8"/>');
    expect(xml).toMatch(/<pane [^>]*state="frozen"/);
    for (const p of paths(zip, /worksheets\/sheet\d+\.xml$/)) expect(await text(zip, p)).not.toMatch(/<f[ >]/);
  });

  it("차트가 자료 시트를 가리킨다", async () => {
    const zip = await open(await buildReportXlsx(DOC));
    const charts = paths(zip, /charts\/chart\d+\.xml$/);
    expect(charts).toHaveLength(2);
    const xml = await text(zip, charts[0]);
    expect(xml).toContain("<c:f>&apos;보고서 (2)&apos;!$B$4:$B$8</c:f>");
    expect(xml).toMatch(/<c:barDir val="(bar|col)"\/>/);
    expect(await text(zip, charts[1])).toContain("<c:lineChart>");
  });

  it("글이 아주 길어도 엑셀 한도(행 높이·칸 병합·바닥글)를 지킨다", async () => {
    const long = "아주 긴 문장입니다 & 확인. ".repeat(250);
    const zip = await open(await buildReportXlsx({
      ...DOC, title: long, subtitle: long, author: long, notes: [long],
      pages: [{ title: long, lead: long, blocks: [{ type: "text", items: [long] }, { type: "kpi", items: Array.from({ length: 13 }, () => ({ label: long, text: "123,456,789,012", unit: "킬로그램", note: long })) }, { type: "table", title: long, dataset: "a", columns: ["K.1", "N", "R"] }] }],
    }));
    const xml = await text(zip, "xl/worksheets/sheet1.xml");
    for (const [, ht] of xml.matchAll(/<row [^>]*ht="([\d.]+)"/g)) expect(Number(ht)).toBeLessThanOrEqual(409.5);
    const footer = /<oddFooter>(.*?)<\/oddFooter>/s.exec(xml)?.[1].replace(/&amp;/g, "&") ?? "";
    expect(footer.length).toBeLessThanOrEqual(255);
    const used = new Set<string>();
    for (const [, a, r1, b, r2] of xml.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/g)) {
      const no = (c: string) => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
      expect(a !== b || r1 !== r2).toBe(true);
      for (let c = no(a); c <= no(b); c += 1) for (let r = Number(r1); r <= Number(r2); r += 1) {
        expect(used.has(`${c}:${r}`)).toBe(false);
        used.add(`${c}:${r}`);
      }
    }
  });

  it("쪽도 자료도 없으면 안내 글이 있는 파일을 만든다", async () => {
    const zip = await open(await buildReportXlsx(EMPTY));
    expect(await text(zip, "xl/worksheets/sheet1.xml")).toContain("자료가 없습니다");
    expect(await missingTargets(zip)).toEqual([]);
  });
});

describe("buildReportPptx", () => {
  it("표지 뒤에 쪽마다 장을 만들고 글을 이스케이프한다", async () => {
    const zip = await open(await buildReportPptx(DOC));
    const slides = paths(zip, /slides\/slide\d+\.xml$/);
    expect(slides.length).toBeGreaterThanOrEqual(3);
    const all = (await Promise.all(slides.map((p) => text(zip, p)))).join("");
    expect(all).toContain("맑은 고딕");
    expect(all).toContain("자료가 없습니다");
    expect(all).toContain("자료 없음");
    expect(all).toContain("참고 글");
    expect(all).toContain("<a:tbl>");
    expect(all).toContain('type="title"');
    expect(await missingTargets(zip)).toEqual([]);
    for (const p of paths(zip, /\.xml$/)) expect(await text(zip, p), p).not.toMatch(BROKEN);
  });

  it("노트 마스터 목록을 슬라이드 목록 바로 뒤에 둔다", async () => {
    // 앞으로 옮기면 파워포인트가 복구 창을 띄운다.
    expect(await text(await open(await buildReportPptx(DOC)), "ppt/presentation.xml")).toMatch(/<\/p:sldIdLst><p:notesMasterIdLst>/);
  });

  it("차트마다 편집할 수 있는 자료 통합 문서를 넣는다", async () => {
    const zip = await open(await buildReportPptx(DOC));
    const charts = paths(zip, /charts\/chart\d+\.xml$/);
    const books = paths(zip, /embeddings\/.+\.xlsx$/);
    expect(charts).toHaveLength(2);
    expect(books).toHaveLength(2);
    expect(await text(zip, charts[0])).toContain("<c:externalData");
    const book = await JSZip.loadAsync(await zip.file(books[0])!.async("arraybuffer"));
    expect(await text(book, "xl/worksheets/sheet1.xml")).toContain("<v>1234</v>");
  });

  it("쪽도 자료도 없으면 안내 글이 있는 파일을 만든다", async () => {
    const zip = await open(await buildReportPptx(EMPTY));
    expect(paths(zip, /slides\/slide\d+\.xml$/)).toHaveLength(2);
    expect(await text(zip, "ppt/slides/slide2.xml")).toContain("자료가 없습니다");
  });
});
