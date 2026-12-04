import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buttonKind, isSymbolOnly } from "../../src/screen-ops/button-kind";
import words from "../../src/screen-ops/button-words.json";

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

// 도움말 생성기(scripts/help)와 같은 표를 쓴다 — 두 쪽 규칙이 어긋나면 어느 한쪽이 깨진다.
describe("buttonKind: scripts/help 와 공유하는 표", () => {
  const table = JSON.parse(
    readFileSync(resolve(__dirname, "../../../../../scripts/help/fixtures/button-kind.json"), "utf8"),
  ) as { label: string; opts: Parameters<typeof buttonKind>[1]; kind: string }[];

  it("표가 비어 있지 않다", () => {
    expect(table.length).toBeGreaterThan(20);
  });

  it.each(table.map((r) => [r.label, r.opts, r.kind] as const))("buttonKind(%s, %j) = %s", (label, opts, want) => {
    expect(buttonKind(label, opts)).toBe(want);
  });
});

// 머리 단추의 새로 쓰기 이름은 newWords 가 먼저 잡는다 — direct 에 같은 이름을 두면 닿지 않는 이름이 남는다.
describe("button-words.json", () => {
  it("direct 에는 newWords 이름이 없다", () => {
    expect(words.direct.filter((w) => words.newWords.includes(w))).toEqual([]);
  });
});

describe("isSymbolOnly", () => {
  it.each([
    ["◀", true], ["▶", true], [" ← ", true], ["+", true], ["×", true], ["✕", true], ["⋯", true],
    ["", false], ["+ 추가", false], ["◀ 넣기", false], ["A", false], ["1", false], ["저장", false],
  ] as const)("isSymbolOnly(%j) = %s", (label, want) => {
    expect(isSymbolOnly(label)).toBe(want);
  });
});
