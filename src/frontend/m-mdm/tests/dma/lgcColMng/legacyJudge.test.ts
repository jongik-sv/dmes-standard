// lgcColMng 탭 ① 「선택한 컬럼」 순수 도우미 — 낱말별 유사도 표시, *** 채우기, 등록 판정, 다듬은 설명 기본값,
// 용어 사전에 없는 낱말 표시, 목록 「맵핑」·「대상」 칸.
import { describe, expect, it } from "vitest";

import { scoreGuideOf } from "@/score-guide";

import {
  ENCODER_OFF_MESSAGE,
  chipScoreText,
  cleanDefault,
  descSplitText,
  embeddingFill,
  listDescParts,
  listMapCell,
  listMapTip,
  looksJoined,
  mapSummaryText,
  markTokens,
  markWords,
  mergeSim,
  regTargetCell,
  regTargetHeadText,
  registerJudgement,
  rowUnknownWords,
  simHeadText,
  simRows,
  simTone,
  targetMessage,
} from "../../../pages/dma/lgcColMng/LegacyJudge";
import type { MapEntry, SimToken, TokenSimResult } from "../../../pages/dma/lgcColMng/types";

const cand = (termName: string, abbr: string | null, score: number, termId = 1) => ({ termId, termName, abbr, score });
const simTok = (seq: number, surface: string, status: string, candidates: SimToken["candidates"], matchScore: number | null = null): SimToken => ({
  seq,
  surface,
  status,
  termId: null,
  termName: null,
  abbr: null,
  matchScore,
  candidates,
});

// 시안 1-B 의 ABS_CHM_SLP_AMT — 탈지 약품 보급 량, 미등록 낱말 2개.
const ABS_TOKENS = [
  { seq: 1, surface: "탈지", status: "MATCHED", termName: "탈지", abbr: "ABS", numeric: false },
  { seq: 2, surface: "약품", status: "UNKNOWN", termName: null, abbr: null, numeric: false },
  { seq: 3, surface: "보급", status: "MATCHED", termName: "보급", abbr: "PRVS", numeric: false },
  { seq: 4, surface: "량", status: "UNKNOWN", termName: null, abbr: null, numeric: false },
];
const ABS_SIM: TokenSimResult = {
  encoderEnabled: true,
  model: "KURE",
  tokens: [
    simTok(1, "탈지", "MATCHED", [cand("탈지 탱크", "ABS_TNK", 0.82)], 0.99),
    simTok(2, "약품", "UNKNOWN", [cand("약제", "AGNT", 0.81), cand("약액", "SOLN", 0.77), cand("첨가제", "ADTV", 0.69), cand("세정제", "CLNR", 0.66), cand("도료", "PNT", 0.58), cand("여섯째", "SIX", 0.5)]),
    simTok(3, "보급", "MATCHED", [cand("공급", "SPLY", 0.88)], 0.97),
    simTok(4, "량", "UNKNOWN", [cand("수량", "QTY", 0.84)]),
  ],
};
const ABS_SUGGEST = { logical: "탈지 *** 보급 ***", phys: "ABS_***_PRVS_***", dictColId: null, placeholder: true };

const map = (lgcColId: number, colId: number | null, mapStat: "DRAFT" | "CONFIRMED" | null = colId ? "DRAFT" : null, extra: Partial<MapEntry> = {}): MapEntry => ({
  lgcColId,
  owner: "O",
  tableName: `T${lgcColId}`,
  colId,
  colName: colId === 7 ? "코일 ID" : colId === 9 ? "소재 코일 ID" : null,
  colPhys: colId === 7 ? "COIL_ID" : colId === 9 ? "MTRL_COIL_ID" : null,
  mapStat,
  procStat: "SPLIT",
  ...extra,
});

describe("낱말별 유사도 표시", () => {
  it("0.80 이상 진하게, 0.65 미만 흐리게", () => {
    expect(simTone(0.8)).toBe("strong");
    expect(simTone(0.79)).toBe("normal");
    expect(simTone(0.65)).toBe("normal");
    expect(simTone(0.64)).toBe("dim");
    expect(simTone(null)).toBe("normal");
  });

  it("칩 점수 — 등록 낱말은 맞춘 점수, 미등록 낱말은 「→ 1위 이름 점수」, 없으면 빈 글", () => {
    expect(chipScoreText(ABS_SIM.tokens[0])).toBe("0.99");
    expect(chipScoreText(ABS_SIM.tokens[1])).toBe("→ 약제 0.81");
    expect(chipScoreText(simTok(1, "x", "UNKNOWN", []))).toBe("");
    expect(chipScoreText(simTok(1, "x", "MATCHED", [], null))).toBe("");
  });

  it("모델이 바뀌면 응답의 기준으로 본다(KURE-v3)", () => {
    const v3 = scoreGuideOf({ wordSame: 0.65, wordNear: 0.45, termNear: 0.55, termSame: 0.65 });
    expect([0.65, 0.64, 0.45, 0.44].map((s) => simTone(s, v3))).toEqual(["strong", "normal", "normal", "dim"]);
    const t = simTok(1, "약품", "UNKNOWN", [cand("약제", "AGNT", 0.7)]);
    expect(simRows(t, v3)[0].tag).toBe("같은 뜻 후보");
    expect(simRows(t)[0].tag).toBe("");
    const base = { logical: "***", phys: "***" };
    expect(embeddingFill(base, mergeSim([t], { encoderEnabled: true, model: null, tokens: [t] }), v3)?.phys).toBe("AGNT");
    expect(embeddingFill(base, mergeSim([t], { encoderEnabled: true, model: null, tokens: [t] }))).toBeNull();
  });

  it("후보 표 — 서버가 준 후보 전부, 0.80 이상만 「같은 뜻 후보」", () => {
    const rows = simRows(ABS_SIM.tokens[1]);
    expect(rows).toHaveLength(6);
    expect(rows[0]).toEqual({ rank: 1, name: "약제", abbr: "AGNT", score: "0.81", tone: "strong", tag: "같은 뜻 후보" });
    expect(rows[1].tag).toBe("");
    expect(rows[4].tone).toBe("dim");
  });

  it("표 위 한 줄 — 일치·별칭·미등록", () => {
    expect(simHeadText({ status: "MATCHED", matchScore: 0.99, termName: "탈지" })).toBe("등록된 용어와 일치 0.99 · 비슷한 다른 용어");
    expect(simHeadText({ status: "SYNONYM", matchScore: 0.83, termName: "실제" })).toBe("「실제」의 별칭으로 일치 0.83");
    expect(simHeadText({ status: "UNKNOWN", matchScore: null, termName: null })).toBe("미등록 낱말 · 비슷한 등록 용어 순위");
  });

  it("분해 토큰에 seq 로 유사도를 붙인다. 없으면 null", () => {
    const merged = mergeSim(ABS_TOKENS, ABS_SIM);
    expect(merged[1].sim?.surface).toBe("약품");
    expect(mergeSim(ABS_TOKENS, null)[0].sim).toBeNull();
  });
});

describe("*** 를 임베딩 추천으로 채우기", () => {
  it("미등록 낱말마다 0.80 이상 1위가 있으면 차례대로 바꾼다", () => {
    const fill = embeddingFill(ABS_SUGGEST, mergeSim(ABS_TOKENS, ABS_SIM));
    expect(fill).toMatchObject({ logical: "탈지 약제 보급 수량", phys: "ABS_AGNT_PRVS_QTY" });
    expect(fill?.pairs.map((p) => p.surface)).toEqual(["약품", "량"]);
  });

  it("1위가 0.80 미만이거나 약어가 없으면 만들지 않는다", () => {
    const low = { ...ABS_SIM, tokens: ABS_SIM.tokens.map((t) => (t.seq === 4 ? { ...t, candidates: [cand("수량", "QTY", 0.79)] } : t)) };
    expect(embeddingFill(ABS_SUGGEST, mergeSim(ABS_TOKENS, low))).toBeNull();
    const noAbbr = { ...ABS_SIM, tokens: ABS_SIM.tokens.map((t) => (t.seq === 4 ? { ...t, candidates: [cand("수량", null, 0.9)] } : t)) };
    expect(embeddingFill(ABS_SUGGEST, mergeSim(ABS_TOKENS, noAbbr))).toBeNull();
  });

  it("물리명의 *** 수가 미등록 낱말 수와 다르면 만들지 않는다", () => {
    expect(embeddingFill({ logical: "탈지 *** 보급 ***", phys: "ABS_***_PRVS" }, mergeSim(ABS_TOKENS, ABS_SIM))).toBeNull();
  });

  it("논리명에 *** 가 없으면 낱말 글자를 바꾼다", () => {
    const fill = embeddingFill({ logical: "탈지 약품 보급 량", phys: "ABS_***_PRVS_***" }, mergeSim(ABS_TOKENS, ABS_SIM));
    expect(fill?.logical).toBe("탈지 약제 보급 수량");
  });

  it("미등록 낱말이 없으면 null", () => {
    expect(embeddingFill({ logical: "탈지", phys: "ABS" }, mergeSim([ABS_TOKENS[0]], ABS_SIM))).toBeNull();
  });
});

describe("등록 판정", () => {
  it("미등록 낱말 — 불가, 용어 대상 단추, 추천으로 이름 고치기, 사전 컬럼 찾기", () => {
    const merged = mergeSim(ABS_TOKENS, ABS_SIM);
    const fill = embeddingFill(ABS_SUGGEST, merged);
    const j = registerJudgement({ columnName: "ABS_CHM_SLP_AMT", tokens: ABS_TOKENS, suggest: ABS_SUGGEST, sim: ABS_SIM, fill, maps: [map(1, null), map(2, null)] });
    expect(j.ok).toBe(false);
    expect(j.label).toBe("컬럼 등록 불가 — 미등록 낱말 2개");
    expect(j.reasons[0]).toEqual({
      text: "미등록 낱말: 「약품」, 「량」. 이대로는 새 컬럼을 만들 수 없음",
      btn: "용어 대상 탭에서 보기",
      action: { kind: "cand", words: ["약품", "량"], addWords: ["약품", "량"] },
    });
    expect(j.reasons[1]).toEqual({
      text: "임베딩 추천: 약품 → 약제(0.81), 량 → 수량(0.84). 같은 뜻이면 추천으로 이름을 고쳐 바로 등록",
      btn: "추천으로 이름 고치기",
      action: { kind: "fill", logical: "탈지 약제 보급 수량", phys: "ABS_AGNT_PRVS_QTY" },
    });
    expect(j.reasons[2].action).toEqual({ kind: "dict" });
    // 맵핑이 하나도 없으면 맵핑 줄은 없다.
    expect(j.reasons.some((r) => r.text.startsWith("맵핑"))).toBe(false);
  });

  // 사용자 지적(2026-12-22) — TAG·발행 을 확인함까지 했는데 「미등록 낱말」 로 다시 용어 대상에 올리라고 나왔다.
  const TAG_TOKENS = [
    { seq: 1, surface: "TAG", status: "CANDIDATE", termName: null, abbr: "TAG", numeric: false },
    { seq: 2, surface: "발행", status: "CANDIDATE", termName: null, abbr: "PUB", numeric: false },
    { seq: 3, surface: "사번", status: "MATCHED", termName: "사번", abbr: "UID", numeric: false },
  ];
  const TAG_SUGGEST = { logical: "TAG 발행 사번", phys: "TAG_PUB_UID", dictColId: null, placeholder: true };

  it("모르는 낱말이 모두 확인함 — 용어 사전 등록만 남았다고 알린다(용어 대상으로·임베딩 추천 없음)", () => {
    const sim: TokenSimResult = { encoderEnabled: true, model: null, tokens: [simTok(1, "TAG", "CANDIDATE", [cand("플래그", "FLG", 0.57)]), simTok(2, "발행", "CANDIDATE", [cand("출고", "SHIP", 0.51)])] };
    const j = registerJudgement({
      columnName: "TAG_PUB_EMP",
      tokens: TAG_TOKENS,
      suggest: TAG_SUGGEST,
      sim,
      candWords: [{ word: "tag", candId: 2796, candStat: "CONFIRMED" }, { word: "발행", candId: 2350, candStat: "CONFIRMED" }],
    });
    expect(j).toMatchObject({ ok: false, pending: true, label: "용어 사전 등록만 남음 — 확인함 낱말 2개" });
    expect(j.reasons).toEqual([
      {
        text: "확인함 낱말: 「TAG」(TAG), 「발행」(PUB). 용어 대상 탭 [확인함 일괄 등록]으로 용어 사전에 등록하면 새 컬럼을 만들 수 있음",
        btn: "용어 대상 탭에서 보기",
        action: { kind: "cand", words: ["TAG", "발행"], addWords: [] },
      },
    ]);
  });

  it("확인함과 모르는 낱말이 섞임 — 나눠 알리고, 이미 용어 대상인 낱말은 다시 올리지 않는다", () => {
    const tokens = [TAG_TOKENS[0], { seq: 2, surface: "발행", status: "UNKNOWN", termName: null, abbr: null, numeric: false }, { seq: 3, surface: "곡률", status: "UNKNOWN", termName: null, abbr: null, numeric: false }];
    const j = registerJudgement({
      columnName: "X",
      tokens,
      candWords: [{ word: "TAG", candId: 1, candStat: "CONFIRMED" }, { word: "발행", candId: 2, candStat: "INFERRED" }],
    });
    expect(j.label).toBe("컬럼 등록 불가 — 미등록 낱말 2개");
    expect(j.pending).toBeFalsy();
    expect(j.reasons[0]).toMatchObject({ text: "미등록 낱말: 「발행」(유추됨), 「곡률」. 이대로는 새 컬럼을 만들 수 없음", action: { kind: "cand", words: ["발행", "곡률"], addWords: ["곡률"] } });
    expect(j.reasons[1].text).toContain("확인함 낱말: 「TAG」(TAG).");
  });

  it("추천 이름이 사전에 있으면 [이 사전 컬럼에 맵핑]", () => {
    const tokens = [
      { seq: 1, surface: "이상", status: "MATCHED", termName: "이상", abbr: "ABML", numeric: false },
      { seq: 2, surface: "유무", status: "UNKNOWN", termName: null, abbr: null, numeric: false },
    ];
    const sim: TokenSimResult = { encoderEnabled: true, model: null, tokens: [simTok(1, "이상", "MATCHED", [], 0.98), simTok(2, "유무", "UNKNOWN", [cand("여부", "YN", 0.88)])] };
    const suggest = { logical: "이상 ***", phys: "ABML_***", dictColId: null, placeholder: true };
    const fill = embeddingFill(suggest, mergeSim(tokens, sim));
    expect(fill?.phys).toBe("ABML_YN");
    const j = registerJudgement({ columnName: "ABML_YN", tokens, suggest, sim, fill, fillDict: { colId: 5, columnName: "이상 여부", physName: "ABML_YN" } });
    const pick = j.reasons.find((r) => r.btn === "이 사전 컬럼에 맵핑")!;
    expect(pick.text).toBe("임베딩 추천: 유무 → 여부(0.88). 추천 이름 「이상 여부 (ABML_YN)」은 사전에 이미 있음");
    expect(pick.action).toEqual({ kind: "pick", colId: 5, columnName: "이상 여부", physName: "ABML_YN" });
    expect(j.reasons.some((r) => r.btn === "사전 컬럼 찾기")).toBe(false);
  });

  it("미등록 낱말 하나·추천 못 만듦 — 1위 후보를 이유 줄에 붙인다. 붙여 쓴 덩어리는 띄어 쓰라고 알린다", () => {
    const tokens = [{ seq: 1, surface: "수요가", status: "UNKNOWN", termName: null, numeric: false }];
    const sim: TokenSimResult = { encoderEnabled: true, model: null, tokens: [simTok(1, "수요가", "UNKNOWN", [cand("고객", null, 0.83)])] };
    const j = registerJudgement({ columnName: "ACT_CUS_CD", tokens, sim, suggest: { logical: "***", phys: "***", dictColId: null, placeholder: true } });
    expect(j.reasons[0].text).toBe("미등록 낱말: 「수요가」. 임베딩 추천 1위 「고객」(0.83)");
    const joined = registerJudgement({ columnName: "X", tokens: [{ seq: 1, surface: "코일편차", status: "UNKNOWN", termName: null, numeric: false }] });
    expect(joined.reasons[1].text).toContain("「코일편차」은(는) 띄어 쓰지 않은 여러 낱말일 수 있음");
    expect(looksJoined("수요가")).toBe(false);
  });

  it("모두 등록 낱말 — 사전에 있으면 그 이름, 없으면 새로 만듦, 별칭·이름 같음 줄", () => {
    const tokens = [
      { seq: 1, surface: "실", status: "SYNONYM", termName: "실제", numeric: false },
      { seq: 2, surface: "휴지", status: "MATCHED", termName: "휴지", numeric: false },
    ];
    const made = registerJudgement({ columnName: "ACTL_PAU", tokens, suggest: { logical: "실제 휴지", phys: "ACTL_PAU", dictColId: null, placeholder: false } });
    expect(made).toMatchObject({ ok: true, label: "컬럼 등록 가능 — 사전에 없어 새로 만듦" });
    expect(made.reasons.map((r) => r.text)).toEqual(["「실」은(는) 「실제」의 별칭으로 분해", "기존 컬럼명과 새 물리명이 같음 — 이관 때 이름 변경 없음"]);
    const exists = registerJudgement({
      columnName: "COIL_ID",
      tokens: [{ seq: 1, surface: "코일", status: "MATCHED", termName: "코일", numeric: false }],
      suggest: { logical: "코일 ID", phys: "COIL_ID", dictColId: 7, placeholder: false },
      suggestDict: { colId: 7, columnName: "코일 ID", physName: "COIL_ID" },
    });
    expect(exists.label).toBe("컬럼 등록 가능 — 사전에 「코일 ID (COIL_ID)」 있음");
  });

  it("설명 갈림·맵핑 상태 줄", () => {
    const j = registerJudgement({
      columnName: "COIL_ID",
      tokens: [{ seq: 1, surface: "코일", status: "MATCHED", termName: "코일", numeric: false }],
      descs: [
        { cleanCmt: "코일ID", comments: "코일ID", rowCnt: 176 },
        { cleanCmt: "코일번호", comments: "코일번호", rowCnt: 14 },
        { cleanCmt: null, comments: null, rowCnt: 3 },
      ],
      maps: [map(1, 7), map(2, 7), map(3, 9), map(4, null)],
    });
    expect(j.reasons.map((r) => r.text)).toEqual([
      "설명이 2종으로 갈림(코일ID 176 · 코일번호 14). 뜻이 다르면 관련 테이블에서 행을 체크해 다른 사전 컬럼에 맵핑",
      "맵핑: 코일 ID 가안 2행 · 소재 코일 ID 가안 1행 · 맵핑 안 됨 1행",
    ]);
  });

  it("대상 행이 모두 확정 — 바꾸지 않음", () => {
    const j = registerJudgement({ columnName: "ACCESS_IP", tokens: [], maps: [map(1, 7, "CONFIRMED"), map(2, 7, "CONFIRMED"), map(3, null, null, { procStat: "EXCLUDED" })] });
    expect(j).toEqual({ ok: true, label: "맵핑 확정됨 — 바꾸려면 변환 규칙에서 확정 해제", reasons: [{ text: "확정된 맵핑은 이 화면에서 바꾸지 않음" }] });
  });

  it("분해 전 — 판정할 수 없음, 사전 컬럼 찾기는 있다", () => {
    const j = registerJudgement({ columnName: "X", tokens: [] });
    expect(j.ok).toBe(false);
    expect(j.label).toBe("용어 대조 전 — 판정할 수 없음");
    expect(j.reasons.some((r) => r.action?.kind === "dict")).toBe(true);
  });

  it("맵핑 요약 — 한 컬럼에 모두 가안이면 한 줄, 없으면 null. 설명 1종이면 갈림 줄 없음", () => {
    expect(mapSummaryText([map(1, 7), map(2, 7)])).toBe("2행 모두 가안으로 맵핑됨");
    expect(mapSummaryText([map(1, null)])).toBeNull();
    expect(descSplitText([{ cleanCmt: "a", comments: "a", rowCnt: 1 }])).toBeNull();
  });
});

describe("다듬은 설명 기본값", () => {
  const split = { mode: "FORWARD" as const, input: null, logical: null, phys: null, placeholder: true, tokens: ABS_TOKENS.map((t) => ({ ...t, word: null, via: null, termId: null, candId: null })) };

  it("분해 낱말을 한 칸씩 띄운다 — 모르는 낱말도 *** 가 아니라 그 글자", () => {
    expect(cleanDefault({ cleanCmt: "탈지약품보급량", cleanEdited: false, split })).toBe("탈지 약품 보급 량");
  });

  it("사람이 고친 설명이면 그 글", () => {
    expect(cleanDefault({ cleanCmt: "탈지 약품 보급량", cleanEdited: true, split })).toBe("탈지 약품 보급량");
  });

  it("토큰이 없거나 역분해면 다듬은 설명", () => {
    expect(cleanDefault({ cleanCmt: "코일ID", cleanEdited: false, split: null })).toBe("코일ID");
    expect(cleanDefault({ cleanCmt: "", cleanEdited: false, split: { ...split, mode: "REVERSE" } })).toBe("");
    expect(cleanDefault(null)).toBe("");
  });
});

describe("용어 사전에 없는 낱말 표시", () => {
  it("토큰 — 낱말을 띄워 잇고 UNKNOWN·CANDIDATE 만 표시, 숫자는 빼고", () => {
    expect(
      markTokens([
        { surface: "탈지", status: "MATCHED" },
        { surface: "약품", status: "UNKNOWN" },
        { surface: "보급", status: "CANDIDATE" },
        { surface: "2", status: "UNKNOWN", numeric: true },
      ]),
    ).toEqual([
      { text: "탈지 ", unknown: false },
      { text: "약품", unknown: true },
      { text: " ", unknown: false },
      { text: "보급", unknown: true },
      { text: " 2", unknown: false },
    ]);
  });

  it("글 — 낱말이 나온 곳을 모두, 긴 낱말 먼저, 겹치지 않게", () => {
    expect(markWords("탈지약품보급량", ["량", "약품"])).toEqual([
      { text: "탈지", unknown: false },
      { text: "약품", unknown: true },
      { text: "보급", unknown: false },
      { text: "량", unknown: true },
    ]);
    expect(markWords("코일편차 편차", ["편차", "코일편차"])).toEqual([
      { text: "코일편차", unknown: true },
      { text: " ", unknown: false },
      { text: "편차", unknown: true },
    ]);
    expect(markWords("코일ID", [])).toEqual([{ text: "코일ID", unknown: false }]);
    expect(markWords("", ["a"])).toEqual([]);
  });

  it("목록 설명 칸 — 토큰이 있으면 토큰, 없으면 unknownWords 로 글에서 찾는다", () => {
    expect(listDescParts({ tokens: [{ surface: "약품", status: "UNKNOWN" }] }, "무시")).toEqual([{ text: "약품", unknown: true }]);
    expect(listDescParts({ unknownWords: ["약품"] }, "탈지 약품")).toEqual([
      { text: "탈지 ", unknown: false },
      { text: "약품", unknown: true },
    ]);
    expect(listDescParts({}, "코일 ID")).toEqual([{ text: "코일 ID", unknown: false }]);
  });

  it("관련 테이블 행 — 설명 열쇠가 같은 설명 묶음의 모르는 낱말", () => {
    const descs = [
      { descKey: "탈지약품보급량", cleanCmt: "탈지약품보급량", comments: "탈지약품보급량", split: { tokens: [{ surface: "약품", status: "UNKNOWN" }] } },
    ] as never;
    expect(rowUnknownWords({ cleanCmt: "탈지약품보급량", comments: "x" }, descs)).toEqual(["약품"]);
    expect(rowUnknownWords({ cleanCmt: null, comments: "다른 설명" }, descs)).toEqual([]);
    expect(rowUnknownWords({ cleanCmt: null, comments: null }, descs)).toEqual([]);
  });
});

describe("목록 「맵핑」·「대상」 칸", () => {
  it("맵핑 — 없음·여러 개·가안·확정(묶음 상태 규칙 확정·이관 끝)", () => {
    expect(listMapCell({ mappedCnt: 0 })).toMatchObject({ label: "맵핑 안 됨", muted: true });
    expect(listMapCell({ mappedCnt: 3, mapColCnt: 2 }).label).toBe("여러 개");
    expect(listMapCell({ mappedCnt: 1, mapColCnt: 1, groupStat: "SPLIT" }).label).toBe("가안");
    expect(listMapCell({ mappedCnt: 2, mapColCnt: 1, groupStat: "RULED" }).label).toBe("확정");
    // 일부 행만 맵핑해도 한 컬럼이면 가안.
    expect(listMapCell({ mappedCnt: 1, mapColCnt: 1, groupStat: "NEW" }).label).toBe("가안");
    // 행에 mapStat 이 오면 그 값.
    expect(listMapCell({ mappedCnt: 2, mapColCnt: 1, mapStat: "CONFIRMED", groupStat: "SPLIT" }).label).toBe("확정");
    expect(listMapCell({ mappedCnt: 2, mapColCnt: 1, mapStat: "MIXED" }).label).toBe("여러 개");
  });

  it("맵핑 툴팁 — 이름과 행 수", () => {
    expect(listMapTip({ mappedCnt: 2, tableCnt: 3, mapColName: "코일 ID", mapColPhys: "COIL_ID" })).toBe("코일 ID (COIL_ID) · 맵핑 2 / 3행");
    expect(listMapTip({ mappedCnt: 0, tableCnt: 3 })).toBe("");
  });

  it("대상 — Y 대상, PART 일부 대상, 그 밖 흐린 대상 아님", () => {
    expect(regTargetCell("Y")).toMatchObject({ label: "대상", muted: false });
    expect(regTargetCell("PART").label).toBe("일부 대상");
    expect(regTargetCell("N")).toMatchObject({ label: "대상 아님", muted: true });
    expect(regTargetCell(undefined).label).toBe("대상 아님");
    expect(regTargetHeadText("Y")).toBe("등록 대상");
    expect(regTargetHeadText("PART")).toBe("일부 등록 대상");
    expect(regTargetHeadText(null)).toBe("등록 대상 아님");
  });

  it("등록 대상 알림 — 행 단위", () => {
    expect(targetMessage("add", 3)).toBe("3행을 등록 대상에 담았습니다 — 「등록 대상」 탭에서 한 번에 처리");
    expect(targetMessage("remove", 1200)).toBe("1,200행을 등록 대상에서 뺐습니다");
  });

  it("인코더 꺼짐 문구", () => {
    expect(ENCODER_OFF_MESSAGE).toBe("임베딩 모델이 꺼져 있어 유사도를 표시하지 않습니다");
  });
});
