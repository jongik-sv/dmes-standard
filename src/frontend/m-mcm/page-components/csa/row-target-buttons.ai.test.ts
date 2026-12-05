/** @vitest-environment happy-dom */
/**
 * 고른 행에 일하는 화면 단추(13i 고침 1회 #6) — 처리 함수가 체크가 아니라 selectedRowKey 행에 일하는 GridPanel 단추는
 * aiTarget "selected" 를 단다. AI 확인 카드가 그 행을 싣고, 체크와 어긋나면 누르지 않는다(규칙은 shared screen-ops-selected-row 시험).
 * 역할 관리 「역할 목록」 은 실제로 그려 보고, 나머지 셋은 단추 정의를 소스에서 못 박는다(화면 전체를 그리려면 API 가 많다).
 */
import { readFileSync } from "node:fs";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TabPageContext } from "@dk-oasis/shared";
import { createScreenSession, screenOpsStore } from "@dk-oasis/shared/screen-ops";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import { RoleListPanel } from "./commRoleMng/page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** id 로 단추 객체 글을 떼어 낸다 — `id: "…"` 부터 그 객체가 닫힐 때까지. */
function buttonSource(file: string, id: string, label: string): string {
  const src = readFileSync(new URL(file, import.meta.url), "utf8");
  const starts: number[] = [];
  for (let i = src.indexOf(`id: "${id}"`); i >= 0; i = src.indexOf(`id: "${id}"`, i + 1)) starts.push(i);
  return starts.map((i) => src.slice(i, src.indexOf("}", i))).find((x) => x.includes(`label: "${label}"`)) ?? "";
}

describe("고른 행에 일하는 화면 단추의 표시", () => {
  it.each([
    ["./commMenuMng/page.tsx", "btn_rowCancel", "행취소", "handleRowCancel"],
    ["./commRoleGrpMng/page.tsx", "btn_rowCancel", "행취소", "handleRowCancel"],
    ["./commUserMng/page.tsx", "btn_rolDel", "역할삭제", "handleRoleDel"],
    ["./commRoleMng/page.tsx", "btn_rowCancel", "행취소", "onRowCancel"],
  ])("%s [%s] 는 aiTarget selected 를 단다", (file, id, label, handler) => {
    const b = buttonSource(file, id, label);
    expect(b).toContain(`onClick: ${handler}`);
    expect(b).toContain('aiTarget: "selected"');
  });
});

describe("역할 관리 「역할 목록」 [행취소]", () => {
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

  const rows = [
    { __rowId: "r-1", ROLE_ID: "R1", ROLE_NM: "역할 하나", nativeeditor_status: "updated" },
    { __rowId: "r-2", ROLE_ID: "R2", ROLE_NM: "역할 둘", nativeeditor_status: "" },
  ];
  const render = async (selectedKey: string | null, onRowCancel = vi.fn()) => {
    const props = { rows, count: 2, selectedKey, isSearching: false, isSaving: false, onSelect: vi.fn(), onDataChange: vi.fn(), onRowCancel, view: "list", onViewChange: vi.fn(), mapNode: null };
    await act(async () =>
      root!.render(
        createElement(DmesUiProvider, null, createElement(TabPageContext.Provider, { value: { pageId: "mcm:csa/commRoleMng", serviceId: "", tabId: "rl" } }, createElement(RoleListPanel, props as never))),
      ),
    );
    await act(async () => new Promise((r) => setTimeout(r, 300)));
    return createScreenSession(() => screenOpsStore.get("rl"));
  };

  it("연 행을 대상으로 알리고, 고른 행이 없으면 누르지 않는다", async () => {
    let s = await render(null);
    expect(s.buttons().find((b) => b.label === "행취소")).toMatchObject({ acts: "고른 행에 일함" });
    expect(() => s.findButton("행취소")).toThrow("[행취소] 는 목록에서 고른(연) 행에 일합니다.");
    s = await render("r-1");
    const target = s.pressTarget(s.findButton("행취소"));
    expect(target).toMatchObject({ gridId: "roleList", rowKey: "r-1", row: { ROLE_ID: "R1", ROLE_NM: "역할 하나" } });
  });

  it("역할 목록에는 체크 칸이 없어 체크와 어긋날 수 없다 — 어긋남 거절은 shared screen_button_ai_target 이 본다", async () => {
    const s = await render("r-1");
    await expect(act(async () => void (await s.checkRows("roleList", ["r-2"], true)))).rejects.toThrow("체크 칸이 없는 목록입니다.");
    expect(s.pressTarget(s.findButton("행취소"))).toMatchObject({ rowKey: "r-1" });
  });
});
