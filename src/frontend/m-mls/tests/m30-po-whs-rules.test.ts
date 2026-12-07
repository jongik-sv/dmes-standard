import { describe, expect, it } from "vitest";
import {
  M30_PO_ROWS,
  M30_PO_WHS_DISPATCHES,
  M30_PO_WHS_LINES,
  M30_PO_WHS_MEASURES,
  defaultWhsLoc,
} from "../pages/lsi/_data/m30-po-whs-demo";
import {
  applyPo,
  calcRemain,
  copyLine,
  pickPoRowId,
  poKey,
  removeCopy,
  validatePoPick,
  validateWhsLoc,
  validateWhsSave,
} from "../pages/lsi/_shared/m30-po-whs-rules";
import type { M30Row } from "../pages/lsi/_data/m30-mock-data";

/** PO기준 입고 샘플(subMatPoWhs) — 현행 M301002040 의 PO 붙이기·분할·잔량·저장 검사 문구. */
const paint = () => M30_PO_WHS_LINES["20261124A0022"].map((r): M30Row => ({ ...r, whsPstDd: r.whsPossFg === "Y" ? "2026-12-07" : "" }));
const poOf = (no: string) => M30_PO_ROWS.find((p) => p.smtlPoNo === no)!;

describe("PO기준 입고 — 표본", () => {
  it("배차 5건, 계량 미완료 배차는 모든 줄이 입고 불가이고 계량 정보가 없다", () => {
    expect(M30_PO_WHS_DISPATCHES).toHaveLength(5);
    const film = M30_PO_WHS_LINES["20261110A0044"];
    expect(film.every((r) => r.whsPossFg === "N" && r.whsPossTxt === "계량미완료")).toBe(true);
    expect(M30_PO_WHS_MEASURES["20261110A0044"]).toEqual([]);
  });

  it("기본 적재위치: S65 → P001, S620001 → X001, 그 밖은 공정 위치", () => {
    expect(defaultWhsLoc("S6500001", "A500")).toBe("P001");
    expect(defaultWhsLoc("S6200010", "A500")).toBe("X001");
    expect(defaultWhsLoc("S3115867", "A500")).toBe("A500");
  });
});

describe("PO기준 입고 — PO 고르기", () => {
  it("입고 불가·무상입고·코드 다름·잔량 0 을 막는다", () => {
    const lines = paint();
    const po = poOf("4500182211");
    expect(validatePoPick(lines[9], po, 300)).toBe("입고가능한 상태가 아닙니다. 입고가능 상태를 확인하세요.");
    expect(validatePoPick(lines[14], po, 300)).toBe("입고유형 B[무상입고]는 PO선택이 안됩니다.");
    expect(validatePoPick(lines[0], po, 300)).toBe("부재료 코드가 다릅니다.");
    const thinner = lines.find((l) => l.smtlCd === "S3300005")!;
    expect(validatePoPick(thinner, poOf("4500181904"), 0)).toBe("입고가능량이 없습니다.");
  });

  it("잔량이 모자라면 줄을 나눠 복사본에 나머지를 넣고 둘 다 체크한다", () => {
    const lines = paint();
    const po = poOf("4500182211"); // 잔량 300
    const ids = lines.filter((l) => l.smtlCd === "S3115867").map((l) => String(l.rowId));
    const first = applyPo(lines, ids[0], po, 300, "c1"); // 200 → 그대로
    expect(first.checkIds).toEqual([ids[0]]);
    expect(calcRemain(first.lines, M30_PO_ROWS)[poKey(po)]).toBe(100);
    const second = applyPo(first.lines, ids[2], po, 100, "c2"); // 200 > 100 → 분할
    expect(second.checkIds).toEqual([ids[2], "c2"]);
    const split = second.lines.find((l) => l.rowId === ids[2])!;
    const copy = second.lines.find((l) => l.rowId === "c2")!;
    expect([split.whsQty, copy.whsQty, copy.copy, copy.smtlPoNo]).toEqual([100, 100, "복", ""]);
    expect(calcRemain(second.lines, M30_PO_ROWS)[poKey(po)]).toBe(0);
  });

  it("아연·도금 기본 개수를 넣는다", () => {
    const zinc = M30_PO_WHS_LINES["20261124A0006"];
    const r = applyPo(zinc, String(zinc[0].rowId), poOf("4500180055"), 60000, "c");
    expect(r.lines[0].whsCnt).toBe(14);
  });
});

describe("PO기준 입고 — 복사·삭제·위치", () => {
  it("원본은 지울 수 없고 복사본은 지운다", () => {
    const lines = paint();
    const id = String(lines[0].rowId);
    expect(removeCopy(lines, id).error).toBe("원본은 지울 수 없습니다.");
    const copied = copyLine(lines, id, "c9");
    expect(copied.lines[1]).toMatchObject({ rowId: "c9", copy: "복", smtlPoNo: "" });
    expect(removeCopy(copied.lines, "c9").lines).toHaveLength(lines.length);
    expect(copyLine(lines, String(lines[9].rowId), "x").error).toBe("입고가능한 상태가 아닙니다. 입고가능 상태를 확인하세요.");
  });

  it("아연 S1000006 은 2·3·4·5CGL 만", () => {
    expect(validateWhsLoc("S1000006", "8300")).toBeNull();
    expect(validateWhsLoc("S1000006", "A500")).toBe("해당 아연은 2,3,4,5 CGL만 선택가능합니다");
    expect(validateWhsLoc("S1000003", "A500")).toBeNull();
  });
});

describe("PO기준 입고 — 저장 검사", () => {
  const one = (patch: Partial<M30Row>) => {
    const row = { ...paint()[0], ...patch };
    return validateWhsSave([row], new Set([String(row.rowId)]));
  };

  it("현행 순서대로 막는다", () => {
    expect(validateWhsSave(paint(), new Set())).toBe("입고할 줄을 체크하세요.");
    expect(one({ whsQty: null })).toBe("입고량이 누락되었습니다. [ 1번째 행 ]");
    expect(one({ whsQty: 10.5 })).toBe("입고수량은 정수만 입력하세요. [ 1번째 행 ]");
    expect(one({ whsPstDd: "" })).toBe("입고전기일이 누락되었습니다. [ 1번째 행 ]");
    expect(one({ smtlLoc: "" })).toBe("적재위치가 누락되었습니다. [ 1번째 행 ]");
    expect(one({ smtlLoc: "B001", smtlLocAdr: "" })).toBe("B동창고는 지번을 입력해야 합니다. [ 1번째 행 ]");
    expect(one({ smtlPoNo: "" })).toBe("PO번호가 누락되었습니다. [ 1번째 행 ]");
    expect(one({ smtlPoNo: "4500000001", smtlPoLn: "10" })).toBeNull();
    expect(one({ smtlKndTp: "S10", smtlPoNo: "4500000001", whsCnt: null })).toBe("도금부재료는 개수를 입력해야 합니다. [ 1번째 행 ]");
    expect(one({ smtlKndTp: "S10", smtlCd: "S1000002", smtlPoNo: "4500000001", whsQty: 100, whsCnt: 90 })).toBe(
      "해당부재료는 입고수량과 입고개수가 같아야합니다. [ 1번째 행 ]",
    );
  });

  it("복사본은 체크해야 한다", () => {
    const base = paint().map((r, i) => (i === 0 ? { ...r, smtlPoNo: "4500000001", smtlPoLn: "10" } : r));
    const lines = copyLine(base, String(base[0].rowId), "c1").lines;
    expect(validateWhsSave(lines, new Set([String(lines[0].rowId)]))).toBe("복사본은 반드시 선택되어야 합니다.  [2번째 행]");
  });
});

describe("PO기준 입고 — PO정보 기본 선택", () => {
  const rows = [{ rowId: "p1" }, { rowId: "p2" }, { rowId: "p3" }] as M30Row[];

  it("고른 것이 없으면 첫 PO 를 고른다", () => {
    expect(pickPoRowId(rows, null)).toBe("p1");
  });

  it("목록에 없는 PO 를 고르고 있었으면(입고 줄을 바꿈) 첫 PO 로 바꾼다", () => {
    expect(pickPoRowId(rows, "old")).toBe("p1");
  });

  it("목록 안에서 직접 고른 PO 는 그대로 둔다", () => {
    expect(pickPoRowId(rows, "p2")).toBe("p2");
  });

  it("PO 가 없으면 고르지 않는다", () => {
    expect(pickPoRowId([], "p1")).toBeNull();
  });
});
