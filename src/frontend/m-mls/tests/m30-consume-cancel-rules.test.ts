import { describe, expect, it } from "vitest";
import { M30_CONSUMPTION_DEMO_ROWS } from "../pages/lsi/_data/m30-consumption-demo";
import {
  SAMPLE_BAD_JUDGED_DOCS,
  buildConsumeDocs,
  colorFromSpec,
  validateCancel,
} from "../pages/lsi/_shared/m30-consume-cancel-rules";

/** 소모취소처리 샘플(subMatConsumeCnl) — 현행 M302001090 의 취소 가능·불량판정 규칙과 문구. */
const { docs, lines } = buildConsumeDocs(M30_CONSUMPTION_DEMO_ROWS);
const doc = (no: string) => {
  const d = docs.find((x) => x.csmDocNo === no);
  if (!d) throw new Error(`표본에 ${no} 가 없다`);
  return d;
};

describe("소모취소처리 — 소모문서 묶기", () => {
  it("원재료소모를 빼고 줄을 문서로 묶으며 처리일시 역순이다", () => {
    expect(docs.length).toBeGreaterThan(0);
    expect(Object.values(lines).flat().some((l) => l.csmTp === "원재료소모")).toBe(false);
    expect(String(docs[0].csmPrsDh) >= String(docs[docs.length - 1].csmPrsDh)).toBe(true);
  });

  it("일반소모만 있는 문서만 취소할 수 있다", () => {
    for (const d of docs) {
      const allNormal = (lines[String(d.csmDocNo)] ?? []).every((l) => l.csmTp === "일반소모");
      expect(d.cnlPrsYn, String(d.csmDocNo)).toBe(allNormal ? "Y" : "N");
    }
  });

  it("규격에서 칼라코드를 읽는다", () => {
    expect(colorFromSpec("PCM;N9015,EPOXY (원액),무광")).toBe("N9015");
    expect(colorFromSpec("예시 클리어 C-30")).toBe("");
  });
});

describe("소모취소처리 — 저장 전 검사", () => {
  it("고른 문서가 없으면 안내한다", () => {
    expect(validateCancel([])).toBe("선택을 클릭 후 취소 하세요");
  });

  it("불량판정·반출완료 품목이 있는 문서는 막는다", () => {
    const bad = doc(SAMPLE_BAD_JUDGED_DOCS[0]);
    expect(bad.cnlPrsYn).toBe("Y");
    expect(validateCancel([bad])).toBe("불량판정 또는 반출완료한 품목은 소모취소가 불가능 합니다");
  });

  it("취소 가능한 일반소모 문서는 통과한다", () => {
    const ok = docs.find((d) => d.cnlPrsYn === "Y" && d.badJdgYn !== "Y");
    expect(ok).toBeDefined();
    expect(validateCancel([ok!])).toBeNull();
  });
});
