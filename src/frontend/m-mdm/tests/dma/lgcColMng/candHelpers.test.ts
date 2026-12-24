// lgcColMng 탭 ② 용어 대상 — 서버 행 → 화면 칸, 상세 초안·사람 수정, 유추 진행 글·조회 판단, 일괄 등록 대상, 모으기 반복.
import { describe, expect, it } from "vitest";

import {
  aiResultText,
  actionLabel,
  splitPartsOf,
  aiText,
  aliasTermIdOf,
  canDeleteCand,
  checksSummary,
  collectProgressText,
  collectUntilDone,
  deleteCheckedLabel,
  deleteConfirmText,
  deleteResultMessage,
  draftToFix,
  editedKeys,
  confBadge,
  alignDoneMessage,
  alignDraftOf,
  alignPartsOf,
  alignPlace,
  alignToggleCut,
  alignWords,
  columnPartList,
  evidenceMark,
  inferStartMessage,
  resplitLabel,
  evidenceRows,
  evidenceTables,
  abbrHintLabel,
  abbrHintTitle,
  abbrHintTone,
  columnPieces,
  goalLeftText,
  goalText,
  inferDoneText,
  inferProgressText,
  initialDraft,
  isAbbrGroup,
  keywordNotice,
  isStrongKure,
  mergeChecks,
  modelOptions,
  nextPollDelay,
  normalizeCandRow,
  normalizeCandView,
  parseParts,
  pickModelId,
  registeredPercent,
  registerLines,
  repCandIdOf,
  repTermText,
  kureRepValue,
  registerTargets,
  renameWordsCheck,
  renameWordsOf,
  refFillDraft,
  repTermOptions,
  rowChecksText,
  srcKindText,
  statusTabItems,
  surfaceList,
  sysUseText,
  toCompoundRow,
  toListRow,
  wordCutMessage,
} from "../../../pages/dma/lgcColMng/CandHelpers";
import { wordCutDefault, wordCutMultiProblem, wordCutWordOf, wordMergeWordOf } from "../../../pages/dma/lgcColMng/WordCutModal";
import type { CandRow } from "../../../pages/dma/lgcColMng/CandTypes";

const ROW: CandRow = {
  candId: 1,
  word: "매수",
  stat: "INFERRED",
  srcColCnt: 38,
  srcRowCnt: 120,
  aiTermName: "매수",
  aiAbbr: "SHT_CNT",
  aiAction: "COMPOUND",
  aiConfidence: "H",
  fixTermName: null,
  fixAbbr: null,
  termId: null,
  inferErr: null,
};

describe("목록 행", () => {
  it("시안 열 키로 바꾼다 — 걸린 설명·행, 조치·유추 결과·신뢰도", () => {
    expect(toListRow(ROW)).toEqual({
      candId: 1,
      word: "매수",
      hasHint: false,
      srcKind: "모르는 낱말",
      abbrHint: "",
      abbrHintTip: null,
      wordContext: "",
      srcText: "38 · 120",
      candStat: "INFERRED",
      action: "합성어",
      aiResult: "매수 · SHT_CNT",
      confidence: "높음",
      checks: "—",
    });
  });

  it("사람 힌트 — hasHint 또는 hint 글이 있으면 표지", () => {
    expect(toListRow({ ...ROW, hasHint: true }).hasHint).toBe(true);
    expect(toListRow({ ...ROW, hint: "ANN 은 소둔 약어" }).hasHint).toBe(true);
    expect(toListRow({ ...ROW, hint: "  " }).hasHint).toBe(false);
  });

  it("대체(별칭)는 「→ 대표」, 확정 값이 유추 값보다 먼저", () => {
    expect(aiResultText({ ...ROW, aiAction: "ALIAS", aiTermName: "케미컬", aiAbbr: "CHM" })).toBe("→ 케미컬 · CHM");
    expect(aiResultText({ ...ROW, fixTermName: "시트 수", fixAbbr: "SHT_CNT" })).toBe("시트 수 · SHT_CNT");
    expect(aiResultText({ ...ROW, aiTermName: null, aiAbbr: null })).toBe("—");
  });

  it("출처 — 서버 값, 없으면 글자 종류", () => {
    expect(srcKindText({ word: "수요가" })).toBe("모르는 낱말");
    expect(srcKindText({ word: "Cutting" })).toBe("모르는 낱말(영문)");
    expect(srcKindText({ word: "색차L2" })).toBe("모르는 낱말(섞임)");
    expect(srcKindText({ word: "매수", srcKind: "합성어 추천" })).toBe("합성어 추천");
  });

  it("검사 — 유추 실패 먼저, 다음은 걸린 검사만, 모두 통과면 「통과」", () => {
    expect(rowChecksText({ inferErr: "시간 초과" })).toBe("유추 실패: 시간 초과");
    expect(rowChecksText({ checks: [{ code: "A", ok: true }, { code: "XV-101", ok: false, message: "약어 CHM — 사전 「케미컬」과 겹침" }] })).toBe(
      "약어 CHM — 사전 「케미컬」과 겹침",
    );
    expect(checksSummary([{ ok: true, message: "x" }])).toBe("통과");
    expect(checksSummary([])).toBe("—");
    // 유추 값 검사(AI_JSON.checks)는 ok 없이 수준만 있다
    expect(checksSummary([{ code: "ABBR_DUP", level: "WARN", message: "사전에 같은 약어" }])).toBe("사전에 같은 약어");
    expect(mergeChecks([{ code: "A", message: "m" }], [{ code: "A", message: "m" }, { code: "B", message: "n" }])).toHaveLength(2);
  });
});

describe("서버 행 펴기", () => {
  it("aiJson·fixJson 글만 오면 칸으로 편다, 걸린 설명 종류 수를 먼저 쓴다", () => {
    const row = normalizeCandRow({
      candId: 5,
      word: "약품",
      stat: "INFERRED",
      srcColCnt: 9,
      srcDescCnt: 7,
      srcRowCnt: 13,
      aiJson: JSON.stringify({ action: "NEW_TERM", termName: "약품", engAbbr: "CHM", confidence: "M" }),
      fixJson: null,
    });
    expect(toListRow(row)).toMatchObject({ srcText: "7 · 13", action: "새 용어", aiResult: "약품 · CHM", confidence: "중간" });
    expect(normalizeCandRow({ candId: 1, word: "x", aiJson: "{깨짐" }).aiTermName).toBeUndefined();
    const v = normalizeCandView({ cand: { candId: 5, word: "약품", aiJson: JSON.stringify({ termName: "약품" }) } });
    expect(v.ai?.termName).toBe("약품");
    expect(v.fix).toBeNull();
  });
});

describe("머리·상태 탭", () => {
  it("머리 글 — 서버 값만 잇는다", () => {
    expect(goalText({ unknownLeft: 12, colsBlocked: 340 }, { ALL: 310 })).toBe("남은 한글 모르는 낱말 12 / 310 · 모르는 낱말로 막힌 기존 컬럼 340");
    expect(goalText({ unknownLeft: 12, colsBlocked: 340, descsBlocked: 120 }, { ALL: 310 })).toBe(
      "남은 한글 모르는 낱말 12 / 310 · 분해 안 끝난 설명 120 · 모르는 낱말로 막힌 기존 컬럼 340",
    );
    expect(goalText({ round: 2, unknownLeft: 1, unknownTotal: 5, descLeft: 3, descTotal: 4645, colsBlocked: 0 }, {})).toBe(
      "지금 2회차 · 남은 한글 모르는 낱말 1 / 5 · 분해 안 끝난 설명 3 / 4,645 · 모르는 낱말로 막힌 기존 컬럼 0",
    );
  });

  it("접힌 목표 머리 — 남은 낱말 / 전체", () => {
    expect(goalLeftText({ unknownLeft: 910, unknownTotal: 1742, colsBlocked: 0 }, { ALL: 3 })).toBe("남은 낱말 910 / 1,742");
    expect(goalLeftText({ unknownLeft: 2, colsBlocked: 0 }, { ALL: 3 })).toBe("남은 낱말 2 / 3");
  });

  it("상태 탭 글·등록 비율", () => {
    expect(statusTabItems({ ALL: 3, NEW: 1 }).map((t) => t.label)).toEqual(["전체 3", "유추 전 1", "유추됨 0", "확인함 0", "등록 끝 0", "보류 0", "반려 0", "나눔 0"]);
    expect(registeredPercent({ ALL: 4, REGISTERED: 1 })).toBe(25);
    expect(registeredPercent({})).toBe(0);
  });
});

describe("상세 초안", () => {
  const ai = { action: "COMPOUND", termName: "매수", engAbbr: "SHT_CNT", engName: "Sheet Count", definition: "시트 단위로 센 수.", repTermId: null, partAbbrs: ["SHT", "CNT"] };

  it("확정 값이 있으면 확정 값, 없으면 유추 값으로 채운다", () => {
    const d = initialDraft(ai, { definition: "판 단위 수." });
    expect(d).toEqual({
      action: "COMPOUND",
      termName: "매수",
      engAbbr: "SHT_CNT",
      engName: "Sheet Count",
      definition: "판 단위 수.",
      aliases: [],
      synonyms: [],
      repTermId: "",
      partAbbrs: "SHT + CNT",
      parts: "",
    });
    expect([...editedKeys(d, ai)]).toEqual(["definition"]);
  });

  it("약어·구성 용어는 대소문자를 같게 본다", () => {
    const d = { ...initialDraft(ai, null), engAbbr: "sht_cnt", partAbbrs: "sht, cnt" };
    expect(editedKeys(d, ai).size).toBe(0);
  });

  it("초안 → 확정 값 — 빈 칸은 null, 약어 대문자, 대표 용어 숫자, 구성 약어 배열", () => {
    expect(
      draftToFix({ action: "ALIAS", termName: " ", engAbbr: "chm", engName: "", definition: "", aliases: [" 화학 ", "화학"], synonyms: ["Chem"], repTermId: "12", partAbbrs: "", parts: "전 / 주문" }),
    ).toEqual({
      action: "ALIAS",
      termName: null,
      engAbbr: "CHM",
      engName: null,
      definition: null,
      aliases: ["화학"],
      synonyms: ["Chem"],
      repTermId: 12,
      repCandId: null,
      partAbbrs: [],
      parts: [],
    });
    expect(parseParts("SHT_CNT")).toEqual(["SHT", "CNT"]);
    expect(parseParts("시트 + CNT")).toEqual(["시트", "CNT"]);
  });

  it("별칭·동의어 — 유추 값으로 채우고, 저장한 확정 값은 비어 있어도 그 값, 순서·대소문자만 다르면 사람 수정이 아니다", () => {
    const withLists = { ...ai, action: "NEW_TERM", aliases: ["어닐링"], synonyms: ["ANN", "Annealing"] };
    const d = initialDraft(withLists, null);
    expect(d.aliases).toEqual(["어닐링"]);
    expect(d.synonyms).toEqual(["ANN", "Annealing"]);
    expect(aiText(withLists, "synonyms")).toBe("ANN, Annealing");
    expect(editedKeys({ ...d, synonyms: ["annealing", "ann"] }, withLists).size).toBe(0);
    expect([...editedKeys({ ...d, aliases: ["어닐링", "풀림"] }, withLists)]).toEqual(["aliases"]);
    // 저장한 확정 값의 빈 목록은 사람이 비운 값이다 — 유추 값으로 다시 채우지 않는다
    expect(initialDraft(withLists, { action: "NEW_TERM", aliases: [], synonyms: ["ANN"] })).toMatchObject({ aliases: [], synonyms: ["ANN"] });
    // 칸이 없는 옛 확정 값은 유추 값
    expect(initialDraft(withLists, { action: "NEW_TERM" }).aliases).toEqual(["어닐링"]);
    expect(surfaceList("가, 나，가")).toEqual(["가", "나"]);
  });

  it("대표 용어 선택지 — KURE 후보, 목록에 없는 지금 값은 앞에", () => {
    const kure = [{ termId: 7, termName: "케미컬", abbr: "CHM", score: 0.667 }];
    expect(repTermOptions(kure, "")).toEqual([{ value: "7", label: "케미컬 (CHM)" }]);
    expect(repTermOptions(kure, "9", "여부 (YN)")[0]).toEqual({ value: "9", label: "여부 (YN)" });
    expect(repTermOptions(kure, "9")[0]).toEqual({ value: "9", label: "용어 #9" });
  });

  it("KURE 진하게 — 0.65 이상, 근거 「글자」 는 아님, 근거 없으면 점수만", () => {
    expect(isStrongKure({ score: 0.667, reason: "의미" }, 0.65)).toBe(true);
    expect(isStrongKure({ score: 0.8, reason: "글자: 화학코터" }, 0.65)).toBe(false);
    expect(isStrongKure({ score: 0.7 }, 0.65)).toBe(true);
    expect(isStrongKure({ score: 0.6 }, 0.65)).toBe(false);
  });

  it("근거·사용 시스템·별칭 등록 용어", () => {
    const src = [
      { columnName: "SHT_CNT", cleanCmt: "매수", srcSys: "MES" },
      { columnName: "SHT_CNT", cleanCmt: "매수", srcSys: "MES" },
      { columnName: "ENT_CUT_SHT_CNT_TOP", cleanCmt: "입측Cutting매수Top", srcSys: "APS" },
    ];
    expect(evidenceRows([...src, { columnName: "SHT_CNT", cleanCmt: "매수", srcSys: "APS", owner: "B", tableName: "TB_2" }])).toEqual([
      { desc: "매수", columnName: "SHT_CNT", tables: [{ owner: "B", tableName: "TB_2" }], srcSys: ["MES", "APS"], wordAt: null, hintAt: [], hintKind: null, parts: [], aligned: false },
      { desc: "입측Cutting매수Top", columnName: "ENT_CUT_SHT_CNT_TOP", tables: [], srcSys: ["APS"], wordAt: null, hintAt: [], hintKind: null, parts: [], aligned: false },
    ]);
    // 서버 묶음이 있으면 그대로, 사용 테이블 3개 넘으면 「외 n」과 전체 목록 툴팁
    const rows = evidenceRows(src, [
      { columnName: "THK", comment: "두께", srcSys: ["MES"], rowCnt: 4, tables: ["T1", "T2", "T3", "T4"].map((t) => ({ owner: "M47", tableName: t })) },
    ]);
    expect(rows[0].tables).toHaveLength(4);
    const t = evidenceTables(rows[0], 3);
    expect(t.shown.map((x) => x.tableName)).toEqual(["T1", "T2", "T3"]);
    expect(t.rest).toBe(1);
    expect(t.title).toBe("M47.T1\nM47.T2\nM47.T3\nM47.T4");
    expect(confBadge("h")).toEqual({ label: "상", tone: "success" });
    expect(confBadge("L")).toEqual({ label: "하", tone: "danger" });
    expect(confBadge(null)).toBeNull();
    expect(sysUseText(src)).toBe("MES · APS");
    const kure = [{ termId: 7, termName: "케미컬" }];
    expect(aliasTermIdOf("REGISTERED", 7, kure)).toBe(7);
    expect(aliasTermIdOf("REGISTERED", 8, kure)).toBeNull();
    expect(aliasTermIdOf("CONFIRMED", 7, kure)).toBeNull();
    // 일괄 등록으로 새 용어가 된 대상은 KURE 가 그 용어를 돌려줘도 별칭 등록이 아니다
    expect(aliasTermIdOf("REGISTERED", 7, kure, "NEW_TERM")).toBeNull();
    expect(aliasTermIdOf("REGISTERED", 7, kure, "ALIAS")).toBe(7);
  });
});

describe("옛 약어 단서·강조", () => {
  it("목록 행 — 첫째 단서·행 수 툴팁·주변 말, 종류 표지(등록 약어와 같음 ✓, 자리 불확실 ?)", () => {
    expect(toListRow({ ...ROW, abbrHint: "SLV", abbrHintRows: 1234, abbrHintKind: "ALIGNED", wordContext: "내경링" })).toMatchObject({
      abbrHint: "SLV",
      abbrHintTip: "기존 컬럼명 조각 SLV · 1,234행",
      wordContext: "내경링",
    });
    expect(toListRow({ ...ROW, abbrHint: "FIN", abbrHintRows: 256, abbrHintKind: "MATCHES_TERM" })).toMatchObject({
      abbrHint: "FIN ✓",
      abbrHintTip: "등록 약어와 같은 조각 FIN · 256행",
    });
    expect(toListRow({ ...ROW, abbrHint: "COT", abbrHintRows: 3, abbrHintKind: "LEFTOVER" })).toMatchObject({
      abbrHint: "COT ?",
      abbrHintTip: "남은 조각(자리 불확실) COT · 3행",
    });
    // 종류가 없으면(옛 응답) 자리 맞춤으로 본다
    expect(toListRow({ ...ROW, abbrHint: "SLV", abbrHintRows: 1 })).toMatchObject({ abbrHint: "SLV" });
  });

  it("칩 글·모습·툴팁 — 종류별", () => {
    expect(abbrHintLabel({ abbr: "SLV", rows: 18 })).toBe("SLV · 18행");
    expect(abbrHintLabel({ abbr: "FIN", rows: 256, kind: "MATCHES_TERM" })).toBe("FIN ✓ · 256행");
    expect(abbrHintLabel({ abbr: "COT", rows: 3, kind: "LEFTOVER" })).toBe("COT · 3행");
    expect(abbrHintTone({ abbr: "SLV", kind: "ALIGNED" })).toEqual({ tone: "neutral", variant: "outline" });
    expect(abbrHintTone({ abbr: "FIN", kind: "MATCHES_TERM" })).toEqual({ tone: "success", variant: "outline" });
    expect(abbrHintTone({ abbr: "COT", kind: "LEFTOVER" })).toEqual({ tone: "neutral", variant: "soft" });
    expect(abbrHintTitle({ abbr: "SLV", samples: ["COIL_SLV_WGT", "SLV_THK"] })).toBe("예 기존 컬럼명\nCOIL_SLV_WGT\nSLV_THK");
    expect(abbrHintTitle({ abbr: "SLV", samples: [] })).toBe("");
    expect(abbrHintTitle({ abbr: "COT", kind: "LEFTOVER", samples: ["FIN_COT_B"] })).toBe("자리 불확실 — 다른 낱말 조각일 수 있음\n예 기존 컬럼명\nFIN_COT_B");
    expect(abbrHintTitle({ abbr: "FIN", kind: "MATCHES_TERM" })).toBe("등록 약어와 같음");
  });

  it("근거 묶음의 낱말 자리·그 행 단서 조각 자리를 받는다", () => {
    const rows = evidenceRows(null, [{ columnName: "COIL_SLV_WGT", comment: "코일내경링중량", wordAt: [4, 5], hintAt: [1], hintKind: "ALIGNED" }]);
    expect(rows[0]).toMatchObject({ wordAt: [4, 5], hintAt: [1], hintKind: "ALIGNED" });
    expect(evidenceRows(null, [{ columnName: "A", comment: "가", wordAt: null }])[0]).toMatchObject({ wordAt: null, hintAt: [], hintKind: null });
    // 설명 앞 빈칸을 떼면 자리도 그만큼 당긴다
    const lead = evidenceRows(null, [{ columnName: "X", comment: "  코일내경링중량", wordAt: [6, 7] }])[0];
    expect(lead.wordAt).toEqual([4, 5]);
    expect(lead.desc.slice(lead.wordAt![0], lead.wordAt![1])).toBe("링");
  });

  it("컬럼명 조각 — 그 행 단서 자리만 강조(자리 맞춤·등록 약어와 같음은 hint, 자리 불확실은 unsure)", () => {
    expect(columnPieces("COIL_SLV_WGT", [1], "ALIGNED")).toEqual([
      { text: "COIL", kind: "plain" },
      { text: "_", kind: "sep" },
      { text: "SLV", kind: "hint" },
      { text: "_", kind: "sep" },
      { text: "WGT", kind: "plain" },
    ]);
    // 두 조각 단서(TOP_HUE)·등록 약어와 같음(FIN)
    expect(columnPieces("FIN_COT_TOP_HUE", [2, 3], "ALIGNED").map((p) => p.kind)).toEqual(["plain", "sep", "plain", "sep", "hint", "sep", "hint"]);
    expect(columnPieces("FIN_COT_B", [0], "MATCHES_TERM").map((p) => p.kind)).toEqual(["hint", "sep", "plain", "sep", "plain"]);
    expect(columnPieces("SAMPLE_YN", [1], "LEFTOVER").map((p) => p.kind)).toEqual(["plain", "sep", "unsure"]);
    // 같은 글자 조각이 여럿이어도 자리로만 본다, 앞 밑줄은 순번에 넣지 않는다
    expect(columnPieces("TP_TP", [1], "ALIGNED").map((p) => p.kind)).toEqual(["plain", "sep", "hint"]);
    expect(columnPieces("_A__B", [1], "ALIGNED").map((p) => p.kind)).toEqual(["sep", "plain", "sep", "hint"]);
    expect(columnPieces("CD_X", [], null).map((p) => p.kind)).toEqual(["plain", "sep", "plain"]);
    expect(columnPieces("", [0], "ALIGNED")).toEqual([]);
  });
});

describe("유추 작업", () => {
  it("진행 글 — 처리/전체, 지금 낱말, 실패", () => {
    expect(inferProgressText({ done: 3, left: 7, failed: 0, current: "수요가" })).toBe("유추 중 3/10 · 지금 「수요가」");
    expect(inferProgressText({ done: 3, left: 0, failed: 1, current: null })).toBe("유추 중 3/3 · 실패 1");
    expect(inferDoneText({ done: 10, failed: 2 })).toBe("유추를 마쳤습니다. 처리 10건. 실패 2건은 「유추 전」으로 남았습니다.");
  });

  it("도는 동안만 2초 뒤 다시 본다", () => {
    expect(nextPollDelay({ running: true }, 2000)).toBe(2000);
    expect(nextPollDelay({ running: false }, 2000)).toBeNull();
  });
});

describe("일괄 등록", () => {
  const rows: CandRow[] = [
    { ...ROW, candId: 1, stat: "CONFIRMED" },
    { ...ROW, candId: 2, stat: "INFERRED" },
    { ...ROW, candId: 3, stat: "CONFIRMED", word: "유무" },
  ];

  it("체크한 행 중 확인함만, 체크가 없으면 null(확인함 전체)", () => {
    expect(registerTargets([1, 2], rows)).toEqual({ ids: [1], skipped: 1 });
    expect(registerTargets([], rows)).toBeNull();
  });

  it("결과 줄 — 등록한 줄은 넣은 별칭·동의어를 붙인다", () => {
    expect(registerLines([{ candId: 3, ok: true, aliases: ["어닐링"], synonyms: ["ANN", "Annealing"] }], new Map([[3, "ANN"]]))[0].message).toBe(
      "등록함 · 별칭 어닐링 · 동의어 ANN, Annealing",
    );
  });

  it("결과 줄 — 낱말이 없으면 아는 행에서 찾는다", () => {
    expect(registerLines([{ candId: 3, ok: true }, { candId: 9, ok: false, message: "XV-104 대표 용어 없음" }], new Map([[3, "유무"]]))).toEqual([
      { candId: 3, word: "유무", ok: true, message: "등록함", dup: false },
      { candId: 9, word: "#9", ok: false, message: "XV-104 대표 용어 없음", dup: false },
    ]);
    // 겹침으로 멈춘 줄 — [겹쳐도 등록] 대상
    expect(registerLines([{ candId: 4, ok: false, code: "DUP", message: "겹침 — 약어 ANN" }], new Map([[4, "가열처리"]]))[0].dup).toBe(true);
  });

  it("대표가 확인함 대상(등록 전 용어) — 대표 칸 값은 「cand:ID」, 확정 값은 repCandId", () => {
    expect(repCandIdOf("cand:120")).toBe(120);
    expect(repCandIdOf("12")).toBeNull();
    const d = initialDraft(null, { action: "ALIAS", termName: "소둔", repCandId: 120 });
    expect(d.repTermId).toBe("cand:120");
    const fix = draftToFix(d);
    expect(fix.repCandId).toBe(120);
    expect(fix.repTermId).toBeNull();
    const kure = [
      { termId: 7, termName: "케미컬", abbr: "CHM", score: 0.7 },
      { termId: null, candId: 120, provisional: true, word: "소둔", termName: "소둔", abbr: "ANN", score: 0.6 },
    ];
    expect(repTermOptions(kure, "")).toEqual([
      { value: "7", label: "케미컬 (CHM)" },
      { value: "cand:120", label: "소둔 (ANN) · 확인함" },
    ]);
    expect(repTermText("cand:120", kure)).toBe("소둔 (ANN) · 확인함");
    expect(kureRepValue(kure[1])).toBe("cand:120");
  });
});

describe("모델 고르기", () => {
  const models = [
    { id: "m1", label: "m1", model: "m1", isDefault: true },
    { id: "inhouse", label: "사내 모델", model: "qwen3", isDefault: false },
  ];

  it("선택지 — 기본에 (기본), 이름과 모델 이름이 다르면 둘 다", () => {
    expect(modelOptions(models)).toEqual([
      { value: "m1", label: "m1 (기본)" },
      { value: "inhouse", label: "사내 모델 · qwen3" },
    ]);
  });

  it("고른 값이 목록에 없으면 기본, 목록이 비면 null(서버 기본)", () => {
    expect(pickModelId("inhouse", { models, defaultModel: "m1" })).toBe("inhouse");
    expect(pickModelId("gone", { models, defaultModel: "m1" })).toBe("m1");
    expect(pickModelId(null, { models, defaultModel: null })).toBe("m1");
    expect(pickModelId("m1", { models: [], defaultModel: null })).toBeNull();
    expect(pickModelId(null, null)).toBeNull();
  });
});

describe("추천 합성어", () => {
  it("시안 열 키로 바꾼다", () => {
    expect(
      toCompoundRow({ word: "매수", abbrGroup: "SHT_CNT", parts: [{ termName: "시트", abbr: "SHT" }, { termName: "수", abbr: "CNT" }], hitRows: 93, totalRows: 120, descCnt: 38 }),
    ).toEqual({
      word: "매수",
      abbrGroup: "SHT_CNT",
      current: "—",
      legacyGroup: "SHT_CNT — 120행 중 93행(78%)",
      suggest: "매수 = 시트(SHT) + 수(CNT) → SHT_CNT",
      reSplit: "「매수」가 든 설명 38종 다시 분해",
    });
  });

  it("지금 분해 — 이 낱말을 별칭으로 가진 용어", () => {
    expect(toCompoundRow({ word: "매수", abbrGroup: "SHT_CNT", existingTermId: 3, existingTermName: "수" }).current).toBe("「수」 별칭");
  });

  it("약어 묶음 검사", () => {
    expect(isAbbrGroup("SHT_CNT")).toBe(true);
    expect(isAbbrGroup("sht_cnt")).toBe(true);
    expect(isAbbrGroup("SHT")).toBe(false);
    expect(isAbbrGroup("SHT__CNT")).toBe(false);
  });
});

describe("모르는 낱말 모으기", () => {
  it("done 까지 부르고, 첫 호출만 restart", async () => {
    const restarts: boolean[] = [];
    const replies = [
      { processed: 500, remaining: 700, added: 3 },
      { processed: 500, remaining: 200, newCands: 2 },
      { processed: 200, remaining: 0, done: true },
    ];
    const seen: string[] = [];
    const t = await collectUntilDone(
      async (restart) => {
        restarts.push(restart);
        return replies[restarts.length - 1];
      },
      (s) => seen.push(collectProgressText(s)),
    );
    expect(restarts).toEqual([true, false, false]);
    expect(t).toEqual({ processed: 1200, remaining: 0, added: 5, stopped: false });
    expect(seen[0]).toBe("모르는 낱말 모으는 중 — 처리 500 · 남은 700 · 새 대상 3");
  });

  it("processed 가 없어도 done 까지 돈다, 0 이면 멈춘다, 멈춤 요청", async () => {
    let n = 0;
    const t = await collectUntilDone(async () => (++n < 3 ? {} : { done: true }), () => {});
    expect(n).toBe(3);
    expect(t.processed).toBe(0);
    await expect(collectUntilDone(async () => ({ processed: 0, remaining: 5 }), () => {})).rejects.toThrow("서버가 더 처리하지 않습니다");
    const stopped = await collectUntilDone(async () => ({ processed: 1 }), () => {}, () => true);
    expect(stopped.stopped).toBe(true);
    await expect(collectUntilDone(async () => ({}), () => {}, () => false, 2)).rejects.toThrow("2번 안에");
  });
});

describe("낱말 바꾸기·낱말로 자르기 도우미", () => {
  it("바꿀 낱말 — 「/」 로 나누고 빈칸을 떼고 대소문자만 다른 말은 하나", () => {
    expect(renameWordsOf(" 누계량 ")).toEqual(["누계량"]);
    expect(renameWordsOf("누계 / 량")).toEqual(["누계", "량"]);
    expect(renameWordsOf("abc/ABC/")).toEqual(["abc"]);
    expect(renameWordsCheck("누", [])).toContain("적으세요");
    expect(renameWordsCheck("누", ["누"])).toContain("말고");
    expect(renameWordsCheck("누", ["누계량"])).toBeNull();
  });

  it("낱말로 자르기 — 처음 값은 한글이 든 검색어, 알림 글", () => {
    expect(wordCutDefault(" 주 문 ")).toBe("주문");
    expect(wordCutDefault("ABS_")).toBe("");
    expect(wordCutDefault(null)).toBe("");
    expect(wordCutWordOf("주 문")).toBe("주문");
    // 합치기 — 빈칸·+·/ 를 떼고 잇는다
    expect(wordMergeWordOf("상 + 하차")).toBe("상하차");
    expect(wordMergeWordOf("상/하차")).toBe("상하차");
    // 자르기 창에 낱말 여럿을 넣으면 안내
    expect(wordCutMultiProblem("소둔/적입")).toContain("「적입」 만 자르면");
    expect(wordCutMultiProblem("적입")).toBeNull();
    expect(wordCutMessage({ word: "주문", term: false, resplit: 1234, newCands: 2 })).toBe("「주문」(용어 대상)로 1,234행을 다시 잘랐습니다. 새 용어 대상 2개.");
  });

  it("등록 결과 — 긴 용어명이면 낱말이 남는다는 안내를 붙인다", () => {
    const lines = registerLines([{ candId: 6, ok: true, message: "재처리 등록 — 「재」 는 남은 4행에 대상으로 남음", wordInTerm: "낱말 「재」 와 용어명 「재처리」 가 다릅니다." }], new Map([[6, "재"]]));
    expect(lines[0].message).toBe("재처리 등록 — 「재」 는 남은 4행에 대상으로 남음 · 낱말 「재」 와 용어명 「재처리」 가 다릅니다.");
  });

  it("등록 결과 — 낱말이 별칭 일부라 넣지 않았다는 안내를 붙인다", () => {
    const lines = registerLines(
      [{ candId: 7, ok: true, aliases: ["사용자"], wordFragment: "낱말 「용자」는 별칭 「사용자」 일부라 별칭에 넣지 않았습니다." }],
      new Map([[7, "용자"]]),
    );
    expect(lines[0].message).toBe("등록함 · 별칭 사용자 · 낱말 「용자」는 별칭 「사용자」 일부라 별칭에 넣지 않았습니다.");
  });
});

describe("나누기 조치(SPLIT)", () => {
  it("유추 값 조각을 「/」 글로 채우고, 조치가 나누기일 때만 조각을 보낸다", () => {
    const ai = { action: "SPLIT", parts: ["전주문", "칼라", "후처리"] };
    const d = initialDraft(ai, null);
    expect(d.parts).toBe("전주문 / 칼라 / 후처리");
    expect(draftToFix(d).parts).toEqual(["전주문", "칼라", "후처리"]);
    expect(editedKeys({ ...d, parts: "전주문/칼라/후처리" }, ai).has("parts")).toBe(false);
    expect(editedKeys({ ...d, parts: "전/주문칼라/후처리" }, ai).has("parts")).toBe(true);
    expect(splitPartsOf(" 전 주문 / / 칼라")).toEqual(["전주문", "칼라"]);
    expect(splitPartsOf(["a", " b "])).toEqual(["a", "b"]);
    expect(actionLabel("SPLIT")).toBe("나누기");
  });

  it("삭제 — 걸린 행 0·등록 끝·나눔 아님일 때만, 확인 글·단추 글·결과 알림", () => {
    expect(canDeleteCand("REJECTED", 0)).toBe(true);
    expect(canDeleteCand("NEW", null)).toBe(true);
    expect(canDeleteCand("CONFIRMED", 3)).toBe(false);
    expect(canDeleteCand("REGISTERED", 0)).toBe(false);
    expect(canDeleteCand("SPLIT", 0)).toBe(false);
    expect(canDeleteCand(null, 0)).toBe(false);
    expect(deleteConfirmText("용자")).toBe("「용자」 용어 대상을 지웁니다. 유추 값·확정 값도 지워집니다.");
    expect(deleteCheckedLabel(0)).toBe("선택 삭제");
    expect(deleteCheckedLabel(1200)).toBe("선택 삭제 1,200");
    expect(deleteResultMessage({ deleted: [{ candId: 1, word: "용자" }], skipped: [] })).toBe("용어 대상 1건을 지웠습니다.");
    const skipped = Array.from({ length: 7 }, (_, i) => ({ candId: i + 10, word: `w${i}`, reason: "등록 끝" }));
    expect(deleteResultMessage({ deleted: [], skipped: [{ candId: 9, reason: "없음" }, ...skipped] })).toBe(
      "용어 대상 0건을 지웠습니다. 건너뜀 8건: 「#9」 없음, 「w0」 등록 끝, 「w1」 등록 끝, 「w2」 등록 끝, 「w3」 등록 끝 외 3건",
    );
  });

  it("참고 용어집 [채우기] — 용어명·약어·영문명을 옮기고 조치는 새 용어로", () => {
    const d = { action: "ALIAS", termName: "", engAbbr: "", engName: "Old", definition: "정의", repTermId: "7", partAbbrs: "", parts: "", aliases: ["a"], synonyms: [] };
    const out = refFillDraft(d, { termName: "소둔", abbr: "anl", engName: "Annealing" });
    expect(out).toMatchObject({ action: "NEW_TERM", termName: "소둔", engAbbr: "ANL", engName: "Annealing", definition: "정의", aliases: ["a"] });
    expect(refFillDraft({ ...d, action: "COMPOUND" }, { termName: "전적재", abbr: null, engName: null })).toMatchObject({ action: "COMPOUND", engAbbr: "", engName: "Old" });
  });
});

describe("직접 맞추기", () => {
  const PARTS = [
    { surface: "엠보싱무늬", at: [0] },
    { surface: "코드", abbr: "CD", at: [1] },
  ];

  it("나누기·잇기 — 뒤 낱말의 조각 자리가 함께 밀리고, 되돌리면 처음 값", () => {
    const d0 = alignDraftOf(PARTS);
    expect(alignWords(d0)).toEqual(["엠보싱무늬", "코드"]);
    const d1 = alignToggleCut(d0, 3);
    expect(alignPartsOf(d1)).toEqual([
      { surface: "엠보싱", at: [0] },
      { surface: "무늬", at: [] },
      { surface: "코드", at: [1] },
    ]);
    expect(alignToggleCut(d1, 3)).toEqual(d0);
    // 이으면 두 낱말의 조각을 모은다
    expect(alignPartsOf(alignToggleCut(d0, 5))).toEqual([{ surface: "엠보싱무늬코드", at: [0, 1] }]);
    expect(alignToggleCut(d0, 0)).toBe(d0);
    expect(alignToggleCut(d0, 7)).toBe(d0);
  });

  it("조각 넣기·빼기 — 조각 하나는 한 낱말에만", () => {
    const d = alignPlace(alignToggleCut(alignDraftOf(PARTS), 3), 0, 1);
    expect(alignPartsOf(d).map((p) => p.at)).toEqual([[], [0], [1]]);
    expect(alignPartsOf(alignPlace(d, 1, null)).map((p) => p.at)).toEqual([[], [0], []]);
    expect(columnPartList("_EBS__CD_")).toEqual(["EBS", "CD"]);
  });

  it("표지·알림 글", () => {
    expect(evidenceMark({ aligned: true, hintKind: "MANUAL" })?.label).toBe("직접 맞춤 ✎");
    expect(evidenceMark({ aligned: false, hintKind: "LEFTOVER" })?.label).toBe("자리 불확실");
    expect(evidenceMark({ aligned: false, hintKind: "ALIGNED" })?.label).toBe("자동 맞춤");
    expect(evidenceMark({ aligned: false, hintKind: null })).toBeNull();
    expect(resplitLabel(0)).toBe("재분해");
    expect(resplitLabel(1200)).toBe("재분해 1,200");
    expect(alignDoneMessage("무늬", { changed: 2, newCands: 1, left: 3 }, false)).toBe("직접 맞춤을 2행에 저장했습니다. 새 용어 대상 1건.");
    expect(alignDoneMessage("무늬", { changed: 1, left: 0 }, true)).toBe(
      "직접 맞춤 1행을 지우고 자동으로 다시 맞췄습니다. 「무늬」에 걸린 행이 없습니다. [삭제]로 정리하세요.",
    );
    expect(inferStartMessage({ queued: 3 })).toEqual({ message: "유추를 시작했습니다. 대상 3건.", started: true });
    expect(inferStartMessage({ queued: 0, cleared: ["하부누유"] })).toEqual({
      message: "유추할 대상이 없습니다. 다시 분해하니 걸린 행이 없어 뺀 낱말: 「하부누유」.",
      started: false,
    });
    expect(inferStartMessage({ queued: 1, skipped: 2, cleared: ["가", "나", "다", "라", "마", "바"] }).message).toContain("「마」 외 1건.");
  });
});

describe("keywordNotice — 찾은 낱말을 새로 등록해야 하는가", () => {
  const term = { termId: 8516, termName: "시험", abbr: "TST", sameBy: "NAME", systems: ["MES 1차"] };

  it("이미 등록된 용어 — 목록이 비어도 등록하지 않아도 된다고 알리고 용어를 연다", () => {
    const n = keywordNotice({ word: "시험", verdict: "TERM", terms: [term] }, false, 0)!;
    expect(n.head).toBe("이미 등록된 용어입니다. 새로 등록하지 않아도 됩니다.");
    expect(n.body).toBe("「시험 (TST)」 사용 시스템: MES 1차.");
    expect([n.tone, n.canAdd, n.term?.termId]).toEqual(["success", false, 8516]);
    expect(n.empty).toContain("이미 등록된 용어라");
    // 별칭으로 찾음
    expect(keywordNotice({ word: "테스트", verdict: "TERM", terms: [{ ...term, sameBy: "ALIAS" }] }, true, 3)!.body).toBe("「테스트」 은(는) 용어 「시험 (TST)」 의 별칭입니다. 사용 시스템: MES 1차.");
  });

  it("등록된 용어로 만들 수 있는 말 — 구성과 [용어 대상에 넣기]", () => {
    const n = keywordNotice({ word: "시험수량", verdict: "COVERED", parts: [{ part: "시험", kind: "TERM", termName: "시험", engAbbr: "TST" }, { part: "수량", kind: "TERM", termName: "수량", engAbbr: "QTY" }] }, false, 0)!;
    expect(n.body).toContain("「시험수량」 = 시험 (TST) + 수량 (QTY).");
    expect([n.tone, n.canAdd]).toEqual(["success", true]);
  });

  it("용어 대상에 있는 말 — 목록에 보이면 안내 없음, 다른 상태에 있으면 그 상태", () => {
    const info = { word: "편차", verdict: "CAND" as const, candId: 1, candStat: "INFERRED" };
    expect(keywordNotice(info, true, 1)).toBeNull();
    expect(keywordNotice(info, false, 1)!.body).toContain("「유추됨」");
  });

  it("어디에도 없는 말 — 등록하라고 알린다. 비슷한 대상이 보이면 안내하지 않되 탭 ① 에서 넘어온 낱말은 알린다", () => {
    const info = { word: "시험곡률", verdict: "NEW" as const, parts: [{ part: "시험", kind: "TERM" as const, termName: "시험", engAbbr: "TST" }, { part: "곡률", kind: "NEW" as const }] };
    const n = keywordNotice(info, false, 0)!;
    expect([n.tone, n.canAdd]).toEqual(["warning", true]);
    expect(n.body).toContain("사전에 있는 조각: 시험 (TST) · 없는 조각: 「곡률」.");
    expect(keywordNotice(info, true, 4)).toBeNull();
    expect(keywordNotice(info, true, 4, true)?.canAdd).toBe(true);
    expect(keywordNotice(info, false, 4)!.head).toBe("이 상태에는 없습니다.");
    expect(keywordNotice(null, false, 0)).toBeNull();
  });
});
