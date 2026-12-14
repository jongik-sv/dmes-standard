/** @vitest-environment happy-dom */
/** 칸 머리 아이콘 단추로 칸을 접고 편다(2026-12-01). 접으면 칸 내용 대신 칸 아이콘만 있는 좁은 띠를 그린다. */
import { act, createElement, useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { FoldContext, Panel } from "./parts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host.remove();
});

function Harness() {
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const ctx = useMemo(
    () => ({ folded, toggle: (k: string) => setFolded((p) => (p.has(k) ? new Set([...p].filter((x) => x !== k)) : new Set([...p, k]))) }),
    [folded],
  );
  return createElement(
    FoldContext.Provider,
    { value: ctx },
    createElement(Panel, { title: "역할 그룹", fold: "groups" }, createElement("p", { id: "body" }, "내용")),
    createElement(Panel, { title: "사람" }, createElement("p", { id: "people" }, "사람 내용")),
  );
}

const click = async (el: Element | null) => {
  await act(async () => (el as HTMLElement).click());
};

describe("칸 접기", () => {
  it("눈 단추를 누르면 띠로 접히고, 띠를 누르면 다시 펴진다", async () => {
    await act(async () => root!.render(createElement(MantineProvider, null, createElement(Harness))));
    expect(host.querySelector("#body")).not.toBeNull();
    // fold 를 주지 않은 칸에는 눈 단추가 없다
    expect(host.querySelectorAll('[data-testid^="pb-foldbtn-"]').length).toBe(1);

    await click(host.querySelector('[data-testid="pb-foldbtn-groups"]'));
    expect(host.querySelector("#body")).toBeNull();
    const strip = host.querySelector('[data-testid="pb-fold-groups"] button');
    expect(strip?.getAttribute("aria-label")).toBe("「역할 그룹」 칸 펴기");
    expect(host.querySelector(".pb-foldtitle")).toBeNull();
    expect(host.querySelector("#people")).not.toBeNull();

    await click(strip);
    expect(host.querySelector("#body")).not.toBeNull();
    expect(host.querySelector('[data-testid="pb-fold-groups"]')).toBeNull();
  });
});
