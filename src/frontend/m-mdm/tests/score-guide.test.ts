import { describe, expect, it } from "vitest";

import { DEFAULT_SCORE_GUIDE, scoreGuideOf } from "@/score-guide";

describe("유사도 점수 기준", () => {
  it("응답에 없으면 KURE-v1 기준이다", () => {
    expect(scoreGuideOf(null)).toBe(DEFAULT_SCORE_GUIDE);
    expect(scoreGuideOf(undefined)).toEqual({ wordSame: 0.8, wordNear: 0.65, termNear: 0.8, termSame: 0.85 });
  });

  it("응답 값을 쓰고, 빠지거나 숫자가 아닌 값만 KURE-v1 기준으로 채운다", () => {
    expect(scoreGuideOf({ wordSame: 0.65, wordNear: "0.4", termNear: Number.NaN })).toEqual({ wordSame: 0.65, wordNear: 0.65, termNear: 0.8, termSame: 0.85 });
  });
});
