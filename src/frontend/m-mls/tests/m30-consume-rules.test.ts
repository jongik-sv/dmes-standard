import { describe, expect, it } from "vitest";
import { M30_CONSUME_REPORT_ROWS, M30_FILM_PRD_KINDS } from "../pages/lsi/_data/m30-consume-report-demo";
import {
  drumConsumption,
  findEarlierStock,
  needsRemainReason,
  packageIdFromQr,
  validateBeforeSave,
  validateCheckedRow,
  validateQrSave,
} from "../pages/lsi/_shared/m30-consume-rules";
import type { M30Row } from "../pages/lsi/_data/m30-mock-data";

/**
 * 소모보고 샘플(subMatConsumeRpt)의 검사 규칙 — 현행 M302001050·pop01 의 조건·문구를 지키는지 본다.
 */
const TODAY = "2026-12-07";
const byId = (id: string): M30Row => {
  const row = M30_CONSUME_REPORT_ROWS.find((r) => r.smtlId === id);
  if (!row) throw new Error(`표본에 ${id} 가 없다`);
  return { ...row, pstDd: TODAY };
};
const check = (row: M30Row) => validateCheckedRow(row, TODAY, M30_FILM_PRD_KINDS);

describe("소모보고 — 체크할 때 검사(onCheckEvent)", () => {
  it("소모처리량이 있고 조건이 맞으면 통과한다", () => {
    expect(check({ ...byId("KBLA6387"), remCsmQty: "100" })).toBeNull();
  });

  it("소모처리량이 없거나 소수·초과면 막는다", () => {
    expect(check(byId("KBLA6387"))).toBe("소모처리량을 확인하세요");
    expect(check({ ...byId("KBLA6387"), remCsmQty: "1.5" })).toBe("소모처리량은 정수만 입력하세요.");
    expect(check({ ...byId("KBLA6387"), remCsmQty: "999" })).toBe("소모가능량을 초과하였습니다");
    // 선투입량 50 → 소모가능량 70
    expect(check({ ...byId("DKLBB038"), remCsmQty: "71" })).toBe("소모가능량을 초과하였습니다");
  });

  it("라미나는 6CCL·9CCL·S1CCL 에서만, Top/End Loss 를 넣어야 한다", () => {
    expect(check({ ...byId("FM3LA117"), remCsmQty: "100" })).toBe("6CCL, 9CCL, S1CCL 라인만 소모처리 가능합니다.");
    expect(check({ ...byId("FM3LA101"), remCsmQty: "100" })).toBe("라미나의 Top/End Loss량은 필수입력입니다.");
    expect(check({ ...byId("FM3LA101"), remCsmQty: "100", csmTopLosQty: "60", csmEndLosQty: "50" })).toBe(
      "라미나의 Top/End Loss량을 확인하세요.",
    );
    expect(check({ ...byId("FM3LA101"), remCsmQty: "100", csmTopLosQty: "10", csmEndLosQty: "5" })).toBeNull();
  });

  it("UV필름은 8CCL·S1CCL 밖에서 막고, 창고 적재 재고는 소모할 수 없다", () => {
    expect(check({ ...byId("FM3UV219"), remCsmQty: "10" })).toBe("8CCL,S1CCL로 재고이동 후 소모처리 하세요.");
    expect(check({ ...byId("FM3UV204"), remCsmQty: "10" })).toBeNull();
    expect(check({ ...byId("DKLBQ702"), remCsmQty: "10" })).toBe("재고이동 후 소모처리 하세요/창고 소모 불가");
  });

  it("소모전기일이 미래면 막는다", () => {
    expect(check({ ...byId("KBLA6387"), remCsmQty: "10", pstDd: "2026-12-08" })).toBe(
      "소모전기일은 미래일로 입력 할 수 없습니다.",
    );
  });

  it("도금(아연)은 제품구분이 라인에 맞아야 한다", () => {
    const zinc2 = { ...byId("$BL82101"), remCsmQty: "50" };
    expect(check(zinc2)).toBe("제품구분을 선택하세요");
    expect(check({ ...zinc2, smtlGiglTp: "V" })).toBe("제품구분을 정확히 선택하세요(GI,GL선택)");
    expect(check({ ...zinc2, smtlGiglTp: "G" })).toBeNull();
    expect(check({ ...byId("$BL84103"), remCsmQty: "52", smtlGiglTp: "G" })).toBe("제품구분을 정확히 선택하세요(GL,GLX선택)");
    expect(check({ ...byId("$BL82101"), csmCnt: "1.5", remCsmQty: "25" })).toBe("소모개수는 정수만 입력하세요.");
    expect(check({ ...byId("$BL84111") })).toBe("소모갯수를 확인하세요");
  });

  it("필름용 도료·부재료 필름은 FCL 소모라인을 골라야 한다", () => {
    expect(check({ ...byId("FLKB3001"), remCsmQty: "10" })).toBe("필름용 도료 및  부재료 필름은 소모라인 선택해주세요.");
    expect(check({ ...byId("FLKB3001"), remCsmQty: "10", fmesLineCd: "FL01" })).toBeNull();
  });
});

describe("소모보고 — 저장 전 검사(checkIns·선입선출)", () => {
  it("포장재(Steel)는 코스트센터, 수입검사 불합격은 특채 판정이 먼저다", () => {
    expect(validateBeforeSave(byId("$PLP1103"))).toBe("코스트센터를 지정해 주세요");
    expect(validateBeforeSave({ ...byId("$PLP1103"), smtlCostCenter: "APL" })).toBeNull();
    expect(validateBeforeSave(byId("NPKBA016"))).toBe(
      "포장ID [ NPKBA016 ]는 수입검사 불합격 판정입니다. 특채 판정 후 소모처리 해주세요.",
    );
    expect(validateBeforeSave({ ...byId("NPKBA016"), insRlt: "3" })).toBeNull();
  });

  it("같은 칼라·위치에 먼저 들어온 재고가 있으면 그 재고를 알린다(소진된 재고·Primer 는 빼고)", () => {
    expect(findEarlierStock(byId("KBLA6391"), M30_CONSUME_REPORT_ROWS)).toBe("N9015,KC60930194,KBLA6387");
    expect(findEarlierStock(byId("KBLA6387"), M30_CONSUME_REPORT_ROWS)).toBeNull();
    expect(findEarlierStock(byId("KBLAT095"), M30_CONSUME_REPORT_ROWS)).toBeNull();
  });

  it("직전 소모에서 잔량을 남긴 포장ID 는 사유를 받는다", () => {
    expect(needsRemainReason(byId("DKLBB038"))).toBe(true);
    expect(needsRemainReason(byId("KBLA6387"))).toBe(false);
  });
});

describe("소모보고 — QR 소모 팝업", () => {
  it("QR 14번째 글자부터 8자가 포장ID, 짧으면 앞 8자다", () => {
    expect(packageIdFromQr("0000000000000KBLA6387XYZ")).toBe("KBLA6387");
    expect(packageIdFromQr("kbla6387")).toBe("KBLA6387");
  });

  it("소모량 = 재고 + Drum 공차 − 측정량, 잔량 = 재고 − 소모량", () => {
    expect(drumConsumption(50, 2, 32)).toEqual({ csmQty: 20, remQty: 30 });
  });

  it("측정량이 정수가 아니거나 가용재고가 아니거나 잔량이 음수면 막는다", () => {
    expect(validateQrSave("가용재고", 50, "3.5", 2)).toBe("측정량이 정수가 아닙니다.");
    expect(validateQrSave("소모완료", 50, "30", 2)).toBe("가용재고가 아닙니다.");
    expect(validateQrSave("가용재고", 50, "60", 2)).toBe("소모량을 확인하세요.");
    expect(validateQrSave("가용재고", 50, "1", 2)).toBe("잔량을 확인하세요.");
    expect(validateQrSave("가용재고", 50, "32", 2)).toBeNull();
  });
});
