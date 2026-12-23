/** @vitest-environment happy-dom */

// 설명 툴팁 아이콘(shared form InfoTip) — 마우스·포커스로 열고 닫기, 줄 나눔, aria-label.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { InfoTip } from "../../src/components/form";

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
  host.remove();
});

const tipBox = () => document.body.querySelector<HTMLElement>(".form-tip-text--portal");

describe("InfoTip", () => {
  it("평소에는 아이콘만, 마우스를 올리면 글 상자를 띄우고 떠나면 닫는다", () => {
    act(() => root.render(createElement(InfoTip, { text: ["첫 줄", "둘째 줄"], label: "KURE 설명", testId: "t" })));
    const icon = host.querySelector<HTMLElement>('[data-testid="t"]')!;
    expect(icon.getAttribute("aria-label")).toBe("KURE 설명");
    expect(icon.tabIndex).toBe(0);
    expect(tipBox()).toBeNull();
    act(() => icon.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })));
    expect(tipBox()?.querySelectorAll(".cm-info-tip-line")).toHaveLength(2);
    expect(tipBox()?.textContent).toBe("첫 줄둘째 줄");
    act(() => icon.dispatchEvent(new MouseEvent("mouseout", { bubbles: true })));
    expect(tipBox()).toBeNull();
  });

  it("Tab 으로 가도 열린다", () => {
    act(() => root.render(createElement(InfoTip, { text: "설명 글", testId: "t" })));
    const icon = host.querySelector<HTMLElement>('[data-testid="t"]')!;
    act(() => icon.focus());
    expect(tipBox()?.textContent).toBe("설명 글");
    act(() => icon.blur());
    expect(tipBox()).toBeNull();
  });
});
