import { describe, expect, it } from "vitest";

import { resultFileName, resultHtml } from "./result-html";
import type { ResultDetail } from "./types";

const detail = (over: Partial<ResultDetail> = {}): ResultDetail => ({
  runId: "r1", rptId: "dispatchSample", doc: null, title: "배차 <보고서>", jobNm: "배차 a/b", baseDd: "20261222", status: "DONE", msg: "", schedAt: "", endedAt: "2026-12-23T19:55:20", ownerNm: "김하나", read: true, origin: null,
  hasReport: true, rowCnt: 2, modelNm: "m1", aiWritten: true, summary: ["<script>alert(1)</script>"], checks: [], headline: ["car"],
  facts: [{ key: "car", label: "배차", text: "2건" }, { key: "vendor", label: "업체", text: "1곳" }],
  columns: [{ field: "NO", header: "배차번호" }, { field: "QTY", header: "중량", format: "number" }, { field: "ST", header: "상태", format: "code", codeGroup: "G" }] as ResultDetail["columns"],
  rows: [{ NO: "A&1", QTY: 1234, ST: "10" }, { NO: null, QTY: null, ST: "99" }],
  ...over,
});

describe("결과 HTML 파일", () => {
  it("숫자·요약·조회 자료를 한 파일에 담고, 글은 모두 이스케이프한다", () => {
    const html = resultHtml(detail(), { G: { "10": "확정" } });
    expect(html).toContain("<h1>배차 &lt;보고서&gt;</h1>");
    expect(html).toContain("대상일 2026-12-22 · 완료 12-23(수) 19:55 · 담당자 김하나");
    expect(html).toContain("<dt>배차</dt><dd>2건</dd>");
    expect(html).toContain("<li>&lt;script&gt;alert(1)&lt;/script&gt;</li>");
    expect(html).toContain('<tr><td>A&amp;1</td><td class="n">1,234</td><td>확정</td></tr>');
    expect(html).toContain('<tr><td></td><td class="n"></td><td>99</td></tr>');
    expect(html).toContain("조회 자료 (2건)");
    expect(html).not.toContain("<script");
    expect(html).not.toMatch(/https?:/);
  });

  it("AI 문장이 없거나 자료가 잘렸으면 그대로 알린다", () => {
    const html = resultHtml(detail({ aiWritten: false, summary: [], rowCnt: 9000, msg: "AI 문장을 만들지 못했습니다", columns: [] }));
    expect(html).not.toContain("AI가 작성한 문장");
    expect(html).toContain("AI 문장을 만들지 못했습니다");
    expect(html).toContain("조회 자료 (9000건 중 2건)");
    expect(html).toContain("<th>QTY</th>");
  });

  it("파일 이름에 쓸 수 없는 글자를 바꾼다", () => {
    expect(resultFileName(detail())).toBe("배차_a_b_20261222.html");
  });
});
