/** @vitest-environment happy-dom */
/**
 * PanelFrame — 그리드가 아닌 내용(트리·상세 폼)을 GridPanel 과 같은 머리줄 틀에 담는다(화면 리팩토링 2026-12 R5).
 */
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { PanelFrame } from "../../src/layout";
import { renderWithMantine } from "./mantine-test-utils";

describe("PanelFrame", () => {
  it("제목·건수·오른쪽 자리·본문을 그린다", () => {
    const { host, unmount } = renderWithMantine(
      createElement(
        PanelFrame,
        { title: "메뉴 구조", count: 12, right: createElement("button", { type: "button" }, "필드 관리"), testId: "menu-tree-panel" },
        createElement("p", null, "본문"),
      ),
    );
    const root = host.querySelector('[data-testid="menu-tree-panel"]')!;
    expect(root.className).toContain("cm-panel-frame");
    expect(root.querySelector(".cm-panel-frame-title")!.textContent).toBe("메뉴 구조");
    expect(root.querySelector(".cm-panel-frame-count")!.textContent).toBe("12건");
    expect(root.querySelector(".cm-panel-frame-right button")!.textContent).toBe("필드 관리");
    expect(root.querySelector(".cm-panel-frame-body p")!.textContent).toBe("본문");
    unmount();
  });

  it("count 가 없으면 건수 배지를 그리지 않고, fill=false 면 높이를 채우지 않는다", () => {
    const { host, unmount } = renderWithMantine(createElement(PanelFrame, { title: "상세 정보", fill: false }, "x"));
    const root = host.querySelector(".cm-panel-frame")!;
    expect(root.querySelector(".cm-panel-frame-count")).toBeNull();
    expect(root.classList.contains("cm-panel-frame-fill")).toBe(false);
    unmount();
  });

  it("스타일은 토큰만 쓴다(16진수 색 없음)", () => {
    const { unmount } = renderWithMantine(createElement(PanelFrame, { title: "t" }, "x"));
    const css = Array.from(document.querySelectorAll("style")).map((s) => s.textContent ?? "").filter((t) => t.includes("cm-panel-frame")).join("\n");
    expect(css).toContain(".cm-panel-frame-header");
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb\(/);
    unmount();
  });
});
