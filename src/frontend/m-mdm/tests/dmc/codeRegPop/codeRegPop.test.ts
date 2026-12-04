import { afterEach, describe, expect, it, vi } from "vitest";
import { itemsToSend } from "../../../pages/dmc/codeRegPop/codeRegPop";
import { regCode } from "../../../pages/dmc/codeRegPop/api";
import { SUCCESS_ENVELOPE, stubOasis } from "../../helpers/oasis-envelope";

/** D-168 새 마루 코드 팝업 — 빈 줄은 빼고 가장 긴 코드값 길이를 센다. 코드값은 items 그리드로 보낸다. */
describe("codeRegPop", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("빈 줄을 빼고 앞뒤 공백을 지우며 가장 긴 코드값 길이를 센다", () => {
    const { items, longest } = itemsToSend([
      { code: " A ", name: "양호", alterName: "" },
      { code: "", name: "", alterName: "" },
      { code: "BB", name: "경미", alterName: "경" },
    ]);
    expect(items).toEqual([
      { code: "A", name: "양호", alterName: "" },
      { code: "BB", name: "경미", alterName: "경" },
    ]);
    expect(longest).toBe(2);
  });

  it("confirm 은 머리를 params 로, 코드값을 items 그리드로 보낸다", async () => {
    const calls = stubOasis({ ...SUCCESS_ENVELOPE, data: { result: { outcome: "CONFIRMED" } } });
    await regCode("confirm", { maruCodeId: "SURF_DFCT_GRD", maruCodeName: "표면 결함 등급", description: null, codeLen: null },
      [{ code: "A", name: "양호", alterName: "" }]);
    expect(calls[0].url).toBe("/api/mdm/oasis/codeRegPop/confirm");
    expect(calls[0].body.params).toEqual({ maruCodeId: "SURF_DFCT_GRD", maruCodeName: "표면 결함 등급" });
    expect(calls[0].body.grids).toEqual({ items: { rows: [{ code: "A", name: "양호", alterName: "" }] } });
  });
});
