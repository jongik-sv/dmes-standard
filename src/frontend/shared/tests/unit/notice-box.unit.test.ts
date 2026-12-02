/** @vitest-environment happy-dom */

// 안내 상자(shared form NoticeBox) — 의미 색 클래스, alert 역할, 속성 전달.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { NoticeBox, type NoticeBoxProps } from "../../src/components/form";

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

function render(props: Partial<NoticeBoxProps> = {}) {
  act(() => root.render(createElement(NoticeBox, { testId: "n", children: "안내", ...props })));
  return host.querySelector<HTMLElement>('[data-testid="n"]')!;
}

describe("NoticeBox", () => {
  it("기본은 회색(neutral)이고 role 이 없다", () => {
    const el = render();
    expect(el.className).toBe("cm-notice-box cm-notice-box--neutral");
    expect(el.getAttribute("role")).toBeNull();
    expect(el.textContent).toBe("안내");
  });

  it.each(["primary", "success", "warning", "danger"] as const)("%s 색 클래스를 단다", (tone) => {
    const el = render({ tone });
    expect(el.className).toContain(`cm-notice-box--${tone}`);
    expect(el.dataset.tone).toBe(tone);
  });

  it("alert 면 role=alert, 더한 클래스와 title 을 전달한다", () => {
    const el = render({ alert: true, className: "x", title: "설명" });
    expect(el.getAttribute("role")).toBe("alert");
    expect(el.className).toContain("x");
    expect(el.title).toBe("설명");
  });
});
