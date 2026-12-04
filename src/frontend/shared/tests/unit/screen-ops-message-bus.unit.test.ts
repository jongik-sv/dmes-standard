/** @vitest-environment happy-dom */
/**
 * 화면 메시지 버스 — AI 가 단추를 누른 뒤 화면이 띄운 글을 읽고, 채팅에서 확인받은 누름이면 첫 확인 창 하나에만 답한다.
 */
import { act, createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MessageProvider, useMessage, type ShowMessageParams } from "../../src/components/message-provider";
import { ErrorModal } from "../../src/layout/ErrorModal";
import { createScreenMessageBus, screenMessages } from "../../src/screen-ops/message-bus";
import { renderWithMantine } from "./mantine-test-utils";

const stops: Array<() => void> = [];
const listen = (bus: Pick<typeof screenMessages, "listen">, opts: Partial<Parameters<typeof screenMessages.listen>[0]> = {}) => {
  const h = bus.listen({ confirm: false, until: Date.now() + 10_000, stillValid: () => true, ...opts });
  stops.push(h.stop);
  return h;
};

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

  it("answers_only_first_confirm", () => {
    const bus = createScreenMessageBus();
    const h = listen(bus, { confirm: true });
    const first = vi.fn();
    const second = vi.fn();
    expect(bus.note({ type: "confirm", text: "저장하시겠습니까?", answer: first })).toBe(true);
    expect(bus.note({ type: "confirm", text: "한 번 더?", answer: second })).toBe(false);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    const got = h.take();
    expect(got.map((m) => m.text)).toEqual(["저장하시겠습니까?", "한 번 더?"]);
    expect(got[0].answered).toBe("yes");
    expect(got[1].answered).toBeUndefined();
  });

  it("답 안에서 다시 띄운 확인 창에는 답하지 않는다", () => {
    const bus = createScreenMessageBus();
    const h = listen(bus, { confirm: true });
    const nested = vi.fn();
    const first = vi.fn(() => {
      expect(bus.note({ type: "confirm", text: "정말요?", answer: nested })).toBe(false);
    });
    expect(bus.note({ type: "confirm", text: "삭제하시겠습니까?", answer: first })).toBe(true);
    expect(first).toHaveBeenCalledTimes(1);
    expect(nested).not.toHaveBeenCalled();
    expect(h.take().map((m) => [m.text, m.answered])).toEqual([
      ["삭제하시겠습니까?", "yes"],
      ["정말요?", undefined],
    ]);
  });

  it("no_answer_after_until", () => {
    const bus = createScreenMessageBus();
    const h = listen(bus, { confirm: true, until: Date.now() - 1 });
    const answer = vi.fn();
    expect(bus.note({ type: "confirm", text: "저장하시겠습니까?", answer })).toBe(false);
    expect(answer).not.toHaveBeenCalled();
    expect(h.take()).toHaveLength(1);
  });

  it("no_answer_when_invalid", () => {
    const bus = createScreenMessageBus();
    const h = listen(bus, { confirm: true, stillValid: () => false });
    const answer = vi.fn();
    expect(bus.note({ type: "confirm", text: "저장하시겠습니까?", answer })).toBe(false);
    expect(answer).not.toHaveBeenCalled();
    expect(h.take()).toHaveLength(1);
  });

  it("no_answer_without_confirm_flag", () => {
    const bus = createScreenMessageBus();
    const h = listen(bus, { confirm: false });
    const answer = vi.fn();
    expect(bus.note({ type: "confirm", text: "저장하시겠습니까?", answer })).toBe(false);
    expect(answer).not.toHaveBeenCalled();
    expect(h.take()).toHaveLength(1);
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

  it("듣는 것이 없으면 확인 창이 그대로 뜬다", async () => {
    const { r, show } = mountProvider();
    const onConfirm = vi.fn();
    show({ title: "확인", message: "선택한 행을 삭제하시겠습니까?", alertType: "confirm", onConfirm });
    await settle();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("선택한 행을 삭제하시겠습니까?");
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
