import { describe, expect, it } from "vitest";
import { M30_LOAD_DETAILS, M30_LOAD_DISPATCHES } from "../pages/lsi/_data/m30-load-demo";
import {
  fallbackLoc,
  isLoadable,
  isLocEditable,
  isProcMismatch,
  serverCheckError,
  validateAddress,
  validateLoadSave,
} from "../pages/lsi/_shared/m30-load-rules";
import type { M30Row } from "../pages/lsi/_data/m30-mock-data";

/** 상하차실적처리 샘플(subMatLoadRslt) — 현행 M301002020 의 행 조건·번지·저장 검사 문구. */
const lines = (alcCarNo: string) => M30_LOAD_DETAILS[alcCarNo] ?? [];

describe("상하차실적처리 — 표본", () => {
  it("배차 6건이 있고 반출 배차가 하나 있다", () => {
    expect(M30_LOAD_DISPATCHES).toHaveLength(6);
    expect(M30_LOAD_DISPATCHES.filter((r) => r.cicoTp === "반출")).toHaveLength(1);
  });

  it("이미 상하차한 줄과 처리 불가 상태 줄은 체크할 수 없다", () => {
    const done = lines("20261118A0026");
    expect(done.slice(0, 5).every((r) => !isLoadable(r))).toBe(true);
    expect(isLoadable(done[5])).toBe(true);
    expect(isLoadable(lines("20261110A0044")[3])).toBe(false);
  });

  it("반출 배차는 위치를 고칠 수 없다", () => {
    const out = lines("20261104A0046")[0];
    expect(isLoadable(out)).toBe(true);
    expect(isLocEditable(out)).toBe(false);
  });
});

describe("상하차실적처리 — 위치·번지", () => {
  it("도료류·FCL 품목은 배차 공정과 다른 하차위치면 확인을 받는다", () => {
    const paint = lines("20261118A0026")[5];
    expect(isProcMismatch(paint, String(paint.smtlLocOrg))).toBe(false);
    expect(isProcMismatch(paint, "A900")).toBe(true);
    const film = lines("20261118A0043")[0];
    expect(isProcMismatch(film, "A300")).toBe(true);
    expect(fallbackLoc(String(film.smtlCd))).toBe("FL00");
    expect(fallbackLoc("S3100010")).toBe("");
  });

  it("번지는 2자리 A1~H4", () => {
    expect(validateAddress("")).toBeNull();
    expect(validateAddress("b3")).toBeNull();
    expect(validateAddress("A")).toBe("번지는 2자리로 설정해주시기 바랍니다.");
    expect(validateAddress("I1")).toBe("번지는 A1~H4 범위내에서만 지정 가능합니다.");
    expect(validateAddress("A5")).toBe("번지는 A1~H4 범위내에서만 지정 가능합니다.");
  });
});

describe("상하차실적처리 — 저장 검사", () => {
  const row = (patch: Partial<M30Row>): M30Row => ({ ...lines("20261118A0026")[5], ...patch });

  it("상세가 없거나 체크가 없으면 막는다", () => {
    expect(validateLoadSave([], new Set())).toBe("실적처리할 배차번호를 선택하세요.");
    expect(validateLoadSave([row({})], new Set())).toBe("처리할 포장ID 를 체크하세요.");
  });

  it("B001 은 번지, 그 밖은 하차위치가 있어야 한다", () => {
    const r = row({ smtlLoc: "B001", smtlLocAdr: "" });
    expect(validateLoadSave([r], new Set([String(r.rowId)]))).toBe(`[${String(r.smtlId)}]의 번지를 입력하세요.`);
    const e = row({ smtlLoc: "" });
    expect(validateLoadSave([e], new Set([String(e.rowId)]))).toBe(`[${String(e.smtlId)}]의 하차위치를 입력하세요.`);
    const ok = row({ smtlLoc: "B001", smtlLocAdr: "C2" });
    expect(validateLoadSave([ok], new Set([String(ok.rowId)]))).toBeNull();
  });

  it("도료류 차량이 입문 전이면 서버 검사에서 막는다", () => {
    const primer = lines("20261124A0022")[0];
    expect(serverCheckError(primer, false)).toBe(`[${String(primer.smtlId)}]은(는) 입문이 완료되지 않았습니다`);
    expect(serverCheckError(primer, true)).toBeNull();
  });
});
