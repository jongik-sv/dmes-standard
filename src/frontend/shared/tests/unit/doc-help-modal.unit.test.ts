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

  it("배경을 막지 않는 떠 있는 창으로 열고, className 을 창에 붙이며 가장자리로 폭을 바꿀 수 있다", () => {
    act(() => {
      root.render(createElement(MantineProvider, { env: "test", children: createElement(DocHelpModal, { open: true, onClose: vi.fn(), docs: [doc("a")], className: "cm-x-help", testIdPrefix: "t" }) }));
    });
    const win = q("t-window")!;
    expect(win.getAttribute("aria-modal")).toBe("false");
    expect(win.classList.contains("cm-x-help")).toBe(true);
    expect(win.querySelectorAll(".cm-float-win__edge").length).toBe(2);
    expect(document.querySelector(".mantine-Modal-root, .cm-modal")).toBeNull();
  });

  it("창 안의 Esc 는 창을 닫고, 휠·Tab 은 문서(document)까지 올라가지 않는다", () => {
    const onClose = vi.fn();
    render([doc("a"), doc("b")], onClose);
    const seen = vi.fn();
    document.addEventListener("wheel", seen);
    document.addEventListener("keydown", seen);
    try {
      const body = q("t-body")!;
      act(() => void body.dispatchEvent(new WheelEvent("wheel", { deltaY: 40, bubbles: true, cancelable: true })));
      act(() => void q("t-tab-a")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true })));
      expect(seen).not.toHaveBeenCalled();
      act(() => void q("t-tab-a")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("wheel", seen);
      document.removeEventListener("keydown", seen);
    }
  });

  it("문서가 없으면 아무것도 그리지 않는다", () => {
    render([]);
    expect(q("t-body")).toBeNull();
  });
});
