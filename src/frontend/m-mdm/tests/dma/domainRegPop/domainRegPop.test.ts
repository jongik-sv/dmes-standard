import { afterEach, describe, expect, it, vi } from "vitest";
import { applyParent, sizeLabel } from "../../../pages/dma/domainRegPop/domainRegPop";
import { regDomain, searchSimilarDomains } from "../../../pages/dma/domainRegPop/api";
import { SUCCESS_ENVELOPE, stubOasis } from "../../helpers/oasis-envelope";

/** D-168 새 도메인 팝업 — 부모를 고르면 종류·타입·단위를 부모에서, 길이·소수는 처음 값으로 받는다. */
describe("domainRegPop", () => {
  afterEach(() => vi.unstubAllGlobals());

  const parent = {
    domainId: 7, domainName: "비율", stdName: "RT", parentDomainId: null,
    domainKind: "QTY", dataType: "NUMBER" as const, length: 5, scale: 2, unitCode: "%",
  };
  const blank = {
    domainName: "편차율", stdName: "DEV_RT", parentId: "", domainKind: "", dataType: "",
    length: "", scale: "", unitCode: "", stdRule: "", description: "",
  };

  it("부모를 고르면 종류·타입·길이·소수·단위를 채우고, 없음이면 부모만 뗀다", () => {
    const withParent = applyParent(blank, parent);
    expect(withParent).toMatchObject({ parentId: "7", domainKind: "QTY", dataType: "NUMBER", length: "5", scale: "2", unitCode: "%" });
    expect(applyParent(withParent, null).parentId).toBe("");
  });

  it("타입 글자는 길이·소수를 붙인다", () => {
    expect(sizeLabel(parent)).toBe("숫자 5,2");
    expect(sizeLabel({ dataType: "STRING", length: null, scale: null })).toBe("문자");
  });

  it("빈 검색 칸은 보내지 않고, reg 는 domain 을 펼친다", async () => {
    const calls = stubOasis({ ...SUCCESS_ENVELOPE, data: { result: { similar: [], parent: null } } });
    await searchSimilarDomains("편차율", " ");
    expect(calls[0].url).toBe("/api/mdm/oasis/domainRegPop/search");
    expect(calls[0].body.params).toEqual({ domainName: "편차율" });
    vi.unstubAllGlobals();
    stubOasis({ ...SUCCESS_ENVELOPE, data: { result: { domain: parent } } });
    await expect(regDomain({ domainName: "비율", stdName: "RT", parentDomainId: null, domainKind: "QTY", dataType: "NUMBER",
      length: 5, scale: 2, unitCode: "%", stdRule: null, description: null })).resolves.toEqual(parent);
  });
});
