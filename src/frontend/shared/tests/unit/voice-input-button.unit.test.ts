/** @vitest-environment happy-dom */
import { act, createElement, createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VoiceInputButton, speechErrorText, type VoiceInputButtonHandle, type VoiceInputButtonProps } from "../../src/components/voice-input";
import { Button } from "../../src/components/form/Button";
import { TabPageContext } from "../../src/portal-shell/tab-page-context";
import { createScreenSession, screenOpsStore } from "../../src/screen-ops";
import { renderWithMantine, rerender, type Rendered } from "./mantine-test-utils";

/** 가짜 음성 인식 — 만든 것을 모아 두고 시험이 결과·오류·끝을 직접 낸다. */
class FakeRecognition {
  static made: FakeRecognition[] = [];
  lang = "";
  interimResults = false;
  continuous = true;
  maxAlternatives = 0;
  onstart: (() => void) | null = null;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  langAtStart: string | null = null;
  start = vi.fn(() => {
    this.langAtStart = this.lang;
  });
  stop = vi.fn();
  abort = vi.fn();
  constructor() {
    FakeRecognition.made.push(this);
  }
  /** 결과를 낸다. parts: [글, 확정?]. */
  result(...parts: [string, boolean][]) {
    const results = parts.map(([t, isFinal]) => Object.assign([{ transcript: t }], { isFinal }));
    act(() => this.onresult?.({ results }));
  }
  error(code: string) {
    act(() => this.onerror?.({ error: code }));
  }
  end() {
    act(() => this.onend?.());
  }
}
const last = () => FakeRecognition.made[FakeRecognition.made.length - 1];

let r: Rendered | null = null;
beforeEach(() => {
  FakeRecognition.made = [];
});
afterEach(() => {
  r?.unmount();
  r = null;
  delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
  delete (window as unknown as Record<string, unknown>).SpeechRecognition;
});

const support = () => Object.assign(window, { webkitSpeechRecognition: FakeRecognition });
const show = (over: Partial<VoiceInputButtonProps> = {}) => {
  const p: VoiceInputButtonProps = { onInterim: vi.fn(), onFinal: vi.fn(), ...over };
  r = renderWithMantine(createElement(VoiceInputButton, p));
  return p;
};
const btn = () => document.querySelector('[data-testid="voice-input-button"]') as HTMLButtonElement | null;
const click = () => act(() => void btn()?.dispatchEvent(new MouseEvent("click", { bubbles: true })));

describe("VoiceInputButton", () => {
  it("음성 인식이 없는 브라우저에서는 그리지 않는다", () => {
    show();
    expect(btn()).toBeNull();
  });

  it("누르면 ko-KR·중간 글·한 번 말하기로 듣기 시작하고 단추가 바뀐다", () => {
    support();
    const p = show({ onStart: vi.fn() });
    expect(btn()?.getAttribute("aria-label")).toBe("음성으로 입력");
    expect(btn()?.title).toBe("음성으로 입력");
    click();
    const rec = last();
    expect(rec.start).toHaveBeenCalledTimes(1);
    expect(rec.langAtStart).toBe("ko-KR");
    expect(rec.interimResults).toBe(true);
    expect(rec.continuous).toBe(false);
    expect(p.onStart).toHaveBeenCalledTimes(1);
    // 이름은 그대로, 누름 상태로 듣는 중을 알린다. 말풍선 글만 바뀐다.
    expect(btn()?.getAttribute("aria-label")).toBe("음성으로 입력");
    expect(btn()?.title).toBe("음성 입력 멈추기");
    expect(btn()?.getAttribute("aria-pressed")).toBe("true");
    expect(btn()?.dataset.listening).toBe("true");
  });

  it("lang 을 주면 그 언어로 듣는다", () => {
    support();
    show({ lang: "en-US" });
    click();
    expect(last().langAtStart).toBe("en-US");
  });

  it("중간 결과는 onInterim, 확정 결과는 onFinal 로 넘긴다", () => {
    support();
    const p = show();
    click();
    const rec = last();
    rec.result(["재고", false]);
    expect(p.onInterim).toHaveBeenLastCalledWith("재고");
    rec.result(["재고 조회", false]);
    expect(p.onInterim).toHaveBeenLastCalledWith("재고 조회");
    rec.result(["재고 조회해 줘", true]);
    expect(p.onFinal).toHaveBeenCalledWith("재고 조회해 줘");
    rec.end();
    expect(p.onFinal).toHaveBeenCalledTimes(1);
    expect(btn()?.getAttribute("aria-pressed")).toBe("false");
  });

  it("확정 없이 끝나면 마지막 중간 글을 onFinal 로 준다", () => {
    support();
    const p = show();
    click();
    last().result(["반가워", false]);
    last().end();
    expect(p.onFinal).toHaveBeenCalledWith("반가워");
  });

  it("not-allowed 오류는 한국어 한 줄로 onError 에 준다. aborted 는 알리지 않는다", () => {
    support();
    const onError = vi.fn();
    show({ onError });
    click();
    last().error("aborted");
    expect(onError).not.toHaveBeenCalled();
    last().error("not-allowed");
    expect(onError).toHaveBeenCalledWith("마이크 권한이 없습니다. 브라우저 주소창의 마이크 권한을 허용하세요");
  });

  it("onError 가 없으면 오류를 단추 말풍선으로 보인다", () => {
    support();
    show();
    click();
    last().error("no-speech");
    last().end();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("말소리를 듣지 못했습니다");
  });

  it("network·not-allowed 같은 오류 뒤에는 남은 중간 글을 확정하지 않는다", () => {
    support();
    const p = show({ onError: vi.fn() });
    click();
    last().result(["재고", false]);
    last().error("network");
    last().end();
    expect(p.onFinal).not.toHaveBeenCalled();
  });

  it("start() 가 던지면 오류를 알리고 듣지 않는 상태로 남는다", () => {
    support();
    const onError = vi.fn();
    const onStart = vi.fn();
    show({ onError, onStart });
    const Throwing = class extends FakeRecognition {
      start = vi.fn(() => {
        throw Object.assign(new Error("busy"), { name: "InvalidStateError" });
      });
    };
    Object.assign(window, { webkitSpeechRecognition: Throwing });
    click();
    expect(onError).toHaveBeenCalledWith("음성 인식 오류: InvalidStateError");
    expect(onStart).not.toHaveBeenCalled();
    expect(btn()?.getAttribute("aria-pressed")).toBe("false");
  });

  it("stop() 이 던져도 끝을 알린다(onEnd)", () => {
    support();
    const onEnd = vi.fn();
    show({ onEnd });
    click();
    last().stop.mockImplementation(() => {
      throw new Error("gone");
    });
    click();
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(last().abort).toHaveBeenCalled();
    expect(btn()?.getAttribute("aria-pressed")).toBe("false");
  });

  it("오류 코드를 한국어로 바꾼다", () => {
    expect(speechErrorText("no-speech")).toBe("말소리를 듣지 못했습니다");
    expect(speechErrorText("network")).toBe("음성 인식 서버에 연결하지 못했습니다");
    expect(speechErrorText("audio-capture")).toBe("마이크를 찾지 못했습니다");
    expect(speechErrorText("bad-grammar")).toBe("음성 인식 오류: bad-grammar");
  });

  it("다시 누르면 stop() 으로 멈춘다", () => {
    support();
    show();
    click();
    click();
    expect(last().stop).toHaveBeenCalledTimes(1);
    expect(FakeRecognition.made).toHaveLength(1);
  });

  it("멈추는 중(끝 알림 전)에 또 눌러도 아무 일도 하지 않는다", () => {
    support();
    show();
    click();
    click();
    click();
    expect(FakeRecognition.made).toHaveLength(1);
    expect(last().start).toHaveBeenCalledTimes(1);
    expect(last().stop).toHaveBeenCalledTimes(1);
    last().end();
    click();
    expect(FakeRecognition.made).toHaveLength(2);
  });

  it("듣는 중에 막히면 멈춘다", () => {
    support();
    const p = show();
    click();
    rerender(r!, createElement(VoiceInputButton, { ...p, disabled: true }));
    expect(last().stop).toHaveBeenCalledTimes(1);
  });

  it("ref 의 stop() 으로 밖에서 멈춘다", () => {
    support();
    const ref = createRef<VoiceInputButtonHandle>();
    r = renderWithMantine(createElement(VoiceInputButton, { onFinal: vi.fn(), ref }));
    act(() => ref.current?.stop());
    expect(FakeRecognition.made).toHaveLength(0);
    click();
    act(() => ref.current?.stop());
    expect(last().stop).toHaveBeenCalledTimes(1);
  });

  it("언마운트하면 abort() 하고 늦게 온 결과를 넘기지 않는다", () => {
    support();
    const p = show();
    click();
    const rec = last();
    r?.unmount();
    r = null;
    expect(rec.abort).toHaveBeenCalledTimes(1);
    expect(rec.onresult).toBeNull();
    expect(p.onFinal).not.toHaveBeenCalled();
  });

  it("disabled 면 누를 수 없다", () => {
    support();
    show({ disabled: true });
    expect(btn()?.disabled).toBe(true);
  });

  it("AI 도우미 단추 목록(screen-ops)에 오르지 않는다", async () => {
    support();
    const tab = { pageId: "mcm:x/y", serviceId: "", tabId: "voice-t1" };
    r = renderWithMantine(
      createElement(TabPageContext.Provider, { value: tab }, createElement(Button, { onClick: vi.fn() }, "조회"), createElement(VoiceInputButton, { onFinal: vi.fn() })),
    );
    const names = () => createScreenSession(() => screenOpsStore.get("voice-t1")).buttons().map((b) => b.label);
    await vi.waitFor(() => expect(names()).toContain("조회"));
    expect(btn()).not.toBeNull();
    expect(names().join(",")).not.toContain("음성");
  });
});
