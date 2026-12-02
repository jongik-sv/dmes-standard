import { describe, expect, it } from "vitest";
import { canSplitPicked, pickDiff, splitLockReason } from "./split-pick";

describe("pickDiff", () => {
  it("새로 체크 · 푼 화면만 가른다", () => {
    expect(pickDiff(["a", "b"], new Set(["b", "c"]))).toEqual({ on: ["a"], off: ["c"] });
  });
  it("같으면 둘 다 빔", () => {
    expect(pickDiff(["a"], new Set(["a"]))).toEqual({ on: [], off: [] });
  });
});

describe("canSplitPicked", () => {
  it("0개 · 전부는 안 됨", () => {
    expect(canSplitPicked(0, 3)).toBe(false);
    expect(canSplitPicked(3, 3)).toBe(false);
    expect(canSplitPicked(1, 3)).toBe(true);
  });
});

describe("splitLockReason", () => {
  it("저장 안 한 변경이 있으면 잠그고, 부모 이유가 먼저다", () => {
    expect(splitLockReason(null, 0)).toBeNull();
    expect(splitLockReason(null, 2)).toBe("저장한 뒤 나눌 수 있습니다.");
    expect(splitLockReason("권한 없음", 2)).toBe("권한 없음");
  });
});
