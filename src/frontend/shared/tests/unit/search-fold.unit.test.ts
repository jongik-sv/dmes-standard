/** @vitest-environment happy-dom */

// 조회조건 접기 — 접어도 안의 조회 영역은 내리지 않고(넣은 값·자동 조회 유지), 접힌 동안 걸린 조건을 요약으로 보인다.
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { SearchFold, SearchFoldButton, searchFoldSummary, type SearchFoldCondition } from "../../src/layout/SearchFold";
import { DmesUiProvider } from "../../src/ui-provider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let box: HTMLDivElement;

function Screen({ conditions }: { conditions: SearchFoldCondition[] }) {
  const [open, setOpen] = useState(false);
  return createElement(
    "div",
    null,
    createElement(SearchFoldButton, { foldId: "f1", open, onToggle: setOpen, conditions }),
    createElement(SearchFold, { id: "f1", open, children: createElement("input", { id: "q", defaultValue: "" }) }),
  );
}

async function render(conditions: SearchFoldCondition[]) {
  box = document.createElement("div");
  document.body.appendChild(box);
  root = createRoot(box);
  await act(async () => root!.render(createElement(DmesUiProvider, null, createElement(Screen, { conditions }))));
}
const q = <T extends HTMLElement>(s: string) => box.querySelector<T>(s);
const toggle = () => q("[data-testid='search-fold-toggle']")!;

describe("SearchFold", () => {
  afterEach(async () => {
    await act(async () => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  it("요약 — 조건이 없으면 「조건 없음」, 있으면 이름: 값", () => {
    expect(searchFoldSummary([])).toBe("조건 없음");
    expect(searchFoldSummary([{ label: "테이블명", value: "M47" }, { label: "맵핑", value: "가안" }])).toBe("테이블명: M47 · 맵핑: 가안");
  });

  it("접힌 동안 높이 0·inert 이고 display 는 끄지 않는다. 누르면 펼쳐지고 요약이 사라진다", async () => {
    await render([{ label: "테이블명", value: "M47" }]);
    const fold = q("#f1")!;
    expect(fold.hasAttribute("inert")).toBe(true);
    expect(fold.style.height).toBe("0px");
    expect(fold.style.display).toBe("");
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(toggle().getAttribute("aria-controls")).toBe("f1");
    expect(toggle().textContent).toBe("조회조건 펼치기");
    expect(q("[data-testid='search-fold-summary']")!.textContent).toBe("테이블명: M47");

    await act(async () => toggle().click());
    expect(fold.hasAttribute("inert")).toBe(false);
    expect(fold.style.height).toBe("");
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    expect(toggle().textContent).toBe("조회조건 접기");
    expect(q("[data-testid='search-fold-summary']")).toBeNull();
  });

  it("다시 접어도 칸을 내리지 않아 넣은 값이 남는다", async () => {
    await render([]);
    await act(async () => toggle().click());
    const input = q<HTMLInputElement>("#q")!;
    input.value = "ABS_";
    await act(async () => toggle().click());
    expect(q<HTMLInputElement>("#q")).toBe(input);
    expect(input.value).toBe("ABS_");
  });
});
