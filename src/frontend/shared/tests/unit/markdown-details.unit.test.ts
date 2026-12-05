/** @vitest-environment happy-dom */

// 마크다운 접는 칸(<details>·<summary>) — 갈라내기(순수 함수), 목차 나누기, 읽기 모습 그리기.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MarkdownView } from "../../src/components/markdown-editor/MarkdownView";
import { splitMarkdownSections } from "../../src/components/markdown-editor/doc-sections";
import {
  DETAILS_DEFAULT_SUMMARY,
  detailsLineMask,
  splitDetailsBlocks,
} from "../../src/components/markdown-editor/details-blocks";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("splitDetailsBlocks", () => {
  it("여는 줄·summary 줄·닫는 줄로 접는 칸을 갈라내고 앞뒤 글은 md 조각으로 둔다", () => {
    const p = splitDetailsBlocks("앞글\n\n<details>\n<summary>P-01: 검증</summary>\n\n- 입력\n</details>\n\n뒷글");
    expect(p).toEqual([
      { kind: "md", text: "앞글\n" },
      { kind: "details", summary: "P-01: 검증", open: false, body: "\n- 입력" },
      { kind: "md", text: "\n뒷글" },
    ]);
  });

  it("summary 가 여는 줄과 같은 줄에 있어도 읽고, open 이면 펼친 채로 둔다", () => {
    expect(splitDetailsBlocks("<details open><summary>제목</summary>\n본문\n</details>")).toEqual([
      { kind: "details", summary: "제목", open: true, body: "본문" },
    ]);
  });

  it("summary 가 없으면 기본 제목을 쓴다", () => {
    expect(splitDetailsBlocks("<details>\n본문\n</details>")).toEqual([
      { kind: "details", summary: DETAILS_DEFAULT_SUMMARY, open: false, body: "본문" },
    ]);
  });

  it("안쪽 접는 칸은 바깥 칸의 body 에 그대로 남는다", () => {
    const src = "<details>\n<summary>밖</summary>\n<details>\n<summary>안</summary>\n안글\n</details>\n밖글\n</details>";
    const [outer] = splitDetailsBlocks(src);
    expect(outer).toEqual({
      kind: "details",
      summary: "밖",
      open: false,
      body: "<details>\n<summary>안</summary>\n안글\n</details>\n밖글",
    });
  });

  it("닫히지 않은 칸, 다른 속성, 코드 블록 안의 태그는 글자 그대로 둔다", () => {
    const unclosed = "<details>\n<summary>x</summary>\n본문";
    expect(splitDetailsBlocks(unclosed)).toEqual([{ kind: "md", text: unclosed }]);
    const attr = '<details class="x">\n본문\n</details>';
    expect(splitDetailsBlocks(attr)).toEqual([{ kind: "md", text: attr }]);
    const fenced = "```html\n<details>\n본문\n</details>\n```";
    expect(splitDetailsBlocks(fenced)).toEqual([{ kind: "md", text: fenced }]);
    const inline = "글 <details> 글\n</details>";
    expect(splitDetailsBlocks(inline)).toEqual([{ kind: "md", text: inline }]);
  });

  it("코드 블록 안의 </details> 는 닫는 줄로 보지 않는다", () => {
    const src = "<details>\n<summary>코드</summary>\n```\n</details>\n```\n</details>";
    expect(splitDetailsBlocks(src)).toEqual([
      { kind: "details", summary: "코드", open: false, body: "```\n</details>\n```" },
    ]);
  });
});

describe("접는 칸과 목차", () => {
  it("detailsLineMask 는 짝이 맞는 칸의 줄만 표시한다", () => {
    expect(detailsLineMask(["a", "<details>", "## 안", "</details>", "<details>", "b"])).toEqual([
      false, true, true, true, false, false,
    ]);
  });

  it("접는 칸 안의 제목은 절로 나누지 않는다(칸이 끊기지 않는다)", () => {
    const md = "## 흐름\n<details>\n<summary>P-01</summary>\n\n### 안쪽 제목\n글\n</details>\n\n## 다음";
    const s = splitMarkdownSections(md);
    expect(s.map((x) => x.title)).toEqual(["흐름", "다음"]);
    expect(s[0].markdown).toContain("</details>");
  });
});

describe("MarkdownView 접는 칸", () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });
  const render = (value: string) => act(() => root.render(createElement(MarkdownView, { value })));

  it("접는 칸 앞뒤·안쪽 끝의 빈 줄은 빈 문단으로 그리지 않는다(칸이 없는 글의 빈 줄은 그대로)", () => {
    render("## P2 저장\n\n<details open>\n<summary>P2</summary>\n\n- a\n\n</details>\n\n끝");
    expect(host.querySelectorAll(".cm-md-blank").length).toBe(0);
    expect(host.querySelector("h2")?.nextElementSibling?.tagName).toBe("DETAILS");
    render("가\n\n\n나");
    expect(host.querySelectorAll(".cm-md-blank").length).toBeGreaterThan(0);
  });

  it("<details> 를 접힌 칸으로 그리고 제목의 인라인 서식·본문 표를 그린다", () => {
    render("<details>\n<summary>**P-01** `search`</summary>\n\n| 칸 | 뜻 |\n|---|---|\n| A | B |\n</details>");
    const d = host.querySelector<HTMLDetailsElement>('[data-testid="md-view-details-0"]')!;
    expect(d.tagName).toBe("DETAILS");
    expect(d.open).toBe(false);
    expect(d.querySelector("summary strong")?.textContent).toBe("P-01");
    expect(d.querySelector("summary code")?.textContent).toBe("search");
    expect(d.querySelector(".cm-md-details-body table td")?.textContent).toBe("A");
    expect(host.textContent).not.toContain("<details>");
  });

  it("open 이면 펼쳐 그리고, 안쪽 칸은 경로가 붙은 testId 를 갖는다", () => {
    render("<details open>\n<summary>밖</summary>\n<details>\n<summary>안</summary>\n안글\n</details>\n</details>");
    const outer = host.querySelector<HTMLDetailsElement>('[data-testid="md-view-details-0"]')!;
    expect(outer.open).toBe(true);
    const inner = host.querySelector<HTMLDetailsElement>('[data-testid="md-view-details-0-0"]')!;
    expect(inner.querySelector("summary")?.textContent).toBe("안");
    expect(inner.open).toBe(false);
  });

  it("다른 HTML 은 여전히 글자 그대로다", () => {
    render("<b>굵게</b>\n\n<details class=\"x\">\n본문\n</details>");
    expect(host.querySelector("b")).toBeNull();
    expect(host.querySelector("details")).toBeNull();
    expect(host.textContent).toContain("<b>굵게</b>");
  });

  it("제목의 링크 외 HTML·스크립트는 글자 그대로다", () => {
    render("<details>\n<summary><img src=x onerror=alert(1)></summary>\n본문\n</details>");
    const s = host.querySelector("summary")!;
    expect(s.querySelector("img")).toBeNull();
    expect(s.textContent).toContain("<img");
  });
});
