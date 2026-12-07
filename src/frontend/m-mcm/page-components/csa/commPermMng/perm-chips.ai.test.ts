/** AI 권한(AI_PERM, D48) — 권한 관리 칩 계산. 버튼·팝업 켬·끔이 AI 에 이어지고 저장 줄에 AI_PERM 이 실린다. */
import { describe, expect, it } from "vitest";
import {
  NO_PERM,
  aiOptionsOf,
  allowedOf,
  baseValue,
  entryOf,
  foldSaved,
  isDirty,
  makeValue,
  setCodes,
  toSaveRows,
  toViewRow,
  toggleCode,
} from "./perm-chips";
import type { PermRow } from "./types";

const ROW: PermRow = {
  ROLE_ID: "R1",
  OBJECT_ID: "o1",
  OBJ_BTN_PERM: "find,save,send",
  OBJ_POPUP_PERM: "orderPop",
  OBJ_READ_PERM: "find",
  BTN_PERM: "find,save",
  POPUP_PERM: "",
  AI_PERM: "find",
  DATA_PERM: "",
  HAS_PERM: "Y",
};
const a = allowedOf(ROW);

describe("AI 권한 — 칩 계산", () => {
  it("조회 줄의 AI_PERM 을 읽고, null·빈 값은 없음", () => {
    expect(baseValue(ROW).ai).toEqual(["find"]);
    expect(baseValue({ ...ROW, AI_PERM: undefined }).ai).toEqual([]);
    expect(NO_PERM.ai).toEqual([]);
  });

  it("버튼을 새로 켜면 AI 도 켜고, 끄면 AI 에서 뺀다", () => {
    const base = baseValue(ROW);
    const on = toggleCode(base, "btn", "send", a.btn, base);
    expect(on.ai).toEqual(["find", "send"]);
    const off = toggleCode(on, "btn", "find", a.btn, base);
    expect(off.btn).toEqual(["save", "send"]);
    expect(off.ai).toEqual(["send"]);
  });

  it("팝업을 켜도 AI 에 더한다", () => {
    const base = baseValue(ROW);
    expect(setCodes(base, "pop", ["orderPop"], a.pop, base).ai).toEqual(["find", "orderPop"]);
  });

  it("현재 값에 있던 버튼을 껐다 켜면 현재 AI 상태로 돌아가 바뀐 것이 없다", () => {
    const base = baseValue(ROW);
    const back = toggleCode(toggleCode(base, "btn", "save", a.btn, base), "btn", "save", a.btn, base);
    expect(back.ai).toEqual(["find"]);
    expect(isDirty(base, back)).toBe(false);
  });

  it("AI 만 바꿔도 바뀐 것이고, AI 옵션 = 그 줄에서 켠 버튼·팝업", () => {
    const base = baseValue(ROW);
    const opts = aiOptionsOf(base, a);
    expect(opts).toEqual(["find", "save"]);
    const cur = setCodes(base, "ai", ["find", "save", "send"], opts, base);
    expect(cur.ai).toEqual(["find", "save"]);
    expect(isDirty(base, cur)).toBe(true);
  });

  it("만들기는 AI = 켠 버튼·팝업", () => {
    expect(makeValue("all", allowedOf(ROW))?.ai).toEqual(["find", "save", "send", "orderPop"]);
    expect(makeValue("read", allowedOf(ROW))?.ai).toEqual(["find"]);
  });

  it("저장 줄에 AI_PERM — BTN ∪ POPUP 안만, DEL 은 조회 때 값", () => {
    const base = baseValue(ROW);
    const cur = setCodes(base, "ai", ["find", "save"], aiOptionsOf(base, a), base);
    expect(toSaveRows([entryOf(ROW, cur)!])).toEqual([
      { ROLE_ID: "R1", OBJECT_ID: "o1", BTN_PERM: "find,save", POPUP_PERM: "", AI_PERM: "find,save", DATA_PERM: "", OP_TP: "MERGE" },
    ]);
    const stray = { ...cur, ai: ["find", "ghost"] };
    expect(toSaveRows([entryOf(ROW, stray)!])[0].AI_PERM).toBe("find");
    expect(toSaveRows([entryOf(ROW, NO_PERM)!])[0]).toMatchObject({ OP_TP: "DEL", AI_PERM: "find" });
  });

  it("보기 줄: AI_PERM 칸 값 = 지금 값, AI 칩 = 켠 버튼·팝업만 · 저장 뒤 접기", () => {
    const base = baseValue(ROW);
    const cur = toggleCode(base, "btn", "send", a.btn, base);
    const v = toViewRow(ROW, entryOf(ROW, cur)!, "");
    expect(v.AI_PERM).toBe("find,send");
    expect(v.__aiChips.map((c) => [c.code, c.on, c.changed])).toEqual([
      ["find", true, false],
      ["save", false, false],
      ["send", true, true],
    ]);
    expect(v.__aiCell).toBe("find,send (AI 끔: save)");
    // AI 값은 같고 옵션만 바뀌어도(AI 에 없던 save 를 끔) 칸 값이 바뀐다 — 그리드가 AI 칩을 다시 그린다
    const off = toggleCode(cur, "btn", "save", a.btn, base);
    expect(off.ai).toEqual(cur.ai);
    expect(toViewRow(ROW, entryOf(ROW, off)!, "").__aiCell).toBe("find,send");
    expect(toViewRow(ROW, entryOf(ROW, NO_PERM)!, "").__aiCell).toBe("");
    const [folded] = foldSaved([ROW], new Map([["R1|o1", entryOf(ROW, cur)!]]));
    expect(folded).toMatchObject({ BTN_PERM: "find,save,send", AI_PERM: "find,send" });
  });
});
