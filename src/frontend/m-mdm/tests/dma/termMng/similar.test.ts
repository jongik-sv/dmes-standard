// 결정 6(2026-12-17) — 유사어 추천 판정: 흐린 행(2차 0.80 미만)·새 용어 저장 전 확인(1차 정확 일치 또는 2차 0.85 이상)·저장 경고 문구.
import { describe, expect, it } from "vitest";

import {
  ALERT_STAGE2_SCORE,
  WEAK_STAGE2_SCORE,
  findSimilarAlert,
  isWeakCandidate,
  saveWarningLines,
  similarAlertMessage,
} from "../../../pages/dma/termMng/similar";
import type { RecommendCandidate } from "../../../pages/dma/termMng/types";

function cand(stage: "1" | "2", termName: string, score: number, termId = 1): RecommendCandidate {
  return { stage, termId, termName, senseNo: 1, engName: null, systems: [], matchedText: termName, score };
}

describe("termMng 유사어 판정", () => {
  it("기준값은 0.80(흐림)·0.85(확인)이다", () => {
    expect(WEAK_STAGE2_SCORE).toBe(0.8);
    expect(ALERT_STAGE2_SCORE).toBe(0.85);
  });

  it("2차 후보만 0.80 미만이면 흐리게 보인다(1차 점수는 계산법이 달라 보지 않는다)", () => {
    expect(isWeakCandidate(cand("2", "종류", 0.79))).toBe(true);
    expect(isWeakCandidate(cand("2", "종류", 0.8))).toBe(false);
    expect(isWeakCandidate(cand("1", "가나", 0.5))).toBe(false);
  });

  it("1차 정확 일치(같은 이름·동의어·별칭)를 2차보다 먼저 고른다", () => {
    const alert = findSimilarAlert([cand("2", "근로자", 0.95, 2), cand("1", "작업원", 0.8, 3), cand("1", "작업자", 1, 4)]);
    expect(alert).toEqual({ termName: "작업자", score: 1 });
  });

  it("정확 일치가 없으면 2차 0.85 이상 중 가장 높은 후보, 없으면 null", () => {
    expect(findSimilarAlert([cand("2", "구분", 0.86, 2), cand("2", "타입", 0.92, 3)])).toEqual({ termName: "타입", score: 0.92 });
    expect(findSimilarAlert([cand("2", "종류", 0.849, 2), cand("1", "유형코드", 0.85, 3)])).toBeNull();
    expect(findSimilarAlert([])).toBeNull();
  });

  it("확인 문구는 용어와 점수 둘째 자리까지 보인다", () => {
    expect(similarAlertMessage({ termName: "근로자", score: 0.8712 })).toBe(
      "비슷한 용어 「근로자」(0.87)이(가) 있습니다. 그래도 새 용어로 등록할까요?",
    );
  });

  it("저장 경고 — 약어 중복 문구와 동의어 겹침 문장을 모두 보이고 코드 SYNONYM_* 는 숨긴다", () => {
    expect(
      saveWarningLines(["ENG_ABBR_DUP", "SYNONYM_CLASH", "SYNONYM_EXISTS", "OTHER"], ["동의어 「형태」은(는) …"], "SHP"),
    ).toEqual(["영문 약어 `SHP` 이 이미 다른 용어에서 쓰이고 있습니다.", "OTHER", "동의어 「형태」은(는) …"]);
    expect(saveWarningLines(undefined, undefined, "")).toEqual([]);
  });

  // D-172 결정 14 — 합성어 약어가 함께 바뀐 것은 저장 알림이 따로 말한다(코드 글자를 그대로 보이지 않는다).
  it("저장 경고 — COMPOUND_ABBR_CHANGED 는 줄로 보이지 않는다", () => {
    expect(saveWarningLines(["COMPOUND_ABBR_CHANGED"], [], "CUS")).toEqual([]);
  });
});
