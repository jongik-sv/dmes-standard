/** @vitest-environment happy-dom */
/**
 * 저장 앞 필수 칸 검사(13j J2)를 실제 자동 폼으로 본다 — `MdmFieldLabel required` 칸(「정의 *」)이 화면 설명의 required 로 오르고,
 * 비었으면 [저장] 카드 없이 거절, 같은 실행에서 fillCell 로 채우면 카드가 뜬다(13j 고침 1회 #3b).
 */
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RunInSandboxOptions, SandboxResult } from "@dk-oasis/shared/code-sandbox";
import { Input } from "@dk-oasis/shared/form";
import { ContentPanel, PageLayout } from "@dk-oasis/shared/layout";
import { MdmFieldLabel } from "@dk-oasis/shared/mdm-meta";
import { TabPageContext } from "@dk-oasis/shared/portal-shell";
import { createScreenSession, screenOpsStore } from "@dk-oasis/shared/screen-ops";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import { newTurnState, runScreenCode, type CodeRunnerDeps } from "./code-runner";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TAB = "term";
const save = vi.fn();

function TermScreen() {
  const [word, setWord] = useState("보온 설비");
  const [definition, setDefinition] = useState("");
  const row = (label: string, required: boolean, value: string, set: (v: string) => void) =>
    createElement(
      "tr",
      null,
      createElement("th", null, createElement(MdmFieldLabel, { name: label, meta: false, label, required })),
      createElement("td", null, createElement(Input, { value, onChange: set })),
    );
  return createElement(
    PageLayout,
    { title: "용어 관리", buttons: [{ id: "btn_save", label: "저장", type: "save", action: "save", onClick: save }] } as never,
    createElement(ContentPanel, null, createElement("table", null, createElement("tbody", null, row("표기", true, word, setWord), row("정의", true, definition, setDefinition)))),
  );
}

/** 실제처럼 갱신이 기다리는 중에도 반영되게 act 밖에서 돌린다. */
const during = async <T,>(p: () => Promise<T>): Promise<T> => {
  const g = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  g.IS_REACT_ACT_ENVIRONMENT = false;
  try {
    return await p();
  } finally {
    g.IS_REACT_ACT_ENVIRONMENT = true;
  }
};

type Script = (call: RunInSandboxOptions["call"]) => Promise<unknown>;

const depsFor = (script: Script): CodeRunnerDeps => ({
  runInSandbox: async (_code: string, opts: RunInSandboxOptions): Promise<SandboxResult> => {
    try {
      return { ok: true, value: await script(opts.call) };
    } catch (e) {
      return { ok: false, kind: "error", error: (e as Error).message };
    }
  },
  createSession: (g) => createScreenSession(g),
  getEntry: () => screenOpsStore.get(TAB),
  open: vi.fn(async () => null),
  // 카드가 뜨면 [아니요] — 누르지 않고 카드 글만 본다.
  confirm: vi.fn(async () => false),
  signal: new AbortController().signal,
  turn: newTurnState(),
  targetId: () => TAB,
  isTargetActive: () => true,
  screenTitle: () => "용어 관리",
  aiFilled: new Map(),
});

describe("저장 앞 필수 칸 검사 — 실제 자동 폼(13j 고침 1회 #3b)", () => {
  let root: Root | null = null;
  let host: HTMLDivElement;
  beforeEach(async () => {
    save.mockReset();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () =>
      root!.render(createElement(DmesUiProvider, null, createElement(TabPageContext.Provider, { value: { pageId: "mdm:dma/termMng", serviceId: "", tabId: TAB } }, createElement(TermScreen)))),
    );
    await act(async () => new Promise((r) => setTimeout(r, 100)));
  });
  afterEach(async () => {
    await act(async () => root?.unmount());
    root = null;
    host.remove();
    vi.unstubAllGlobals();
  });

  it("「정의 *」 는 required 로 오르고, 빈 채 [저장] 은 카드 없이 거절한다", async () => {
    const form = createScreenSession(() => screenOpsStore.get(TAB)).describe()?.forms[0];
    expect(form?.fields.find((f) => f.key === "정의")).toMatchObject({ required: true, editable: true, value: "" });
    const deps = depsFor(async (call) => call("press", ["저장"]));
    const r = await during(() => runScreenCode("x", deps));
    expect(r).toMatchObject({ error: true, content: expect.stringContaining("필수 칸이 비었습니다: 정의 — 먼저 채우거나 사용자에게 물으세요") });
    expect(deps.confirm).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("같은 실행에서 fillCell 로 채운 뒤 [저장] 을 누르면 카드가 뜬다", async () => {
    const deps = depsFor(async (call) => {
      await call("fillCell", ["form", "입력", "정의", "생산 설비"]);
      return call("press", ["저장"]);
    });
    await during(() => runScreenCode("x", deps));
    expect(deps.confirm).toHaveBeenCalledTimes(1);
    expect((deps.confirm as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain("정의: 생산 설비 ●");
    expect(save).not.toHaveBeenCalled();
  });
});
