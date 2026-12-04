/** @vitest-environment happy-dom */

// DocHelpModal — 문서 1개면 탭 줄 없음, 2개면 탭으로 바꿈.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DocHelpModal, type DocHelpDoc } from "../../src/components/doc-help-modal";

const doc = (key: string): DocHelpDoc => ({
  key,
  tab: `탭 ${key}`,
  title: `제목 ${key}`,
  ariaLabel: `문서 ${key}`,
  markdown: `# 제목 ${key}\n\n## 장 ${key}\n\n본문 ${key}`,
  testId: `help-${key}`,
});

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
});

function render(docs: DocHelpDoc[], onClose = vi.fn()) {
  act(() => {
    root.render(
      createElement(MantineProvider, { env: "test", children: createElement(DocHelpModal, { open: true, onClose, docs, testIdPrefix: "t" }) })
    );
  });
}

const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);

describe("DocHelpModal", () => {
  it("문서가 하나면 탭 줄이 없고 목차와 본문을 그린다", () => {
    render([doc("a")]);
    expect(q("t-tabs")).toBeNull();
    expect(q("help-a-toc")?.textContent).toContain("장 a");
    expect(q("t-body")?.textContent).toContain("본문 a");
    expect(document.body.textContent).toContain("제목 a");
  });

  it("문서가 둘이면 탭으로 바꾼다", () => {
    render([doc("a"), doc("b")]);
    expect(q("t-tab-a")?.getAttribute("aria-pressed")).toBe("true");
    act(() => q("t-tab-b")?.click());
    expect(q("t-tab-b")?.getAttribute("aria-pressed")).toBe("true");
    expect(q("t-body")?.textContent).toContain("본문 b");
    expect(q("help-a")).toBeNull();
  });

  it("문서가 없으면 아무것도 그리지 않는다", () => {
    render([]);
    expect(q("t-body")).toBeNull();
  });
});
