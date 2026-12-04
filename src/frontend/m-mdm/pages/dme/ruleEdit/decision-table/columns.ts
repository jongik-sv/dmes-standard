/**
 * 의사결정표 열(TSK-08-02 design §6.7.4) — 3줄 머리(조건/결과 묶음 → 변수 → 칸) `GridColumn` 트리, 칸 편집 가능 여부, 그리드 표시 행.
 *
 * 행 데이터 필드는 `c{varId}_{k}`(k ∈ op,left,right,na,expr,val). 강조는 표시 행의 표시(`__mk`)를 `cellClassRules` 가 읽는다 —
 * 색은 shared 그리드 토큰 클래스(`cell-light-pink`·`cell-warning`·`cell-edited`·`cell-emphasis`, 행 `ag-row-inserted`)만 쓴다.
 * 선택 행의 조건 칸 강조(`cell-emphasis`)만은 표시 행에 싣지 않고 `isSelectedRow` 로 판정한다(고른 행이 바뀔 때 표시 행을 다시 만들지 않게).
 * 값 테스트 표시(TSK-08-04)는 `cell-test-hit`·`cell-test-false`·`cell-test-chosen`·`cell-test-dim`, 적중 행 `ag-row-test-hit`.
 */
import { createElement, type CSSProperties, type ReactNode } from "react";
import { IconTrash } from "@tabler/icons-react";
import type { GridColumn } from "@dk-oasis/shared/grid";

import type { CodeOption, ResolvedVar, VarCandidate, VarMeta } from "../types";
import type { TableTestMarks } from "../value-test/test-marks";
import type { SplitIssues } from "./analysis";
import type { TableDiff } from "./diff";
import { applyCellEdit, type CellKey, type CellObj, type GridRow } from "./grid-model";
import { OP_LABELS, isListOp, isNoValueOp, isRangeOp, opsFor } from "./ops";
import { BlockHeader } from "./BlockHeader";
import { VarHeader } from "./VarHeader";

export const ROW_LABEL_FIELD = "rowLabel";

/** 삭제 칸 아이콘 크기 — 열 설정 그리드(`column-grid.tsx` ICON)와 같은 값으로 맞춘다. */
const ICON_SIZE = 14;

/** 테두리 없는 작은 아이콘 버튼 — 열 설정 그리드의 `iconButton` 와 같은 모양. */
const DEL_BTN_STYLE: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: 20,
  height: 20,
  padding: 0,
  border: "none",
  borderRadius: "var(--radius-sm)",
  background: "none",
  color: "var(--color-text-secondary)",
};

export function fieldOf(varId: number, key: CellKey): string {
  return `c${varId}_${key}`;
}

export function parseField(field: string): { varId: number; key: CellKey } | null {
  const m = /^c(\d+)_(op|left|right|na|expr|val)$/.exec(field);
  return m ? { varId: Number(m[1]), key: m[2] as CellKey } : null;
}

/**
 * 칸 편집 가능 여부(§6.7.4 칸 잠금). 조건 식·결과 식 칸도 편집한다(D7 번복, 2026-09-28) — 식은 저장 때 서버가 파싱해 `ast` 를 채운다.
 */
export function cellEditable(v: ResolvedVar, key: CellKey, row: GridRow, editable: boolean): boolean {
  if (!editable) return false;
  if (v.varKind === "RESULT") return key === (v.dispType === "Expression" ? "expr" : "val");
  if (row.rowKind === "DEFAULT") return false; // 기본 행의 조건 칸은 비운 채 잠근다
  const cell: CellObj | undefined = row.cells[v.varId];
  if (v.dispType === "Expression") {
    // 식 칸은 늘 — 무관이어도 식을 적으면 풀리고, 비우면 무관이 된다(무관 체크 칸은 두지 않는다, 2026-12-02).
    // 나중에 더한 열의 빈 칸은 불러올 때 무관으로 채운다(D-163) — 식을 넣으면 풀린다.
    return key === "expr";
  }
  if (v.dispType === "Equal") {
    // 값 칸 하나 — 값을 넣으면 =, 비우면 무관(2026-12-02, 무관 체크 칸 없앰). 셀이 없는 행도 값을 넣으면 applyCellEdit 가 만든다.
    return key === "left";
  }
  if (key === "op") return true;
  if (!cell || isNoValueOp(cell.op)) return false;
  if (key === "right") return isRangeOp(cell.op);
  return key === "left";
}

/** 숫자로 읽을 수 있으면 그 수, 아니면 null(빈 칸·목록 "1, 2"·식). */
function numOf(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

/**
 * 숫자 순서 정렬 비교 — 칸 값은 글자("10"·"9")라 기본 비교는 글자 순서가 된다. 둘 다 숫자면 수로, 숫자가 아닌 값은 숫자 뒤에 글자 순서로,
 * 빈 칸은 맨 뒤에 둔다. Number 변수의 값 칸과 「행」(순번, 기본 행 「기본」)에 쓴다.
 */
export function numericCompare(a: unknown, b: unknown): number {
  const ea = a == null || a === "";
  const eb = b == null || b === "";
  if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
  const na = numOf(a);
  const nb = numOf(b);
  if (na != null && nb != null) return na - nb;
  if (na != null) return -1;
  if (nb != null) return 1;
  return String(a).localeCompare(String(b));
}

/**
 * OP 칸 정렬 비교 — 칸 값은 코드(EQ·GE·NA…)라 기본 비교는 코드 글자 순서가 되어 보이는 표기(=·>=·-)와 어긋난다.
 * 드롭다운 목록 순서(`opsFor`)로 비교하고, 목록에 없는 값은 뒤, 빈 칸은 맨 뒤에 둔다.
 */
export function opCompare(ops: readonly string[]): (a: unknown, b: unknown) => number {
  const rank = (v: unknown) => (v == null || v === "" ? ops.length + 1 : ops.indexOf(String(v)) < 0 ? ops.length : ops.indexOf(String(v)));
  return (a, b) => rank(a) - rank(b) || String(a ?? "").localeCompare(String(b ?? ""));
}

/** 칸 표시 문자. */
function cellText(cell: CellObj | undefined, key: CellKey): unknown {
  if (!cell) return key === "na" ? false : "";
  switch (key) {
    case "op":
      return cell.op ?? "";
    case "left":
      return isListOp(cell.op) ? (cell.list ?? []).join(", ") : cell.op === "NA" ? "" : (cell.left ?? "");
    case "right":
      return cell.right ?? "";
    case "na":
      return cell.op === "NA";
    case "expr":
      return cell.expr ?? "";
    case "val":
      return cell.val ?? "";
  }
}

/** 변수 열의 칸 목록 — 2 타입 OP·하한·상한, 1 타입 OP·값, Equal 값(빈 칸 = 무관), Expression 조건 식(빈 칸 = 무관), 결과 값 또는 식. */
export function leafKeys(v: ResolvedVar): Array<{ key: CellKey; header: string }> {
  if (v.varKind === "RESULT") return v.dispType === "Expression" ? [{ key: "expr", header: "식" }] : [{ key: "val", header: "값" }];
  switch (v.dispType) {
    case "2":
      return [
        { key: "op", header: "OP" },
        { key: "left", header: "하한" },
        { key: "right", header: "상한" },
      ];
    case "Equal":
      return [{ key: "left", header: "값" }];
    case "Expression":
      return [{ key: "expr", header: "식" }];
    default:
      return [
        { key: "op", header: "OP" },
        { key: "left", header: v.dataType === "STRING" ? "값·목록" : "값" },
      ];
  }
}

/** 표시 타입 배지 문구. */
export function dispBadge(v: ResolvedVar): string {
  if (v.varKind === "RESULT") return v.dispType === "Expression" ? "식" : "상수";
  switch (v.dispType) {
    case "Equal":
      return "Equal";
    case "2":
      return "2 타입";
    case "Expression":
      return "식";
    default:
      return "1 타입";
  }
}

/** 값 타입 배지 문구 — 서버가 해석한 타입만 쓴다(I16). */
export function typeBadge(v: ResolvedVar): string {
  if (v.typeSource === "EXPRESSION_COLUMN") return "자유식";
  if (v.typeSource === "UNRESOLVED") return "타입 없음";
  if (v.dateString || v.dataType === "DATE") return "일자";
  if (v.maruCodeId) return "코드";
  if (v.dataType === "NUMBER") return v.scale != null ? `Number(${v.scale})` : "Number";
  if (v.dataType === "BOOLEAN") return "Boolean";
  return "String";
}

/**
 * 칸 강조 표시 — e 오류, w 경고, c base 대비 바뀐 칸, t 값 테스트(hit 적중 행 칸, false 첫 거짓 칸,
 * chosen 그룹에서 고른 열, dim 같은 그룹 나머지 열). 선택 행의 조건 칸 강조는 여기 없다(`TableColumnContext.isSelectedRow`).
 */
interface CellMark {
  e?: boolean;
  w?: boolean;
  c?: boolean;
  t?: "hit" | "false" | "chosen" | "dim";
}

/** 적중 행 클래스(shared 그리드 테마). */
export const TEST_HIT_ROW_CLASS = "ag-row-test-hit";

export interface TableColumnContext {
  vars: ResolvedVar[];
  /** 저장 원값(결과 열 그룹 `resGrp`·열 조건 `grpCond`). 없으면 결과 열을 그룹으로 묶지 않는다. */
  varMeta?: readonly VarMeta[];
  /** 그룹 표시명을 찾을 컬럼 사전(view `varCandidates` 의 COLUMN). */
  candidates?: readonly VarCandidate[];
  editable: boolean;
  onEdit: (rowId: number, varId: number, key: CellKey, value: string | boolean) => void;
  onSelectRow: (rowId: number) => void;
  onDeleteRow: (rowId: number) => void;
  /** 열 머리 클릭(열 설정 표의 대응 줄 하이라이트). */
  onSelectVar?: (varId: number) => void;
  /**
   * 지금 고른 행인가 — 주면 그 행의 `-` 가 아닌 조건 칸에 `cell-emphasis` 를 붙인다(기능설계서 「강조」). 고른 행은 표시 행·열 정의에
   * 싣지 않으므로 이 함수는 렌더 중에 고쳐 둔 ref 를 읽어야 한다 — 고른 행이 바뀌면 그리드(`highlightedRowKey`)가 이전·새 행 둘만
   * 다시 그리고, 그때 규칙이 새 값으로 다시 판정한다.
   */
  isSelectedRow?: (rowId: number) => boolean;
  /**
   * 코드 도메인 변수의 코드 목록(view `codeOptions`, D-160) — 값 칸 콤보의 후보. 편집을 열 때 읽는다(열 정의에 싣지 않는다 — view 를
   * 다시 불러올 때마다 열을 다시 만들거나 그리드를 새로 마운트하지 않게). 없으면 코드 칸도 글자 입력이다.
   */
  codeOptionsOf?: (varId: number) => readonly CodeOption[] | undefined;
  /** 코드 도메인 변수의 카테고리(view `codeCates`) — 1 타입 `IN 카테고리`(CODE_IN) 행의 값 칸 후보. 읽는 때는 `codeOptionsOf` 와 같다. */
  codeCatesOf?: (varId: number) => readonly CodeOption[] | undefined;
}

export interface TableMarks {
  diff: TableDiff;
  split: SplitIssues;
  /** 지금 보이는 검사가 서버 결과인가. */
  serverShown: boolean;
  /** 이 표가 보이는 정의의 값 테스트 결과(I33) — 없으면 칠하지 않는다. */
  test?: TableTestMarks;
}

function testMark(test: TableTestMarks | undefined, rowId: number, varId: number): CellMark["t"] {
  if (!test) return undefined;
  if (test.firstFalse.get(rowId) === varId) return "false";
  if (test.chosen.get(rowId)?.has(varId)) return "chosen";
  if (test.dimmed.get(rowId)?.has(varId)) return "dim";
  return test.hitRowIds.has(rowId) ? "hit" : undefined;
}

function markOf(row: Record<string, unknown>, varId: number): CellMark {
  return ((row.__mk as Record<number, CellMark> | undefined) ?? {})[varId] ?? {};
}

function sourceRow(row: Record<string, unknown>): GridRow {
  return row.__row as GridRow;
}

/**
 * 값 칸 편집 가능 여부를 볼 행 — 범위 붙여넣기가 같은 행의 OP 칸을 먼저 썼으면 그 OP 를 반영한 행이다. 그리드는 붙이는 칸마다 표시 행(`c{varId}_op`)에
 * 바로 쓰지만 표 상태(`__row`)는 붙여넣기가 끝나고 다시 그릴 때 바뀐다 — 그래서 OP 가 `-` 인 행에 「OP·값」 묶음을 붙이면 값 칸이 건너뛰어졌다
 * (2026-12-02). OP 가 같으면 원래 행을 그대로 돌려준다(새 객체를 만들지 않는다).
 */
export function liveSourceRow(v: ResolvedVar, row: Record<string, unknown>): GridRow {
  const src = sourceRow(row);
  if (v.varKind !== "COND" || (v.dispType != null && v.dispType !== "1" && v.dispType !== "2")) return src;
  const flat = row[fieldOf(v.varId, "op")];
  const op = flat == null ? "" : String(flat);
  const cell = src.cells[v.varId];
  if (op === (cell?.op ?? "")) return src;
  const next = applyCellEdit(v, cell, "op", op);
  return { ...src, cells: { ...src.cells, [v.varId]: next ?? {} } };
}

/** 표시 행 한 줄의 강조 부분 — 오류·경고 개수 문구와 칸별 표시. */
function rowMarks(r: GridRow, vars: readonly ResolvedVar[], marks: TableMarks): { mk: Record<number, CellMark>; check: string; hit: boolean } {
  const d = marks.diff.rows.get(r.rowId);
  const mk: Record<number, CellMark> = {};
  for (const v of vars) {
    const sev = marks.split.byCell.get(`${r.rowId}:${v.varId}`);
    mk[v.varId] = {
      e: sev === "ERROR",
      w: sev === "WARNING",
      c: d?.status === "CHANGED" && d.changedVarIds.has(v.varId),
      t: testMark(marks.test, r.rowId, v.varId),
    };
  }
  const counts = marks.split.byRow.get(r.rowId);
  const parts: string[] = [];
  if (counts?.errors) parts.push(`오류 ${counts.errors}`);
  if (counts?.warnings) parts.push(`경고 ${counts.warnings}`);
  const check = parts.length > 0 ? `${parts.join(" · ")}${marks.serverShown ? " (서버)" : ""}` : "";
  return { mk, check, hit: !!marks.test?.hitRowIds.has(r.rowId) };
}

function buildRow(r: GridRow, vars: readonly ResolvedVar[], marks: TableMarks, m: ReturnType<typeof rowMarks>): Record<string, unknown> {
  const out: Record<string, unknown> = {
    rowKey: String(r.rowId),
    rowId: r.rowId,
    rowKind: r.rowKind,
    [ROW_LABEL_FIELD]: r.rowKind === "DEFAULT" ? "기본" : String(r.seq),
    note: r.note,
    __row: r,
  };
  const d = marks.diff.rows.get(r.rowId);
  for (const v of vars) {
    const cell = r.cells[v.varId];
    for (const { key } of leafKeys(v)) out[fieldOf(v.varId, key)] = cellText(cell, key);
  }
  out.__mk = m.mk;
  out.check = m.check;
  out.__added = d?.status === "ADDED";
  out.__hit = m.hit;
  out.__noteChanged = !!d?.noteChanged;
  return out;
}

function sameMark(a: CellMark | undefined, b: CellMark | undefined): boolean {
  return !!a && !!b && a.e === b.e && a.w === b.w && a.c === b.c && a.t === b.t;
}

/**
 * 표시 행 캐시 — 같은 그리드 행·변수 목록이고 강조가 같으면 앞서 만든 표시 행 객체를 그대로 쓴다. 그리드(ag-grid)는 행 객체 참조가
 * 같으면 그 행을 건드리지 않는다. 그리드 하나에 캐시 하나(그리드가 표시 행을 직접 고치므로
 * 다른 그리드와 나누지 않는다).
 */
export interface DisplayRowCache {
  entries: Map<number, { row: GridRow; vars: readonly ResolvedVar[]; out: Record<string, unknown> }>;
}

export function createDisplayRowCache(): DisplayRowCache {
  return { entries: new Map() };
}

/**
 * 그리드가 칸 편집을 확정하면 표시 행 객체에 값을 직접 쓴다(ag-grid 기본 valueSetter). 그 행은 다음에 새로 만들도록 잊는다 —
 * 편집이 받아들여지지 않아(잠긴 칸·같은 값) 그리드 행이 그대로여도 고친 글자가 남지 않게.
 */
export function forgetDisplayRow(cache: DisplayRowCache, rowId: number): void {
  cache.entries.delete(rowId);
}

/** 그리드 표시 행 — 칸 문자와 강조 표시를 편다. `cache` 를 주면 바뀌지 않은 행은 앞 객체를 다시 쓴다(값은 캐시 없이 만든 것과 같다). */
export function displayRows(rows: readonly GridRow[], vars: readonly ResolvedVar[], marks: TableMarks, cache?: DisplayRowCache): Record<string, unknown>[] {
  const next: DisplayRowCache["entries"] | null = cache ? new Map() : null;
  const out = rows.map((r) => {
    const m = rowMarks(r, vars, marks);
    const d = marks.diff.rows.get(r.rowId);
    const prev = cache?.entries.get(r.rowId);
    if (prev && prev.row === r && prev.vars === vars) {
      const o = prev.out;
      const pmk = o.__mk as Record<number, CellMark>;
      if (
        o.check === m.check &&
        o.__hit === m.hit &&
        o.__added === (d?.status === "ADDED") &&
        o.__noteChanged === !!d?.noteChanged &&
        vars.every((v) => sameMark(pmk[v.varId], m.mk[v.varId]))
      ) {
        next!.set(r.rowId, prev);
        return o;
      }
    }
    const built = buildRow(r, vars, marks, m);
    next?.set(r.rowId, { row: r, vars, out: built });
    return built;
  });
  if (cache && next) cache.entries = next;
  return out;
}

/** 행 클래스 기록 — 행 키 → 붙은 행 클래스(1 = 새 행 `__added`, 2 = 적중 행 `__hit`). 그리드 하나에 하나. */
export interface RowClassMemo {
  byKey: Map<string, number>;
  token: number;
}

export function createRowClassMemo(): RowClassMemo {
  return { byKey: new Map(), token: 0 };
}

/**
 * 그리드 행 클래스 갱신 토큰(`rowClassRefreshToken`) — 이미 있던 행이 새 행·적중 행 표시를 잃을 때만 오른다.
 *
 * 토큰이 바뀌면 그리드는 표 전체를 `redrawRows` 로 다시 만든다(보이는 행의 DOM·칸 렌더러를 모두 다시 붙여 표가 깜박인다).
 * ag-grid(33)는 행 객체가 바뀌면 그 행의 칸을 다시 그리며 칸 강조(`cellClassRules` — 오류·경고·바뀐 칸·테스트 칸)를 다시 판정하고,
 * 행 클래스(`getRowClass`)는 더하기만 한다(`postProcessClassesFromGridOptions`). 그래서 다시 그려야 하는 때는 행 클래스가 빠질 때뿐이다.
 * 전에는 칸 강조까지 토큰에 실어, 칸을 고치거나 즉시 검사 결과가 올 때마다 표 전체가 다시 그려졌다(2026-11-06 깜박임).
 */
export function rowClassDropToken(memo: RowClassMemo, data: readonly Record<string, unknown>[]): number {
  const next = new Map<string, number>();
  let dropped = false;
  for (const r of data) {
    const key = String(r.rowKey);
    const bits = (r.__added === true ? 1 : 0) | (r.__hit === true ? 2 : 0);
    const prev = memo.byKey.get(key);
    if (prev !== undefined && (prev & ~bits) !== 0) dropped = true;
    next.set(key, bits);
  }
  memo.byKey = next;
  if (dropped) memo.token += 1;
  return memo.token;
}

/** 고른 행의 `-`(무관)가 아닌 조건 칸인가 — 고른 행인지를 먼저 본다(나머지 행은 셀을 읽지 않는다). */
function selectedCondCell(row: Record<string, unknown>, varId: number, isSelectedRow: (rowId: number) => boolean): boolean {
  const src = sourceRow(row);
  if (!src || !isSelectedRow(src.rowId)) return false;
  const cell = src.cells[varId];
  return !!cell && cell.op !== "NA" && cell.op !== undefined;
}

function cellRules(v: ResolvedVar, isSelectedRow?: (rowId: number) => boolean): GridColumn["cellClassRules"] {
  const varId = v.varId;
  const rules: NonNullable<GridColumn["cellClassRules"]> = {
    "cell-light-pink": (row) => !!markOf(row, varId).e,
    "cell-warning": (row) => !!markOf(row, varId).w && !markOf(row, varId).e,
    "cell-edited": (row) => !!markOf(row, varId).c && !markOf(row, varId).e && !markOf(row, varId).w,
    "cell-test-hit": (row) => markOf(row, varId).t === "hit",
    "cell-test-false": (row) => markOf(row, varId).t === "false",
    "cell-test-chosen": (row) => markOf(row, varId).t === "chosen",
    "cell-test-dim": (row) => markOf(row, varId).t === "dim",
  };
  if (v.varKind === "COND" && isSelectedRow) rules["cell-emphasis"] = (row) => selectedCondCell(row, varId, isSelectedRow);
  return rules;
}

/**
 * 변수 열 머리글 툴팁 — 표시명(물리명) · 값 타입 · 표시 타입 · 설명 · 도메인 · 열 조건(계산식 조건 열은 계산식). 좁은 열은 머리글 글자가 잘리므로 늘 띄운다(2026-12-02).
 */
function varTooltip(v: ResolvedVar, meta?: VarMeta): string {
  const label = v.label || v.varName || `열 ${v.varId}`;
  const phys = v.exprVar || v.dispType === "Expression" ? "" : (v.varName ?? "");
  const cond = meta?.grpCond?.trim();
  // 계산식 조건 열(D-161) — Expression 이 아닌 조건 열의 열 조건은 그 열 값을 계산하는 식이다.
  const calc = v.varKind === "COND" && v.dispType !== "Expression" && !v.exprVar && cond ? `계산식 ${cond}` : null;
  const grpNote = calc ?? (meta?.resGrp?.trim() ? (cond ? `열 조건 ${cond}` : "기본 열(열 조건 없음)") : null);
  const name = phys && phys !== label ? `${label} (${phys})` : label;
  return [name, typeBadge(v), dispBadge(v), v.description, v.domainName, grpNote].filter((s): s is string => !!s).join(" · ");
}

/** 조건 Equal 칸에서 무관을 뜻하는 고르기 값(빈 줄, 글자 없음 — 2026-12-02 사용자) — 고르면 칸이 비고 무관 `{op:"NA"}` 이 된다(applyCellEdit). */
export const NA_CHOICE = "";

/**
 * 값 칸 하나를 목록에서 고르는 열(2026-12-02) — 조건 Equal 값 칸·결과 Value 칸만. BOOLEAN 은 TRUE·FALSE, 그 밖은 열 설정의 허용 값.
 * 조건 칸은 맨 앞에 빈 줄(무관)을 둔다(결과 칸은 무관이 없다). 고를 목록이 없으면 null(글자 입력).
 */
export function cellChoices(v: ResolvedVar, meta: VarMeta | undefined, key: CellKey): { values: string[]; labels: Record<string, string> } | null {
  if (!isValueCell(v, key)) return null;
  const cond = v.varKind === "COND";
  const base = v.dataType === "BOOLEAN" ? ["TRUE", "FALSE"] : (meta?.allowList ?? []);
  if (base.length === 0) return null;
  return { values: cond ? [NA_CHOICE, ...base] : [...base], labels: {} };
}

/** 값 하나를 적는 칸인가 — 조건 Equal 값 칸(`left`)·결과 Value 칸(`val`). */
function isValueCell(v: ResolvedVar, key: CellKey): boolean {
  return (v.varKind === "COND" && v.dispType === "Equal" && key === "left") || (v.varKind === "RESULT" && v.dispType === "Value" && key === "val");
}

/**
 * 코드 콤보 칸인가(D-160) — 코드 도메인 변수(`maruCodeId`)의 값 칸 중 목록 고르기(허용 값·BOOLEAN, {@link cellChoices})가 아닌 칸:
 * 조건 Equal 값 칸·결과 Value 칸, 1 타입 조건의 값·목록 칸(`left`). 글자를 그대로 적거나 목록에서 고른다. 1 타입 칸의 목록은 행의
 * OP 로 정한다({@link codeCellCandidates}). 2 타입(구간) 칸은 글자 입력이다. 조건 칸을 비우면 무관이다(빈 줄·「무관」 글자는 두지 않는다).
 */
export function isCodeComboCell(v: ResolvedVar, meta: VarMeta | undefined, key: CellKey): boolean {
  if (!v.maruCodeId) return false;
  if (isValueCell(v, key)) return cellChoices(v, meta, key) === null;
  return v.varKind === "COND" && isSingleOpVar(v) && key === "left";
}

/** 1 타입 조건 열인가 — DISP_TYPE 이 비어도 1 타입이다(`opsFor`·`leafKeys` 와 같다). */
function isSingleOpVar(v: ResolvedVar): boolean {
  return v.dispType !== "Equal" && v.dispType !== "2" && v.dispType !== "Expression";
}

/**
 * 코드 칸 후보(D-160) — 칸을 열 때의 행 OP 로 고른다. Equal·결과 Value 칸과 1 타입 `=`·`<>` 는 코드 하나, `IN`·`NOT IN` 은 코드를
 * 쉼표 목록으로(`tokens`), `IN 카테고리` 는 그 마루 코드의 카테고리. 그 밖의 OP(CONTAINS·INSTR·REGEXP 등)는 후보가 없다(글자 입력).
 */
export function codeCellCandidates(
  v: ResolvedVar,
  op: string | undefined,
  codes: readonly CodeOption[] | undefined,
  cates: readonly CodeOption[] | undefined,
): { options: { value: string; label: string }[]; tokens: boolean } {
  if (!(v.varKind === "COND" && isSingleOpVar(v))) return { options: codeComboOptions(codes), tokens: false };
  if (op === "EQ" || op === "NE") return { options: codeComboOptions(codes), tokens: false };
  if (isListOp(op)) return { options: codeComboOptions(codes), tokens: true };
  if (op === "CODE_IN") return { options: codeComboOptions(cates), tokens: false };
  return { options: [], tokens: false };
}

/** 코드 콤보 후보 — 목록은 「코드 · 이름」, 칸에는 코드를 적는다. 이름이 없으면 코드만. */
export function codeComboOptions(options: readonly CodeOption[] | undefined): { value: string; label: string }[] {
  return (options ?? []).map((o) => ({ value: o.code, label: o.name ? `${o.code} · ${o.name}` : o.code }));
}

function varGroup(ctx: TableColumnContext, v: ResolvedVar, meta?: VarMeta): GridColumn {
  const tooltip = varTooltip(v, meta);
  const ops = opsFor(v);
  const labels = Object.fromEntries(ops.map((o) => [o, OP_LABELS[o] ?? o]));
  const label = v.label || v.varName || `열 ${v.varId}`;
  const headerParams = {
    label,
    physName: v.exprVar || v.dispType === "Expression" ? "" : (v.varName ?? ""),
    typeBadge: typeBadge(v),
    dispBadge: dispBadge(v),
    varId: v.varId,
    onSelect: ctx.onSelectVar ? () => ctx.onSelectVar?.(v.varId) : undefined,
  };
  const leaf = (key: CellKey, header: string): GridColumn => {
    const col: GridColumn = {
      key: fieldOf(v.varId, key),
      meta: false,
      header,
      width: key === "op" ? 110 : key === "expr" ? 260 : 96,
      // Number 변수의 값 칸(값·하한·상한·결과값)은 오른쪽 정렬 — OP·식 칸은 글이라 왼쪽.
      align: v.dataType === "NUMBER" && (key === "left" || key === "right" || key === "val") ? "right" : "left",
      editable: (row) => cellEditable(v, key, key === "op" ? sourceRow(row) : liveSourceRow(v, row), ctx.editable),
      ...(v.dataType === "NUMBER" && (key === "left" || key === "right" || key === "val") ? { comparator: numericCompare } : {}),
      cellClassRules: cellRules(v, ctx.isSelectedRow),
      headerStyle: v.varKind === "RESULT" ? RESULT_VAR_HEAD : undefined,
    };
    if (key === "op") {
      col.cellEditor = "select";
      col.cellEditorValues = ops;
      col.cellEditorValueLabels = labels;
      col.comparator = opCompare(ops);
    }
    const choices = cellChoices(v, meta, key);
    if (choices) {
      col.cellEditor = "select";
      col.cellEditorValues = choices.values;
      col.cellEditorValueLabels = choices.labels;
    } else if (ctx.codeOptionsOf && isCodeComboCell(v, meta, key)) {
      // 코드 칸(D-160) — 글자 입력 + 「코드 · 이름」 목록. 후보는 편집을 열 때 그 행의 OP 로 읽고, 칸에는 코드가 그대로 보인다(라벨 맵을 두지 않는다).
      const codeOptionsOf = ctx.codeOptionsOf;
      const codeCatesOf = ctx.codeCatesOf;
      const candidates = (row: Record<string, unknown>) =>
        codeCellCandidates(v, (row.__row as GridRow | undefined)?.cells[v.varId]?.op, codeOptionsOf(v.varId), codeCatesOf?.(v.varId));
      col.cellEditor = "combo";
      col.cellEditorOptionsGetter = (row) => candidates(row).options;
      col.cellEditorComboTokens = (row) => candidates(row).tokens;
    }
    return col;
  };
  const keys = leafKeys(v);
  if (keys.length === 1) {
    // 칸이 하나뿐인 열(Equal 값·Expression 식·결과 값/식)은 「값」 줄 없이 변수 머리글 하나가 두 줄 높이를 차지한다(2026-12-02).
    // 기본 머리글 안쪽 라벨로 VarHeader 를 그려 정렬 표시·필터 메뉴는 그대로 둔다.
    const col = leaf(keys[0].key, label);
    return {
      ...col,
      width: Math.max(typeof col.width === "number" ? col.width : 0, 140),
      headerTooltip: tooltip,
      headerComponentParams: { innerHeaderComponent: VarHeader, innerHeaderComponentParams: headerParams },
    };
  }
  return {
    key: `v${v.varId}`,
    header: label,
    headerTooltip: tooltip,
    headerComponent: VarHeader,
    headerStyle: v.varKind === "RESULT" ? RESULT_VAR_HEAD : undefined,
    headerComponentParams: headerParams,
    children: keys.map(({ key, header }) => leaf(key, header)),
  };
}

/**
 * 조건·결과 묶음 머리(06 시안 `tr.grp`) — IF/THEN 설명 글자와 블록 색. 조건은 초록(success), 결과는 파랑(primary) 톤이다.
 * 시안의 남색(indigo)은 화면 표준(UI-Visual-Standard §2 단일 동작색)에 없어 파랑 토큰으로 바꿨다.
 */
const BLOCK_HEAD: Record<"cond" | "result", Pick<GridColumn, "headerComponent" | "headerComponentParams" | "headerStyle">> = {
  cond: {
    headerComponent: BlockHeader,
    headerComponentParams: { title: "조건", hint: "IF · 모든 조건 셀이 참이면" },
    headerStyle: { background: "var(--color-success-soft)", color: "var(--color-success)" },
  },
  result: {
    headerComponent: BlockHeader,
    headerComponentParams: { title: "결과", hint: "THEN · 결과 변수에 대입" },
    headerStyle: { background: "var(--color-primary-soft-hover)", color: "var(--color-primary-active)" },
  },
};

/** 결과 변수의 변수·칸 머리는 묶음보다 옅은 파랑으로 칠한다(06 시안 결과 열 머리). 조건 쪽은 기본 머리 색 그대로다. */
const RESULT_VAR_HEAD: GridColumn["headerStyle"] = { background: "var(--color-primary-soft)" };

/** 결과 열 그룹 머리 — 결과 묶음과 변수 머리 사이 톤. 맞는 의미 토큰이 없어 원시 팔레트를 쓴다(UI-Visual-Standard §3). */
const RESULT_GROUP_HEAD: GridColumn["headerStyle"] = { background: "var(--c-blue-150)", color: "var(--color-primary-active)" };

/**
 * 결과 변수 → 결과 묶음 아래 열. 같은 결과 열 그룹(`resGrp`)이 seq 순으로 연달아 나오는 열을 그룹 머리 하나로 묶는다(열 순서는 바꾸지 않는다).
 * 그룹 머리는 컬럼 사전 표시명과 그룹 이름을 보이고, 사전에 없으면 이름만 보인다.
 */
function resultColumns(ctx: TableColumnContext, result: readonly ResolvedVar[]): GridColumn[] {
  const metaOf = new Map((ctx.varMeta ?? []).map((m) => [m.varId, m] as const));
  const labelOf = new Map((ctx.candidates ?? []).filter((c) => c.kind === "COLUMN").map((c) => [c.name.toUpperCase(), c.label ?? null] as const));
  const groupOf = (v: ResolvedVar) => metaOf.get(v.varId)?.resGrp?.trim() || null;
  const out: GridColumn[] = [];
  for (let i = 0; i < result.length; ) {
    const v = result[i];
    const grp = groupOf(v);
    if (grp == null) {
      out.push(varGroup(ctx, v, metaOf.get(v.varId)));
      i++;
      continue;
    }
    let j = i;
    while (j < result.length && groupOf(result[j]) === grp) j++;
    const label = labelOf.get(grp.toUpperCase()) ?? null;
    out.push({
      key: `res_grp_${grp}_${i}`,
      header: label ?? grp,
      headerComponent: BlockHeader,
      headerComponentParams: { title: label ?? grp, name: label ? grp : undefined, hint: "열 조건으로 한 열을 고른다" },
      headerStyle: RESULT_GROUP_HEAD,
      children: result.slice(i, j).map((x) => varGroup(ctx, x, metaOf.get(x.varId))),
    });
    i = j;
  }
  return out;
}

/** 열 트리 — 행 | 조건 묶음 | 결과 묶음 | 행 설명 | 검사 | 삭제. */
export function buildTableColumns(ctx: TableColumnContext): GridColumn[] {
  const byOrder = (a: ResolvedVar, b: ResolvedVar) => a.seq - b.seq || a.varId - b.varId;
  const cond = ctx.vars.filter((v) => v.varKind === "COND").sort(byOrder);
  const result = ctx.vars.filter((v) => v.varKind === "RESULT").sort(byOrder);
  const cols: GridColumn[] = [
    {
      key: ROW_LABEL_FIELD,
      header: "행",
      // 편집 표는 드래그 손잡이까지 들어가므로 순번 세 자리(999)가 잘리지 않는 폭.
      width: ctx.editable ? 84 : 64,
      pinned: "left",
      // 순번은 글자("10"·"9")라 숫자로 비교한다 — 정렬을 풀지 않고도 원래 순서로 되돌려 볼 수 있다.
      comparator: numericCompare,
      render: (value, row) => {
        const src = sourceRow(row);
        // 라벨은 표시 순번(seq) 하나만. 이전에 붙던 "row N"(rowId) 은 같은 정보를
        // 두 번 보여 주던 것이라 접었다 — 저장은 서버 row_id 를 따로 쓰고, 값을 맞춰야 할
        // 땐 행 설명(note) 과 아래 diff 요약이 식별자로 준다. title 에 rowId 를 남겨
        // 필요할 때는 마우스를 올려 확인할 수 있게 한다.
        return createElement(
          "button",
          {
            type: "button",
            "data-testid": `dt-row-${src.rowId}`,
            title: src.note ? `${src.note} (row ${src.rowId})` : `row ${src.rowId}`,
            onClick: () => ctx.onSelectRow(src.rowId),
            // 숫자만이 아니라 칸 전체(여백 8px 포함)를 눌러도 행을 고르게 버튼으로 칸을 덮는다. 편집 표는 왼쪽에
            // 드래그 손잡이가 있어 오른쪽 여백만 덮는다(손잡이를 가리면 끌기가 안 된다).
            style: {
              display: "block",
              width: ctx.editable ? "calc(100% + 8px)" : "calc(100% + 16px)",
              height: "100%",
              margin: ctx.editable ? "0 -8px 0 0" : "0 -8px",
              padding: ctx.editable ? "0 8px 0 0" : "0 8px",
              border: "none",
              background: "none",
              cursor: "pointer",
              font: "inherit",
              textAlign: "left",
              color: "var(--color-primary)",
            },
          },
          `${String(value)}`,
        );
      },
    },
  ];
  const condMeta = new Map((ctx.varMeta ?? []).map((m) => [m.varId, m] as const));
  if (cond.length > 0) cols.push({ key: "grp_cond", header: "조건", ...BLOCK_HEAD.cond, children: cond.map((v) => varGroup(ctx, v, condMeta.get(v.varId))) });
  if (result.length > 0) cols.push({ key: "grp_result", header: "결과", ...BLOCK_HEAD.result, children: resultColumns(ctx, result) });
  cols.push(
    {
      key: "note",
      meta: false,
      header: "행 설명",
      width: 180,
      editable: () => ctx.editable,
      cellClassRules: { "cell-edited": (row) => row.__noteChanged === true },
    },
    { key: "check", meta: false, header: "검사", width: 130 },
    {
      key: "del",
      meta: false,
      header: "삭제",
      width: 56,
      sortable: false,
      filter: false,
      align: "center",
      render: (_v, row) => {
        const src = sourceRow(row);
        // 글자 "✕" 대신 휴지통 아이콘 — 열 설정 그리드의 삭제 칸(`column-grid.tsx` IconTrash)과 같은
        // 모양으로 맞춘다. 여기서 지운 건 "어느 행" 이지 창을 닫는 게 아니라서 ✕ 는 겉으로 헷갈렸다.
        return createElement(
          "button",
          {
            type: "button",
            "aria-label": `행 삭제 ${src.rowId}`,
            "data-testid": `dt-del-${src.rowId}`,
            disabled: !ctx.editable,
            onClick: () => ctx.onDeleteRow(src.rowId),
            style: {
              ...DEL_BTN_STYLE,
              cursor: ctx.editable ? "pointer" : "default",
              opacity: ctx.editable ? 1 : 0.4,
            },
          },
          createElement(IconTrash, { size: ICON_SIZE }),
        );
      },
    },
  );
  return cols;
}
