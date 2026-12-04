import { describe, expect, it } from "vitest";
import { buttonKind } from "../../src/screen-ops/button-kind";

describe("buttonKind", () => {
  it.each([
    ["조회", {}, "direct"], ["분해", {}, "direct"], ["상세에 적용", {}, "direct"], ["신규", { action: "save" }, "direct"],
    ["저장", { action: "save" }, "confirm"], ["삭제", {}, "confirm"], ["확정", {}, "confirm"], ["동의어로 확정", {}, "confirm"],
    ["등록", { siblings: ["등록", "저장"] }, "direct"], ["등록", {}, "confirm"], ["이상한단추", {}, "confirm"],
    ["엑셀", { action: "search" }, "direct"], ["승인 취소", {}, "confirm"], ["일괄 적용", {}, "confirm"],
    ["저장", { aiPress: "never" }, "never"], ["분해", { aiPress: "confirm" }, "confirm"],
    ["+ 행추가", {}, "direct"], ["  상세에   적용 ", {}, "direct"],
    ["추가", { source: "header" }, "direct"], ["신규", { source: "header" }, "direct"],
    ["추가", { source: "body" }, "confirm"], ["신규", { source: "body" }, "confirm"], ["+ 행추가", { source: "body" }, "confirm"],
    ["*** 용어 등록", { source: "body" }, "confirm"], ["등록", { source: "body", siblings: ["등록", "저장"] }, "confirm"],
    ["추가", { source: "body", aiPress: "direct" }, "direct"], ["닫기", { source: "body" }, "direct"], ["조회", { source: "body" }, "direct"],
    ["적용", { source: "body" }, "confirm"], ["분해", { source: "body" }, "confirm"], ["상세에 적용", { source: "body" }, "confirm"],
    ["분해", { source: "body", aiPress: "direct" }, "direct"], ["엑셀", { source: "body", action: "search" }, "confirm"],
  ] as const)("buttonKind(%s, %j) = %s", (label, opts, want) => {
    expect(buttonKind(label, opts)).toBe(want);
  });
});
