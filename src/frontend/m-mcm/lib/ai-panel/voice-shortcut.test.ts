import { describe, expect, it } from "vitest";
import { isVoiceShortcut } from "./use-ai-panel";

const k = (over: Partial<Pick<KeyboardEvent, "ctrlKey" | "shiftKey" | "altKey" | "metaKey" | "code">>) => ({
  ctrlKey: true, shiftKey: true, altKey: false, metaKey: false, code: "Space", ...over,
});

describe("음성 입력 단축키", () => {
  it("Ctrl+Shift+Space 만 받는다", () => {
    expect(isVoiceShortcut(k({}))).toBe(true);
    expect(isVoiceShortcut(k({ shiftKey: false }))).toBe(false);
    expect(isVoiceShortcut(k({ ctrlKey: false }))).toBe(false);
    expect(isVoiceShortcut(k({ altKey: true }))).toBe(false);
    expect(isVoiceShortcut(k({ metaKey: true }))).toBe(false);
    expect(isVoiceShortcut(k({ code: "KeyV" }))).toBe(false);
  });
});
