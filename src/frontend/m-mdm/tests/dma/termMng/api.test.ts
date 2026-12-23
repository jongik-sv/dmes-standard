// termMng api.ts 의 OASIS 호출 특성(현재 동작 고정) — 공통 계약으로 옮겨도 그대로 통과해야 한다.
// 거부 문구는 다른 MDM 화면과 같은 통일 형식이며, 유사어 추천은 AbortSignal 을 그대로 fetch 에 넘긴다.
import { afterEach, describe, expect, it, vi } from "vitest";

import { addAliasTo, recommend, saveTerm, searchTerms } from "../../../pages/dma/termMng/api";
import { parseRecoCount } from "../../../pages/dma/termMng/TermDetailPane";
import { emptyTermForm } from "../../../pages/dma/termMng/types";
import { SUCCESS_ENVELOPE, describeOasisEnvelope, stubOasis } from "../../helpers/oasis-envelope";

describeOasisEnvelope("termMng", {
  call: () => searchTerms("k", "", ""),
  url: "/api/mdm/oasis/termMng/search",
  menuId: "termMng",
  merge: "data+result",
  reject: "unified",
  noGrids: true,
});

describe("termMng — 화면별 차이", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("null·undefined 는 빼고 빈 문자열은 남긴다(빈 senseNo 는 null 로 바꿔 뺀다)", async () => {
    const calls = stubOasis(SUCCESS_ENVELOPE);
    await saveTerm({ ...emptyTermForm(), termName: "두께" });
    expect(calls[0].url).toBe("/api/mdm/oasis/termMng/save");
    expect(calls[0].body.params).toEqual({
      termName: "두께", definition: "", context: "", engName: "", engAbbr: "", synonyms: "", aliases: "", systems: "",
      stdBasis: emptyTermForm().stdBasis, partIds: "",
    });
  });

  // D-172 — 구성 용어 ID 는 순서대로 쉼표로 잇고(의미를 고르지 않은 조각은 빼고), 영향 확인 표시는 다시 보낼 때만 싣는다.
  it("saveTerm 은 구성 용어를 partIds(쉼표 구분)로, 영향 확인은 impactConfirmed 로 보낸다", async () => {
    const calls = stubOasis(SUCCESS_ENVELOPE);
    const part = (termId: number | null, termName: string) => ({
      termId, termName, senseNo: termId == null ? null : 1, engName: null, engAbbr: null, compound: false, homonym: false,
    });
    const form = { ...emptyTermForm(), termName: "작업자사번", parts: [part(34, "작업"), part(12, "사번"), part(null, "코드")] };
    await saveTerm(form);
    expect(calls[0].body.params?.partIds).toBe("34,12");
    expect(calls[0].body.params).not.toHaveProperty("impactConfirmed");
    await saveTerm(form, true);
    expect(calls[1].body.params?.impactConfirmed).toBe(true);
  });

  it("saveTerm 은 고치는 용어면 조회한 때의 지문(rev)을 baseRev 로 보내고, 새 용어면 보내지 않는다", async () => {
    const calls = stubOasis(SUCCESS_ENVELOPE);
    await saveTerm({ ...emptyTermForm(), termId: 7, termName: "수", rev: "r1" });
    expect(calls[0].body.params?.baseRev).toBe("r1");
    await saveTerm({ ...emptyTermForm(), termName: "수", rev: "r1" });
    expect(calls[1].body.params).not.toHaveProperty("baseRev");
  });

  it("recommend 는 합성어 확인을 주면 withCompound·engAbbr·partIds 를 싣는다", async () => {
    const calls = stubOasis(SUCCESS_ENVELOPE);
    await recommend(7, "고객사", "", undefined, undefined, { engAbbr: "CUS_CMP", partIds: "" });
    expect(calls[0].body.params).toEqual({
      termId: 7, termName: "고객사", engName: "", withCompound: true, engAbbr: "CUS_CMP", partIds: "",
    });
  });

  it("recommend 는 받은 AbortSignal 을 fetch 에 그대로 넘긴다", async () => {
    const calls = stubOasis(SUCCESS_ENVELOPE);
    const ac = new AbortController();
    await recommend(null, "두께", "THK", ac.signal);
    expect(calls[0].url).toBe("/api/mdm/oasis/termMng/compare");
    expect(calls[0].init.signal).toBe(ac.signal);
    // 결정 7 — 2차 질의는 「표기 (영문명)」이라 정의는 보내지 않는다.
    expect(calls[0].body.params).toEqual({ termName: "두께", engName: "THK" });
  });

  it("recommend 는 추천 개수를 주면 params 에 싣고, 비운 개수는 뺀다", async () => {
    const calls = stubOasis(SUCCESS_ENVELOPE);
    await recommend(null, "두께", "", undefined, { stage1TopN: 3, stage2TopN: undefined });
    expect(calls[0].body.params).toEqual({ termName: "두께", engName: "", stage1TopN: 3 });
  });

  it("addAliasTo 는 save 동작에 대상 용어(aliasOf)와 표기만 싣는다", async () => {
    const calls = stubOasis(SUCCESS_ENVELOPE);
    await addAliasTo(30, "작업자");
    expect(calls[0].url).toBe("/api/mdm/oasis/termMng/save");
    expect(calls[0].body.params).toEqual({ aliasOf: 30, termName: "작업자" });
  });

  it("parseRecoCount 는 1~100 정수만 받는다", () => {
    expect(parseRecoCount("1")).toBe(1);
    expect(parseRecoCount(" 100 ")).toBe(100);
    expect(parseRecoCount("0")).toBeUndefined();
    expect(parseRecoCount("101")).toBeUndefined();
    expect(parseRecoCount("2.5")).toBeUndefined();
    expect(parseRecoCount("")).toBeUndefined();
  });

  it("signal 을 주지 않으면 fetch 의 signal 은 undefined 다", async () => {
    const calls = stubOasis(SUCCESS_ENVELOPE);
    await searchTerms("k", "", "");
    expect(calls[0].init.signal).toBeUndefined();
  });
});
