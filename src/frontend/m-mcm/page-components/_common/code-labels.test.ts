import { describe, expect, it } from "vitest";

import { MODULE_NAME_FALLBACK, USE_YN_FALLBACK, USE_YN_HEADER, moduleNameOf, moduleOptions } from "./code-labels";

describe("사용 여부(USE_YN) 기본 이름", () => {
  it("마스터 코드 USE_YN 과 같은 값·이름이다(Y 사용, N 미사용)", () => {
    expect(USE_YN_FALLBACK).toEqual({ Y: "사용", N: "미사용" });
    expect(USE_YN_HEADER).toBe("사용 여부");
  });
});

describe("모듈(MODULE) 이름", () => {
  it("기본 이름은 마스터 코드 MODULE 6개와 같다", () => {
    expect(MODULE_NAME_FALLBACK).toEqual({ MCM: "공통", MDM: "기준정보", MPP: "생산", MLS: "물류", MQC: "품질", MPN: "APS" });
  });

  it("코드 → 이름은 대소문자를 맞춰 찾고, 모르는 코드는 그대로, 빈 값은 빈 문자열이다", () => {
    expect(moduleNameOf(MODULE_NAME_FALLBACK, "MCM")).toBe("공통");
    expect(moduleNameOf(MODULE_NAME_FALLBACK, "mcm")).toBe("공통");
    expect(moduleNameOf(MODULE_NAME_FALLBACK, "XYZ")).toBe("XYZ");
    expect(moduleNameOf(MODULE_NAME_FALLBACK, "")).toBe("");
    expect(moduleNameOf(MODULE_NAME_FALLBACK, null)).toBe("");
  });

  it("선택지는 값 목록을 그대로 두고 이름만 고른다(소문자 값도 그대로)", () => {
    const nameOf = (c: string) => moduleNameOf(MODULE_NAME_FALLBACK, c);
    expect(moduleOptions(["MCM", "MPN"], nameOf)).toEqual([
      { value: "MCM", label: "공통" },
      { value: "MPN", label: "APS" },
    ]);
    expect(moduleOptions(["mcm", "mls"], nameOf)).toEqual([
      { value: "mcm", label: "공통" },
      { value: "mls", label: "물류" },
    ]);
  });
});
