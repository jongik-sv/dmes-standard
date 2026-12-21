// lgcColMng 탭 ③ 등록 대상 — 등록 판정 순서·추천 적용·일괄 계획·결과 글·모르는 낱말 표시 규칙(MapHelpers 순수 함수).
import { describe, expect, it } from "vitest";

import {
  baseNames,
  batchSummary,
  effectiveNames,
  hasRegName,
  cancelableRows,
  defaultFindKeyword,
  descSegments,
  gateOf,
  idsOf,
  isMapConflict,
  matchesGateFilter,
  physNeedsLookup,
  planBatch,
  resultsByKey,
  rowResultOf,
  runLimited,
  sameDictOf,
  suggestionOf,
  tabMapStat,
} from "../../../pages/dma/lgcColMng/MapHelpers";
import { skipHead } from "../../../pages/dma/lgcColMng/MapParts";
import type { SimToken, TargetRow } from "../../../pages/dma/lgcColMng/MapTypes";

function row(p: Partial<TargetRow> = {}): TargetRow {
  return {
    key: `${p.columnName ?? "COIL_ID"}\n${p.cleanCmt ?? "코일 ID"}`,
    columnName: "COIL_ID",
    cleanCmt: "코일 ID",
    comments: "코일ID",
    descKey: "코일 ID",
    rowCnt: 3,
    tableCnt: 2,
    lgcColIds: [11, 12],
    propLogical: "코일 ID",
    propPhys: "COIL_ID",
    placeholder: false,
    unknownWords: [],
    dictColId: null,
    dictStat: "NEW",
    mapColId: null,
    mapColName: null,
    mapColPhys: null,
    mapStat: null,
    typeText: "VARCHAR2(7)",
    ...p,
  };
}

const UNK = row({
  key: "ABS_CHM_SLP_AMT\n탈지 약품 보급 량",
  columnName: "ABS_CHM_SLP_AMT",
  cleanCmt: "탈지 약품 보급 량",
  descKey: "탈지 약품 보급 량",
  propLogical: "탈지 약품 보급 량",
  propPhys: "ABS_***_PRVS_***",
  placeholder: true,
  unknownWords: ["약품", "량"],
  lgcColIds: [21, 22],
});

const tok = (surface: string, status: string, abbr: string | null, cands: Array<[string, string | null, number]> = []): SimToken => ({
  surface,
  status,
  abbr,
  candidates: cands.map(([termName, a, score], i) => ({ termId: i + 1, termName, abbr: a, score })),
});

const SIM: SimToken[] = [
  tok("탈지", "MATCHED", "ABS"),
  tok("약품", "UNKNOWN", "***", [["약제", "AGNT", 0.91], ["약품명", "CHM_NM", 0.7]]),
  tok("보급", "MATCHED", "PRVS"),
  tok("량", "UNKNOWN", "***", [["수량", "QTY", 0.85]]),
];

describe("등록 판정 순서", () => {
  it("확정 → 사람이 고름 → 사전에 있음 → 미등록 낱말 → 등록 가능", () => {
    const pick = { pick: { colId: 9, columnName: "고객 코드", physName: "CUST_CD" } };
    expect(gateOf(row({ mapStat: "CONFIRMED", dictColId: 5 }), pick).label).toBe("확정 — 변경 불가");
    expect(gateOf(row({ dictColId: 5 }), pick).label).toBe("사람이 고름 → 연결");
    expect(gateOf(UNK, pick).kind).toBe("pick");
    expect(gateOf(row({ dictColId: 5 }), undefined).label).toBe("사전에 있음 → 연결");
    expect(gateOf(UNK, undefined).label).toBe("미등록 낱말: 약품, 량");
    expect(gateOf(row(), undefined).label).toBe("등록 가능 — 새 컬럼");
    expect(gateOf(row(), { logical: "코일 ID", phys: "COIL_ID", sugApplied: true }).label).toBe("등록 가능(추천 적용)");
  });

  it("물리명을 고치면 서버 dictColId 대신 찾아 둔 값으로 판정한다", () => {
    const r = row({ dictColId: 5 });
    expect(sameDictOf(r, { phys: "COIL_NO" }, () => undefined)).toBeNull();
    expect(gateOf(r, { phys: "COIL_NO" }, () => null).kind).toBe("new");
    const found = { colId: 8, columnName: "코일 번호", physName: "COIL_NO" };
    expect(gateOf(r, { phys: "COIL_NO" }, (p) => (p === "COIL_NO" ? found : null)).kind).toBe("dict");
    expect(sameDictOf(r, { phys: "COIL_NO" }, () => found)).toEqual(found);
    expect(physNeedsLookup(r, { phys: "COIL_NO" })).toBe("COIL_NO");
    expect(physNeedsLookup(r, undefined)).toBeNull();
    expect(physNeedsLookup(UNK, { phys: "ABS_***" })).toBeNull();
  });

  it("사람 지정 이름이 서버 처음 이름이다 — 판정·사전 비교·찾기 기준", () => {
    const r = row({ propLogical: "코일 ***", propPhys: "COIL_***", regLogical: "코일 번호", regPhys: "COIL_NO", dictColId: 9 });
    expect(baseNames(r)).toEqual({ logical: "코일 번호", phys: "COIL_NO" });
    expect(hasRegName(r)).toBe(true);
    expect(effectiveNames(r, undefined)).toEqual({ logical: "코일 번호", phys: "COIL_NO" });
    expect(effectiveNames(r, { logical: "코일 번호값" })).toEqual({ logical: "코일 번호값", phys: "COIL_NO" });
    expect(physNeedsLookup(r, undefined)).toBeNull();
    expect(physNeedsLookup(r, { phys: "COIL_***" })).toBeNull();
    expect(sameDictOf(r, undefined)).toEqual({ colId: 9, columnName: null, physName: "COIL_NO" });
    expect(gateOf(r, undefined).kind).toBe("dict");
    expect(baseNames(row({})).phys).toBe("COIL_ID");
    expect(hasRegName(row({}))).toBe(false);
  });

  it("미등록 낱말 목록이 비어도 *** 가 있으면 미등록, 이름이 비면 막는다", () => {
    expect(gateOf(row({ propPhys: "COIL_***" }), undefined).label).toBe("미등록 낱말: ***");
    expect(gateOf(row({ propLogical: null, propPhys: null }), undefined).kind).toBe("unk");
  });

  it("등록 판정 조건", () => {
    expect(matchesGateFilter("new", "READY")).toBe(true);
    expect(matchesGateFilter("dict", "READY")).toBe(false);
    expect(matchesGateFilter("dict", "DICT")).toBe(true);
    expect(matchesGateFilter("unk", "UNKNOWN")).toBe(true);
    expect(matchesGateFilter("lock", "")).toBe(true);
    expect(tabMapStat("ALL")).toBeUndefined();
    expect(tabMapStat("MIXED")).toBe("MIXED");
  });
});

describe("추천 적용", () => {
  it("모든 모르는 낱말의 1위 후보가 0.80 이상이면 *** 를 약어로, 낱말을 용어명으로 바꾼다", () => {
    expect(suggestionOf("탈지 약품 보급 량", "ABS_***_PRVS_***", SIM)).toEqual({
      logical: "탈지 약제 보급 수량",
      phys: "ABS_AGNT_PRVS_QTY",
      text: "약제·수량 → ABS_AGNT_PRVS_QTY",
    });
  });

  it("논리명에 *** 가 남은 가안도 바꾼다", () => {
    expect(suggestionOf("탈지 *** 보급 ***", "ABS_***_PRVS_***", SIM)?.logical).toBe("탈지 약제 보급 수량");
  });

  it("한 낱말이라도 0.80 미만·후보 없음·약어 없음이면 추천하지 않는다", () => {
    const low = SIM.map((t) => (t.surface === "량" ? { ...t, candidates: [{ termId: 1, termName: "수량", abbr: "QTY", score: 0.79 }] } : t));
    expect(suggestionOf("탈지 약품 보급 량", "ABS_***_PRVS_***", low)).toBeNull();
    const none = SIM.map((t) => (t.surface === "량" ? { ...t, candidates: [] } : t));
    expect(suggestionOf("탈지 약품 보급 량", "ABS_***_PRVS_***", none)).toBeNull();
    const noAbbr = SIM.map((t) => (t.surface === "량" ? { ...t, candidates: [{ termId: 1, termName: "수량", abbr: null, score: 0.9 }] } : t));
    expect(suggestionOf("탈지 약품 보급 량", "ABS_***_PRVS_***", noAbbr)).toBeNull();
  });

  it("붙여 쓴 덩어리(코일편차)도 한 낱말로 보고 후보가 있으면 바꾼다, *** 수가 다르면 안 바꾼다", () => {
    const one = [tok("코일편차", "UNKNOWN", "***", [["코일 편차", "COIL_DEV", 0.88]])];
    expect(suggestionOf("코일편차", "***", one)).toEqual({ logical: "코일 편차", phys: "COIL_DEV", text: "코일 편차 → COIL_DEV" });
    expect(suggestionOf("코일편차 값", "***_***", one)).toBeNull();
  });

  it("숫자만인 낱말은 모르는 낱말로 세지 않는다", () => {
    const toks = [tok("1", "UNKNOWN", "1"), tok("량", "UNKNOWN", "***", [["수량", "QTY", 0.9]])];
    expect(suggestionOf("1 량", "1_***", toks)?.phys).toBe("1_QTY");
  });

  it("[찾기] 검색어 기본값 — 첫 모르는 낱말, 없으면 설명", () => {
    expect(defaultFindKeyword(UNK)).toBe("약품");
    expect(defaultFindKeyword(row())).toBe("코일 ID");
    expect(defaultFindKeyword(row({ tokens: [{ surface: "코일", status: "MATCHED" }, { surface: "편차", status: "CANDIDATE" }] }))).toBe("편차");
  });
});

describe("일괄 등록 계획", () => {
  const dict = row({ key: "D", columnName: "COIL_ID", dictColId: 5, lgcColIds: [1] });
  const fresh = row({ key: "N", columnName: "CFM_DH", propLogical: "확정 일시", propPhys: "CFM_DH", lgcColIds: [2, 3] });
  const lock = row({ key: "L", columnName: "ACCESS_IP", mapStat: "CONFIRMED", lgcColIds: [4] });
  const picked = row({ key: "P", columnName: "ACT_CUS_CD", propPhys: "***", unknownWords: ["수요가"], lgcColIds: [5] });

  it("확정은 조용히 빼고, 미등록은 까닭과 함께 뺀다. 고른 행은 colId, 그 밖은 이름으로 보낸다", () => {
    const plan = planBatch([dict, fresh, lock, picked, UNK], { P: { pick: { colId: 9, columnName: "고객 코드", physName: "CUST_CD" } } });
    expect(plan.send.map((s) => [s.key, s.item])).toEqual([
      ["D", { lgcColIds: [1], target: { logical: "코일 ID", phys: "COIL_ID" } }],
      ["N", { lgcColIds: [2, 3], target: { logical: "확정 일시", phys: "CFM_DH" } }],
      ["P", { lgcColIds: [5], target: { colId: 9 } }],
    ]);
    expect(plan.link).toBe(2);
    expect(plan.create).toBe(1);
    expect(plan.skips).toEqual([{ key: UNK.key, columnName: "ABS_CHM_SLP_AMT", why: "— 미등록 낱말 약품, 량" }]);
    expect(skipHead(plan.skips)).toBe("빠지는 행 1개 — 미등록 낱말이 있고 사전 컬럼을 고르지 않음");
  });

  it("고친 이름을 보내고, 기존 컬럼 행이 없는 묶음은 뺀다", () => {
    const plan = planBatch([fresh, row({ key: "E", lgcColIds: [] })], { N: { logical: "확정 일시 ", phys: "CFM_DTM" } });
    expect(plan.send[0].item.target).toEqual({ logical: "확정 일시", phys: "CFM_DTM" });
    expect(plan.skips[0].why).toBe("— 기존 컬럼 행 없음");
    expect(skipHead(plan.skips)).toBe("빠지는 행 1개");
  });

  it("같은 물리명 충돌 — 코드 MDM019 또는 서버 문구", () => {
    expect(isMapConflict({ code: "MDM019" })).toBe(true);
    expect(isMapConflict({ message: "물리명 COIL_ID 은(는) 사전에 「코일 번호」(으)로 있습니다. 그 컬럼에 그대로 이으려면 강제 연결을 고르세요." })).toBe(true);
    expect(isMapConflict({ message: "확정된 맵핑은 바꿀 수 없습니다" })).toBe(false);
  });

  it("결과 칸 — index 로 보낸 행을 찾고, 강제 연결은 이름으로 보낸 행만", () => {
    const plan = planBatch([dict, fresh, picked], { P: { pick: { colId: 9, columnName: "고객 코드", physName: "CUST_CD" } } });
    const conflictMsg = "물리명 X 은(는) 사전에 「Y」(으)로 있습니다. 그 컬럼에 그대로 이으려면 강제 연결을 고르세요.";
    const out = resultsByKey(plan.send, [
      { index: 1, ok: true, colId: 30, created: true, mapped: 2, message: null },
      { index: 0, ok: false, colId: null, created: false, mapped: 0, message: conflictMsg },
      { index: 2, ok: false, colId: null, created: false, mapped: 0, message: conflictMsg },
      { index: 9, ok: true, colId: 1, created: false, mapped: 1, message: null },
    ]);
    expect(out.N).toEqual({ ok: true, text: "새 컬럼 만들고 2행 맵핑" });
    expect(out.D).toEqual({ ok: false, text: conflictMsg, conflict: true });
    expect(out.P.conflict).toBe(false);
    expect(Object.keys(out).sort()).toEqual(["D", "N", "P"]);
    expect(rowResultOf({ index: 0, ok: true, colId: 5, created: false, mapped: 1, message: null }, true).text).toBe("1행 맵핑(가안)");
  });

  it("요약 띠 글", () => {
    expect(batchSummary(6, 0, 2)).toBe("성공 6행 · 빠짐 2행 — 빠진 행은 추천 적용·[찾기]·용어 등록 뒤 다시 등록");
    expect(batchSummary(3, 1, 0)).toBe("성공 3행 · 실패 1행 · 빠짐 0행");
  });

  it("맵핑 해제 대상은 가안·섞임만, ID 는 겹침 없이", () => {
    expect(cancelableRows([dict, lock, row({ key: "M", mapStat: "MIXED" }), row({ key: "R", mapStat: "DRAFT" })]).map((r) => r.key)).toEqual(["M", "R"]);
    expect(idsOf([row({ lgcColIds: [1, 2] }), row({ lgcColIds: [2, 3] })])).toEqual([1, 2, 3]);
  });
});

describe("설명 칸 — 용어 사전에 없는 낱말", () => {
  it("tokens 가 있으면 UNKNOWN·CANDIDATE 낱말 자리만 표시한다(숫자 빼고)", () => {
    const segs = descSegments("1급 코일 약품 편차", [
      { surface: "1", status: "UNKNOWN", numeric: true },
      { surface: "급", status: "MATCHED" },
      { surface: "코일", status: "MATCHED" },
      { surface: "약품", status: "UNKNOWN" },
      { surface: "편차", status: "CANDIDATE" },
    ], []);
    expect(segs).toEqual([
      { text: "1급 코일 ", unknown: false },
      { text: "약품", unknown: true },
      { text: " ", unknown: false },
      { text: "편차", unknown: true },
    ]);
  });

  it("같은 글자가 두 번 나오면 낱말 순서대로 자리를 맞춘다", () => {
    const segs = descSegments("량 보급 량", [
      { surface: "량", status: "MATCHED" },
      { surface: "보급", status: "MATCHED" },
      { surface: "량", status: "UNKNOWN" },
    ], []);
    expect(segs.filter((s) => s.unknown)).toEqual([{ text: "량", unknown: true }]);
    expect(segs.map((s) => s.text).join("")).toBe("량 보급 량");
    expect(segs[segs.length - 1]).toEqual({ text: "량", unknown: true });
  });

  it("tokens 가 없으면 unknownWords 가 나오는 곳을 모두 표시한다", () => {
    expect(descSegments("탈지 약품 보급 량", null, ["약품", "량"])).toEqual([
      { text: "탈지 ", unknown: false },
      { text: "약품", unknown: true },
      { text: " 보급 ", unknown: false },
      { text: "량", unknown: true },
    ]);
    expect(descSegments("코일 ID", undefined, [])).toEqual([{ text: "코일 ID", unknown: false }]);
    expect(descSegments("", undefined, ["x"])).toEqual([]);
  });
});

describe("동시 호출 제한", () => {
  it("최대 n 개씩 돌리고 실패한 일은 건너뛴다", async () => {
    let live = 0;
    let peak = 0;
    const done: number[] = [];
    await runLimited([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      live += 1;
      peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, 1));
      live -= 1;
      if (n === 4) throw new Error("x");
      done.push(n);
    });
    expect(peak).toBe(3);
    expect(done.sort()).toEqual([1, 2, 3, 5, 6, 7]);
  });
});
