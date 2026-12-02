import { describe, expect, it } from "vitest";
import { applyRowDelete } from "./role-perm";

type R = { ROLE_ID: string; nativeeditor_status?: string; GROUP_CNT?: number; PERM_CNT?: number; __v?: number };
const key = (r: R) => r.ROLE_ID;
const row = (id: string, o: Partial<R> = {}): R => ({ ROLE_ID: id, GROUP_CNT: 0, PERM_CNT: 0, ...o });

describe("행삭제 + 점검 거르기", () => {
  const rows = [row("A"), row("B"), row("C"), row("NEW", { nativeeditor_status: "inserted" })];

  it("가려진 행(그리드에 없음)은 지운 것으로 보지 않고 그대로 둔다", () => {
    // A·B 만 보이는 상태에서 A 를 지움 → C(가려짐) 는 deleted 가 되지 않는다
    const shown = new Set(["A", "B", "NEW"]);
    const { block, next } = applyRowDelete(rows, shown, [row("B"), rows[3]], key);
    expect(block).toBeNull();
    expect(next.map((r) => [r.ROLE_ID, r.nativeeditor_status ?? ""])).toEqual([
      ["B", ""],
      ["C", ""],
      ["NEW", "inserted"],
      ["A", "deleted"],
    ]);
  });

  it("보이는 새 행을 지우면 그냥 사라진다", () => {
    const shown = new Set(["A", "B", "C", "NEW"]);
    const { next } = applyRowDelete(rows, shown, [rows[0], rows[1], rows[2]], key);
    expect(next.map((r) => r.ROLE_ID)).toEqual(["A", "B", "C"]);
  });

  it("쓰는 역할은 막고 목록을 바꾸지 않는다", () => {
    const used = [row("A", { GROUP_CNT: 2 }), row("B")];
    const res = applyRowDelete(used, new Set(["A", "B"]), [used[1]], key);
    expect(res.block).toContain("지울 수 없습니다");
    expect(res.next).toBe(used);
  });

  it("가려진 쓰는 역할은 막지 않는다(지우지 않으니)", () => {
    const used = [row("A", { GROUP_CNT: 2 }), row("B")];
    const res = applyRowDelete(used, new Set(["B"]), [], key);
    expect(res.block).toBeNull();
    expect(res.next.map((r) => [r.ROLE_ID, r.nativeeditor_status ?? ""])).toEqual([["A", ""], ["B", "deleted"]]);
  });
});
