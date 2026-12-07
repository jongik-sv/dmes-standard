/** @vitest-environment happy-dom */

// 권한 때문에 막힌 단추는 단추 목록에 까닭(disabledBy 「권한」)을 싣는다 — AI 가 「바꾼 칸이 없어서」 처럼 짐작하지 않게(13g A5, #26).
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GridPanel } from "../../src/components/grid";
import { PageLayout } from "../../src/layout";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { createScreenSession, screenOpsStore, useFormScreenOps } from "../../src/screen-ops";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
// 저장 권한만 없는 사용자. rbac.state 로 불러오는 중·조회 오류를 흉내 낸다. rbac.aiOff 는 AI 권한만 없는 액션(D48).
const rbac = vi.hoisted(() => ({ state: { isLoading: false, errorMessage: null as string | null }, aiOff: [] as string[] }));
vi.mock("../../src/portal-shell/use-user-button-rbac", () => ({
  useUserButtonRbac: () => rbac.state,
  canDoButton: (s: { isLoading: boolean; errorMessage: string | null }, _o: unknown, action?: string) => !s.isLoading && !s.errorMessage && action !== "save",
  canDoAiButton: (s: { isLoading: boolean; errorMessage: string | null }, _o: unknown, action?: string) =>
    !s.isLoading && !s.errorMessage && action !== "save" && !rbac.aiOff.includes(action ?? ""),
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

// AI 권한 시험 화면 — [신규]·[엑셀] 은 사람만 누를 수 있게 한다(rbac.aiOff).
function AiNotice() {
  return h(
    PageLayout,
    {
      title: "공지",
      objId: "notice",
      buttons: [
        { id: "btn_search", label: "조회", action: "search", onClick: () => {} },
        { id: "btn_new", label: "신규", action: "new", onClick: () => {} },
        { id: "btn_excel", label: "엑셀", action: "excel", onClick: () => {} },
        { id: "btn_save", label: "저장", action: "save", onClick: () => {} },
        { id: "btn_print", label: "출력", action: "print", disabled: true, onClick: () => {} },
      ],
    } as never,
    h(GridPanel, { title: "첨부", buttons: [{ id: "btn_up", label: "올리기", onClick: () => {} }] } as never, h("div", null, "표")),
  );
}

// 입력 폼이 있는 AI 권한 시험 화면 — newForm 이 [신규] 대신 폼의 새로 쓰기를 부르는 길.
function AiFormNotice() {
  useFormScreenOps({ formId: "noticeForm", title: "공지 입력", fields: [], values: null, recordKey: "신규", dirty: false, onChange: () => undefined, onNew: () => undefined });
  return h(AiNotice);
}

async function mount(view: () => ReturnType<typeof h> = Notice) {
  box = document.createElement("div");
  document.body.appendChild(box);
  root = createRoot(box);
  await act(async () => root.render(h(MantineProvider, null, h(TabPageContext.Provider, { value: { pageId: "mcm:notice", serviceId: "", tabId: "tp" } }, h(view)))));
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
}
beforeEach(async () => {
  rbac.state = { isLoading: false, errorMessage: null };
  rbac.aiOff = [];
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

describe("AI 권한 막힘(D48)", () => {
  const AI_TEXT = "AI 권한이 없어 누를 수 없습니다. 직접 눌러 주세요.";

  it("ai_denied_reason: AI 권한만 없는 단추는 도우미에게 막힘(disabledBy 「AI 권한」) — 사람 권한 막힘이 먼저, GridPanel 단추는 그대로", async () => {
    rbac.aiOff = ["new", "excel", "save", "print"];
    await mount(AiNotice);
    expect(session().buttons().map((b) => [b.label, b.disabled, b.disabledBy])).toEqual([
      ["조회", false, undefined],
      ["신규", true, "AI 권한"],
      ["엑셀", true, "AI 권한"],
      ["저장", true, "권한"],
      ["출력", true, "AI 권한"],
      ["올리기", false, undefined],
    ]);
    // 사람 화면의 단추는 그대로 눌린다.
    const excel = [...box.querySelectorAll("button")].find((b) => b.textContent === "엑셀") as HTMLButtonElement;
    expect(excel.disabled).toBe(false);
    expect(session().describe()?.newButtons).toEqual([]);
  });

  it("ai_denied_find: AI 권한 막힘 단추를 고르면 직접 누르라고 알린다 — disabledOk(값 예약 뒤)여도 같다", async () => {
    rbac.aiOff = ["excel"];
    await mount(AiNotice);
    expect(() => session().findButton("엑셀")).toThrow(AI_TEXT);
    expect(() => session().findButton("엑셀", { disabledOk: true })).toThrow("(막힘: AI 권한)");
    await expect(session().waitButton("엑셀")).rejects.toThrow(AI_TEXT);
    // 사람 권한 막힘은 전과 같은 글이다.
    expect(() => session().findButton("저장")).toThrow("권한이 없어 누를 수 없습니다(막힘: 권한)");
    expect(session().findButton("조회").label).toBe("조회");
  });

  it("ai_denied_press: 찾아 둔 단추의 AI 권한이 꺼졌으면 pressButton 도 누르지 않는다", async () => {
    let clicked = 0;
    function View() {
      return h(PageLayout, { title: "공지", objId: "notice", buttons: [{ id: "btn_excel", label: "엑셀", action: "excel", onClick: () => void (clicked += 1) }] } as never, h("div", null, "본문"));
    }
    await mount(View);
    const b = session().findButton("엑셀");
    expect(b.kind).toBe("confirm");
    // 확인 카드를 보는 사이 AI 권한이 꺼졌다 — 같은 화면이 다시 그려진다.
    rbac.aiOff = ["excel"];
    await act(async () => root.render(h(MantineProvider, null, h(TabPageContext.Provider, { value: { pageId: "mcm:notice", serviceId: "", tabId: "tp" } }, h(View)))));
    await expect(session().pressButton(b, { confirmed: true, stillValid: () => true, waitMs: 0 })).rejects.toThrow(AI_TEXT);
    expect(clicked).toBe(0);
  });

  it("ai_denied_new_form: AI 권한 없는 [신규] 는 newForm 이 누르지 않고 직접 누르라고 알린다", async () => {
    rbac.aiOff = ["new"];
    await mount(AiNotice);
    await expect(session().newForm(undefined)).rejects.toThrow(AI_TEXT);
    await expect(session().newForm("신규")).rejects.toThrow(AI_TEXT);
  });

  it("ai_denied_new_form_via_form: 입력 폼이 있어도 AI 권한 없는 [신규] 면 폼 새로 쓰기를 시작하지 않는다", async () => {
    rbac.aiOff = ["new"];
    await mount(AiFormNotice);
    await expect(session().newForm(undefined)).rejects.toThrow(AI_TEXT);
    await expect(session().newForm("noticeForm")).rejects.toThrow(AI_TEXT);
  });

  it("ai_denied_unknown_while_loading: 권한을 모르면(불러오는 중) AI 권한 막힘이라 하지 않는다", async () => {
    rbac.state = { isLoading: true, errorMessage: null };
    rbac.aiOff = ["excel"];
    await mount(AiNotice);
    expect(session().buttons().find((b) => b.label === "엑셀")).toMatchObject({ disabled: true });
    expect(session().buttons().find((b) => b.label === "엑셀")?.disabledBy).toBeUndefined();
  });
});
