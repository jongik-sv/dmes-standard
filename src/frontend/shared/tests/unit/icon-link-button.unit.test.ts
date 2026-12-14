/** @vitest-environment happy-dom */
/**
 * IconButton·LinkButton — 화면이 원시 `<button>` 으로 만들던 아이콘 단추·글자 링크 단추(화면 리팩토링 2026-12 R3).
 */
import { act, createElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { IconButton, LinkButton } from "../../src/components/form";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { createScreenSession, screenOpsStore } from "../../src/screen-ops";
import { renderWithMantine } from "./mantine-test-utils";

const TAB = { pageId: "mcm:test/iconLink", serviceId: "", tabId: "il1" };
const inTab = (node: ReturnType<typeof createElement>) => createElement(TabPageContext.Provider, { value: TAB }, node);
const aiButtons = () =>
  (createScreenSession(() => screenOpsStore.get("il1")).describe()?.buttons ?? []).map((b) => `${b.label}:${b.kind}`);

describe("IconButton", () => {
  it("label 이 화면 읽기 이름과 툴팁이 되고 누르면 onClick", () => {
    const onClick = vi.fn();
    const { host, unmount } = renderWithMantine(
      createElement(IconButton, { icon: createElement("span", null, "×"), label: "닫기", onClick, "data-testid": "x" }),
    );
    const b = host.querySelector("button")!;
    expect(b.getAttribute("aria-label")).toBe("닫기");
    expect(b.getAttribute("title")).toBe("닫기");
    expect(b.getAttribute("type")).toBe("button");
    expect(b.dataset.testid).toBe("x");
    expect(b.className).toContain("form-icon-button");
    act(() => b.click());
    expect(onClick).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("pressed 는 aria-pressed, tone=danger·size=sm 은 클래스, disabled 면 누르지 않는다", () => {
    const onClick = vi.fn();
    const { host, unmount } = renderWithMantine(
      createElement(IconButton, { icon: "x", label: "삭제", tone: "danger", size: "sm", pressed: true, disabled: true, onClick }),
    );
    const b = host.querySelector("button")!;
    expect(b.getAttribute("aria-pressed")).toBe("true");
    expect(b.className).toContain("form-icon-button-danger");
    expect(b.className).toContain("form-icon-button-sm");
    expect(b.disabled).toBe(true);
    act(() => b.click());
    expect(onClick).not.toHaveBeenCalled();
    unmount();
  });

  it("AI 단추 목록에 label 로 오른다", () => {
    const { unmount } = renderWithMantine(inTab(createElement(IconButton, { icon: "↻", label: "새로 고침", aiPress: "direct" })));
    expect(aiButtons()).toEqual(["새로 고침:direct"]);
    unmount();
  });

  it("title 을 따로 주면 툴팁만 바뀌고 이름은 label", () => {
    const { host, unmount } = renderWithMantine(createElement(IconButton, { icon: "i", label: "새로 고침", title: "목록 새로 고침 (F5)" }));
    const b = host.querySelector("button")!;
    expect(b.getAttribute("aria-label")).toBe("새로 고침");
    expect(b.getAttribute("title")).toBe("목록 새로 고침 (F5)");
    unmount();
  });
});

describe("LinkButton", () => {
  it("글자 링크 모양 단추 — 누르면 onClick, 클래스·testid 를 받는다", () => {
    const onClick = vi.fn();
    const { host, unmount } = renderWithMantine(
      createElement(LinkButton, { onClick, className: "my-link", "data-testid": "rule-link-R1" }, "R1"),
    );
    const b = host.querySelector("button")!;
    expect(b.textContent).toBe("R1");
    expect(b.getAttribute("type")).toBe("button");
    expect(b.className).toContain("form-link-button");
    expect(b.className).toContain("my-link");
    expect(b.dataset.testid).toBe("rule-link-R1");
    act(() => b.click());
    expect(onClick).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("aiPress 를 주지 않으면 AI 단추 목록에 오르지 않고, 주면 오른다(그리드 행마다 늘어나지 않게)", () => {
    const { unmount } = renderWithMantine(
      inTab(
        createElement("div", null,
          createElement(LinkButton, { onClick: () => {} }, "R1"),
          createElement(LinkButton, { onClick: () => {}, aiPress: "direct" }, "상세 보기"),
        ),
      ),
    );
    expect(aiButtons()).toEqual(["상세 보기:direct"]);
    unmount();
  });
});

describe("LinkButton — 등록소", () => {
  it("aiPress 가 없으면 화면 조작 등록소에 등록하지 않는다", () => {
    const spy = vi.spyOn(screenOpsStore, "registerAction");
    const { unmount } = renderWithMantine(inTab(createElement(LinkButton, { onClick: () => {} }, "R1")));
    expect(spy).not.toHaveBeenCalled();
    unmount();
    spy.mockRestore();
  });
});
