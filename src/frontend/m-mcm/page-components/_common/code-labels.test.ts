import { describe, expect, it } from "vitest";

import { MEMO_FORMATS } from "@/widget-types/memo/memo-model";

import {
  BODY_FORMAT_LABEL,
  HR_EVT_TP_LABEL,
  MENU_SET_OPTIONS,
  MENU_VIEW_YN_OPTIONS,
  MODULE_NAME_FALLBACK,
  UNCATEGORIZED_LABEL,
  USE_YN_FALLBACK,
  USE_YN_HEADER,
  btnPermLabel,
  menuSetLabel,
  menuViewYnLabel,
  moduleNameOf,
  moduleOptions,
  objectTypeLabel,
} from "./code-labels";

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

describe("같은 뜻 다른 글자 — 공통 상수", () => {
  it("메뉴 표시 여부는 표시 · 미표시다(N 만 미표시, 빈 값은 표시)", () => {
    expect(MENU_VIEW_YN_OPTIONS.map((o) => o.label)).toEqual(["표시", "미표시"]);
    expect(menuViewYnLabel("N")).toBe("미표시");
    expect(menuViewYnLabel("n")).toBe("미표시");
    expect(menuViewYnLabel("Y")).toBe("표시");
    expect(menuViewYnLabel(null)).toBe("표시");
  });

  it("메뉴 셋은 「웹 (WEB)」 · 「모바일 (MOBIL)」이고 모르는 값은 그대로다", () => {
    expect(MENU_SET_OPTIONS).toEqual([
      { value: "WEB", label: "웹 (WEB)" },
      { value: "MOBIL", label: "모바일 (MOBIL)" },
    ]);
    expect(menuSetLabel("WEB")).toBe("웹 (WEB)");
    expect(menuSetLabel("KIOSK")).toBe("KIOSK");
  });

  it("인사 정보 구분은 INFO 를 포함한 6종이다", () => {
    expect(Object.keys(HR_EVT_TP_LABEL).sort()).toEqual(["HIRE", "INFO", "LEAVE", "MOVE", "RETIRE", "RETURN"]);
    expect(HR_EVT_TP_LABEL.INFO).toBe("이름·연락처 변경");
  });

  it("버튼 권한 코드는 이름으로, 모르는 코드는 그대로 보인다", () => {
    expect(["search", "save", "export", "import", "print"].map(btnPermLabel)).toEqual(["조회", "저장", "엑셀", "가져오기", "출력"]);
    expect(btnPermLabel("myAction")).toBe("myAction");
  });

  it("OBJECT 유형은 이름으로 보이고 빈 값·옛 WEB 은 메뉴 화면이다", () => {
    expect(objectTypeLabel("SCREEN")).toBe("메뉴 화면");
    expect(objectTypeLabel("popup")).toBe("팝업");
    expect(objectTypeLabel("WEB")).toBe("메뉴 화면");
    expect(objectTypeLabel("")).toBe("메뉴 화면");
    expect(objectTypeLabel("ETC")).toBe("ETC");
  });

  it("본문 형식 이름은 텍스트 · 마크다운 · HTML 이고 메모 위젯 선택지도 같은 이름이다(값은 소문자 그대로)", () => {
    expect(BODY_FORMAT_LABEL).toEqual({ TEXT: "텍스트", MD: "마크다운", HTML: "HTML" });
    expect(MEMO_FORMATS).toEqual([
      { value: "text", label: "텍스트" },
      { value: "md", label: "마크다운" },
      { value: "html", label: "HTML" },
    ]);
  });

  it("분류 없음은 「미분류」다", () => {
    expect(UNCATEGORIZED_LABEL).toBe("미분류");
  });
});
