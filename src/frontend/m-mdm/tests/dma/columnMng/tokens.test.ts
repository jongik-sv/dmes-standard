import { describe, expect, it } from "vitest";
import {
  PLACEHOLDER,
  composeLogicalName,
  composePhysName,
  hasPlaceholder,
  parseWordValue,
  repeatedTerms,
  replaceToken,
  tokenWord,
  wordOptions,
  wordValue,
  TOKEN_CHECK_COLUMN_WIDTH,
  TOKEN_COLUMN_SIZES,
} from "../../../pages/dma/columnMng/tokens";
import type { NameToken } from "../../../pages/dma/columnMng/types";

/** TSK-04-04 design.md §3.4 — 토큰 조합(불변 규칙 I1). 분해 규칙 자체는 서버가 한다. */
function token(
  seq: number,
  surface: string,
  status: NameToken["status"],
  abbr: string,
  termName?: string,
): NameToken {
  const resolved = status !== "UNKNOWN";
  return {
    seq,
    surface,
    status,
    termId: resolved ? seq * 10 : null,
    termName: resolved ? (termName ?? surface) : null,
    senseNo: resolved ? 1 : null,
    engAbbr: status === "NO_ABBR" || !resolved ? null : abbr,
    abbr,
    candidates: [],
  };
}

const tokens: NameToken[] = [
  token(1, "원자재", "SYNONYM", "RMTL", "원재료"),
  token(2, "코일", "MATCHED", "COIL"),
  token(3, "두께", "MATCHED", "THK"),
  token(4, "편차", "UNKNOWN", "***"),
];

describe("tokens", () => {
  it("자리 표시자는 글자 그대로 *** 다", () => {
    expect(PLACEHOLDER).toBe("***");
  });

  it("약어를 _ 로 잇고 UNKNOWN 은 *** 가 된다", () => {
    expect(composePhysName(tokens)).toBe("RMTL_COIL_THK_***");
  });

  it("NO_ABBR 도 *** 가 된다", () => {
    expect(
      composePhysName([
        token(1, "편성", "NO_ABBR", "***"),
        token(2, "두께", "MATCHED", "THK"),
      ]),
    ).toBe("***_THK");
    expect(hasPlaceholder([token(1, "편성", "NO_ABBR", "***")])).toBe(true);
  });

  it("논리명은 동의어·미등록은 입력한 말, 그 밖은 대표 용어 이름이다(D-170)", () => {
    expect(composeLogicalName(tokens)).toBe("원자재 코일 두께 편차");
  });

  it("서버가 준 낱말(word)이 먼저다 — 별칭은 서버가 대표 이름을 준다", () => {
    const alias = { ...token(1, "코일ID", "MATCHED", "COIL", "코일"), word: "코일" };
    expect(tokenWord(alias)).toBe("코일");
    expect(composeLogicalName([alias, tokens[2]])).toBe("코일 두께");
  });

  it("hasPlaceholder 는 미해결 토큰이 있는지 본다", () => {
    expect(hasPlaceholder(tokens)).toBe(true);
    expect(hasPlaceholder(tokens.slice(0, 3))).toBe(false);
  });

  it("replaceToken 으로 *** 자리를 용어로 바꾸면 물리명·논리명이 다시 계산된다", () => {
    const next = replaceToken(tokens, 4, {
      termId: 99,
      termName: "편차",
      senseNo: 1,
      engAbbr: "DEV",
    });

    expect(next[3].status).toBe("MATCHED");
    expect(next[3].abbr).toBe("DEV");
    expect(next[3].termId).toBe(99);
    expect(composePhysName(next)).toBe("RMTL_COIL_THK_DEV");
    expect(composeLogicalName(next)).toBe("원자재 코일 두께 편차");
    expect(hasPlaceholder(next)).toBe(false);
    expect(tokens[3].status).toBe("UNKNOWN");
  });

  it("약어 없는 용어로 바꾸면 NO_ABBR 로 남는다", () => {
    const next = replaceToken(tokens, 4, {
      termId: 7,
      termName: "편성",
      senseNo: 1,
      engAbbr: null,
    });

    expect(next[3].status).toBe("NO_ABBR");
    expect(composePhysName(next)).toBe("RMTL_COIL_THK_***");
  });
});

// e2e(mdm-user 여정) — 1280 기본 폭에서 분해 토큰 표가 받는 폭은 565px(실측)인데 열 폭 합이 640px 이라, 처음 그릴 때 가로 스크롤
// 막대가 잠깐 드러나 자동 높이 표의 마지막 행 [*** 용어 등록] 버튼을 덮었다(2026-10-03). fit 그리드는 칸이 좁으면 minWidth(없으면
// width)까지 줄고 그 합이 표 폭보다 넓으면 넘친다. 세로 스크롤바 몫(Windows 고정 약 17px)을 빼 예산은 565 - 17 = 548px 이다(§30).
// 레이아웃은 happy-dom 이 계산하지 않아 열 정의의 최소 폭 합으로 고정하고, 실제 폭은 e2e 가 본다.
describe("분해 토큰 표 열 폭", () => {
  it("열 최소 폭 합이 1280 폭에서 표가 받는 폭(세로 스크롤바 몫 제외 548px) 안에 든다", () => {
    const sizes = Object.values(TOKEN_COLUMN_SIZES) as Array<{ width: number; minWidth?: number }>;
    const minSum = sizes.reduce((sum, c) => sum + (c.minWidth ?? c.width), 0);
    expect(minSum + TOKEN_CHECK_COLUMN_WIDTH).toBeLessThanOrEqual(548);
  });

  it("처리 칸은 줄이지 않는다 — 버튼·긴 안내 문구를 그리고 제목(title)이 없다", () => {
    const action = TOKEN_COLUMN_SIZES.ACTION as { width: number; minWidth?: number };
    expect(action.minWidth ?? action.width).toBeGreaterThanOrEqual(220);
  });
});

describe("사용할 말(D-170)", () => {
  const gubun = {
    termId: 318, termName: "구분", senseNo: 1, engAbbr: "TP", via: "SYNONYM" as const, synonyms: ["유형", "종류", "타입"],
  };
  const typed: NameToken = { ...token(2, "유형", "SYNONYM", "TP", "구분"), termId: 318, word: "유형", candidates: [gubun] };

  it("후보 용어의 대표 이름과 동의어를 고를 수 있고, 값은 용어ID|낱말이다", () => {
    expect(wordOptions(typed).map((o) => o.label)).toEqual(["구분 (대표)", "유형", "종류", "타입"]);
    expect(wordValue(typed)).toBe("318|유형");
    expect(parseWordValue("318|유형")).toEqual({ termId: 318, word: "유형" });
    expect(parseWordValue("x")).toBeNull();
  });

  it("같은 용어 안에서 낱말을 바꾸면 논리명만 바뀌고 물리명은 그대로다", () => {
    const prd: NameToken = { ...token(1, "제품", "MATCHED", "PRD"), word: "제품" };
    const base = [prd, typed];
    const pick = { termId: 318, termName: "구분", senseNo: 1, engAbbr: "TP" };
    const asType = replaceToken(base, 2, pick, "타입");
    const asMain = replaceToken(base, 2, pick, "구분");
    expect(composeLogicalName(asType)).toBe("제품 타입");
    expect(asType[1].status).toBe("SYNONYM");
    expect(composeLogicalName(asMain)).toBe("제품 구분");
    expect(asMain[1].status).toBe("MATCHED");
    expect(composePhysName(asType)).toBe("PRD_TP");
    expect(composePhysName(asMain)).toBe("PRD_TP");
  });

  it("동음이의어는 낱말마다 어느 용어인지 붙이고 AMBIGUOUS 를 유지한다", () => {
    const amb: NameToken = {
      ...token(1, "책임자", "AMBIGUOUS", "RSP", "책임자"), termId: 50, word: "책임자",
      candidates: [
        { termId: 50, termName: "책임자", senseNo: 1, engAbbr: "RSP", via: "NAME", synonyms: [] },
        { termId: 60, termName: "담당자", senseNo: 1, engAbbr: "CHR", via: "SYNONYM", synonyms: ["책임자"] },
      ],
    };
    expect(wordOptions(amb).map((o) => o.label)).toEqual(["책임자 — 책임자 RSP", "담당자 — 담당자 CHR", "책임자 — 담당자 CHR"]);
    const next = replaceToken([amb], 1, { termId: 60, termName: "담당자", senseNo: 1, engAbbr: "CHR" }, "책임자");
    expect(next[0].status).toBe("AMBIGUOUS");
    expect(composeLogicalName(next)).toBe("책임자");
    expect(composePhysName(next)).toBe("CHR");
  });

  it("같은 용어가 두 번 들어가면 알려 준다 — 부재료 유형 구분", () => {
    const smtl: NameToken = { ...token(1, "부재료", "MATCHED", "SMTL"), termId: 1 };
    const again: NameToken = { ...token(3, "구분", "MATCHED", "TP"), termId: 318 };
    expect(repeatedTerms([smtl, typed, again])).toEqual(["구분"]);
    expect(repeatedTerms([smtl, typed])).toEqual([]);
  });
});
