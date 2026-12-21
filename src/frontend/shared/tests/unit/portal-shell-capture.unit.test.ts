/** @vitest-environment happy-dom */
/**
 * 포털 화면 캡처 도움 함수 — 클립보드 쓰기는 쓸 수 없거나 실패해도 예외 없이 false 를 돌려주고,
 * 파일 이름은 탭 제목에서 파일 이름에 못 쓰는 글자를 바꾼다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { captureFileName, captureOptions, startClipboardWrite } from "../../src/portal-shell/capture";

class FakeClipboardItem {
  constructor(public readonly items: Record<string, Promise<Blob>>) {}
}

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value });
}

describe("startClipboardWrite", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setClipboard(undefined);
  });

  it("ClipboardItem 이 없으면 false — 그림 Promise 가 실패해도 처리 안 된 거부가 남지 않는다", async () => {
    vi.stubGlobal("ClipboardItem", undefined);
    setClipboard({ write: vi.fn() });
    const failed = Promise.reject(new Error("boom"));
    await expect(startClipboardWrite(failed)).resolves.toBe(false);
  });

  it("clipboard.write 가 없으면 false", async () => {
    vi.stubGlobal("ClipboardItem", FakeClipboardItem);
    setClipboard(undefined);
    await expect(startClipboardWrite(Promise.resolve(new Blob()))).resolves.toBe(false);
  });

  it("image/png 항목 하나로 쓰고, 성공하면 true", async () => {
    vi.stubGlobal("ClipboardItem", FakeClipboardItem);
    const write = vi.fn(async () => undefined);
    setClipboard({ write });
    const png = Promise.resolve(new Blob(["x"], { type: "image/png" }));
    await expect(startClipboardWrite(png)).resolves.toBe(true);
    const items = write.mock.calls[0][0] as FakeClipboardItem[];
    expect(items).toHaveLength(1);
    expect(Object.keys(items[0].items)).toEqual(["image/png"]);
    expect(items[0].items["image/png"]).toBe(png);
  });

  it("쓰기가 거절되거나 바로 예외가 나면 false", async () => {
    vi.stubGlobal("ClipboardItem", FakeClipboardItem);
    setClipboard({ write: vi.fn(async () => Promise.reject(new Error("NotAllowedError"))) });
    await expect(startClipboardWrite(Promise.resolve(new Blob()))).resolves.toBe(false);
    setClipboard({
      write: () => {
        throw new Error("sync");
      },
    });
    await expect(startClipboardWrite(Promise.resolve(new Blob()))).resolves.toBe(false);
  });
});

describe("captureFileName", () => {
  const at = new Date("2026-12-17T14:05:09.123Z");

  it("「탭 제목-ISO 시각.png」", () => {
    expect(captureFileName("위젯 관리", at)).toBe("위젯 관리-2026-12-17T14-05-09.png");
  });

  it("파일 이름에 못 쓰는 글자는 _ 로, 제목이 없으면 screen", () => {
    expect(captureFileName('a/b:c*d?"e<f>g|h\\i', at)).toBe("a_b_c_d__e_f_g_h_i-2026-12-17T14-05-09.png");
    expect(captureFileName(undefined, at)).toBe("screen-2026-12-17T14-05-09.png");
    expect(captureFileName("", at)).toBe("screen-2026-12-17T14-05-09.png");
  });
});

describe("captureOptions", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("같은 객체를 다시 준다 — snapdom 이 바뀌지 않은 화면 결과를 기억해 쓰는 조건", () => {
    const a = captureOptions();
    const b = captureOptions();
    expect(b).toBe(a);
    expect(b.exclude).toBe(a.exclude);
  });

  it("화면 배율이 바뀌면 새로 만든다", () => {
    const a = captureOptions();
    vi.stubGlobal("devicePixelRatio", (a.dpr || 1) + 1);
    const b = captureOptions();
    expect(b).not.toBe(a);
    expect(b.dpr).toBe(a.dpr + 1);
  });
});
