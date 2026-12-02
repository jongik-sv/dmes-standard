/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import { ToolBtn } from "./ToolBtn";
import { PERM_BENCH_CSS as PB_CSS } from "./styles";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root | null;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  host.remove();
});

describe("ToolBtn(칸 머리 도구 버튼)", () => {
  it("글자는 .pb-lbl 에 두고 접근 이름 · 마우스오버는 늘 남긴다", async () => {
    const onClick = vi.fn();
    await act(async () => root!.render(createElement(DmesUiProvider, null, createElement(ToolBtn, { icon: null, label: "새 역할", tip: "새 역할을 만듭니다", onClick }))));
    const b = host.querySelector("button")!;
    expect(b.querySelector(".pb-lbl")?.textContent).toBe("새 역할");
    expect(b.getAttribute("aria-label")).toBe("새 역할을 만듭니다");
    expect(b.getAttribute("title")).toBe("새 역할 — 새 역할을 만듭니다");
    await act(async () => b.click());
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("흐린(disabled) 버튼은 자기 title 을 달지 않는다 — 이유는 바깥 Why 가 맡는다", async () => {
    await act(async () => root!.render(createElement(DmesUiProvider, null, createElement(ToolBtn, { icon: null, label: "비교", disabled: true, onClick: () => undefined }))));
    const b = host.querySelector("button")!;
    expect(b.disabled).toBe(true);
    expect(b.hasAttribute("title")).toBe(false);
    expect(b.getAttribute("aria-label")).toBe("비교");
  });
});

describe("머리 줄 반응형 CSS", () => {
  it("칸마다 container query 가 있고 머리 줄은 줄 넘김을 하지 않는다", () => {
    expect(PB_CSS).toMatch(/\.pb-panel-head \{[^}]*container: pbhead \/ inline-size[^}]*flex-wrap: nowrap/);
    for (const k of ["people", "group", "role"]) expect(PB_CSS).toMatch(new RegExp(`@container pbhead \\(max-width: \\d+px\\) \\{ \\.pb-tb--${k} \\.pb-lbl \\{ display: none; \\} \\}`));
  });
});
