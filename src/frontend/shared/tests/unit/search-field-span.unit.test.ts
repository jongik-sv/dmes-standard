import { describe, expect, it } from "vitest";
import { searchSpanFor } from "../../src/layout/search-field-span";

describe("searchSpanFor — 조회 칸 자동 넓히기", () => {
  it("내용이 칸 안에 들면 화면이 준 칸 수 그대로", () => {
    expect(searchSpanFor(212, 236, 12, 1, 5)).toBe(1);
    expect(searchSpanFor(236, 236, 12, 1, 5)).toBe(1);
    expect(searchSpanFor(430, 236, 12, 2, 5)).toBe(2);
  });

  it("내용이 넓으면 담을 만큼 칸을 늘린다(줄의 칸 수까지)", () => {
    expect(searchSpanFor(260, 236, 12, 1, 5)).toBe(2);
    expect(searchSpanFor(500, 236, 12, 1, 5)).toBe(3);
    expect(searchSpanFor(500, 236, 12, 2, 5)).toBe(3);
    expect(searchSpanFor(900, 236, 12, 1, 2)).toBe(2);
  });

  it("칸이 하나뿐이거나 폭을 모르면 손대지 않는다", () => {
    expect(searchSpanFor(500, 236, 12, 1, 1)).toBe(1);
    expect(searchSpanFor(500, 0, 12, 1, 5)).toBe(1);
  });
});
