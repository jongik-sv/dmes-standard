/** @vitest-environment happy-dom */
/**
 * 화면 메시지 버스 — AI 가 단추를 누른 뒤 화면이 띄운 글을 읽고, 채팅에서 확인받은 누름이면 첫 확인 창 하나에만 답한다.
 */
import { act, createElement, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MessageProvider, useMessage, type ShowMessageParams } from "../../src/components/message-provider";
import { ErrorModal } from "../../src/layout/ErrorModal";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { createScreenMessageBus, installNativeDialogBridge, screenMessages } from "../../src/screen-ops/message-bus";
import { dmesTheme } from "../../src/ui-provider/theme";
import { renderWithMantine, rerender } from "./mantine-test-utils";

const stops: Array<() => void> = [];
const listen = (bus: Pick<typeof screenMessages, "listen">, opts: Partial<Parameters<typeof screenMessages.listen>[0]> = {}) => {
  const h = bus.listen({ confirm: false, until: Date.now() + 10_000, stillValid: () => true, ...opts });
  stops.push(h.stop);
  return h;
};

// 자동 답은 사람이 누를 때처럼 다음 차례(setTimeout 0)에 부른다.
const tick = () => new Promise((res) => setTimeout(res, 0));

afterEach(() => {
  stops.splice(0).forEach((s) => s());
});

describe("screenMessages 버스", () => {
  it("collects_messages_while_listening", () => {
    const bus = createScreenMessageBus();
    const h = listen(bus);
    expect(bus.note({ type: "info", text: "저장했습니다" })).toBe(false);
    expect(h.take()).toEqual([{ type: "info", text: "저장했습니다", at: expect.any(Number) }]);
  });

  it("take 는 지금까지 모은 글 전체를 돌려준다(비우지 않는다)", () => {
    const bus = createScreenMessageBus();
    const h = listen(bus);
    bus.note({ type: "info", text: "하나" });
    expect(h.take().map((m) => m.text)).toEqual(["하나"]);
    bus.note({ type: "success", text: "둘" });
    expect(h.take().map((m) => m.text)).toEqual(["하나", "둘"]);
  });

  it("stop 뒤 글은 모으지 않고, 듣는 것이 없으면 note 는 false", () => {
    const bus = createScreenMessageBus();
    const h = bus.listen({ confirm: true, until: Date.now() + 10_000, stillValid: () => true });
    h.stop();
    const answer = vi.fn();
    expect(bus.note({ type: "confirm", text: "삭제하시겠습니까?", answer })).toBe(false);
    expect(answer).not.toHaveBeenCalled();
    expect(h.take()).toEqual([]);
  });

  it("answers_only_first_confirm", async () => {
    const bus = createScreenMessageBus();
    const h = listen(bus, { confirm: true });
    const first = vi.fn();
    const second = vi.fn();
    expect(bus.note({ type: "confirm", text: "저장하시겠습니까?", answer: first })).toBe(true);
    expect(bus.note({ type: "confirm", text: "한 번 더?", answer: second })).toBe(false);
    expect(first).not.toHaveBeenCalled();
    await tick();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    const got = h.take();
    expect(got.map((m) => m.text)).toEqual(["저장하시겠습니까?", "한 번 더?"]);
    expect(got[0].answered).toBe("yes");
    expect(got[1].answered).toBeUndefined();
  });

  it("답 안에서 다시 띄운 확인 창에는 답하지 않는다", async () => {
    const bus = createScreenMessageBus();
    const h = listen(bus, { confirm: true });
    const nested = vi.fn();
    const first = vi.fn(() => {
      expect(bus.note({ type: "confirm", text: "정말요?", answer: nested })).toBe(false);
    });
    expect(bus.note({ type: "confirm", text: "삭제하시겠습니까?", answer: first })).toBe(true);
    await tick();
    await tick();
    expect(first).toHaveBeenCalledTimes(1);
    expect(nested).not.toHaveBeenCalled();
    expect(h.take().map((m) => [m.text, m.answered])).toEqual([
      ["삭제하시겠습니까?", "yes"],
      ["정말요?", undefined],
    ]);
  });

  it("no_answer_after_until", async () => {
    const bus = createScreenMessageBus();
    const h = listen(bus, { confirm: true, until: Date.now() - 1 });
    const answer = vi.fn();
    expect(bus.note({ type: "confirm", text: "저장하시겠습니까?", answer })).toBe(false);
    await tick();
    expect(answer).not.toHaveBeenCalled();
    expect(h.take()).toHaveLength(1);
  });

  it("no_answer_when_invalid", async () => {
    const bus = createScreenMessageBus();
    const h = listen(bus, { confirm: true, stillValid: () => false });
    const answer = vi.fn();
    expect(bus.note({ type: "confirm", text: "저장하시겠습니까?", answer })).toBe(false);
    await tick();
    expect(answer).not.toHaveBeenCalled();
    expect(h.take()).toHaveLength(1);
  });

  it("no_answer_without_confirm_flag", async () => {
    const bus = createScreenMessageBus();
    const h = listen(bus, { confirm: false });
    const answer = vi.fn();
    expect(bus.note({ type: "confirm", text: "저장하시겠습니까?", answer })).toBe(false);
    await tick();
    expect(answer).not.toHaveBeenCalled();
    expect(h.take()).toHaveLength(1);
  });

  it("stopAnswering 뒤에는 답하지 않고 글은 계속 모은다", async () => {
    const bus = createScreenMessageBus();
    const h = listen(bus, { confirm: true });
    h.stopAnswering();
    const answer = vi.fn();
    expect(bus.note({ type: "confirm", text: "저장하시겠습니까?", answer })).toBe(false);
    await tick();
    expect(answer).not.toHaveBeenCalled();
    expect(h.take()).toEqual([expect.objectContaining({ type: "confirm", text: "저장하시겠습니까?" })]);
    expect(h.take()[0].answered).toBeUndefined();
  });

  it("stillValid 가 던지면 false 로 보고, 오류는 밖으로 나가지 않는다", async () => {
    const bus = createScreenMessageBus();
    const h = listen(bus, {
      confirm: true,
      stillValid: () => {
        throw new Error("탭 없음");
      },
    });
    const answer = vi.fn();
    expect(bus.note({ type: "confirm", text: "저장하시겠습니까?", answer })).toBe(false);
    await tick();
    expect(answer).not.toHaveBeenCalled();
    expect(h.take()).toHaveLength(1);
  });

  it("onConfirm 이 없는 확인 창에는 답하지 않는다", async () => {
    const bus = createScreenMessageBus();
    const h = listen(bus, { confirm: true });
    expect(bus.note({ type: "confirm", text: "저장하시겠습니까?" })).toBe(false);
    const answer = vi.fn();
    // 답할 권한은 남아 있다.
    expect(bus.note({ type: "confirm", text: "저장하시겠습니까?", answer })).toBe(true);
    await tick();
    expect(answer).toHaveBeenCalledTimes(1);
    expect(h.take().map((m) => m.answered)).toEqual([undefined, "yes"]);
  });

  it("답할 수 있는 듣기가 둘이면 나중에 들은 쪽이 답한다", async () => {
    const bus = createScreenMessageBus();
    const older = listen(bus, { confirm: true });
    const newer = listen(bus, { confirm: true });
    const answer = vi.fn();
    expect(bus.note({ type: "confirm", text: "삭제하시겠습니까?", answer })).toBe(true);
    await tick();
    expect(answer).toHaveBeenCalledTimes(1);
    expect(newer.take()[0].answered).toBe("yes");
    expect(older.take()[0].answered).toBeUndefined();
    // 앞 듣기는 아직 답할 수 있다.
    const next = vi.fn();
    expect(bus.note({ type: "confirm", text: "한 번 더?", answer: next })).toBe(true);
    await tick();
    expect(next).toHaveBeenCalledTimes(1);
    expect(older.take()[1].answered).toBe("yes");
  });

  it("other_tab_confirm_not_answered: 듣는 탭과 다른 탭이 띄운 확인 창에는 답하지 않는다. 탭을 모르는 창은 전처럼 답한다", async () => {
    const bus = createScreenMessageBus();
    const h = listen(bus, { confirm: true, tabId: "t1" });
    const other = vi.fn();
    expect(bus.note({ type: "confirm", text: "삭제하시겠습니까?", answer: other, tabId: "t2" })).toBe(false);
    await tick();
    expect(other).not.toHaveBeenCalled();
    const same = vi.fn();
    expect(bus.note({ type: "confirm", text: "저장하시겠습니까?", answer: same, tabId: "t1" })).toBe(true);
    await tick();
    expect(same).toHaveBeenCalledTimes(1);
    expect(h.take().map((m) => m.answered)).toEqual([undefined, "yes"]);
    const plain = createScreenMessageBus();
    listen(plain, { confirm: true, tabId: "t1" });
    const unknown = vi.fn();
    expect(plain.note({ type: "confirm", text: "저장하시겠습니까?", answer: unknown })).toBe(true);
  });

  it("pressing: 한도 안이고 stillValid 가 참인 듣기가 있을 때만 참", () => {
    const bus = createScreenMessageBus();
    expect(bus.pressing()).toBe(false);
    const h = bus.listen({ confirm: false, until: Date.now() + 10_000, stillValid: () => true });
    expect(bus.pressing()).toBe(true);
    h.stop();
    expect(bus.pressing()).toBe(false);
    const late = bus.listen({ confirm: false, until: Date.now() - 1, stillValid: () => true });
    expect(bus.pressing()).toBe(false);
    late.stop();
    const gone = bus.listen({ confirm: true, until: Date.now() + 10_000, stillValid: () => false });
    expect(bus.pressing()).toBe(false);
    gone.stop();
    const broken = bus.listen({ confirm: true, until: Date.now() + 10_000, stillValid: () => { throw new Error("x"); } });
    expect(bus.pressing()).toBe(false);
    broken.stop();
  });

  it("screenMessages 는 globalThis 에 하나다", () => {
    expect((globalThis as Record<string, unknown>).__dkOasisScreenMessages__).toBe(screenMessages);
  });
});

describe("화면 부품이 버스에 글을 남긴다", () => {
  it("error_modal_reaches_bus", () => {
    const h = listen(screenMessages);
    const r = renderWithMantine(createElement(ErrorModal, { message: "논리명을 입력하세요", onClose: () => {} }));
    expect(h.take()).toEqual([{ type: "error", text: "논리명을 입력하세요", at: expect.any(Number) }]);
    r.unmount();
  });

  it("StrictMode 의 effect 두 번에도 같은 오류 글은 한 번만 남는다", () => {
    const h = listen(screenMessages);
    // StrictMode 가 뿌리에 있어야 effect 를 두 번 돌린다(MantineProvider 안쪽이면 안 돌린다).
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    act(() =>
      root.render(
        createElement(StrictMode, null, createElement(MantineProvider, { theme: dmesTheme }, createElement(ErrorModal, { message: "논리명을 입력하세요", onClose: () => {} }))),
      ),
    );
    expect(h.take().map((m) => m.text)).toEqual(["논리명을 입력하세요"]);
    act(() => root.unmount());
  });

  it("닫은 뒤 같은 글이 다시 뜨거나 글이 바뀌면 또 남긴다", () => {
    const h = listen(screenMessages);
    const r = renderWithMantine(createElement(ErrorModal, { message: "가", onClose: () => {} }));
    rerender(r, createElement(ErrorModal, { message: "나", onClose: () => {} }));
    rerender(r, createElement(ErrorModal, { message: null, onClose: () => {} }));
    rerender(r, createElement(ErrorModal, { message: "나", onClose: () => {} }));
    expect(h.take().map((m) => m.text)).toEqual(["가", "나", "나"]);
    r.unmount();
  });

  const mountProvider = () => {
    let show: ((p: ShowMessageParams) => void) | null = null;
    function Consumer() {
      show = useMessage().showMessage;
      return null;
    }
    const r = renderWithMantine(createElement(MessageProvider, null, createElement(Consumer)));
    return { r, show: (p: ShowMessageParams) => act(() => show!(p)) };
  };
  // 모달은 열림 전환이 끝나야 DOM 에 나타난다.
  const settle = () => act(async () => void (await new Promise((res) => setTimeout(res, 400))));

  it("provider_skips_modal_when_answered", async () => {
    const h = listen(screenMessages, { confirm: true });
    const { r, show } = mountProvider();
    const onConfirm = vi.fn();
    show({ title: "확인", message: "선택한 행을 삭제하시겠습니까?", alertType: "confirm", onConfirm });
    await settle();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).not.toContain("선택한 행을 삭제하시겠습니까?");
    expect(h.take()).toEqual([{ type: "confirm", text: "선택한 행을 삭제하시겠습니까?", at: expect.any(Number), answered: "yes" }]);
    r.unmount();
  });

  it("provider_other_tab_not_answered: 다른 탭 화면이 띄운 확인 창은 대상 탭이 보여도 답하지 않는다", async () => {
    const h = listen(screenMessages, { confirm: true, tabId: "t1" });
    const shows: Record<string, (p: ShowMessageParams) => void> = {};
    function Screen({ tab }: { tab: string }) {
      shows[tab] = useMessage().showMessage;
      return null;
    }
    const inTab = (tab: string) => createElement(TabPageContext.Provider, { key: tab, value: { pageId: `m:${tab}`, serviceId: "", tabId: tab } }, createElement(Screen, { tab }));
    const r = renderWithMantine(createElement(MessageProvider, null, inTab("t1"), inTab("t2")));
    const other = vi.fn();
    act(() => shows.t2({ title: "확인", message: "다른 탭 삭제하시겠습니까?", alertType: "confirm", onConfirm: other }));
    await settle();
    expect(other).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("다른 탭 삭제하시겠습니까?");
    expect(h.take()).toEqual([{ type: "confirm", text: "다른 탭 삭제하시겠습니까?", at: expect.any(Number) }]);
    r.unmount();
    const again = listen(screenMessages, { confirm: true, tabId: "t1" });
    const r2 = renderWithMantine(createElement(MessageProvider, null, inTab("t1")));
    const mine = vi.fn();
    act(() => shows.t1({ title: "확인", message: "이 탭 저장하시겠습니까?", alertType: "confirm", onConfirm: mine }));
    await settle();
    expect(mine).toHaveBeenCalledTimes(1);
    expect(again.take().map((m) => m.answered)).toEqual(["yes"]);
    r2.unmount();
  });

  it("자동 답은 showMessage 뒤 화면 코드가 끝난 다음에 onConfirm 을 부른다", async () => {
    listen(screenMessages, { confirm: true });
    const order: string[] = [];
    let show: ((p: ShowMessageParams) => void) | null = null;
    function Screen() {
      show = useMessage().showMessage;
      return null;
    }
    const r = renderWithMantine(createElement(MessageProvider, null, createElement(Screen)));
    act(() => {
      show!({ title: "확인", message: "저장하시겠습니까?", alertType: "confirm", onConfirm: () => order.push("onConfirm") });
      order.push("화면 다음 줄");
    });
    await settle();
    expect(order).toEqual(["화면 다음 줄", "onConfirm"]);
    r.unmount();
  });

  it("듣는 것이 없으면 확인 창이 그대로 뜬다", async () => {
    const { r, show } = mountProvider();
    const onConfirm = vi.fn();
    show({ title: "확인", message: "선택한 행을 삭제하시겠습니까?", alertType: "confirm", onConfirm });
    await settle();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("선택한 행을 삭제하시겠습니까?");
    r.unmount();
  });

  it("pressing_info_becomes_toast: AI 가 누르는 중 info·success 는 모달 대신 토스트, callback 은 다음 차례", async () => {
    const shown = vi.spyOn(notifications, "show");
    const h = listen(screenMessages);
    const { r, show } = mountProvider();
    const callback = vi.fn();
    show({ message: "1건 저장 되었습니다.", callback });
    show({ message: "역할그룹이 2건 저장 되었습니다.", alertType: "success", toastDuration: 2000 });
    await settle();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(shown).toHaveBeenCalledTimes(2);
    // 사람이 결과를 읽을 틈을 둔다 — 정한 값이 없으면 6초.
    expect(shown.mock.calls[0][0]).toMatchObject({ message: "1건 저장 되었습니다.", autoClose: 6000 });
    expect(shown.mock.calls[1][0]).toMatchObject({ autoClose: 2000 });
    expect(callback).toHaveBeenCalledTimes(1);
    expect(h.take().map((m) => [m.type, m.text])).toEqual([
      ["info", "1건 저장 되었습니다."],
      ["success", "역할그룹이 2건 저장 되었습니다."],
    ]);
    shown.mockRestore();
    r.unmount();
  });

  it("pressing_warning_error_become_notices: 누르는 중 warning 은 8초 알림, error 는 닫을 때까지 남는 알림", async () => {
    const shown = vi.spyOn(notifications, "show");
    const h = listen(screenMessages);
    const { r, show } = mountProvider();
    const callback = vi.fn();
    show({ message: "선택된 Role 그룹이 없습니다.", alertType: "warning", callback });
    show({ message: "저장 실패", alertType: "error" });
    await settle();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(shown).toHaveBeenCalledTimes(2);
    expect(shown.mock.calls[0][0]).toMatchObject({ message: "선택된 Role 그룹이 없습니다.", color: "orange", autoClose: 8000 });
    expect(shown.mock.calls[1][0]).toMatchObject({ message: "저장 실패", color: "danger", autoClose: false });
    expect(callback).toHaveBeenCalledTimes(1);
    expect(h.take().map((m) => [m.type, m.text])).toEqual([
      ["warning", "선택된 Role 그룹이 없습니다."],
      ["error", "저장 실패"],
    ]);
    shown.mockRestore();
    r.unmount();
  });

  it("pressing_confirm_still_modal: 누르는 중이라도 답하지 않은 확인 창(버리는 경고)은 모달 그대로", async () => {
    const shown = vi.spyOn(notifications, "show");
    listen(screenMessages, { confirm: true });
    const { r, show } = mountProvider();
    show({ title: "확인", message: "고친 내용을 버리고 새로 작성하시겠습니까?", alertType: "confirm", onConfirm: () => {} });
    await settle();
    expect(shown).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("고친 내용을 버리고 새로 작성하시겠습니까?");
    shown.mockRestore();
    r.unmount();
  });

  it("not_pressing_warning_stays_modal: 듣는 것이 없으면 warning·error 는 모달 그대로", async () => {
    const shown = vi.spyOn(notifications, "show");
    const { r, show } = mountProvider();
    show({ message: "사용자ID 를 입력하세요.", alertType: "warning" });
    await settle();
    expect(shown).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("사용자ID 를 입력하세요.");
    shown.mockRestore();
    r.unmount();
  });

  it("pressing_error_modal_becomes_notice: 누르는 중 ErrorModal 은 모달 없이 남는 알림을 띄우고 닫은 것처럼 onClose 를 부른다", async () => {
    const shown = vi.spyOn(notifications, "show");
    const h = listen(screenMessages);
    const onClose = vi.fn();
    const r = renderWithMantine(createElement(ErrorModal, { message: "선택된 Role 그룹이 없습니다.", onClose }));
    await settle();
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(shown).toHaveBeenCalledTimes(1);
    expect(shown.mock.calls[0][0]).toMatchObject({ message: "선택된 Role 그룹이 없습니다.", color: "danger", autoClose: false });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(h.take().map((m) => [m.type, m.text])).toEqual([["error", "선택된 Role 그룹이 없습니다."]]);
    shown.mockRestore();
    r.unmount();
  });

  it("not_pressing_error_modal_stays: 듣는 것이 없으면 ErrorModal 은 모달 그대로", async () => {
    const shown = vi.spyOn(notifications, "show");
    const onClose = vi.fn();
    const r = renderWithMantine(createElement(ErrorModal, { message: "저장 실패", onClose }));
    await settle();
    expect(shown).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("저장 실패");
    shown.mockRestore();
    r.unmount();
  });

  it("not_pressing_info_stays_modal: 듣는 것이 없으면 info 는 모달 그대로", async () => {
    const shown = vi.spyOn(notifications, "show");
    const { r, show } = mountProvider();
    show({ message: "1건 저장 되었습니다." });
    await settle();
    expect(shown).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("1건 저장 되었습니다.");
    shown.mockRestore();
    r.unmount();
  });

  it("토스트도 버스에 남는다", () => {
    const h = listen(screenMessages);
    const { r, show } = mountProvider();
    show({ message: "저장되었습니다.", alertType: "success", toast: true });
    expect(h.take()).toEqual([{ type: "success", text: "저장되었습니다.", at: expect.any(Number) }]);
    r.unmount();
  });
});

describe("브라우저 기본 확인 창 잇기", () => {
  const setup = () => {
    const confirm = vi.fn(() => false);
    const alert = vi.fn();
    const win = { confirm, alert } as unknown as Window;
    const uninstall = installNativeDialogBridge(win);
    stops.push(uninstall);
    return { win, confirm, alert };
  };

  it("native_confirm_answered_when_armed", () => {
    const { win, confirm } = setup();
    const h = listen(screenMessages, { confirm: true });
    expect(win.confirm("저장하시겠습니까?")).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(h.take()).toEqual([{ type: "confirm", text: "저장하시겠습니까?", at: expect.any(Number), answered: "yes" }]);
  });

  it("native_confirm_falls_through_when_not_armed", () => {
    const { win, confirm } = setup();
    listen(screenMessages, { confirm: false });
    expect(win.confirm("저장하시겠습니까?")).toBe(false);
    expect(confirm).toHaveBeenCalledWith("저장하시겠습니까?");
  });

  it("native_second_confirm_not_answered", () => {
    const { win, confirm } = setup();
    listen(screenMessages, { confirm: true });
    expect(win.confirm("첫째")).toBe(true);
    expect(win.confirm("둘째")).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("native_alert_noted_and_still_shown", () => {
    const { win, alert } = setup();
    const h = listen(screenMessages);
    win.alert("저장되었습니다.");
    expect(h.take()).toEqual([{ type: "info", text: "저장되었습니다.", at: expect.any(Number) }]);
    expect(alert).toHaveBeenCalledWith("저장되었습니다.");
  });

  it("native_discard_confirm_not_answered_and_keeps_chance", () => {
    const { win, confirm } = setup();
    const h = listen(screenMessages, { confirm: true });
    expect(win.confirm("작성 중인 내용을 버리시겠습니까?")).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(win.confirm("저장하시겠습니까?")).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(h.take().map((m) => m.answered)).toEqual(["shown", "yes"]);
  });

  it("note_discard_confirm_not_answered_and_keeps_chance", async () => {
    const h = listen(screenMessages, { confirm: true });
    const a = vi.fn();
    expect(screenMessages.note({ type: "confirm", text: "저장하지 않은 변경이 사라집니다.", answer: a })).toBe(false);
    expect(screenMessages.note({ type: "confirm", text: "저장하시겠습니까?", answer: a })).toBe(true);
    await tick();
    expect(a).toHaveBeenCalledTimes(1);
    expect(h.take().map((m) => m.answered)).toEqual(["shown", "yes"]);
  });

  it("native_confirm_expired_until_falls_through", () => {
    const { win, confirm } = setup();
    listen(screenMessages, { confirm: true, until: Date.now() - 1 });
    expect(win.confirm("저장하시겠습니까?")).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it("uninstall_restores_original_and_is_idempotent", () => {
    const confirm = vi.fn(() => false);
    const alert = vi.fn();
    const win = { confirm, alert } as unknown as Window;
    const u = installNativeDialogBridge(win);
    expect(win.confirm).not.toBe(confirm);
    u();
    expect(win.confirm).toBe(confirm);
    expect(win.alert).toBe(alert);
    const again = installNativeDialogBridge(win);
    u(); // 두 번째 해제는 새 설치를 건드리지 않는다.
    expect(win.confirm).not.toBe(confirm);
    again();
    expect(win.confirm).toBe(confirm);
  });

  it("install_twice_once", () => {
    const confirm = vi.fn(() => false);
    const win = { confirm, alert: vi.fn() } as unknown as Window;
    const u1 = installNativeDialogBridge(win);
    const u2 = installNativeDialogBridge(win);
    stops.push(u1, u2);
    const h = listen(screenMessages, { confirm: true });
    expect(win.confirm("x")).toBe(true);
    expect(h.take()).toHaveLength(1);
    u1();
    expect(win.confirm("y")).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    u2();
  });
});
