import { describe, expect, it } from "vitest";
import {
  contiguousRange,
  inputFromTokens,
  locateTokens,
  mergeTokensInInput,
  splitTokenInInput,
} from "../../../pages/dma/columnMng/tokens";
import type { NameToken } from "../../../pages/dma/columnMng/types";

/** TSK-04-04 design.md I3c — [합치기]·[나누기] 는 입력 글자만 고친다(따옴표로 묶음·띄어 씀). 분해는 서버가 다시 한다. */
function tk(seq: number, surface: string, status: NameToken["status"] = "MATCHED"): NameToken {
  return {
    seq,
    surface,
    status,
    termId: status === "UNKNOWN" ? null : seq,
    termName: status === "UNKNOWN" ? null : surface,
    senseNo: null,
    engAbbr: null,
    abbr: "X",
    candidates: [],
  };
}
const tokens = (...ss: string[]) => ss.map((s, i) => tk(i + 1, s));

describe("locateTokens", () => {
  it("붙여 쓴 토큰·띄운 토큰·따옴표 안 공백을 찾는다", () => {
    expect(locateTokens("원재료코일 두께", tokens("원재료", "코일", "두께"))).toEqual([
      { start: 0, end: 3 },
      { start: 3, end: 5 },
      { start: 6, end: 8 },
    ]);
    expect(locateTokens('"근 접" 조도', tokens("근접", "조도"))).toEqual([
      { start: 1, end: 4 },
      { start: 6, end: 8 },
    ]);
  });

  it("영문은 대소문자를 가리지 않고, 못 찾으면 null", () => {
    expect(locateTokens("coil 두께", tokens("COIL", "두께"))).not.toBeNull();
    expect(locateTokens("원재료", tokens("코일"))).toBeNull();
  });
});

describe("mergeTokensInInput", () => {
  it("이어진 토큰을 따옴표로 묶는다", () => {
    expect(mergeTokensInInput("근접 조도 센서", tokens("근", "접", "조도", "센서"), 0, 1)).toBe('"근접" 조도 센서');
    expect(mergeTokensInInput("원재료코일두께", tokens("원재료", "코일", "두께"), 1, 2)).toBe('원재료 "코일두께"');
  });

  it("이미 따옴표로 묶인 토큰과 합치면 바깥 따옴표까지 바꾼다", () => {
    expect(mergeTokensInInput('"근접" 조도 센서', tokens("근접", "조도", "센서"), 0, 1)).toBe('"근접조도" 센서');
  });

  it("한 개 이하·범위 밖이면 null", () => {
    expect(mergeTokensInInput("원재료 코일", tokens("원재료", "코일"), 1, 1)).toBeNull();
    expect(mergeTokensInInput("원재료 코일", tokens("원재료", "코일"), 0, 2)).toBeNull();
  });

  it("입력 자리를 못 찾으면 토큰으로 입력을 다시 만든다(미등록 두 글자 이상은 묶어 둔다)", () => {
    const ts = [tk(1, "원재료"), tk(2, "코일"), tk(3, "근접", "UNKNOWN")];
    expect(mergeTokensInInput("전혀 다른 글", ts, 0, 1)).toBe('"원재료코일" "근접"');
  });
});

describe("splitTokenInInput", () => {
  it("따옴표 토큰을 한 글자씩 나누면 띄어 쓴다", () => {
    expect(splitTokenInInput('"근접" 조도', tokens("근접", "조도"), 0, 1)).toBe("근 접 조도");
  });

  it("두 글자 이상인 쪽은 따옴표로 묶어 사전이 다시 붙이거나 나누지 못하게 한다", () => {
    expect(splitTokenInInput("원재료코일", tokens("원재료", "코일"), 0, 2)).toBe('"원재" 료 코일');
    expect(splitTokenInInput("원재료코일", tokens("원재료코일"), 0, 3)).toBe('"원재료" "코일"');
  });

  it("나눌 자리가 끝이거나 0 이면 null", () => {
    expect(splitTokenInInput("원재료", tokens("원재료"), 0, 3)).toBeNull();
    expect(splitTokenInInput("원재료", tokens("원재료"), 0, 0)).toBeNull();
  });
});

describe("inputFromTokens", () => {
  it("용어 자리는 용어 이름, 미등록 두 글자 이상은 따옴표로 묶어 [합치기] 경계를 지킨다", () => {
    const ts = [
      { ...tk(1, "근접"), termName: "근접" },
      tk(2, "조도센서", "UNKNOWN"),
      tk(3, "편", "UNKNOWN"),
      { ...tk(4, "원자재", "SYNONYM"), termName: "원재료" },
    ];
    expect(inputFromTokens(ts)).toBe('근접 "조도센서" 편 원자재'); // 동의어는 입력한 말 그대로(D-170)
  });
});

describe("contiguousRange", () => {
  const ts = tokens("a", "b", "c", "d");
  it("이어진 두 개 이상이면 배열 자리", () => {
    expect(contiguousRange(ts, [3, 2])).toEqual([1, 2]);
  });
  it("떨어졌거나 하나면 null", () => {
    expect(contiguousRange(ts, [1, 3])).toBeNull();
    expect(contiguousRange(ts, [2])).toBeNull();
    expect(contiguousRange(ts, [2, 9])).toBeNull();
  });
});
