/**
 * PO기준 입고(subMatPoWhs) 샘플 규칙. 현행 MES M301002040.jsp(onGrid2rowDblClicked·copy·remove·calcRemainQty·
 * validationCheck·onEditCellEvent)의 조건·문구를 옮긴 순수 함수다.
 */
import type { M30Row } from "../_data/m30-mock-data";

const str = (v: unknown) => (v == null ? "" : String(v).trim());
const num = (v: unknown) => (v == null || v === "" ? 0 : Number(v));
export const poKey = (row: M30Row) => `${str(row.smtlPoNo)}-${str(row.smtlPoLn)}`;

/** PO 를 고르면 기본 입고개수를 넣는 도금 부재료(현행 하드코딩). */
export const DEFAULT_WHS_CNT: Record<string, number> = { S1000001: 25, S1000003: 14, S1000004: 352, S1000006: 26 };
/** 입고수량과 입고개수가 같아야 하는 부재료. */
export const QTY_EQ_CNT_CODES = ["S1000002", "S2000004"];
/** 아연(S1000006)이 놓일 수 있는 CGL 위치. */
export const ZINC_CGL_LOCS = ["8200", "8300", "8400", "8500"];

export const isPlating = (row: M30Row) => ["S10", "S20"].includes(str(row.smtlKndTp));

/**
 * PO정보조회 목록에서 고를 PO(2026-12-07 사용자 요청: 첫 PO 를 늘 고른다).
 * 같은 입고 줄에서 직접 고른 PO 는 그대로 두고, 고른 것이 없거나 목록에 없으면 첫 PO 를 고른다.
 * 입고 줄을 바꾸면 화면이 current 를 비워 넘겨 다시 첫 PO 가 된다.
 */
export function pickPoRowId(pos: readonly M30Row[], current: string | null): string | null {
  if (pos.length === 0) return null;
  if (current != null && pos.some((p) => String(p.rowId) === current)) return current;
  return String(pos[0].rowId);
}

/** PO 별 남은 양(현행 calcRemainQty): 원본 잔량 − 입고대상 줄 중 같은 PO 의 입고수량 합. */
export function calcRemain(lines: readonly M30Row[], pos: readonly M30Row[]): Record<string, number> {
  const used: Record<string, number> = {};
  for (const l of lines) if (str(l.smtlPoNo)) used[poKey(l)] = (used[poKey(l)] ?? 0) + num(l.whsQty);
  return Object.fromEntries(pos.map((p) => [poKey(p), num(p.remainOrgQty) - (used[poKey(p)] ?? 0)]));
}

/** PO 를 고를 수 있는지(현행 onGrid2rowDblClicked 검사 순서). 통과하면 null. */
export function validatePoPick(target: M30Row | undefined, po: M30Row, remain: number): string | null {
  if (!target || str(target.whsPossFg) !== "Y") return "입고가능한 상태가 아닙니다. 입고가능 상태를 확인하세요.";
  if (str(target.whsTp) === "B") return "입고유형 B[무상입고]는 PO선택이 안됩니다.";
  if (str(target.smtlCd) !== str(po.smtlCd)) return "부재료 코드가 다릅니다.";
  if (remain <= 0) return "입고가능량이 없습니다.";
  return null;
}

/**
 * PO 를 줄에 붙인다. PO 잔량보다 입고수량이 크면 줄을 나눠 원본엔 잔량만, 바로 아래 복사본(「복」)엔 나머지를 넣는다(현행 copy).
 * 돌려주는 값: 새 줄 목록과 체크해야 할 행 키.
 */
export function applyPo(
  lines: readonly M30Row[],
  rowId: string,
  po: M30Row,
  remain: number,
  newCopyId: string,
): { lines: M30Row[]; checkIds: string[] } {
  const idx = lines.findIndex((l) => str(l.rowId) === rowId);
  if (idx < 0) return { lines: [...lines], checkIds: [] };
  const target = lines[idx];
  const cnt = DEFAULT_WHS_CNT[str(target.smtlCd)];
  const picked: M30Row = {
    ...target,
    smtlPoNo: po.smtlPoNo,
    smtlPoLn: po.smtlPoLn,
    ...(cnt != null ? { whsCnt: cnt } : {}),
  };
  const whsQty = num(target.whsQty);
  if (remain >= whsQty) {
    const next = [...lines];
    next[idx] = picked;
    return { lines: next, checkIds: [rowId] };
  }
  const copy: M30Row = { ...picked, rowId: newCopyId, copy: "복", whsQty: whsQty - remain, smtlPoNo: "", smtlPoLn: "" };
  const next = [...lines];
  next.splice(idx, 1, { ...picked, whsQty: remain }, copy);
  return { lines: next, checkIds: [rowId, newCopyId] };
}

/** 행 복사(현행 copy 메뉴): 고른 줄 바로 아래에 같은 내용의 복사본(「복」, PO 비움)을 넣는다. 입고 불가 줄은 복사하지 않는다. */
export function copyLine(lines: readonly M30Row[], rowId: string, newCopyId: string): { lines: M30Row[]; error: string | null } {
  const idx = lines.findIndex((l) => str(l.rowId) === rowId);
  if (idx < 0 || !str(lines[idx].smtlId)) return { lines: [...lines], error: "복사할 대상이 없습니다." };
  if (str(lines[idx].whsPossFg) !== "Y") return { lines: [...lines], error: "입고가능한 상태가 아닙니다. 입고가능 상태를 확인하세요." };
  const next = [...lines];
  next.splice(idx + 1, 0, { ...lines[idx], rowId: newCopyId, copy: "복", smtlPoNo: "", smtlPoLn: "" });
  return { lines: next, error: null };
}

/** 복사본 지우기(현행 remove): 원본은 지울 수 없다. 현행처럼 원본 수량은 되돌리지 않는다. */
export function removeCopy(lines: readonly M30Row[], rowId: string): { lines: M30Row[]; error: string | null } {
  const row = lines.find((l) => str(l.rowId) === rowId);
  if (!row || str(row.copy) !== "복") return { lines: [...lines], error: "원본은 지울 수 없습니다." };
  return { lines: lines.filter((l) => str(l.rowId) !== rowId), error: null };
}

/** 적재위치 변경 검사(현행 onEditCellEvent): 아연 S1000006 은 2·3·4·5CGL 만. */
export function validateWhsLoc(smtlCd: string, loc: string): string | null {
  if (smtlCd === "S1000006" && !ZINC_CGL_LOCS.includes(loc)) return "해당 아연은 2,3,4,5 CGL만 선택가능합니다";
  return null;
}

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/** [저장] 전 검사(현행 validationCheck). checked 는 체크한 행 키. 문구 끝에 「[ n번째 행 ]」 을 붙인다. */
export function validateWhsSave(lines: readonly M30Row[], checked: ReadonlySet<string>): string | null {
  for (const [i, row] of lines.entries()) {
    const at = `[ ${i + 1}번째 행 ]`;
    const on = checked.has(str(row.rowId));
    if (str(row.copy) === "복" && !on) return `복사본은 반드시 선택되어야 합니다.  [${i + 1}번째 행]`;
    if (!on || str(row.whsPossFg) !== "Y") continue;
    const qty = str(row.whsQty);
    if (!qty) return `입고량이 누락되었습니다. ${at}`;
    if (qty.includes(".")) return `입고수량은 정수만 입력하세요. ${at}`;
    if (str(row.whsCnt).includes(".")) return `개수는 정수만 입력하세요. ${at}`;
    if (!str(row.whsPstDd)) return `입고전기일이 누락되었습니다. ${at}`;
    if (!isDate(str(row.whsPstDd))) return `입고전기일은 YYYY-MM-DD 로 입력하세요. ${at}`;
    if (!str(row.smtlLoc)) return `적재위치가 누락되었습니다. ${at}`;
    if (str(row.smtlLoc) === "B001" && !str(row.smtlLocAdr)) return `B동창고는 지번을 입력해야 합니다. ${at}`;
    if (isPlating(row) && num(row.whsCnt) <= 0) return `도금부재료는 개수를 입력해야 합니다. ${at}`;
    if (str(row.whsTp) === "A" && !str(row.smtlPoNo)) return `PO번호가 누락되었습니다. ${at}`;
    if (QTY_EQ_CNT_CODES.includes(str(row.smtlCd)) && num(row.whsQty) !== num(row.whsCnt))
      return `해당부재료는 입고수량과 입고개수가 같아야합니다. ${at}`;
  }
  if (!checked.size) return "입고할 줄을 체크하세요.";
  return null;
}
