// D-172 합성어 — 구성 용어 목록 순수 함수(자동 약어·영문명 채움·칩 이름·순서 바꾸기·구성 후보·영향 확인 문구).
import { describe, expect, it } from "vitest";

import {
  IMPACT_SHOWN_COLUMNS,
  SINGLE_ABBR_UNDERSCORE_WARNING,
  deriveAbbr,
  firstUnresolved,
  impactConfirmMessage,
  insertPart,
  movePart,
  nextEngName,
  partLabel,
  partRefsFromRows,
  partsCsv,
  partsEngName,
  partsFromSuggestion,
  partsText,
  removePart,
  resolvePart,
  sameCompoundMessage,
  sameParts,
  senseLabel,
  singleAbbrHasUnderscore,
  suggestionText,
  unresolvedMessage,
  wantsCompoundCheck,
} from "../../../pages/dma/termMng/compound";
import type { CompoundSuggestion, PartRef, TermPart, TermRow } from "../../../pages/dma/termMng/types";

function ref(termId: number | null, termName: string, engAbbr: string | null, extra: Partial<PartRef> = {}): PartRef {
  return {
    termId,
    termName,
    senseNo: termId == null ? null : 1,
    engName: null,
    engAbbr,
    compound: false,
    homonym: false,
    ...extra,
  };
}

const CUS = ref(1, "고객", "CUS", { engName: "Customer" });
const CMP = ref(2, "업체", "cmp", { engName: "Company" });
const WK1 = ref(10, "작업", "WK", { homonym: true, senseNo: 1, engName: "Work" });
const WK2 = ref(11, "작업", "OPR", { homonym: true, senseNo: 2, engName: "Operation" });
const UID = ref(20, "사번", "UID", { engName: "User ID" });

describe("자동 약어(결정 10)·ID 목록", () => {
  it("구성 용어 약어를 대문자로 _ 로 잇는다", () => {
    expect(deriveAbbr([CUS, CMP])).toBe("CUS_CMP");
    expect(deriveAbbr([WK1, UID])).toBe("WK_UID");
  });

  it("구성 용어가 없거나 약어 없는 조각이 있으면 null", () => {
    expect(deriveAbbr([])).toBeNull();
    expect(deriveAbbr(undefined)).toBeNull();
    expect(deriveAbbr([CUS, ref(3, "무약어", " ")])).toBeNull();
    expect(deriveAbbr([CUS, ref(null, "작업", null)])).toBeNull();
  });

  it("ID 는 순서대로 쉼표로 잇고 의미를 고르지 않은 조각은 뺀다", () => {
    expect(partsCsv([WK1, UID])).toBe("10,20");
    expect(partsCsv([UID, WK1])).toBe("20,10");
    expect(partsCsv([ref(null, "작업", null), UID])).toBe("20");
    expect(partsCsv([])).toBe("");
    expect(partsCsv(undefined)).toBe("");
  });
});

describe("영문명 채움", () => {
  it("구성 용어 영문명을 빈칸으로 잇고 없는 조각은 건너뛴다", () => {
    expect(partsEngName([WK1, UID])).toBe("Work User ID");
    expect(partsEngName([CUS, ref(5, "무영문", "X")])).toBe("Customer");
  });

  it("비었거나 이전 구성으로 채운 값이면 새 구성으로 채우고, 사람이 고친 값은 둔다", () => {
    expect(nextEngName("", [], [CUS, CMP])).toBe("Customer Company");
    expect(nextEngName("Customer Company", [CUS, CMP], [CMP, CUS])).toBe("Company Customer");
    expect(nextEngName("Client Firm", [CUS, CMP], [CMP, CUS])).toBe("Client Firm");
  });

  it("구성 용어를 모두 빼도 영문명은 그대로 둔다", () => {
    expect(nextEngName("Customer Company", [CUS, CMP], [])).toBe("Customer Company");
  });
});

describe("이름 표시(결정 18)", () => {
  it("동음이의어만 의미 번호를 붙인다", () => {
    expect(partLabel(WK1)).toBe("작업 1");
    expect(partLabel(CUS)).toBe("고객");
    expect(partsText([WK1, UID])).toBe("작업 1 + 사번");
    expect(partsText([CUS, CMP])).toBe("고객 + 업체");
    expect(partsText(undefined)).toBe("");
  });

  it("고르기 목록은 「이름 의미번호 (약어)」", () => {
    expect(senseLabel(WK2)).toBe("작업 2 (OPR)");
    expect(senseLabel(ref(3, "무약어", null))).toBe("무약어 1 (약어 없음)");
  });
});

describe("순서 바꾸기·빼기·넣기", () => {
  const list = [CUS, CMP, UID];

  it("앞뒤로 옮기고, 범위를 벗어나면 그대로 둔다", () => {
    expect(movePart(list, 1, -1).map((p) => p.termName)).toEqual(["업체", "고객", "사번"]);
    expect(movePart(list, 1, 1).map((p) => p.termName)).toEqual(["고객", "사번", "업체"]);
    expect(movePart(list, 0, -1)).toBe(list);
    expect(movePart(list, 2, 1)).toBe(list);
  });

  it("빼고 넣는다(새 배열)", () => {
    expect(removePart(list, 1).map((p) => p.termName)).toEqual(["고객", "사번"]);
    expect(insertPart(list, WK1).map((p) => p.termName)).toEqual(["고객", "업체", "사번", "작업"]);
    expect(insertPart(list, WK1, 0).map((p) => p.termName)).toEqual(["작업", "고객", "업체", "사번"]);
    expect(list).toHaveLength(3);
  });
});

describe("구성 후보(결정 16)·동음이의어 의미 선택", () => {
  const unresolved = { ...ref(null, "작업", null, { homonym: true }), surface: "작업", candidates: [WK1, WK2] };
  const named: CompoundSuggestion = {
    source: "NAME",
    parts: [unresolved, { ...UID, surface: "사번" }],
    abbr: null,
    sameAsAbbr: false,
  };
  const byAbbr: CompoundSuggestion = {
    source: "ABBR",
    parts: [{ ...WK1, surface: "WK" }, { ...UID, surface: "UID" }],
    abbr: "WK_UID",
    sameAsAbbr: true,
  };

  it("후보 한 줄 — 약어가 정해졌으면 화살표, 의미를 골라야 하면 안내", () => {
    expect(suggestionText(byAbbr)).toBe("작업 1 + 사번 → WK_UID");
    expect(suggestionText(named)).toBe("작업 + 사번 (의미 선택 필요)");
  });

  it("후보를 폼 구성 용어로 — 입력 조각 글자는 버리고 동음이의어 후보는 남긴다", () => {
    const parts = partsFromSuggestion(named);
    expect(parts[0]).not.toHaveProperty("surface");
    expect(parts[0].candidates).toEqual([WK1, WK2]);
    expect(parts[1]).not.toHaveProperty("candidates");
    expect(firstUnresolved(parts)?.termName).toBe("작업");
    expect(unresolvedMessage(parts[0])).toBe("동음이의어 「작업」의 의미를 선택하세요.");
  });

  it("의미를 고르면 그 용어가 되고 더 막지 않는다", () => {
    const parts: TermPart[] = partsFromSuggestion(named);
    const chosen = resolvePart(parts, 0, WK2);
    expect(chosen[0].termId).toBe(11);
    expect(chosen[0].engAbbr).toBe("OPR");
    expect(firstUnresolved(chosen)).toBeNull();
    expect(deriveAbbr(chosen)).toBe("OPR_UID");
    expect(partsCsv(chosen)).toBe("11,20");
  });

  it("같은 구성인지 — 같은 용어를 같은 순서로", () => {
    expect(sameParts(partsFromSuggestion(byAbbr), [WK1, UID])).toBe(true);
    expect(sameParts([UID, WK1], [WK1, UID])).toBe(false);
    // 의미를 고르지 않은 조각끼리는 이름이 같으면 같은 자리다(후보를 넣은 직후 「사용 중」).
    expect(sameParts(partsFromSuggestion(named), partsFromSuggestion(named))).toBe(true);
    expect(sameParts(resolvePart(partsFromSuggestion(named), 0, WK1), partsFromSuggestion(named))).toBe(false);
  });
});

describe("합성어 확인을 물을 때", () => {
  it("구성 용어가 있거나 약어가 비었거나 _ 가 있을 때만", () => {
    expect(wantsCompoundCheck([CUS], "CUS")).toBe(true);
    expect(wantsCompoundCheck([], "")).toBe(true);
    expect(wantsCompoundCheck([], "  ")).toBe(true);
    expect(wantsCompoundCheck([], "STL_GRD")).toBe(true);
    expect(wantsCompoundCheck([], "CUS")).toBe(false);
    expect(wantsCompoundCheck(undefined, "CUS")).toBe(false);
  });
});

describe("단일어 약어(결정 11)·같은 구성 합성어(결정 17)", () => {
  it("구성 용어가 없는데 약어에 _ 가 있으면 알린다", () => {
    expect(singleAbbrHasUnderscore([], "CUS_CMP")).toBe(true);
    expect(singleAbbrHasUnderscore([], "CUS")).toBe(false);
    expect(singleAbbrHasUnderscore([CUS, CMP], "CUS_CMP")).toBe(false);
    expect(SINGLE_ABBR_UNDERSCORE_WARNING).toBe(
      "단일어 약어에는 _ 를 넣지 않습니다. 여러 말을 이은 약어는 구성 용어를 지정해 합성어로 등록하세요.",
    );
  });

  it("같은 구성 합성어 안내", () => {
    expect(sameCompoundMessage(ref(30, "고객사", "CUS_CMP", { compound: true }))).toBe(
      "구성이 같은 합성어 「고객사」(CUS_CMP)이(가) 이미 있습니다.",
    );
  });
});

describe("[추가] 찾기 결과", () => {
  const row = (termId: number, termName: string, senseNo: number, engAbbr: string | null, partIds: number[] = []): TermRow => ({
    termId, termName, senseNo, definition: "", context: null, engName: null, engAbbr, synonyms: [], aliases: [], systems: [],
    stdBasis: null, partIds,
  });

  it("자기 자신은 빼고, 같은 이름·시작하는 이름 순으로 놓고, 동음이의어를 표시한다", () => {
    const rows = [row(1, "작업자", 1, "WKR"), row(2, "작업", 2, "OPR"), row(3, "공정작업", 1, "PRC_WK", [7, 8]), row(4, "작업", 1, "WK"), row(9, "작업장", 1, "WKP")];
    const refs = partRefsFromRows(rows, "작업", 9);
    expect(refs.map((r) => senseLabel(r))).toEqual(["작업 1 (WK)", "작업 2 (OPR)", "작업자 1 (WKR)", "공정작업 1 (PRC_WK)"]);
    expect(refs.map((r) => r.homonym)).toEqual([true, true, false, false]);
    expect(refs.find((r) => r.termId === 3)?.compound).toBe(true);
  });

  it("서버가 준 동음이의어 표시(homonym)를 쓰고, 없을 때만 짐작한다", () => {
    const refs = partRefsFromRows(
      [{ ...row(4, "작업", 1, "WK"), homonym: true }, { ...row(5, "공정", 2, "PRC"), homonym: false }, row(6, "라인", 2, "LN")],
      "",
      null,
    );
    expect(refs.map((r) => [r.termName, r.homonym])).toEqual([
      ["공정", false], // 의미 번호 2 지만 서버가 아니라고 했다
      ["라인", true], // 값 없음 — 의미 번호 2 로 짐작
      ["작업", true], // 결과에 한 건뿐이지만 서버가 동음이의어라고 했다
    ]);
  });

  it("상한만큼만 돌려준다", () => {
    const rows = Array.from({ length: 80 }, (_, i) => row(i + 1, `용어${i}`, 1, "X"));
    expect(partRefsFromRows(rows, "용어", null)).toHaveLength(50);
    expect(partRefsFromRows(rows, "용어", null, 3)).toHaveLength(3);
  });
});

describe("용어 변경 영향 확인 문구(결정 14·D-174)", () => {
  it("합성어(옛 → 새 약어)와 함께 바뀌는 컬럼(옛 → 새 이름)을 보이고 남은 건수를 센다", () => {
    const text = impactConfirmMessage({
      compounds: [{ termId: 30, termName: "고객사", senseNo: 1, oldAbbr: "CUS_CMP", newAbbr: "CUST_CMP" }],
      columns: [
        { columnId: 1, columnName: "고객사 코드", physName: "CUS_CMP_CD", newColumnName: "고객사 코드", newPhysName: "CUST_CMP_CD" },
        { columnId: 2, columnName: "고객 번호", physName: "CUS_NO", newColumnName: "고객 번호", newPhysName: "CUST_NO" },
      ],
      columnTotal: 5,
      columnLimit: 200,
    });
    expect(text.split("\n")).toEqual([
      "저장하면 이 용어를 쓰는 합성어 약어도 함께 바뀝니다.",
      "저장하면 이 용어를 쓰는 사전 컬럼의 논리명·물리명도 함께 바뀝니다.",
      "",
      "함께 바뀌는 합성어 (1건)",
      "- 고객사: CUS_CMP → CUST_CMP",
      "",
      "함께 바뀌는 컬럼 (5건)",
      "- 고객사 코드 (CUS_CMP_CD) → 고객사 코드 (CUST_CMP_CD)",
      "- 고객 번호 (CUS_NO) → 고객 번호 (CUST_NO)",
      "- 그 밖에 3건",
      "",
      "저장할까요?",
    ]);
  });

  it("자동 변경 불가 컬럼과 까닭, 후속 조치(확정 전문·ERD)를 보인다", () => {
    const text = impactConfirmMessage({
      compounds: [],
      columns: [{ columnId: 1, columnName: "지시일자", physName: "INST_DD", newColumnName: "지시날짜", newPhysName: "INST_DT" }],
      columnTotal: 1,
      autoFail: [{ columnId: 2, columnName: "지시 일자", physName: "INSTR_DD", reason: "물리명이 용어 약어로 다시 만든 값(INST_DD)과 다릅니다" }],
      autoFailTotal: 1,
      followUps: [
        { kind: "LAYOUT", targetId: "7", targetName: "작업 지시 전문", vers: ["1.000", "2.000"], physNames: ["INST_DD"] },
        { kind: "ERD", targetId: "M1", targetName: "MES 모델", vers: ["1.000"], physNames: ["INST_DD"] },
      ],
      followUpTotal: 2,
    });
    expect(text.split("\n")).toEqual([
      "저장하면 이 용어를 쓰는 사전 컬럼의 논리명·물리명도 함께 바뀝니다.",
      "",
      "함께 바뀌는 컬럼 (1건)",
      "- 지시일자 (INST_DD) → 지시날짜 (INST_DT)",
      "",
      "자동 변경 불가 — 이름을 바꾸지 않는 컬럼 (1건)",
      "- 지시 일자 (INSTR_DD): 물리명이 용어 약어로 다시 만든 값(INST_DD)과 다릅니다",
      "",
      "후속 조치 — 옛 물리명을 쓰는 확정본 (2건). 새 버전·DDL 로 반영하세요.",
      "- 전문 「작업 지시 전문」 v1.000, v2.000: INST_DD",
      "- ERD 「MES 모델」 v1.000: INST_DD",
      "",
      "저장할까요?",
    ]);
  });

  it("자동 변경 불가만 있으면 그 안내로 시작한다", () => {
    const text = impactConfirmMessage({
      compounds: [],
      columns: [],
      columnTotal: 0,
      autoFail: [{ columnId: 2, columnName: "지시 일자", physName: "INSTR_DD", reason: "까닭" }],
      autoFailTotal: 1,
    });
    expect(text.startsWith("이 용어를 쓰는 컬럼 가운데 이름을 자동으로 바꿀 수 없는 컬럼이 있습니다.")).toBe(true);
    expect(text).not.toContain("함께 바뀌는 컬럼");
  });

  it("컬럼이 많으면 앞 몇 건만 이름을 보인다", () => {
    const columns = Array.from({ length: 200 }, (_, i) => ({ columnId: i, columnName: `컬럼${i}`, physName: `C${i}` }));
    const text = impactConfirmMessage({ compounds: [], columns, columnTotal: 250 });
    expect(text).toContain("함께 바뀌는 컬럼 (250건)");
    expect(text).toContain(`- 그 밖에 ${250 - IMPACT_SHOWN_COLUMNS}건`);
    expect(text).not.toContain(`컬럼${IMPACT_SHOWN_COLUMNS} `);
  });
});

