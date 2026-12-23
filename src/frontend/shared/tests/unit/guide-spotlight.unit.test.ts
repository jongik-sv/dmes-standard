/** @vitest-environment happy-dom */

// 따라 하기 강조 층(shared guide-spotlight) — 구멍 계산(순수 함수)과 그리기·숨기기.
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { GuideSpotlight } from "../../src/components/guide-spotlight";
import { mergeStacked, spotlightHoles } from "../../src/components/guide-spotlight/spotlight-model";
import { renderWithMantine, type Rendered } from "./mantine-test-utils";

const VP = { width: 1000, height: 700 };

describe("spotlightHoles", () => {
  it("여백만큼 넓히고 화면 밖은 자른다", () => {
    expect(spotlightHoles([{ left: 2, top: 100, width: 50, height: 20 }], 4, VP)).toEqual([{ left: 0, top: 96, width: 56, height: 28 }]);
  });

  it("크기가 없거나 화면 밖인 요소는 뺀다", () => {
    const holes = spotlightHoles(
      [
        { left: 10, top: 10, width: 0, height: 0 },
        { left: 2000, top: 10, width: 30, height: 30 },
        { left: 10, top: -100, width: 30, height: 30 },
        { left: 10, top: 10, width: 30, height: 30 },
      ],
      0,
      VP,
    );
    expect(holes).toEqual([{ left: 10, top: 10, width: 30, height: 30 }]);
  });
});

describe("mergeStacked", () => {
  it("위아래로 붙은 같은 폭의 구멍(표의 이웃 줄)은 하나로 합치고, 떨어지거나 폭이 다르면 그대로 둔다", () => {
    const rows = [
      { left: 600, top: 216, width: 730, height: 40 },
      { left: 600, top: 255, width: 730, height: 40 },
      { left: 601, top: 294, width: 729, height: 80 },
    ];
    expect(mergeStacked(rows)).toEqual([{ left: 600, top: 216, width: 730, height: 158 }]);
    const apart = [
      { left: 10, top: 10, width: 100, height: 20 },
      { left: 10, top: 60, width: 100, height: 20 },
      { left: 300, top: 10, width: 50, height: 20 },
    ];
    expect(mergeStacked(apart)).toHaveLength(3);
  });
});

describe("GuideSpotlight", () => {
  let r: Rendered | null = null;
  afterEach(() => {
    r?.unmount();
    r = null;
    document.body.innerHTML = "";
  });

  const box = (rect: { left: number; top: number; width: number; height: number }) => {
    const el = document.createElement("div");
    el.getBoundingClientRect = () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top, toJSON: () => ({}) }) as DOMRect;
    document.body.appendChild(el);
    return el;
  };

  it("대상마다 구멍과 테두리를 그리고, 남길 요소는 테두리 없이 구멍만 낸다", () => {
    const a = box({ left: 100, top: 100, width: 80, height: 30 });
    const b = box({ left: 300, top: 100, width: 60, height: 30 });
    const keep = box({ left: 700, top: 0, width: 300, height: 700 });
    r = renderWithMantine(createElement(GuideSpotlight, { open: true, getTargets: () => [a, b, null], getKeep: () => [keep], padding: 0 }));
    const layer = document.body.querySelector('[data-testid="guide-spotlight"]');
    expect(layer).not.toBeNull();
    expect(layer!.querySelectorAll("mask rect[fill='black']").length).toBe(3);
    expect(layer!.querySelectorAll('[data-spot="ring"]').length).toBe(2);
  });

  it("닫혀 있거나 찾은 대상이 없으면 어둡게 하지 않는다", () => {
    r = renderWithMantine(createElement(GuideSpotlight, { open: false, getTargets: () => [box({ left: 1, top: 1, width: 5, height: 5 })] }));
    expect(document.body.querySelector('[data-testid="guide-spotlight"]')).toBeNull();
    r.unmount();
    r = renderWithMantine(createElement(GuideSpotlight, { open: true, getTargets: () => [null] }));
    expect(document.body.querySelector('[data-testid="guide-spotlight"]')).toBeNull();
  });

  it("진행 막대는 닫혀 있거나 대상이 없어도 보이고, 끝내기 단추가 onExit 를 부른다", () => {
    const onExit = vi.fn();
    r = renderWithMantine(createElement(GuideSpotlight, { open: false, getTargets: () => [], bar: { text: "「새 용어 등록」 따라 하기 · 3 / 8단계", onExit } }));
    const bar = document.body.querySelector('[data-testid="guide-spotlight-bar"]');
    expect(bar?.textContent).toContain("3 / 8단계");
    expect(document.body.querySelector('[data-testid="guide-spotlight"]')).toBeNull();
    const exit = document.body.querySelector('[data-testid="guide-spotlight-exit"]') as HTMLButtonElement;
    expect(exit.textContent).toBe("그만하기");
    act(() => exit.click());
    expect(onExit).toHaveBeenCalledTimes(1);
  });
});
