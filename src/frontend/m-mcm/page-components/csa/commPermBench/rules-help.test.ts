/** @vitest-environment happy-dom */
/** 「업무 규칙」 버튼·도움말 창 — 글은 help/screen/mcm/commPermBench/user.md 다. JSX 없이 createElement 로 쓴다. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MantineProvider } from "@mantine/core";
import CommPermBenchPage from "./page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// 화면 자료는 이 시험의 대상이 아니다 — 자료 없는 첫 상태로 둔다
/** 서버가 주는 글 — 원문에서 머리 정보를 뺀 본문. */
const RULES = readFileSync(resolve(__dirname, "../../../../../../help/screen/mcm/commPermBench/user.md"), "utf8")
  .replace(/\r\n?/g, "\n")
  .replace(/^---\n[\s\S]*?\n---\n+/, "");
vi.mock("@/lib/help/help-doc", () => ({
  HELP_NOT_FOUND: "볼 수 있는 도움말에는 없습니다.",
  useHelpAccess: () => ({ ready: true, read: true, readIt: false, userId: "u1" }),
  loadHelpDoc: async (ref: string) => ({ ref, pageId: null, name: "권한 작업대", text: RULES, docs: [], sections: [] }),
}));
vi.mock("@dk-oasis/shared/grid", () => ({ AgDataGrid: () => null }));
vi.mock("@dk-oasis/shared/message-provider", () => ({ useMessage: () => ({ showMessage: () => {} }) }));
vi.mock("@dk-oasis/shared/layout", () => ({
  PageLayout: ({ buttons, children }: { buttons: { id: string; label: string; onClick: () => void }[]; children: ReactNode }) =>
    createElement("div", null, ...buttons.map((b) => createElement("button", { key: b.id, onClick: b.onClick }, b.label)), children),
}));
vi.mock("./nav", async (orig) => ({ ...(await orig<object>()), useReloadOnReturn: () => {} }));
vi.mock("./useBenchState", () => ({
  useBenchState: () => ({
    sel: { phase: 1, by: "person", open: new Set() },
    data: { menuTrees: new Map(), explains: new Map(), draftTrees: new Map(), draftExplains: new Map(), rolePerms: new Map(), reload: () => {}, retry: () => {}, hasFailed: () => false, benchLoading: true },
    view: {},
    draft: { draft: new Map(), flush: async () => true, discard: async () => true, apply: async () => ({}), recommend: () => {} },
    actions: {},
    edit: {},
    look: "CUR",
    off: { groups: new Set(), roles: new Set(), onGroups: new Set(), onRoles: new Set() },
    offSpec: "",
    toggleOff: () => {},
    clearOff: () => {},
    team: { teamCd: null, list: [], listFailed: false, stds: new Map(), base: null, bench: null, ready: false, treeRoleId: null, roleIds: [] },
  }),
}));

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
});

describe("권한 작업대 업무 규칙", () => {
  it("「업무 규칙」을 누르면 창이 열리고 제목과 절이 보인다", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(createElement(MantineProvider, null, createElement(CommPermBenchPage)));
    });
    expect(document.body.textContent).not.toContain("권한 담당자 업무 규칙");

    const button = [...document.querySelectorAll("button")].find((b) => b.textContent === "업무 규칙");
    await act(async () => button!.click());
    await vi.waitFor(() => expect(document.querySelector('[data-testid="pb-rules-doc"]')).not.toBeNull(), { timeout: 10000 });

    expect(document.body.textContent).toContain("권한 담당자 업무 규칙 — 시나리오별");
    expect(document.body.textContent).toContain("시나리오 1. 새 직무·팀에 권한을 줄 때");
    // 표 칸의 코드 값은 역슬래시 없이 보인다
    expect(document.body.textContent).toContain("PERM_SIM_SAME");
    expect(document.body.textContent).not.toContain("\\");
  }, 20000);
});
