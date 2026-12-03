// 기능설계서 §7.3·D-159 — 종류·타입·단위 잠금. 운영은 수정에서 고정, 개발 환경은 최상위 도메인만 연다.
import { describe, expect, it } from "vitest";
import { structureLockedFor } from "../../../pages/dma/domainMng/structure-lock";

describe("structureLockedFor", () => {
  it("신규 최상위는 열고 하위 신규는 부모 값으로 고정한다", () => {
    expect(structureLockedFor("new", false, null)).toBe(false);
    expect(structureLockedFor("child", true, 1)).toBe(true);
  });

  it("운영(허용 꺼짐) 수정은 최상위도 고정한다", () => {
    expect(structureLockedFor("edit", false, null)).toBe(true);
    expect(structureLockedFor("edit", false, 1)).toBe(true);
  });

  it("개발 환경 수정은 최상위만 열고 하위는 고정한다(S02)", () => {
    expect(structureLockedFor("edit", true, null)).toBe(false);
    expect(structureLockedFor("edit", true, undefined)).toBe(false);
    expect(structureLockedFor("edit", true, 7)).toBe(true);
  });
});
