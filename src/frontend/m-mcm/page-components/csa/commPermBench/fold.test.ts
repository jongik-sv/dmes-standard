import { describe, expect, it } from "vitest";
import { FOLD_WIDTH, foldColumns, foldStorageKey, parseFolded } from "./fold";

const COLS = [
  { key: "people", width: 210 },
  { key: "groups", width: 230 },
  { key: "roles", width: 240 },
  { key: "menu", width: 540 },
];

describe("칸 접기", () => {
  it("접은 칸만 좁은 폭으로 둔다", () => {
    const out = foldColumns(COLS, new Set(["groups", "menu"]));
    expect(out.map((c) => c.width)).toEqual([210, FOLD_WIDTH, 240, FOLD_WIDTH]);
    expect(out[1].minWidth).toBe(FOLD_WIDTH);
    expect(COLS[1].width).toBe(230);
  });

  it("폭 저장 키는 이 격자에서 접은 칸 조합마다 다르다", () => {
    expect(foldStorageKey("s:work", COLS, new Set())).toBe("s:work");
    expect(foldStorageKey("s:work", COLS, new Set(["menu", "groups"]))).toBe("s:work:fold-groups,menu");
    // 역할 기준 격자에는 그룹 칸이 없다 — 그룹 접기는 키에 넣지 않는다
    expect(foldStorageKey("s:role", COLS.slice(2), new Set(["groups"]))).toBe("s:role");
  });

  it("저장된 값은 아는 칸 키만 받는다", () => {
    expect([...parseFolded('["roles","x",1]')]).toEqual(["roles"]);
    expect(parseFolded("{bad").size).toBe(0);
    expect(parseFolded(null).size).toBe(0);
    expect(parseFolded('{"a":1}').size).toBe(0);
  });
});
