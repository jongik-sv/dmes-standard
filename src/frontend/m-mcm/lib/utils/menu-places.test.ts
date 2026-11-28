import { describe, expect, it } from "vitest";
import { morePlacesSuffix } from "./menu-places";

describe("대표 메뉴 경로 뒤 「외 N곳」", () => {
  it("2곳 이상이면 나머지 수를 붙인다", () => {
    expect(morePlacesSuffix(2)).toBe(" 외 1곳");
    expect(morePlacesSuffix("4")).toBe(" 외 3곳");
  });

  it("한 곳·없음·숫자 아님은 붙이지 않는다", () => {
    expect(morePlacesSuffix(1)).toBe("");
    expect(morePlacesSuffix(0)).toBe("");
    expect(morePlacesSuffix(undefined)).toBe("");
    expect(morePlacesSuffix("x")).toBe("");
  });
});
