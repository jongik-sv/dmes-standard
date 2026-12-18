/** @vitest-environment happy-dom */
/**
 * 녹화 표시 층(./record-overlay) — 켜기·끄기(리스너·DOM·console.error 정리), 이름표 고르기, 드래그 5px,
 * 특수 키만 표시, 오류 띠(error·unhandledrejection·console.error·Mantine 오류 알림), 동작 기록 파일.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanNotifications, notifications } from "@mantine/notifications";
import {
  describeTarget,
  errorMessageOf,
  formatRecordEvents,
  isDragDistance,
  recordingEventsFileName,
  specialKeyLabel,
  startRecordOverlay,
  truncateLabel,
  type RecordOverlay,
} from "../../src/portal-shell/record-overlay";

function html(markup: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = markup;
  document.body.appendChild(host);
  return host;
}

function pointer(type: string, x: number, y: number, init: Record<string, unknown> = {}): Event {
  return Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
    clientX: x,
    clientY: y,
    button: 0,
    isPrimary: true,
    ...init,
  });
}

function click(target: Element, x = 10, y = 10, detail = 1): void {
  target.dispatchEvent(Object.assign(new Event("click", { bubbles: true }), { clientX: x, clientY: y, detail }));
}

function key(target: EventTarget, init: Partial<KeyboardEvent>): void {
  target.dispatchEvent(
    Object.assign(new Event("keydown", { bubbles: true }), {
      key: "",
      code: "",
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      isComposing: false,
      ...init,
    })
  );
}

const overlayRoot = () => document.querySelector("[data-record-overlay]");
const overlayText = () => overlayRoot()?.textContent ?? "";

describe("truncateLabel·describeTarget — 이름표 고르기", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("30자에서 자르고 공백을 줄인다", () => {
    expect(truncateLabel("  저장   하기 ")).toBe("저장 하기");
    const long = "가".repeat(40);
    expect(truncateLabel(long)).toBe(`${"가".repeat(29)}…`);
    expect(truncateLabel(long)).toHaveLength(30);
  });

  it("aria-label → title → 단추 글자 → data-testid 순", () => {
    const host = html(`
      <button id="a" aria-label="닫기" title="창 닫기" data-testid="close">X</button>
      <button id="b" title="창 닫기" data-testid="close">X</button>
      <button id="c" data-testid="save"><span id="c-in">저장</span></button>
      <div id="d" data-testid="area-1"><span id="d-in"></span></div>
      <a id="e" href="#x">용어 목록으로</a>`);
    expect(describeTarget(host.querySelector("#a"))).toBe("닫기");
    expect(describeTarget(host.querySelector("#b"))).toBe("창 닫기");
    // 단추 안 글자를 눌러도 단추 이름
    expect(describeTarget(host.querySelector("#c-in"))).toBe("저장");
    expect(describeTarget(host.querySelector("#d-in"))).toBe("area-1");
    expect(describeTarget(host.querySelector("#e"))).toBe("용어 목록으로");
  });

  it("ag-grid 칸이면 「열 머리 이름 · 행 번호」 — 칸 글자(데이터)는 쓰지 않는다", () => {
    const host = html(`
      <div class="ag-root-wrapper">
        <div class="ag-header-cell" col-id="TERM_NM"><span class="ag-header-cell-text">표기</span></div>
        <div class="ag-row" row-index="2">
          <div class="ag-cell" col-id="TERM_NM" role="gridcell"><span id="v">비밀값</span></div>
          <div class="ag-cell" col-id="NO_HEADER" role="gridcell"><span id="w">x</span></div>
          <div class="ag-cell" col-id="ACT" role="gridcell"><button id="btn">동의어로 확정</button></div>
        </div>
      </div>`);
    expect(describeTarget(host.querySelector("#v"))).toBe("표기 · 3행");
    expect(describeTarget(host.querySelector("#w"))).toBe("NO_HEADER · 3행");
    expect(describeTarget(host.querySelector("#btn"))).toBe("동의어로 확정 · 3행");
    expect(describeTarget(host.querySelector(".ag-header-cell-text"))).toBe("열 머리: 표기");
  });

  it("입력 칸은 값을 절대 읽지 않는다 — label·placeholder 로 이름을 붙인다(비밀번호 칸 포함)", () => {
    const host = html(`
      <label for="pw">비밀번호</label><input id="pw" type="password" value="secret-123">
      <input id="q" placeholder="검색어" value="FIN">
      <input id="bare" value="typed-value">`);
    expect(describeTarget(host.querySelector("#pw"))).toBe("비밀번호");
    expect(describeTarget(host.querySelector("#q"))).toBe("검색어");
    expect(describeTarget(host.querySelector("#bare"))).toBe("입력 칸");
  });

  it("표시 층 자신·빈 대상은 빈 이름", () => {
    expect(describeTarget(null)).toBe("");
  });
});

describe("isDragDistance·specialKeyLabel·errorMessageOf", () => {
  it("5px 까지는 클릭, 넘으면 드래그", () => {
    expect(isDragDistance(3, 4)).toBe(false); // 정확히 5
    expect(isDragDistance(0, 5)).toBe(false);
    expect(isDragDistance(4, 4)).toBe(true); // 5.66
    expect(isDragDistance(-6, 0)).toBe(true);
  });

  const k = (init: Partial<KeyboardEvent>) => ({
    key: "",
    code: "",
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    isComposing: false,
    ...init,
  });

  it("Enter·Esc·Tab·F키는 그대로, 수정 키가 있으면 붙인다", () => {
    expect(specialKeyLabel(k({ key: "Enter" }), false)).toBe("Enter");
    expect(specialKeyLabel(k({ key: "Escape" }), false)).toBe("Esc");
    expect(specialKeyLabel(k({ key: "Tab", shiftKey: true }), false)).toBe("Shift+Tab");
    expect(specialKeyLabel(k({ key: "F5" }), false)).toBe("F5");
    expect(specialKeyLabel(k({ key: "F12", ctrlKey: true }), false)).toBe("Ctrl+F12");
  });

  it("Ctrl·⌘ 조합은 물리 키 자리로 이름을 붙인다", () => {
    expect(specialKeyLabel(k({ key: "s", code: "KeyS", ctrlKey: true }), false)).toBe("Ctrl+S");
    expect(specialKeyLabel(k({ key: "c", code: "KeyC", metaKey: true }), true)).toBe("⌘+C");
    expect(specialKeyLabel(k({ key: "ㄴ", code: "KeyS", metaKey: true, shiftKey: true }), true)).toBe("⌘+⇧+S");
    expect(specialKeyLabel(k({ key: "ArrowUp", code: "ArrowUp", ctrlKey: true }), false)).toBe("Ctrl+ArrowUp");
  });

  it("일반 글자·Shift 글자·Alt(⌥) 글자·한글 조합 중·수정 키만은 null", () => {
    expect(specialKeyLabel(k({ key: "a", code: "KeyA" }), false)).toBeNull();
    expect(specialKeyLabel(k({ key: "A", code: "KeyA", shiftKey: true }), false)).toBeNull();
    expect(specialKeyLabel(k({ key: "å", code: "KeyA", altKey: true }), true)).toBeNull();
    expect(specialKeyLabel(k({ key: "Process", code: "KeyR" }), false)).toBeNull();
    expect(specialKeyLabel(k({ key: "Enter", isComposing: true }), false)).toBeNull();
    expect(specialKeyLabel(k({ key: "Control", ctrlKey: true }), false)).toBeNull();
    expect(specialKeyLabel(k({ key: "Backspace" }), false)).toBeNull();
  });

  it("오류 값을 한 줄 글로", () => {
    expect(errorMessageOf(new TypeError("x is undefined"))).toBe("x is undefined");
    expect(errorMessageOf("저장 실패\n다시")).toBe("저장 실패 다시");
    expect(errorMessageOf({ message: "HTTP 500" })).toBe("HTTP 500");
    expect(errorMessageOf({ code: 1 })).toBe('{"code":1}');
  });
});

describe("formatRecordEvents·recordingEventsFileName", () => {
  it("머리 3줄 + 「시각(초) 탭 동작 탭 대상 탭 참고」", () => {
    const startedAt = new Date(2026, 11, 18, 11, 40, 36).getTime();
    const text = formatRecordEvents(
      [
        { at: 0, kind: "녹화 시작", label: "" },
        { at: 1234, kind: "클릭", label: "저장" },
        { at: 1690, kind: "오류", label: "저장\t실패", detail: "오류 알림 · 바로 앞 동작: 클릭 저장 (0.5초 전)" },
      ],
      { title: "용어 관리", startedAt }
    );
    expect(text.split("\n")).toEqual([
      "# 화면 녹화 동작 기록 — 입력한 글자는 남기지 않습니다",
      "# 화면: 용어 관리 · 녹화 시작: 2026-12-18 11:40:36",
      "# 시각(초)\t동작\t대상\t참고",
      "0.0\t녹화 시작",
      "1.2\t클릭\t저장",
      "1.7\t오류\t저장 실패\t오류 알림 · 바로 앞 동작: 클릭 저장 (0.5초 전)",
      "",
    ]);
  });

  it("영상과 같은 이름에 -events.txt", () => {
    expect(recordingEventsFileName("용어 관리-2026-12-18T02-40-36.mp4")).toBe("용어 관리-2026-12-18T02-40-36-events.txt");
    expect(recordingEventsFileName("screen-2026-12-18T02-40-36.webm")).toBe("screen-2026-12-18T02-40-36-events.txt");
  });
});

describe("startRecordOverlay", () => {
  let overlay: RecordOverlay | null = null;
  let area: HTMLElement;
  const originalConsoleError = console.error;

  beforeEach(() => {
    area = document.createElement("div");
    area.className = "portal-shell__content-area";
    document.body.appendChild(area);
    vi.spyOn(area, "getBoundingClientRect").mockReturnValue({
      left: 100,
      top: 50,
      right: 900,
      bottom: 650,
      width: 800,
      height: 600,
      x: 100,
      y: 50,
      toJSON: () => ({}),
    } as DOMRect);
  });
  afterEach(() => {
    overlay?.stop();
    overlay = null;
    console.error = originalConsoleError;
    cleanNotifications();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  const start = () => {
    overlay = startRecordOverlay({ startedAt: Date.now(), getArea: () => area });
    return overlay;
  };

  it("켜면 body 맨 위 고정 층(누름 통과)을 붙이고 — 화면 영역(캡처 대상) 밖이다 — 끄면 DOM·리스너를 모두 걷는다", () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const o = start();
    const root = overlayRoot() as HTMLElement;
    expect(root).not.toBeNull();
    expect(root.parentElement).toBe(document.body);
    expect(area.contains(root)).toBe(false);
    expect(root.getAttribute("aria-hidden")).toBe("true");
    expect(root.querySelector("style")?.textContent).toContain("pointer-events:none");
    expect(add.mock.calls.length).toBeGreaterThan(5);

    o.stop();
    expect(overlayRoot()).toBeNull();
    expect(remove.mock.calls.length).toBe(add.mock.calls.length);
    // 끈 뒤 동작은 모으지 않는다.
    const button = html(`<button>저장</button>`).querySelector("button")!;
    click(button);
    expect(o.events().map((e) => e.kind)).toEqual(["녹화 시작", "녹화 끝"]);
    o.stop();
  });

  it("마우스 자리를 rAF 로 묶어 강조 원을 transform 으로 옮긴다", async () => {
    start();
    window.dispatchEvent(pointer("pointermove", 10, 20));
    window.dispatchEvent(pointer("pointermove", 30, 40));
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    const ring = document.querySelector<HTMLElement>(".record-overlay__pointer")!;
    expect(ring.style.transform).toBe("translate3d(30px, 40px, 0)");
  });

  it("클릭: 퍼지는 원·테두리·이름표를 보이고 기록한다 — 두 번째 클릭(detail 2)은 더블클릭, contextmenu 는 오른쪽 클릭", () => {
    const o = start();
    const button = html(`<button aria-label="조회">조회</button>`).querySelector("button")!;
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue({ left: 5, top: 5, width: 60, height: 24, right: 65, bottom: 29 } as DOMRect);
    click(button, 20, 15, 1);
    expect(document.querySelector(".record-overlay__ripple")).not.toBeNull();
    expect(document.querySelector<HTMLElement>(".record-overlay__box")?.style.width).toBe("64px");
    expect(document.querySelector(".record-overlay__tag")?.textContent).toBe("클릭: 조회");
    click(button, 20, 15, 2);
    button.dispatchEvent(Object.assign(new Event("contextmenu", { bubbles: true }), { clientX: 20, clientY: 15 }));
    expect(o.events().map((e) => [e.kind, e.label])).toEqual([
      ["녹화 시작", ""],
      ["클릭", "조회"],
      ["더블클릭", "조회"],
      ["오른쪽 클릭", "조회"],
    ]);
  });

  it("드래그: 5px 넘게 움직이면 선을 그리고 놓은 자리에 「드롭: 대상」 — 뒤따르는 click 은 클릭으로 세지 않는다", async () => {
    const o = start();
    const host = html(`<div id="from" aria-label="용어 목록"></div><div id="to" aria-label="동의어 칸"></div>`);
    const from = host.querySelector("#from")!;
    const to = host.querySelector("#to")!;
    const elementFromPoint = vi.fn(() => to);
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: elementFromPoint });

    from.dispatchEvent(pointer("pointerdown", 100, 100));
    window.dispatchEvent(pointer("pointermove", 103, 103)); // 4.2px — 아직 클릭
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    expect(document.querySelector("polyline")?.getAttribute("points")).toBe("");

    window.dispatchEvent(pointer("pointermove", 140, 120));
    to.dispatchEvent(pointer("pointerup", 200, 150));
    click(from, 200, 150);
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    expect(document.querySelector("polyline")?.getAttribute("points")).toBe("100,100 140,120 200,150");
    expect(elementFromPoint).toHaveBeenCalledWith(200, 150);
    expect(document.querySelector('.record-overlay__tag[data-kind="드래그"]')?.textContent).toBe("드롭: 동의어 칸");
    expect(o.events().slice(1).map((e) => [e.kind, e.label])).toEqual([["드래그", "용어 목록 → 동의어 칸"]]);
    delete (document as { elementFromPoint?: unknown }).elementFromPoint;
  });

  it("5px 안에서 떼면 드래그가 아니다(클릭만 남는다)", () => {
    const o = start();
    const button = html(`<button>저장</button>`).querySelector("button")!;
    button.dispatchEvent(pointer("pointerdown", 50, 50));
    window.dispatchEvent(pointer("pointermove", 53, 54)); // 정확히 5
    button.dispatchEvent(pointer("pointerup", 53, 54));
    click(button, 53, 54);
    expect(o.events().slice(1).map((e) => e.kind)).toEqual(["클릭"]);
  });

  it("HTML5 dragstart → drop 도 같은 「드롭: 대상」 기록", () => {
    const o = start();
    const host = html(`<div id="src" draggable="true" title="위젯 카드"></div><div id="dst" aria-label="오른쪽 칸"></div>`);
    host.querySelector("#src")!.dispatchEvent(pointer("dragstart", 10, 10));
    window.dispatchEvent(pointer("dragover", 50, 60));
    host.querySelector("#dst")!.dispatchEvent(pointer("drop", 80, 90));
    expect(document.querySelector('.record-overlay__tag[data-kind="드래그"]')?.textContent).toBe("드롭: 오른쪽 칸");
    // drop 뒤 dragend 는 다시 세지 않는다.
    host.querySelector("#src")!.dispatchEvent(pointer("dragend", 80, 90));
    expect(o.events().slice(1).map((e) => [e.kind, e.label])).toEqual([["드래그", "위젯 카드 → 오른쪽 칸"]]);
  });

  it("키: 특수 키만 구석에 보이고 기록한다 — 일반 글자는 비밀번호 칸이든 아니든 보이지도 남지도 않는다", () => {
    const o = start();
    const host = html(`<label for="pw">비밀번호</label><input id="pw" type="password">`);
    const pw = host.querySelector("#pw")!;
    for (const ch of ["s", "e", "c", "r", "e", "t"]) key(pw, { key: ch, code: `Key${ch.toUpperCase()}` });
    key(pw, { key: "!", code: "Digit1", shiftKey: true });
    expect(o.events().slice(1)).toEqual([]);
    expect(document.querySelector(".record-overlay__key")).toBeNull();

    key(pw, { key: "Enter", code: "Enter" });
    key(pw, { key: "s", code: "KeyS", ctrlKey: true });
    expect(document.querySelectorAll(".record-overlay__key")).toHaveLength(2);
    expect(overlayText()).toContain("Enter");
    expect(o.events().slice(1).map((e) => [e.kind, e.label, e.detail])).toEqual([
      ["키", "Enter", "비밀번호"],
      ["키", "Ctrl+S", "비밀번호"],
    ]);
    expect(o.toText()).not.toMatch(/secret|!/);
  });

  describe("오류 띠", () => {
    it("window error — 화면 영역 위쪽에 「오류: 메시지」 와 바로 앞 동작", () => {
      const o = start();
      const button = html(`<button>저장</button>`).querySelector("button")!;
      click(button);
      window.dispatchEvent(Object.assign(new Event("error"), { message: "Uncaught TypeError: boom", error: new TypeError("boom") }));
      const band = document.querySelector(".record-overlay__error")!;
      expect(band.textContent).toContain("오류: boom");
      expect(band.textContent).toContain("바로 앞 동작: 클릭 저장");
      expect(document.querySelector<HTMLElement>(".record-overlay__errors")?.style.transform).toBe("translate3d(108px, 58px, 0)");
      const error = o.events().find((e) => e.kind === "오류")!;
      expect(error.label).toBe("boom");
      expect(error.detail).toMatch(/^스크립트 오류 · 바로 앞 동작: 클릭 저장 \(\d\.\d초 전\)$/);
    });

    it("unhandledrejection", () => {
      const o = start();
      window.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason: new Error("HTTP 500") }));
      expect(overlayText()).toContain("오류: HTTP 500");
      expect(o.events().at(-1)).toMatchObject({ kind: "오류", label: "HTTP 500", detail: "처리 안 된 Promise 거절" });
    });

    it("ResizeObserver 경고는 오류로 보이지 않는다", () => {
      const o = start();
      window.dispatchEvent(Object.assign(new Event("error"), { message: "ResizeObserver loop completed with undelivered notifications." }));
      expect(document.querySelector(".record-overlay__error")).toBeNull();
      expect(o.events().slice(1)).toEqual([]);
    });

    it("console.error 는 녹화 중에만 감싸고(원래 출력도 그대로), 끝나면 원래 함수로 되돌린다", () => {
      const sink = vi.fn();
      console.error = sink;
      const o = start();
      expect(console.error).not.toBe(sink);
      console.error("[Grid] %s 저장 실패", "용어", { code: 7 });
      expect(sink).toHaveBeenCalledWith("[Grid] %s 저장 실패", "용어", { code: 7 });
      expect(overlayText()).toContain('오류: [Grid] 용어 저장 실패 {"code":7}');
      expect(o.events().at(-1)).toMatchObject({ kind: "오류", detail: "console.error" });
      o.stop();
      expect(console.error).toBe(sink);
    });

    it("같은 오류가 1초 안에 또 나면 한 번만", () => {
      const sink = vi.fn();
      console.error = sink;
      const o = start();
      console.error("같은 오류");
      console.error("같은 오류");
      expect(o.events().filter((e) => e.kind === "오류")).toHaveLength(1);
      expect(document.querySelectorAll(".record-overlay__error")).toHaveLength(1);
      expect(sink).toHaveBeenCalledTimes(2);
    });

    it("Mantine 오류(빨강·danger) 알림을 잡는다 — 다른 색·켜기 전 알림은 무시", () => {
      notifications.show({ id: "before", message: "이미 떠 있던 오류", color: "red" });
      const o = start();
      notifications.show({ message: "저장했습니다", color: "teal" });
      notifications.show({ title: "오류", message: "필수 값이 비었습니다", color: "danger" });
      notifications.show({ message: "화면을 캡처하지 못했습니다.", color: "red" });
      const errors = o.events().filter((e) => e.kind === "오류");
      expect(errors.map((e) => [e.label, e.detail])).toEqual([
        ["오류: 필수 값이 비었습니다", "오류 알림"],
        ["화면을 캡처하지 못했습니다.", "오류 알림"],
      ]);
      expect(overlayText()).not.toContain("이미 떠 있던 오류");
      o.stop();
      notifications.show({ message: "끈 뒤 오류", color: "red" });
      expect(o.events().filter((e) => e.kind === "오류")).toHaveLength(2);
    });
  });

  it("toText 는 녹화 시작·끝과 모은 동작을 파일 형식으로 낸다", () => {
    const o = start();
    click(html(`<button>조회</button>`).querySelector("button")!);
    o.stop();
    const lines = o.toText("용어 관리").trimEnd().split("\n");
    expect(lines[1]).toMatch(/^# 화면: 용어 관리 · 녹화 시작: \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
    expect(lines.slice(3).map((line) => line.split("\t").slice(1))).toEqual([["녹화 시작"], ["클릭", "조회"], ["녹화 끝"]]);
  });
});
