import { describe, expect, it } from "vitest";
import {
  M30_REG_EXISTING_IDS,
  M30_REG_MATERIALS,
  M30_REG_PRS,
  M30_REG_RFID_IN_USE,
  M30_REG_SUPPLIERS,
} from "../pages/lsi/_data/m30-dispatch-reg-demo";
import {
  byteLength,
  copyDispatchLine,
  newLine,
  onLineEdit,
  summarize,
  validateAlcTotal,
  validateCommon,
  validateDispatch,
  validateFlowAndDup,
  validateLine,
  validateRfid,
  validateSmtlIds,
  type DispatchCommon,
} from "../pages/lsi/_shared/m30-dispatch-reg-rules";
import type { M30Row } from "../pages/lsi/_data/m30-mock-data";

/** 배차등록(일반) 샘플(subMatDispatchReg) — 현행 M301001020 의 입력 검사·배차총량·RFID·포장ID 문구. */
const TODAY = "2026-12-07";
const COMMON: DispatchCommon = { alcCarDd: TODAY, carNoFul: "부산12가3456", rfidNo: "7001", drvTelNo: "01012345678", drvNm: "홍길동" };
const paintMat = () => M30_REG_MATERIALS.find((m) => m.smtlKndTp === "S31")!;
const paintPr = () => M30_REG_PRS.find((p) => p.useFreqTp === "A")!;
const filmMat = () => M30_REG_MATERIALS.find((m) => m.smtlKndTp === "S36")!;
const okPaint = (patch: Partial<M30Row> = {}): M30Row => ({
  ...newLine(paintMat(), "1", "r1"),
  smtlId: "ZZZZ0001",
  smtlLotNo: "LOT-1",
  alcCarQty: 200,
  ...patch,
});

describe("배차등록 — 표본", () => {
  it("업체·부재료·PR 후보가 있고 사용 중 RFID 가 있다", () => {
    expect(M30_REG_SUPPLIERS.length).toBeGreaterThan(3);
    expect(paintMat().dirInpYn).toBe("Y");
    expect(filmMat().smtlMeaYn).toBe("N");
    expect(paintPr().prQty).toBe(Number(paintPr().alcTotQty) + 200);
    expect(M30_REG_RFID_IN_USE.size).toBeGreaterThan(0);
  });

  it("PR 로 넣은 줄은 PR 번호·유통경로를 가져오고, 내수면 유통경로를 고정한다", () => {
    const l = newLine(paintPr(), "2", "x");
    expect(l.smtlPrNo).toBe(paintPr().smtlPrNo);
    expect(l.flowFixed).toBe(paintPr().smtlFlowChl === "내수" ? "Y" : "");
    expect(newLine(paintMat(), "3", "y")).toMatchObject({ whsTp: "B", sampleYn: "Y", alcCarTp: "3" });
  });
});

describe("배차등록 — 공통 정보", () => {
  it("현행 순서·문구", () => {
    expect(validateCommon(COMMON, TODAY)).toBeNull();
    expect(validateCommon({ ...COMMON, carNoFul: "" }, TODAY)).toBe("차량번호을(를) 입력하세요.");
    expect(validateCommon({ ...COMMON, drvTelNo: "010-1234" }, TODAY)).toBe("운전자전화번호은(는) 숫자만 입력 가능합니다.");
    expect(validateCommon({ ...COMMON, drvTelNo: "010123" }, TODAY)).toBe("운전자전화번호가 유효하지 않습니다.");
    expect(validateCommon({ ...COMMON, alcCarDd: "2026-12-06" }, TODAY)).toBe("입문예정일자는 [2026-12-07]보다 이전으로 설정할 수 없습니다.");
    expect(byteLength("부산12가3456")).toBe(12);
    expect(validateCommon({ ...COMMON, carNoFul: "부산광역시강서구12가3456" }, TODAY)).toBe("차량번호가 너무 길어서 저장할 수 없습니다.");
  });

  it("RFID 는 계량 품목이 있을 때만 4자리 숫자·사용종료 카드", () => {
    const film = [newLine(filmMat(), "1", "f")];
    expect(validateRfid("", film, M30_REG_RFID_IN_USE)).toBeNull();
    const paint = [okPaint()];
    expect(validateRfid("", paint, M30_REG_RFID_IN_USE)).toBe("RFID 번호를 입력하세요.");
    expect(validateRfid("123", paint, M30_REG_RFID_IN_USE)).toBe("RFID 번호는 4자리입니다.");
    expect(validateRfid("12a4", paint, M30_REG_RFID_IN_USE)).toBe("RFID 번호는 숫자만 입력 가능합니다.");
    const used = [...M30_REG_RFID_IN_USE][0];
    expect(validateRfid(used, paint, M30_REG_RFID_IN_USE)).toContain(`${used}카드는 사용종료가 되지 않았습니다`);
  });
});

describe("배차등록 — 상세 줄", () => {
  it("공제물·LOT·포장ID·배차수량", () => {
    expect(validateLine(okPaint())).toBeNull();
    expect(validateLine(okPaint({ deTp: "드럼 20(Kg)", deCnt: null }))).toBe("공제물 수량을 입력하세요.");
    expect(validateLine(okPaint({ smtlLotNo: "" }))).toBe("LOT번호를 입력하세요.");
    expect(validateLine(okPaint({ smtlId: "" }))).toBe("포장ID을(를) 입력하세요.");
    expect(validateLine(okPaint({ alcCarQty: null }))).toBe("배차수량을(를) 입력하세요.");
  });

  it("포장ID 8자리·중복", () => {
    const existing = [...M30_REG_EXISTING_IDS][0];
    expect(validateSmtlIds([okPaint({ smtlId: "ABC" })], M30_REG_EXISTING_IDS)).toBe("포장ID의 길이는 8자리입니다.");
    expect(validateSmtlIds([okPaint({ smtlId: existing })], M30_REG_EXISTING_IDS)).toBe(`포장ID [${existing}]는 이미 존재하는 ID입니다.`);
    expect(validateSmtlIds([okPaint(), okPaint({ rowId: "r2" })], M30_REG_EXISTING_IDS)).toBe("포장ID [ZZZZ0001]는 이미 존재하는 ID입니다.");
  });

  it("같은 PR 의 유통경로 통일·같은 줄 중복", () => {
    const pr = newLine(paintPr(), "2", "a");
    expect(validateFlowAndDup([{ ...pr, smtlFlowChl: "내수" }, { ...pr, rowId: "b", smtlFlowChl: "로컬" }])).toBe(
      `PR번호 [${String(pr.smtlPrNo)}]의 유통 경로를 내수 또는 로컬 중 한가지로 통일하세요.`,
    );
    expect(validateFlowAndDup([okPaint(), okPaint({ rowId: "r2" })])).toBe(`${String(paintMat().smtlCd)}의 배차 상세 정보중에 중복되는 내용이 존재합니다.`);
  });

  it("배차총량: 도료는 발주량, 일반은 20%, KG 는 5%", () => {
    const pr = newLine(paintPr(), "2", "a");
    expect(validateAlcTotal([{ ...pr, alcCarQty: 200 }])).toBeNull();
    expect(validateAlcTotal([{ ...pr, alcCarQty: 250 }])).toBe(`PR번호 [${String(pr.smtlPrNo)}]의 배차 총 수량이 초과허용량을 (50)초과하였습니다.`);
    expect(validateAlcTotal([{ ...pr, useFreqTp: "", alcCarQty: 250 }])).toBe(`PR번호 [${String(pr.smtlPrNo)}]의 배차 총 수량이 발주량을 (50)초과하였습니다.`);
    const base = { smtlPrNo: "P1", prQty: 1000, alcTotQty: 0, smtlKndTp: "S36" };
    expect(validateAlcTotal([{ ...base, alcCarUnt: "M", alcCarQty: 1201 }])).toBe("PR번호 [P1]의 배차 총 수량이 발주량의 20%를 초과하였습니다.");
    expect(validateAlcTotal([{ ...base, alcCarUnt: "KG", alcCarQty: 1051 }])).toBe("PR번호 [P1]의 배차 총 수량이 발주량의 5%를 초과하였습니다.");
  });
});

describe("배차등록 — 편집·복사·합계·전체 검사", () => {
  it("아연 공정 제한, 이동단위 P 는 개수 1, 대체량 있으면 복사 불가", () => {
    expect(onLineEdit({ smtlCd: "S1000006" }, "procCd", "5CCL").error).toBe("해당 아연은 2,3,4,5CGL만 선택가능합니다");
    expect(onLineEdit({ smtlCd: "S1000006" }, "procCd", "4CGL").error).toBeNull();
    expect(onLineEdit({ smtlStkMovUnt: "P" }, "deTp", "TOTE 220(Kg)").patch).toEqual({ deTp: "TOTE 220(Kg)", deCnt: 1 });
    expect(copyDispatchLine(okPaint({ crynRepQty: 10 }), "c").error).toBe("대체량이 존재하는 품목은 복사 불가합니다.");
    expect(copyDispatchLine(okPaint(), "c").row).toMatchObject({ rowId: "c", smtlId: "" });
  });

  it("수량 합계는 규격·공제물·파렛트별", () => {
    const sum = summarize([okPaint({ deTp: "드럼 20(Kg)", deCnt: 3 }), okPaint({ rowId: "r2", alcCarQty: 100, deTp: "드럼 20(Kg)", deCnt: 2 })]);
    expect(sum.find((s) => s.group === "부재료")?.qty).toBe(300);
    expect(sum.find((s) => s.group === "공제물")?.qty).toBe(5);
  });

  it("전체 검사: 업체 → 공통 → 줄 → 없음 → RFID", () => {
    const ctx = { existingIds: M30_REG_EXISTING_IDS, rfidInUse: M30_REG_RFID_IN_USE };
    expect(validateDispatch("", COMMON, [], TODAY, ctx).error).toBe("공급업체코드를 입력하세요.");
    expect(validateDispatch("1", COMMON, [], TODAY, ctx).error).toBe("배차 상세 정보를 등록하세요.");
    expect(validateDispatch("1", COMMON, [okPaint({ smtlLotNo: "" })], TODAY, ctx)).toEqual({ error: "LOT번호를 입력하세요.", rowId: "r1" });
    expect(validateDispatch("1", { ...COMMON, rfidNo: "" }, [okPaint()], TODAY, ctx).error).toBe("RFID 번호를 입력하세요.");
    expect(validateDispatch("1", { ...COMMON, rfidNo: "0005" }, [okPaint()], TODAY, ctx).error).toContain("0005카드는 사용종료가 되지 않았습니다");
    expect(validateDispatch("1", COMMON, [okPaint()], TODAY, ctx).error).toBeNull();
  });
});
