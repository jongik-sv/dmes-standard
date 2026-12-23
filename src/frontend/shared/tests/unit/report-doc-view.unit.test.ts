/** @vitest-environment happy-dom */

// 보고서 문서(shared report-doc) — 화면 보기와 파일 내려받기.
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReportDocView, type ReportBlock, type ReportDoc, saveReportFile } from "../../src/components/report-doc";
import { REPORT_DOC_CSS } from "../../src/components/report-doc/ReportDocView";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const docOf = (blocks: ReportBlock[]): ReportDoc => ({
  title: "생산 <보고>", asOf: "2026-12-23 21:03", author: "홍길동", notes: ["참고 글"],
  datasets: [{
    id: "a", title: "자료",
    columns: [{ key: "K.1", label: "항목", fmt: "text" }, { key: "N", label: "건수", fmt: "int" }, { key: "M", label: "증감", fmt: "dec1" }],
    rows: [{ "K.1": "가", N: "1,200", M: -3 }, { "K.1": "나", N: 300, M: null }, { "K.1": "다", N: 0, M: 4.25 }],
  }, { id: "zero", title: "0만 있는 자료", columns: [{ key: "K", label: "항목", fmt: "text" }, { key: "N", label: "건수", fmt: "int" }], rows: [{ K: "가", N: 0 }] }],
  pages: [{ title: "첫 쪽", lead: "요점", blocks }],
});
const chart = (kind: "bar" | "hbar" | "stacked" | "line" | "pie" | "doughnut", series = ["N"], dataset = "a", x = "K.1"): ReportBlock => ({ type: "chart", chart: kind, title: `${kind} 차트`, dataset, x, series });

describe("ReportDocView", () => {
  let box: HTMLDivElement;
  let root: Root;
  const render = (doc: ReportDoc) => act(async () => root.render(h(MantineProvider, null, h(ReportDocView, { doc }))));

  beforeEach(() => {
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    box.remove();
  });

  it("제목·기준 시각·지표·문장·표·참고를 그린다", async () => {
    await render(docOf([
      { type: "kpi", items: [{ label: "총 건수", text: "1,500", unit: "건", note: "전월과 같음" }] },
      { type: "text", items: ["첫 문장"] },
      { type: "table", title: "건수 표", dataset: "a", columns: ["K.1", "N"], maxRows: 2 },
    ]));
    const text = box.textContent ?? "";
    for (const part of ["생산 <보고>", "기준 시각 2026-12-23 21:03", "작성자 홍길동", "총 건수", "1,500건", "첫 문장", "건수 표", "외 1행은 엑셀 자료를 참고하세요", "참고 글"]) expect(text).toContain(part);
    expect([...box.querySelectorAll("h2, h3, h4")].map((e) => e.tagName)).toEqual(["H2", "H3", "H4", "H3"]);
  });

  it("차트마다 이름이 있는 svg 를 그리고 좌표에 NaN 이 없다", async () => {
    const kinds = ["bar", "hbar", "stacked", "line", "pie", "doughnut"] as const;
    await render(docOf([...kinds.map((k) => chart(k)), chart("bar", ["M"]), chart("line", ["N", "M"]), chart("stacked", ["N", "M"]), chart("bar", ["N"], "zero", "K"), chart("line", ["N"], "zero", "K")]));
    const svgs = [...box.querySelectorAll("svg[role=img]")];
    expect(svgs).toHaveLength(11);
    kinds.forEach((k, i) => expect(svgs[i].getAttribute("aria-label")).toContain(`${k} 차트`));
    for (const svg of svgs) expect(svg.outerHTML).not.toMatch(/NaN|Infinity|undefined|(width|height)="-/);
    expect(svgs[0].textContent).toContain("1,200");
    expect(svgs[0].querySelectorAll("rect")).toHaveLength(3);
    // 계열이 둘 이상일 때만 범례를 둔다(원은 항목이 범례다).
    expect(svgs[0].parentElement?.querySelector(".rd-legend")).toBeNull();
    expect(svgs[7].parentElement?.querySelectorAll(".rd-legend li")).toHaveLength(2);
  });

  it("그릴 것이 없으면 안내 글을 보인다", async () => {
    await render(docOf([chart("bar", ["없음"]), { type: "table", title: "없음", dataset: "없음", columns: ["K"] }]));
    expect([...box.querySelectorAll(".rd-empty")].map((e) => e.textContent)).toEqual(["자료 없음", "자료 없음"]);
    await render({ title: "", asOf: "", datasets: [], pages: [] });
    expect(box.textContent).toContain("자료가 없습니다");
  });

  it("화면 색은 토큰을 쓴다(여섯째 계열색만 직접 정한다)", () => {
    expect(REPORT_DOC_CSS.match(/#[0-9a-f]{3,8}\b/gi)).toEqual(["#6b4fa0"]);
    expect(REPORT_DOC_CSS).not.toMatch(/gradient|box-shadow|rgba?\(/);
  });
});

describe("saveReportFile", () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(["xlsx", "pptx"] as const)("%s 파일을 제목과 기준 시각으로 이름 지어 내려받는다", async (kind) => {
    const saved: { name: string; blob: Blob }[] = [];
    let blob: Blob | null = null;
    vi.spyOn(URL, "createObjectURL").mockImplementation((b) => {
      blob = b as Blob;
      return "blob:1";
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      saved.push({ name: this.download, blob: blob! });
    });
    await saveReportFile(docOf([chart("bar")]), kind);
    expect(saved).toHaveLength(1);
    expect(saved[0].name).toBe(`생산 보고_2026-12-23 2103.${kind}`);
    expect(saved[0].blob.size).toBeGreaterThan(2000);
    expect(saved[0].blob.type).toContain(kind === "xlsx" ? "spreadsheetml.sheet" : "presentationml.presentation");
    expect(document.querySelector("a[download]")).toBeNull();
  });
});
