/** @vitest-environment happy-dom */

// 권한 때문에 막힌 단추는 단추 목록에 까닭(disabledBy 「권한」)을 싣는다 — AI 가 「바꾼 칸이 없어서」 처럼 짐작하지 않게(13g A5, #26).
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GridPanel } from "../../src/components/grid";
import { PageLayout } from "../../src/layout";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { createScreenSession, screenOpsStore } from "../../src/screen-ops";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
// 저장 권한만 없는 사용자. rbac.state 로 불러오는 중·조회 오류를 흉내 낸다.
const rbac = vi.hoisted(() => ({ state: { isLoading: false, errorMessage: null as string | null } }));
vi.mock("../../src/portal-shell/use-user-button-rbac", () => ({
  useUserButtonRbac: () => rbac.state,
  canDoButton: (s: { isLoading: boolean; errorMessage: string | null }, _o: unknown, action?: string) => !s.isLoading && !s.errorMessage && action !== "save",
}));
// GridPanel 권한 조회 — pending 이면 끝나지 않는다(불러오는 중).
const perms = vi.hoisted(() => ({ pending: false }));

let root: Root;
let box: HTMLDivElement;
const session = () => createScreenSession(() => screenOpsStore.get("tp"));

function Notice() {
  return h(
    PageLayout,
    {
      title: "공지",
      objId: "notice",
      buttons: [
        { id: "btn_search", label: "조회", action: "search", onClick: () => {} },
        { id: "btn_save", label: "저장", action: "save", onClick: () => {} },
        { id: "btn_delete", label: "삭제", action: "delete", disabled: true, onClick: () => {} },
      ],
    } as never,
    h(GridPanel, { title: "첨부", usePermission: true, fetchPermissions: () => (perms.pending ? new Promise<string[]>(() => {}) : Promise.resolve(["btn_up"])), buttons: [{ id: "btn_up", label: "올리기", onClick: () => {} }, { id: "btn_rm", label: "지우기", onClick: () => {} }] } as never, h("div", null, "표")),
  );
}

async function mount() {
  box = document.createElement("div");
  document.body.appendChild(box);
  root = createRoot(box);
  await act(async () => root.render(h(MantineProvider, null, h(TabPageContext.Provider, { value: { pageId: "mcm:notice", serviceId: "", tabId: "tp" } }, h(Notice)))));
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
}
beforeEach(async () => {
  rbac.state = { isLoading: false, errorMessage: null };
  perms.pending = false;
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
});

describe("권한 막힘의 까닭", () => {
  it("denied_button_reason: 권한이 없어 막힌 단추만 disabledBy 「권한」 — 화면이 막은 단추는 까닭을 싣지 않는다", async () => {
    await mount();
    const list = session().buttons().map((b) => [b.label, b.disabled, b.disabledBy]);
    expect(list).toEqual([
      ["조회", false, undefined],
      ["저장", true, "권한"],
      ["삭제", true, undefined],
      ["올리기", false, undefined],
      ["지우기", true, "권한"],
    ]);
    expect(session().describe()?.buttons.find((b) => b.label === "저장")).toMatchObject({ disabled: true, disabledBy: "권한" });
  });

  it("denied_button_press_error: 권한 막힘 단추를 고르면 권한 때문이라고 알린다 — 예약한 값이 켤 수 없으므로 disabledOk 여도 같다", async () => {
    await mount();
    expect(() => session().findButton("저장")).toThrow("단추 「저장」는 권한이 없어 누를 수 없습니다(막힘: 권한).");
    expect(() => session().findButton("저장", { disabledOk: true })).toThrow("권한이 없어");
    // 화면이 막은 단추는 전과 같다.
    expect(() => session().findButton("삭제")).toThrow("단추 「삭제」는 지금 누를 수 없습니다(막힘).");
    expect(session().findButton("삭제", { disabledOk: true }).label).toBe("삭제");
  });

  it("denied_unknown_while_loading: 권한을 아직 모르면(불러오는 중·조회 오류) 막혔어도 「권한」 이라 하지 않는다", async () => {
    rbac.state = { isLoading: true, errorMessage: null };
    perms.pending = true;
    await mount();
    expect(session().buttons().map((b) => [b.label, b.disabled, b.disabledBy])).toEqual([
      ["조회", true, undefined],
      ["저장", true, undefined],
      ["삭제", true, undefined],
      ["올리기", true, undefined],
      ["지우기", true, undefined],
    ]);
    await act(async () => root.unmount());
    box.remove();
    rbac.state = { isLoading: false, errorMessage: "조회 오류" };
    await mount();
    expect(session().buttons().find((b) => b.label === "저장")).toMatchObject({ disabled: true });
    expect(session().buttons().find((b) => b.label === "저장")?.disabledBy).toBeUndefined();
  });
});
