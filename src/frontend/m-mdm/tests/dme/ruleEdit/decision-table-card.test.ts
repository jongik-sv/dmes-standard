/** @vitest-environment happy-dom */

// TSK-08-02 design §3.2 — 의사결정표 카드 ③. 편집 상태는 순수 reducer(table-state)로 보고, 그리드 즉시 검사가 편집 한 번마다
// evalex `analyzeRule` 을 다시 부르는지(I13)는 그 함수를 감싼 spy 로 확인한다. 렌더 부분은 그리드 밖(버튼·검사 요약·요청 본문)만 본다.
import { StrictMode, createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import { MdmMetaProvider, resetMdmMetaStore } from "@dk-oasis/shared/mdm-meta";

const analyzeSpy = vi.hoisted(() => ({ calls: 0 }));
vi.mock("@/evalex", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../../../src/evalex")>();
  return {
    ...orig,
    analyzeRule: (...args: Parameters<typeof orig.analyzeRule>) => {
      analyzeSpy.calls++;
      return orig.analyzeRule(...args);
    },
  };
});

import { DecisionTableCard } from "../../../pages/dme/ruleEdit/decision-table/DecisionTableCard";
import {
  initTableState,
  isDirty,
  isRowDraggable,
  saveRowsOf,
  tableAnalysis,
  tableReducer,
  tableStoredRows,
  type TableAction,
  type TableState,
} from "../../../pages/dme/ruleEdit/decision-table/table-state";
import { mapRowIds, runAnalysis, sameIssues, splitIssues } from "../../../pages/dme/ruleEdit/decision-table/analysis";
import { buildTableColumns, cellChoices, cellEditable, codeCellCandidates, codeComboOptions, isCodeComboCell, numericCompare, opCompare, typeBadge } from "../../../pages/dme/ruleEdit/decision-table/columns";
import type { RuleEditCardProps } from "../../../pages/dme/ruleEdit/cards";
import type { RuleEditView, RuleIssueView, VarMeta } from "../../../pages/dme/ruleEdit/types";
import { RBAC_STORE_KEY, findButton, flush, installDomStorage, jsonResponse, selectValue, settleGrid, visibleText } from "../helpers/render";
import { SAMPLE_ROWS, SAMPLE_VARS, draftView } from "./fixtures";

function codes(state: TableState): string[] {
  return tableAnalysis(state).issues.map((i) => `${i.code}:${i.severity}:${i.rowIds.join("/")}`);
}

function run(state: TableState, ...actions: TableAction[]): TableState {
  return actions.reduce(tableReducer, state);
}

describe("표 상태 — 편집과 즉시 검사(I13·I19~I21)", () => {
  let s0: TableState;
  beforeEach(() => {
    s0 = initTableState(draftView("e2e_mdm_steward"));
    analyzeSpy.calls = 0;
  });

  it("처음 상태는 NORMAL 3행 + 기본 행이고 변경이 없다", () => {
    expect(s0.rows.map((r) => [r.rowId, r.seq, r.rowKind])).toEqual([
      [1, 1, "NORMAL"],
      [2, 2, "NORMAL"],
      [3, 3, "NORMAL"],
      [4, 0, "DEFAULT"],
    ]);
    expect(isDirty(s0)).toBe(false);
    expect(s0.hitPolicy).toBe("FIRST");
  });

  it("행 추가 → 조건 전부 - 인 새 행(임시 ID -1, 기본 행 앞)과 ALL_NA_ROW 오류", () => {
    const s = run(s0, { type: "addRow" });
    expect(s.rows.map((r) => r.rowId)).toEqual([1, 2, 3, -1, 4]);
    expect(s.rows[3].cells).toEqual({ 1: { op: "NA" }, 2: { op: "NA" }, 3: { op: "NA" } });
    expect(s.rows[3].seq).toBe(4);
    expect(codes(s)).toContain("ALL_NA_ROW:ERROR:-1");
    expect(isDirty(s)).toBe(true);
    expect(analyzeSpy.calls).toBeGreaterThan(0);
  });

  it("임시 ID 는 지금까지 쓴 가장 작은 음수 - 1 이고 지운 번호를 다시 쓰지 않는다", () => {
    const s = run(s0, { type: "addRow" }, { type: "addRow" }, { type: "deleteRow", rowId: -2 }, { type: "addRow" });
    expect(s.rows.filter((r) => r.rowId < 0).map((r) => r.rowId)).toEqual([-1, -3]);
  });

  it("값을 고치면 검사가 다시 돌아 겹침(FIRST: 경고)과 도달 불가를 낸다", () => {
    const before = analyzeSpy.calls;
    tableAnalysis(s0);
    const s = run(s0, { type: "editCell", rowId: 2, varId: 3, key: "left", value: "A" });
    const afterCalls = analyzeSpy.calls;
    const c = codes(s);
    expect(analyzeSpy.calls).toBeGreaterThan(before);
    expect(afterCalls).toBeGreaterThan(before);
    expect(c).toContain("OVERLAP:WARNING:1/2");
    expect(c).toContain("UNREACHABLE:WARNING:2/1");
  });

  // 그리드 범위 붙여넣기(cellRangeClipboard) — 여러 칸을 한 동작으로 고친다. 칸마다 editCell 을 돈 것과 같은 결과이고, 기본 행 조건 칸·바뀌지 않는 칸은 건너뛴다.
  it("editCells 는 칸마다 editCell·editNote 를 차례로 돈 것과 같고, 바뀐 칸이 없으면 같은 상태를 돌려준다", () => {
    const edits = [
      { rowId: 1, varId: 4, key: "val" as const, value: "S" },
      { rowId: 2, varId: 5, key: "val" as const, value: "2.5" },
      { rowId: 4, varId: 3, key: "left" as const, value: "X" },
      { rowId: 2, note: "메모" },
    ];
    const batch = run(s0, { type: "editCells", edits });
    const seq = run(
      s0,
      { type: "editCell", rowId: 1, varId: 4, key: "val", value: "S" },
      { type: "editCell", rowId: 2, varId: 5, key: "val", value: "2.5" },
      { type: "editCell", rowId: 4, varId: 3, key: "left", value: "X" },
      { type: "editNote", rowId: 2, value: "메모" },
    );
    expect(tableStoredRows(batch)).toEqual(tableStoredRows(seq));
    expect(batch.rows[2]).toBe(s0.rows[2]);
    expect(batch.rows[3]).toBe(s0.rows[3]);
    expect(isDirty(batch)).toBe(true);
    // 기본 행 조건 칸만 고치려 하면 아무것도 바뀌지 않는다.
    expect(run(s0, { type: "editCells", edits: [{ rowId: 4, varId: 1, key: "left", value: "9" }] })).toBe(s0);
  });

  // D-133 — 적중 정책은 이 화면에서 고르고 표와 함께 저장한다(D-105 (4) 번복). 표 편집과 한 묶음이라 즉시 검사·dirty·되돌리기에 든다.
  it("적중 정책을 바꾸면 즉시 검사가 새 정책으로 돌고(UNIQUE 겹침 = 오류) dirty 가 된다", () => {
    const overlap = run(s0, { type: "editCell", rowId: 2, varId: 3, key: "left", value: "A" });
    expect(codes(overlap)).toContain("OVERLAP:WARNING:1/2");
    const unique = run(overlap, { type: "setHitPolicy", value: "UNIQUE" });
    expect(unique.hitPolicy).toBe("UNIQUE");
    expect(unique.loadedHit).toBe("FIRST");
    expect(codes(unique)).toContain("OVERLAP:ERROR:1/2");
    // 정책만 바꿔도(행 그대로) 저장 안 한 변경이다.
    const onlyHit = run(s0, { type: "setHitPolicy", value: "UNIQUE" });
    expect(onlyHit.rows).toBe(s0.rows);
    expect(isDirty(onlyHit)).toBe(true);
    expect(isDirty(run(onlyHit, { type: "setHitPolicy", value: "FIRST" }))).toBe(false);
  });

  it("되돌리기는 적중 정책도 불러온 값으로 되돌린다", () => {
    const s = run(s0, { type: "setHitPolicy", value: "COLLECT" }, { type: "addRow" });
    const back = run(s, { type: "revert" });
    expect(back.hitPolicy).toBe("FIRST");
    expect(back.rows).toBe(s0.loadedRows);
    expect(isDirty(back)).toBe(false);
  });

  it("산출 룰(DERIVE)에는 적중 정책을 두지 않는다 — setHitPolicy 를 받지 않는다", () => {
    const derive = draftView("e2e_mdm_steward");
    const s = initTableState({ ...derive, rule: { ...derive.rule, ruleKind: "DERIVE" }, versions: derive.versions.map((v) => ({ ...v, hitPolicy: null })) });
    expect(run(s, { type: "setHitPolicy", value: "FIRST" }).hitPolicy).toBeNull();
  });

  it("드래그로 순서를 바꾸면 seq 가 다시 매겨지고 검사도 새 순서로 돈다", () => {
    const s1 = run(s0, { type: "editCell", rowId: 2, varId: 3, key: "left", value: "A" });
    const s2 = run(s1, { type: "reorder", keys: ["2", "1", "3", "4"] });
    expect(s2.rows.map((r) => [r.rowId, r.seq])).toEqual([
      [2, 1],
      [1, 2],
      [3, 3],
      [4, 0],
    ]);
    expect(codes(s2)).toContain("UNREACHABLE:WARNING:1/2");
    expect(codes(s2)).not.toContain("UNREACHABLE:WARNING:2/1");
  });

  it("기본 행은 드래그 대상이 아니고, 가운데로 옮겨도 늘 마지막이다(I21)", () => {
    expect(isRowDraggable(s0.rows[3])).toBe(false);
    expect(isRowDraggable(s0.rows[0])).toBe(true);
    const s = run(s0, { type: "reorder", keys: ["1", "4", "2", "3"] });
    expect(s.rows.map((r) => r.rowId)).toEqual([1, 2, 3, 4]);
  });

  it("행 삭제·되돌리기", () => {
    const s = run(s0, { type: "deleteRow", rowId: 2 });
    expect(s.rows.map((r) => r.rowId)).toEqual([1, 3, 4]);
    expect(s.rows.map((r) => r.seq)).toEqual([1, 2, 0]);
    const back = run(s, { type: "revert" });
    expect(back.rows).toEqual(s0.rows);
    expect(isDirty(back)).toBe(false);
  });

  describe("Expression 칸 편집(D7 번복, 2026-09-28)", () => {
    // 조건 식 열(var 6, 이름 없음)과 결과 식 열(var 5). 저장된 식 칸에는 서버 AST 가 있다.
    const condExpr = { ...SAMPLE_VARS[0], varId: 6, dispType: "Expression" as const, seq: 4, varName: null, label: "두께 식", typeSource: "EXPRESSION_COLUMN" as const, dataType: "STRING" as const };
    const resultExpr = { ...SAMPLE_VARS[4], dispType: "Expression" as const };
    const exprView = () =>
      draftView("e2e_mdm_steward", "e2e_mdm_steward", {
        vars: [...SAMPLE_VARS.slice(0, 4), resultExpr, condExpr],
        rows: [
          { rowId: 1, seq: 1, rowKind: "NORMAL", cells: '{"1":{"op":"GE","left":"1.6"},"2":{"op":"NA"},"3":{"op":"NA"},"4":{"val":"A"},"5":{"expr":"1.05","ast":{"type":"X"}},"6":{"expr":"COIL_THK > 1","ast":{"type":"X"}}}', note: null },
          { rowId: 2, seq: 2, rowKind: "NORMAL", cells: '{"1":{"op":"GE","left":"2.5"},"2":{"op":"NA"},"3":{"op":"NA"},"4":{"val":"B"},"6":{"op":"NA"}}', note: null },
          // 조건 식 열을 나중에 더해 셀이 없는 행
          { rowId: 3, seq: 3, rowKind: "NORMAL", cells: '{"1":{"op":"LT","left":"1.6"},"2":{"op":"NA"},"3":{"op":"NA"},"4":{"val":"C"}}', note: null },
          { rowId: 4, seq: 0, rowKind: "DEFAULT", cells: '{"4":{"val":"C"},"5":{"expr":"0.90","ast":{"type":"X"}}}', note: null },
        ],
      });

    it("칸 잠금: 조건 식은 NORMAL 행의 식 칸만(무관 체크 칸 없음 — 비우면 무관), 결과 식은 기본 행에서도 식 칸을 편집한다", () => {
      const s = initTableState(exprView());
      const [r1, r2, r3, def] = s.rows;
      expect(cellEditable(condExpr, "expr", r1, true)).toBe(true);
      expect(cellEditable(condExpr, "expr", r2, true)).toBe(true); // 무관 {op:NA} 칸 — 식을 적으면 풀린다
      expect(cellEditable(condExpr, "expr", r3, true)).toBe(true); // 셀이 없는 칸 — 식을 넣으면 셀이 생긴다
      expect(cellEditable(condExpr, "na", r1, true)).toBe(false); // 무관 체크 칸은 없다(2026-12-02) — 식을 비우면 무관
      for (const key of ["op", "left", "right", "val"] as const) expect(cellEditable(condExpr, key, r1, true), key).toBe(false);
      expect(cellEditable(condExpr, "expr", def, true)).toBe(false); // 기본 행의 조건 칸은 잠근다
      expect(cellEditable(condExpr, "na", def, true)).toBe(false);
      expect(cellEditable(condExpr, "expr", r1, false)).toBe(false);
      expect(cellEditable(resultExpr, "expr", r1, true)).toBe(true);
      expect(cellEditable(resultExpr, "expr", r2, true)).toBe(true); // 결과 칸이 없는 행에도 식을 넣는다
      expect(cellEditable(resultExpr, "expr", def, true)).toBe(true);
      expect(cellEditable(resultExpr, "val", def, true)).toBe(false);
      expect(cellEditable(resultExpr, "expr", r1, false)).toBe(false);
    });

    it("편집: 식을 넣으면 {expr}(trim), 조건 식을 비우면 무관, 결과 식을 비우면 칸이 없어지고 기본 행 조건은 바뀌지 않는다", () => {
      const s = initTableState(exprView());
      const s2 = run(
        s,
        { type: "editCell", rowId: 1, varId: 6, key: "expr", value: "  COIL_THK > 2 " },
        { type: "editCell", rowId: 2, varId: 6, key: "expr", value: "COIL_WID > 1000" },
        { type: "editCell", rowId: 1, varId: 5, key: "expr", value: "" },
        { type: "editCell", rowId: 2, varId: 5, key: "expr", value: "PRC * 2" },
        { type: "editCell", rowId: 4, varId: 5, key: "expr", value: "0.95" },
        { type: "editCell", rowId: 4, varId: 6, key: "expr", value: "X > 1" },
      );
      expect(s2.rows[0].cells[6]).toEqual({ expr: "COIL_THK > 2" });
      expect(s2.rows[0].cells[5]).toBeUndefined();
      expect(s2.rows[1].cells[6]).toEqual({ expr: "COIL_WID > 1000" });
      expect(s2.rows[1].cells[5]).toEqual({ expr: "PRC * 2" });
      expect(s2.rows[3].cells).toEqual({ 4: { val: "C" }, 5: { expr: "0.95" } });
      const s3 = run(s2, { type: "editCell", rowId: 2, varId: 6, key: "expr", value: " " }, { type: "editCell", rowId: 1, varId: 6, key: "na", value: true });
      expect(s3.rows[1].cells[6]).toEqual({ op: "NA" });
      expect(s3.rows[0].cells[6]).toEqual({ op: "NA" });
      expect(isDirty(s2)).toBe(true);
    });

    it("나중에 더한 조건 식 열: 셀이 없는 행은 불러올 때 무관으로 채우고(D-163) 식을 넣으면 풀린다", () => {
      const s = initTableState(exprView());
      expect(s.rows[2].cells[6]).toEqual({ op: "NA" });
      expect(isDirty(s), "채움은 저장 안 한 변경이 아니다").toBe(false);
      expect(saveRowsOf(s)[2].cells).toBe('{"1":{"op":"LT","left":"1.6"},"2":{"op":"NA"},"3":{"op":"NA"},"4":{"val":"C"},"6":{"op":"NA"}}');
      const typed = run(s, { type: "editCell", rowId: 3, varId: 6, key: "expr", value: "COIL_WID > 900" });
      expect(typed.rows[2].cells[6]).toEqual({ expr: "COIL_WID > 900" });
      expect(run(s, { type: "editCell", rowId: 3, varId: 6, key: "na", value: true })).toBe(s);
    });

    it("같은 식을 다시 넣으면 상태가 그대로다(서버 AST 도 남는다)", () => {
      const s = initTableState(exprView());
      expect(run(s, { type: "editCell", rowId: 1, varId: 6, key: "expr", value: "COIL_THK > 1 " })).toBe(s);
      expect(run(s, { type: "editCell", rowId: 2, varId: 6, key: "expr", value: "" })).toBe(s);
      expect(run(s, { type: "editCell", rowId: 2, varId: 6, key: "na", value: true })).toBe(s);
      expect(run(s, { type: "editCell", rowId: 1, varId: 6, key: "na", value: false })).toBe(s);
      expect(isDirty(s)).toBe(false);
    });

    it("저장 본문: 편집한 식 칸에는 ast 가 없고 손대지 않은 칸은 서버 AST 를 그대로 싣는다", () => {
      const s = initTableState(exprView());
      const s2 = run(s, { type: "editCell", rowId: 1, varId: 6, key: "expr", value: "COIL_THK > 2" }, { type: "editCell", rowId: 4, varId: 5, key: "expr", value: "0.95" });
      const body = saveRowsOf(s2);
      expect(body[0].cells).toBe('{"1":{"op":"GE","left":"1.6"},"2":{"op":"NA"},"3":{"op":"NA"},"4":{"val":"A"},"5":{"expr":"1.05","ast":{"type":"X"}},"6":{"expr":"COIL_THK > 2"}}');
      expect(body[3].cells).toBe('{"4":{"val":"C"},"5":{"expr":"0.95"}}');
      expect(body[1].cells).toBe(exprView().rows[1].cells);
    });

    it("즉시 검사: ast 없는 조건 식 칸도 던지지 않고 서버 AST 가 있을 때와 같은 이슈(화면에서 못 푸는 칸)를 낸다", () => {
      const s = run(initTableState(exprView()), { type: "editCell", rowId: 2, varId: 6, key: "expr", value: "COIL_WID > 1000" });
      const a = tableAnalysis(s);
      expect(a.failed).toBe(false);
      expect(a.issues.some((i) => i.code === "UNRESOLVED_CELL" && i.varId === 6 && i.rowIds[0] === 2)).toBe(true);
      const rows = tableStoredRows(s).map((r) => ({ ...r, cells: r.cells.replace('{"expr":"COIL_WID > 1000"}', '{"expr":"COIL_WID > 1000","ast":{"type":"X"}}') }));
      expect(rows[1].cells).toContain('"ast"');
      expect(runAnalysis(s.ruleId, "DECISION", "FIRST", s.vars, rows).issues).toEqual(a.issues);
    });
  });

  it("조건·결과 묶음 머리는 IF/THEN 설명과 블록 색(조건 success, 결과 primary 토큰)을 단다(06 시안)", () => {
  const noop = () => {};
  const cols = buildTableColumns({ vars: SAMPLE_VARS, editable: true, onEdit: noop, onSelectRow: noop, onDeleteRow: noop });
  const cond = cols.find((c) => c.key === "grp_cond")!;
  const result = cols.find((c) => c.key === "grp_result")!;
  expect(cond.header).toBe("조건");
  expect(cond.headerComponentParams).toEqual({ title: "조건", hint: "IF · 모든 조건 셀이 참이면" });
  expect(cond.headerStyle).toMatchObject({ background: "var(--color-success-soft)", color: "var(--color-success)" });
  expect(result.header).toBe("결과");
  expect(result.headerComponentParams).toEqual({ title: "결과", hint: "THEN · 결과 변수에 대입" });
  expect(result.headerStyle).toMatchObject({ background: "var(--color-primary-soft-hover)", color: "var(--color-primary-active)" });
  // 결과 변수의 머리는 옅은 파랑, 조건 변수 머리는 칠하지 않는다. 칸이 하나뿐인 결과 값 열은 변수 머리가 곧 칸 머리다.
  const resVar = result.children![0];
  expect(resVar.children).toBeUndefined();
  expect(resVar.headerStyle).toEqual({ background: "var(--color-primary-soft)" });
  expect(cond.children![0].headerStyle).toBeUndefined();
});

it("정렬·필터 — Number 값 칸과 「행」은 숫자로 비교하고, 무관·삭제 칸은 필터에서 뺀다", () => {
  const noop = () => {};
  const cols = buildTableColumns({ vars: SAMPLE_VARS, editable: true, onEdit: noop, onSelectRow: noop, onDeleteRow: noop });
  const leaves = cols.flatMap(function flat(c): typeof cols {
    return c.children ? c.children.flatMap(flat) : [c];
  });
  const leaf = (key: string) => leaves.find((c) => c.key === key)!;
  // 두께(Number 2 타입) 하한·상한, 결과 단가계수(Number) 값 → 숫자 비교. 표면등급(String) 값·목록, OP 는 기본 비교.
  expect(leaf("c1_left").comparator).toBe(numericCompare);
  expect(leaf("c1_right").comparator).toBe(numericCompare);
  expect(leaf("c5_val").comparator).toBe(numericCompare);
  // OP 는 코드가 아니라 드롭다운 순서(- = <> < <= > >= …)로 — 코드 글자 순서면 EQ·GE·GT·…·NA 로 표기와 어긋난다.
  expect(["GE", "", "NA", "EQ", "<= 변수 <"].sort(leaf("c1_op").comparator!)).toEqual(["NA", "EQ", "GE", "<= 변수 <", ""]);
  expect(["X", "EQ"].sort(opCompare(["NA", "EQ"]))).toEqual(["EQ", "X"]);
  expect(leaf("c3_left").comparator).toBeUndefined();
  expect(leaf("rowLabel").comparator).toBe(numericCompare);
  expect(leaf("del")).toMatchObject({ sortable: false, filter: false });
  expect(leaf("c1_op").filter).toBeUndefined();
  // 숫자는 수 순서, 숫자 아닌 값(목록·「기본」)은 뒤, 빈 칸은 맨 뒤.
  expect(["10", "", "기본", "9", "1, 2", "100"].sort(numericCompare)).toEqual(["9", "10", "100", "1, 2", "기본", ""]);
});

it("결과 열 그룹은 결과 → 그룹(사전 표시명·이름) → 변수 4줄 머리로 묶고, 열 조건은 변수 머리 툴팁에 붙인다", () => {
  const noop = () => {};
  const res = (varId: number, seq: number, varName: string) =>
    ({ ...SAMPLE_VARS[3], varId, seq, varName, label: varName, description: null }) as (typeof SAMPLE_VARS)[number];
  // seq 순: X(그룹 G) · Y(그룹 G, 기본 열) · Z(그룹 밖) · W(그룹 G — 떨어져 나와 따로 묶인다)
  const vars = [SAMPLE_VARS[0], res(11, 1, "X"), res(12, 2, "Y"), res(13, 3, "Z"), res(14, 4, "W")];
  const cols = buildTableColumns({
    vars,
    varMeta: [
      { varId: 11, resGrp: "G", grpCond: 'TOP_RESIN_CD == "F"' },
      { varId: 12, resGrp: "G", grpCond: null },
      { varId: 14, resGrp: "G", grpCond: "A > 1" },
    ],
    candidates: [{ name: "G", label: "기준 속도", kind: "COLUMN" }],
    editable: false,
    onEdit: noop,
    onSelectRow: noop,
    onDeleteRow: noop,
  });
  const result = cols.find((c) => c.key === "grp_result")!;
  // 칸이 하나뿐인 결과 값 열은 그룹 없이 칸 열 하나다(2026-12-02 — 변수 머리글이 두 줄을 차지).
  expect(result.children!.map((c) => c.key)).toEqual(["res_grp_G_0", "c13_val", "res_grp_G_3"]);
  const g = result.children![0];
  expect(g.headerComponentParams).toEqual({ title: "기준 속도", name: "G", hint: "열 조건으로 한 열을 고른다" });
  expect(g.headerStyle).toMatchObject({ background: "var(--c-blue-150)" });
  expect(g.children!.map((c) => c.key)).toEqual(["c11_val", "c12_val"]);
  expect(g.children![0].headerTooltip).toContain('열 조건 TOP_RESIN_CD == "F"');
  expect(g.children![1].headerTooltip).toContain("기본 열(열 조건 없음)");
  // 사전에 없는 그룹 이름은 이름만 보인다. 조건 쪽은 그대로 조건 → 변수.
  const noLabel = buildTableColumns({ vars, varMeta: [{ varId: 11, resGrp: "G" }, { varId: 12, resGrp: "G" }], editable: false, onEdit: noop, onSelectRow: noop, onDeleteRow: noop });
  expect(noLabel.find((c) => c.key === "grp_result")!.children![0].headerComponentParams).toMatchObject({ title: "G", name: undefined });
  expect(cols.find((c) => c.key === "grp_cond")!.children!.map((c) => c.key)).toEqual(["v1"]);
});

it("칸이 하나뿐인 변수 열은 「값」 줄 없이 변수 머리글 하나로, 여러 칸 열은 변수 그룹으로 그리고 머리글 툴팁은 늘 단다", () => {
  const noop = () => {};
  const eq = { ...SAMPLE_VARS[1], varId: 21, dispType: "Equal" as const, varName: "ITEM_NAME_CD", label: "품명코드", description: null, domainName: null };
  const cols = buildTableColumns({ vars: [SAMPLE_VARS[0], eq, SAMPLE_VARS[3]], editable: true, onEdit: noop, onSelectRow: noop, onDeleteRow: noop });
  const cond = cols.find((c) => c.key === "grp_cond")!;
  const single = cond.children!.find((c) => c.key === "c21_left")!;
  expect(single.children).toBeUndefined();
  expect(single.header).toBe("품명코드");
  expect(single.headerComponentParams).toMatchObject({ innerHeaderComponentParams: { label: "품명코드", physName: "ITEM_NAME_CD", dispBadge: "Equal", varId: 21 } });
  expect(single.headerTooltip).toBe(`품명코드 (ITEM_NAME_CD) · ${typeBadge(eq)} · Equal`);
  const multi = cond.children!.find((c) => c.key === "v1")!;
  expect(multi.children!.map((c) => c.key)).toEqual(["c1_op", "c1_left", "c1_right"]);
  expect(multi.headerTooltip).toMatch(/^두께 \(COIL_THK\) · Number\(2\) · 2 타입/);
});

it("계산식 조건 열(D-161)은 머리글 툴팁에 계산식을 보인다", () => {
  const noop = () => {};
  const calc = { ...SAMPLE_VARS[1], varId: 22, dispType: "Equal" as const, varName: "THK_GRP", label: null, description: null, domainName: null };
  const meta = [{ varId: 22, resGrp: null, grpCond: 'IF(COIL_THK >= 1, "T", "N")' }] as unknown as VarMeta[];
  const cols = buildTableColumns({ vars: [calc, SAMPLE_VARS[3]], varMeta: meta, editable: true, onEdit: noop, onSelectRow: noop, onDeleteRow: noop });
  const col = cols.find((c) => c.key === "grp_cond")!.children!.find((c) => c.key === "c22_left")!;
  expect(col.headerTooltip).toContain('계산식 IF(COIL_THK >= 1, "T", "N")');
});

it("칸 잠금: 기본 행의 조건 칸, 구간이 아닌 상한, 값 없는 op 의 값, 편집 불가 버전", () => {
    const [thk, wid] = SAMPLE_VARS;
    const rows = s0.rows;
    expect(cellEditable(thk, "op", rows[3], true)).toBe(false);
    expect(cellEditable(thk, "right", rows[0], true)).toBe(true);
    expect(cellEditable(thk, "right", rows[2], true)).toBe(false);
    expect(cellEditable(wid, "left", rows[2], true)).toBe(false);
    expect(cellEditable(wid, "left", rows[0], true)).toBe(true);
    expect(cellEditable(thk, "op", rows[0], false)).toBe(false);
    expect(cellEditable(SAMPLE_VARS[3], "val", rows[3], true)).toBe(true);
  });

  it("나중에 더한 Equal 조건 열은 셀이 없는 기존 행을 무관으로 채우고(D-163) 값을 넣을 수 있다", () => {
    const coil = { ...SAMPLE_VARS[0], varId: 10, dispType: "Equal" as const, seq: 9, varName: "COIL", dataType: "STRING" as const };
    const view = draftView("e2e_mdm_steward", "e2e_mdm_steward", { vars: [...SAMPLE_VARS, coil] });
    const s = initTableState(view);
    expect(s.rows[0].cells[10]).toEqual({ op: "NA" });
    expect(s.rows[3].cells[10], "기본 행에는 조건 칸을 두지 않는다").toBeUndefined();
    expect(isDirty(s)).toBe(false);
    expect(cellEditable(coil, "left", s.rows[0], true)).toBe(true);
    // 무관 칸에도 값을 넣는다(2026-12-02 — 무관 체크 칸 없음, 빈 칸이 무관).
    expect(cellEditable(coil, "left", { ...s.rows[0], cells: { ...s.rows[0].cells, 10: { op: "NA" } } }, true)).toBe(true);
    expect(cellEditable(coil, "na", s.rows[0], true)).toBe(false);
    const s2 = run(s, { type: "editCell", rowId: 1, varId: 10, key: "left", value: " HR " });
    expect(s2.rows[0].cells[10]).toEqual({ op: "EQ", left: "HR" });
    const s3 = run(s2, { type: "editCell", rowId: 1, varId: 10, key: "left", value: "  " });
    expect(s3.rows[0].cells[10]).toEqual({ op: "NA" }); // 값을 지우면 무관
  });

  it("산출(DERIVE) 룰은 행 추가·기본 행 추가를 받지 않는다", () => {
    const s = initTableState(draftView("e2e_mdm_steward", "e2e_mdm_steward", { rule: { ...draftView(null).rule, ruleKind: "DERIVE" } }));
    expect(run(s, { type: "addRow" }, { type: "addDefaultRow" }).rows).toEqual(s.rows);
  });

  it("행 복사는 원본 바로 아래에 셀·설명을 깊은 복사한 새 행을 넣고 고르며, 기본 행은 복사하지 않는다", () => {
    const s = run(s0, { type: "copyRow", rowId: 1 });
    expect(s.rows.map((r) => [r.rowId, r.seq, r.rowKind])).toEqual([
      [1, 1, "NORMAL"],
      [-1, 2, "NORMAL"],
      [2, 3, "NORMAL"],
      [3, 4, "NORMAL"],
      [4, 0, "DEFAULT"],
    ]);
    expect(s.rows[1].cells).toEqual(s0.rows[0].cells);
    expect(s.rows[1].note).toBe(s0.rows[0].note);
    expect(s.selectedRowId).toBe(-1);
    const edited = run(s, { type: "editCell", rowId: -1, varId: 1, key: "left", value: "9" });
    expect(edited.rows[0].cells).toEqual(s0.rows[0].cells);
    expect(run(s0, { type: "copyRow", rowId: 4 }).rows).toEqual(s0.rows);
    expect(run(s, { type: "copyRow", rowId: 1 }).rows[1].rowId).toBe(-2);
  });

  it("기본 행은 없을 때만 더한다", () => {
    expect(run(s0, { type: "addDefaultRow" }).rows).toEqual(s0.rows);
    const s = run(s0, { type: "deleteRow", rowId: 4 }, { type: "addDefaultRow" });
    expect(s.rows.at(-1)).toMatchObject({ rowId: -1, rowKind: "DEFAULT", seq: 0 });
  });

  it("편집 불가 상태에서는 어떤 편집도 받지 않는다", () => {
    const s = initTableState(draftView("e2e_mdm_steward2"));
    const s2 = run(
      s,
      { type: "addRow" },
      { type: "editCell", rowId: 1, varId: 2, key: "left", value: "1" },
      { type: "deleteRow", rowId: 1 },
      { type: "setHitPolicy", value: "UNIQUE" },
      { type: "reorder", keys: ["2", "1"] },
    );
    expect(s2.rows).toEqual(s.rows);
    expect(s2.hitPolicy).toBe(s.hitPolicy);
  });

  it("저장 본문 행: 보이는 순서, 음수 임시 ID, cells 문자열, 설명", () => {
    const s = run(s0, { type: "addRow" }, { type: "editCell", rowId: -1, varId: 4, key: "val", value: "D" }, { type: "editNote", rowId: -1, value: "새 행" });
    expect(saveRowsOf(s)).toEqual([
      { rowId: 1, rowKind: "NORMAL", cells: draftView(null).rows[0].cells, note: "광폭 A급" },
      { rowId: 2, rowKind: "NORMAL", cells: draftView(null).rows[1].cells, note: "광폭 B급" },
      { rowId: 3, rowKind: "NORMAL", cells: draftView(null).rows[2].cells, note: "후물" },
      { rowId: -1, rowKind: "NORMAL", cells: '{"1":{"op":"NA"},"2":{"op":"NA"},"3":{"op":"NA"},"4":{"val":"D"}}', note: "새 행" },
      { rowId: 4, rowKind: "DEFAULT", cells: draftView(null).rows[3].cells, note: null },
    ]);
  });
});

describe("분석 결과 나누기·견주기", () => {
  it("분석기가 예외를 던지면 화면을 깨지 않고 '분석 불가'로 돌려준다", () => {
    const r = runAnalysis(
      "T",
      "DECISION",
      "FIRST",
      [{ varId: 1, varKind: "COND", dispType: "1", seq: 1, varName: "V", exprVar: false, dataType: "STRING", dateString: false, typeSource: "COLUMN" }],
      [
        { rowId: 1, seq: 1, rowKind: "NORMAL", cells: '{"1":{"op":"EQ"}}' },
        { rowId: 2, seq: 2, rowKind: "NORMAL", cells: '{"1":{"op":"EQ","left":"A"}}' },
      ],
    );
    expect(r.failed).toBe(true);
    expect(r.issues).toEqual([]);
    expect(r.failure).toBeTruthy();
  });

  it("표 단위(VALUE_GAP·NULL_GAP)·칸 단위(varId 가 있는 행 이슈)·행 단위로 나눈다", () => {
    const issues: RuleIssueView[] = [
      { code: "ALL_NA_ROW", severity: "ERROR", rowIds: [5] },
      { code: "UNRESOLVED_CELL", severity: "WARNING", rowIds: [2], varId: 3 },
      { code: "OVERLAP", severity: "WARNING", rowIds: [1, 2] },
      { code: "VALUE_GAP", severity: "WARNING", rowIds: [1, 2], varId: 1, lower: "2.50", upper: "2.50" },
      { code: "NULL_GAP", severity: "WARNING", rowIds: [], varId: 1 },
    ];
    const s = splitIssues(issues);
    expect(s.table.map((i) => i.code)).toEqual(["VALUE_GAP", "NULL_GAP"]);
    expect(s.byCell.get("2:3")).toBe("WARNING");
    expect(s.byRow.get(5)).toEqual({ errors: 1, warnings: 0 });
    expect(s.byRow.get(2)).toEqual({ errors: 0, warnings: 2 });
    expect(s.byRow.get(1)).toEqual({ errors: 0, warnings: 1 });
  });

  it("sameIssues 는 message 를 빼고 순서까지 견주며 없는 칸과 null 을 같게 본다", () => {
    const a: RuleIssueView[] = [{ code: "OVERLAP", severity: "WARNING", rowIds: [1, 2], message: "가" }];
    const b: RuleIssueView[] = [{ code: "OVERLAP", severity: "WARNING", rowIds: [1, 2], varId: null, lower: null, message: "나" }];
    expect(sameIssues(a, b)).toBe(true);
    expect(sameIssues(a, [{ ...b[0], severity: "ERROR" }])).toBe(false);
    expect(sameIssues(a, [{ ...b[0], rowIds: [2, 1] }])).toBe(false);
    expect(sameIssues([...a, ...a], a)).toBe(false);
  });

  it("mapRowIds 는 저장 전 임시 ID 를 발급 번호로 바꾼다", () => {
    expect(mapRowIds([{ code: "ALL_NA_ROW", severity: "ERROR", rowIds: [-1, 3] }], { "-1": 5 })).toEqual([
      { code: "ALL_NA_ROW", severity: "ERROR", rowIds: [5, 3] },
    ]);
  });
});

// ── 렌더(그리드 밖) ──

let container: HTMLDivElement;
let root: Root | null = null;
const originalFetch = globalThis.fetch;
let saveBodies: Array<Record<string, unknown>> = [];
let saveResponse: unknown;

async function renderCard(view: RuleEditView, writes: { reloads: number } = { reloads: 0 }) {
  const props: RuleEditCardProps = {
    view,
    me: view.me,
    editable: view.editable,
    reload: async () => {
      writes.reloads++;
    },
    selectVer: async () => {},
    notify: () => {},
    runWrite: async (fn) => {
      const r = await fn();
      writes.reloads++;
      return r;
    },
    setDirty: () => {},
    canDo: () => true,
    busy: false,
  };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(createElement(DmesUiProvider, null, createElement(DecisionTableCard, props)));
  });
  // 그리드 준비(비동기 onGridReady)와 그때의 행 다시 그리기까지 끝난 뒤에 시험을 시작한다.
  await settleGrid(container);
}

describe("DecisionTableCard 렌더", () => {
  beforeEach(() => {
    installDomStorage();
    saveBodies = [];
    saveResponse = {
      meta: { success: true },
      // 코퍼스 grid-new-row-all-na 의 기대값과 같은 서버 검사(값이 없는 칸은 싣지 않는다).
      data: {
        result: {
          part: "TABLE",
          rowVersion: 4,
          rowIdMap: { "-1": 5 },
          issues: [
            { code: "ALL_NA_ROW", severity: "ERROR", rowIds: [5], message: "x" },
            { code: "NULL_GAP", severity: "WARNING", rowIds: [], varId: 1, message: "y" },
            { code: "NULL_GAP", severity: "WARNING", rowIds: [], varId: 3, message: "z" },
          ],
          rows: [],
        },
      },
    };
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/oasis/ruleEdit/save")) {
        saveBodies.push(JSON.parse(String(init?.body)));
        return jsonResponse(saveResponse);
      }
      if (url.includes("/api/auth/me")) return jsonResponse({ user: { id: "tester" } });
      return jsonResponse({}, 404);
    }) as typeof fetch;
    delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    root = null;
    container?.remove();
    globalThis.fetch = originalFetch;
  });

  it("[크게 보기]는 표 높이를 본문 스크롤 영역만큼 늘리고 [원래 크기]로 행 수에 맞게 되돌린다", async () => {
    await renderCard(draftView("e2e_mdm_steward"));
    // 카드가 든 본문 스크롤 영역 — happy-dom 은 크기를 재지 않으므로(0) 가장 작은 높이 320 으로 늘어난다.
    container.style.overflowY = "auto";
    const grid = () => container.querySelector<HTMLElement>('[data-testid="dt-grid"]')!;
    const toggle = () => container.querySelector<HTMLButtonElement>('[data-testid="dt-expand"]')!;
    // 바깥 상자는 높이를 정하지 않고(내용만큼 늘어난다), 표 높이는 머리글 3단 + 최소 5행 + 여백 24px 이상이다.
    const fit = grid().style.height;
    expect(fit).toBe("");
    const tableHeight = () => parseInt(grid().querySelector<HTMLElement>(".cm-data-grid")!.style.height, 10);
    expect(tableHeight()).toBeGreaterThanOrEqual(3 * 28 + 5 * 26 + 24);
    expect(toggle().textContent).toBe("크게 보기");
    await act(async () => {
      toggle().click();
    });
    expect(toggle().textContent).toBe("원래 크기");
    expect(toggle().getAttribute("aria-pressed")).toBe("true");
    expect(grid().style.height).toBe("320px");
    await act(async () => {
      toggle().click();
    });
    expect(toggle().textContent).toBe("크게 보기");
    expect(grid().style.height).toBe(fit);
  });

  it("행 추가를 누르면 ALL_NA_ROW 오류와 저장 안 한 변경 배지가 보이고, 되돌리기로 사라진다", async () => {
    await renderCard(draftView("e2e_mdm_steward"));
    expect(visibleText(container)).not.toContain("저장 안 한 변경");
    await act(async () => {
      findButton(container, "행 추가").click();
    });
    expect(visibleText(container)).toContain("ALL_NA_ROW");
    expect(visibleText(container)).toContain("저장 안 한 변경");
    await act(async () => {
      findButton(container, "되돌리기").click();
    });
    expect(visibleText(container)).not.toContain("ALL_NA_ROW");
    expect(visibleText(container)).not.toContain("저장 안 한 변경");
  });

  it("검사 메시지는 펼쳤을 때만 그리고, 1,000줄씩 [더 보기] 로 더 그린다", async () => {
    const base = draftView("e2e_mdm_steward");
    const issues = Array.from({ length: 2300 }, (_, n) => ({
      code: "OVERLAP",
      severity: "WARNING" as const,
      rowIds: [1, n + 2],
      message: `${n}번 메시지`,
    }));
    await renderCard({ ...base, issues } as RuleEditView);
    const q = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const lines = () => q("dt-check-rows")?.querySelectorAll("li").length ?? 0;
    expect(q("dt-check-count")?.textContent).toBe("오류 0 · 경고 2300");
    expect(lines()).toBe(0);
    await act(async () => q("dt-check-toggle")!.click());
    expect(lines()).toBe(1000);
    expect(q("dt-check-rows-more")?.textContent).toBe("더 보기 (남은 1,300건)");
    await act(async () => q("dt-check-rows-more")!.click());
    expect(lines()).toBe(2000);
    await act(async () => q("dt-check-rows-more")!.click());
    expect(lines()).toBe(2300);
    expect(q("dt-check-rows-more")).toBeNull();
    await act(async () => q("dt-check-toggle")!.click());
    expect(lines()).toBe(0);
  });

  it("검사·표 단위 검사는 접을 수 있고, 접혀도 오류·경고 개수는 제목 줄에 보인다", async () => {
    await renderCard(draftView("e2e_mdm_steward"));
    await act(async () => {
      findButton(container, "행 추가").click();
    });
    const q = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
    expect(q("dt-check-body").hidden).toBe(false);
    expect(q("dt-check-table-body").hidden).toBe(false);
    await act(async () => q("dt-check-table-toggle").click());
    expect(q("dt-check-table-body").hidden).toBe(true);
    expect(q("dt-check-table-toggle").getAttribute("aria-expanded")).toBe("false");
    await act(async () => q("dt-check-toggle").click());
    expect(q("dt-check-body").hidden).toBe(true);
    expect(q("dt-check-count").textContent).toMatch(/^오류 \d+ · 경고 \d+$/);
    await act(async () => q("dt-check-toggle").click());
    expect(q("dt-check-body").hidden).toBe(false);
    expect(q("dt-check-table-body").hidden).toBe(true);
  });

  // D-133 — 표 저장 요청에 지금 적중 정책을 싣는다(서버가 같은 트랜잭션에 저장, 같으면 쓰지 않는다).
  it("저장 요청은 part TABLE·row_version·적중 정책과 grids.rows.rows(순서·음수 임시 ID·cells 문자열)다", async () => {
    await renderCard(draftView("e2e_mdm_steward"));
    await act(async () => {
      findButton(container, "행 추가").click();
    });
    await act(async () => {
      findButton(container, "표 저장").click();
    });
    await flush();
    expect(saveBodies).toHaveLength(1);
    const body = saveBodies[0] as { params: Record<string, unknown>; grids: { rows: { rows: Array<Record<string, unknown>> } } };
    expect(body.params).toEqual({ part: "TABLE", maruRuleId: "QLTY_GRD_JDG", ver: "2.000", rowVersion: 3, hitPolicy: "FIRST" });
    expect(body.grids.rows.rows.map((r) => r.rowId)).toEqual([1, 2, 3, -1, 4]);
    expect(body.grids.rows.rows[3]).toEqual({ rowId: -1, rowKind: "NORMAL", cells: '{"1":{"op":"NA"},"2":{"op":"NA"},"3":{"op":"NA"}}' });
    expect(typeof body.grids.rows.rows[0].cells).toBe("string");
    // 저장 전 화면 검사(임시 ID → 발급 번호)와 서버 검사가 같다.
    expect(visibleText(container)).toContain("화면·서버 검사 일치");
  });

  it("적중 정책을 고르면 저장 안 한 변경이 되고 [표 저장] 한 번에 행과 함께 실려 간다", async () => {
    await renderCard(draftView("e2e_mdm_steward"));
    const select = () => container.querySelector<HTMLSelectElement>("[data-testid='dt-hit-policy']")!;
    expect(select().disabled).toBe(false);
    expect(select().value).toBe("FIRST");
    expect(container.querySelector("[data-testid='dt-dirty']")).toBeNull();
    await selectValue(select(), "UNIQUE");
    expect(container.querySelector("[data-testid='dt-dirty']")).not.toBeNull();
    expect(container.querySelector("[data-testid='dt-hit-policy-changed']")?.textContent).toContain("FIRST → UNIQUE");
    await act(async () => {
      findButton(container, "표 저장").click();
    });
    await flush();
    expect(saveBodies).toHaveLength(1);
    expect((saveBodies[0] as { params: Record<string, unknown> }).params.hitPolicy).toBe("UNIQUE");
    // 되돌리기는 정책까지 되돌린다.
    await selectValue(select(), "COLLECT");
    await act(async () => {
      findButton(container, "되돌리기").click();
    });
    expect(select().value).toBe("FIRST");
  });

  it("편집할 수 없거나(내 DRAFT 가 아님) 저장 권한이 없으면 적중 정책을 고를 수 없다", async () => {
    await renderCard(draftView("someone_else"));
    expect(container.querySelector<HTMLSelectElement>("[data-testid='dt-hit-policy']")!.disabled).toBe(true);
  });

  it("바꾼 정책이 저장된 열 설정과 어긋나면 열 설정 검사 문구로 알리고 [표 저장] 을 막는다", async () => {
    const base = draftView("e2e_mdm_steward");
    await renderCard({
      ...base,
      versions: base.versions.map((v) => (v.ver === "2.000" ? { ...v, hitPolicy: "COLLECT" } : v)),
      varMeta: [{ varId: 4, collectAgg: "SUM" }],
    });
    expect(container.querySelector("[data-testid='dt-hit-policy-conflicts']")).toBeNull();
    await selectValue(container.querySelector<HTMLSelectElement>("[data-testid='dt-hit-policy']")!, "FIRST");
    const conflicts = container.querySelector("[data-testid='dt-hit-policy-conflicts']");
    expect(conflicts?.textContent).toContain("집계는 COLLECT 적중 정책의 결과 열에만 둡니다");
    expect(findButton(container, "표 저장").disabled).toBe(true);
    // 다시 COLLECT 로 고르면 풀린다.
    await selectValue(container.querySelector<HTMLSelectElement>("[data-testid='dt-hit-policy']")!, "COLLECT");
    expect(container.querySelector("[data-testid='dt-hit-policy-conflicts']")).toBeNull();
  });

  it("행 복사는 행 번호로 고른 행을 바로 아래에 복사하고 저장 요청에 음수 임시 ID 로 싣는다(고르지 않았거나 기본 행이면 꺼짐)", async () => {
    await renderCard(draftView("e2e_mdm_steward"));
    const copy = () => container.querySelector("[data-testid='dt-copy-row']") as HTMLButtonElement;
    expect(copy().disabled).toBe(true);
    await act(async () => (container.querySelector("[data-testid='dt-row-4']") as HTMLButtonElement).click());
    expect(copy().disabled).toBe(true);
    await act(async () => (container.querySelector("[data-testid='dt-row-2']") as HTMLButtonElement).click());
    expect(copy().disabled).toBe(false);
    await act(async () => copy().click());
    await act(async () => {
      findButton(container, "표 저장").click();
    });
    await flush();
    const body = saveBodies[0] as { grids: { rows: { rows: Array<Record<string, unknown>> } } };
    expect(body.grids.rows.rows.map((r) => r.rowId)).toEqual([1, 2, -1, 3, 4]);
    expect(body.grids.rows.rows[2].cells).toBe(body.grids.rows.rows[1].cells);
  });

  it("서버 검사가 화면과 다르면 서버 결과가 기준이라고 알린다", async () => {
    saveResponse = { meta: { success: true }, data: { result: { part: "TABLE", rowVersion: 4, rowIdMap: {}, issues: [], rows: [] } } };
    await renderCard(draftView("e2e_mdm_steward"));
    await act(async () => {
      findButton(container, "행 추가").click();
    });
    await act(async () => {
      findButton(container, "표 저장").click();
    });
    await flush();
    expect(visibleText(container)).toContain("서버 결과가 기준");
  });

  // D-160 — 코드 도메인 변수의 값 칸은 글자 입력 + 「코드 · 이름」 목록(콤보). 후보는 view.codeOptions, 칸에는 코드가 보인다.
  it("코드 도메인 결과 칸을 열면 「코드 · 이름」 후보가 뜨고, 고르면 칸에 코드가 들어간다", async () => {
    const vars = SAMPLE_VARS.map((v) => (v.varId === 4 ? { ...v, maruCodeId: "GRD_CD", domainId: 9 } : v));
    const codeOptions = { 4: [{ code: "A", name: "A급" }, { code: "S", name: "특급" }, { code: "X", name: null }] };
    await renderCard(draftView("e2e_mdm_steward", "e2e_mdm_steward", { vars, codeOptions }));
    const cellOf = (rowId: number) => container.querySelector<HTMLElement>(`.ag-center-cols-container .ag-row[row-id='${rowId}'] [col-id='c4_val']`)!;
    const cell = () => cellOf(1);
    /** 칸을 눌러 고르고 Enter 로 편집을 연다(happy-dom 에서 더블클릭은 편집을 열지 않는다). */
    const open = async (el: HTMLElement) => {
      await act(async () => {
        el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        el.focus();
        el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      });
      await flush();
    };
    expect(cell().textContent).toBe("A");
    await open(cell());
    const list = document.querySelector<HTMLElement>('[data-testid="grid-combo-list"]');
    expect(list, "후보 목록").toBeTruthy();
    expect([...list!.querySelectorAll("[role='option']")].map((li) => li.textContent)).toEqual(["A · A급", "S · 특급", "X"]);
    expect(list!.textContent).not.toContain("무관");
    // ↑·↓ 는 후보를 옮긴다 — 표의 엑셀식 행 이동(editArrowNavigation)이 편집을 다른 행으로 옮기지 않는다(2026-12-02 사용자 지적).
    const editor = cell().querySelector("input")!;
    await act(async () => {
      editor.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    });
    await settleGrid(container);
    expect(cell().querySelector("input"), "1행 편집이 이어진다").not.toBeNull();
    expect(cellOf(2).querySelector("input"), "2행으로 옮겨 가지 않는다").toBeNull();
    expect(document.querySelector('[data-testid="grid-combo-list"] [aria-selected="true"]')?.getAttribute("data-value")).toBe("S");
    await act(async () => {
      document.querySelector<HTMLElement>('[data-testid="grid-combo-list"] [data-value="S"]')!.click();
    });
    await settleGrid(container);
    expect(document.querySelector('[data-testid="grid-combo-list"]')).toBeNull();
    expect(cell().textContent).toBe("S");

    // 목록에 없는 값도 적는다 — 글자를 치고 Enter(그리드가 아니라 편집기가 Enter 를 받아 저장한다).
    await open(cellOf(2));
    const input = cellOf(2).querySelector("input")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Z9");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(document.querySelectorAll('[data-testid="grid-combo-list"] [role="option"]').length).toBe(0);
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await settleGrid(container);
    expect(cellOf(2).querySelector("input")).toBeNull();
    expect(cellOf(2).textContent).toBe("Z9");
  });

  // 2026-12-02 — 그리드 cellRangeClipboard: 2x2 TSV 를 붙이면 칸이 바뀌고 저장 안 한 변경이 되며, 저장 요청에 실린다(표 상태 한 번 갱신).
  it("엑셀에서 복사한 2x2 를 결과 칸에 붙여 넣으면 칸이 바뀌고 저장 안 한 변경이 된다", async () => {
    await renderCard(draftView("e2e_mdm_steward"));
    const cellOf = (rowId: number, colId: string) =>
      container.querySelector<HTMLElement>(`.ag-center-cols-container .ag-row[row-id='${rowId}'] [col-id='${colId}']`)!;
    expect(visibleText(container)).not.toContain("저장 안 한 변경");
    const start = cellOf(1, "c4_val");
    expect([start.textContent, cellOf(1, "c5_val").textContent]).toEqual(["A", "1.05"]);
    // 칸을 누른 뒤(편집이 열리면 Esc 로 닫는다) Ctrl+V — 브라우저가 숨은 textarea 로 낼 paste 이벤트를 흉내 낸다.
    await act(async () => {
      start.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, buttons: 1 }));
      start.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
    });
    await settleGrid(container);
    await act(async () => {
      start.dispatchEvent(new KeyboardEvent("keydown", { key: "v", code: "KeyV", ctrlKey: true, bubbles: true, cancelable: true }));
      const sink = container.querySelector<HTMLTextAreaElement>('[data-testid="grid-clipboard-sink"]')!;
      const ev = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(ev, "clipboardData", { value: { getData: () => "S\t2.5\r\nT\t3.5\r\n" } });
      sink.dispatchEvent(ev);
    });
    await settleGrid(container);
    expect([cellOf(1, "c4_val").textContent, cellOf(1, "c5_val").textContent, cellOf(2, "c4_val").textContent, cellOf(2, "c5_val").textContent]).toEqual([
      "S",
      "2.5",
      "T",
      "3.5",
    ]);
    expect(container.querySelector('[data-testid="dt-dirty"]')).not.toBeNull();
    await act(async () => {
      findButton(container, "표 저장").click();
    });
    await flush();
    const body = saveBodies[0] as { grids: { rows: { rows: Array<{ rowId: number; cells: string }> } } };
    const cellsOf = (rowId: number) => JSON.parse(body.grids.rows.rows.find((r) => r.rowId === rowId)!.cells) as Record<string, { val?: string }>;
    expect([cellsOf(1)["4"].val, cellsOf(1)["5"].val, cellsOf(2)["4"].val, cellsOf(2)["5"].val]).toEqual(["S", "2.5", "T", "3.5"]);
    // 되돌리기로 원래 값.
    await act(async () => {
      findButton(container, "되돌리기").click();
    });
    await settleGrid(container);
    expect([cellOf(1, "c4_val").textContent, cellOf(2, "c5_val").textContent]).toEqual(["A", "1.00"]);
  });

  // 2026-12-02 — OP 가 무관(-)인 행에 「OP·값」 3행 묶음을 붙이면 같은 붙여넣기에서 먼저 쓴 OP 로 값 칸 편집 가능 여부를 본다(값 칸이 건너뛰어지던 일).
  // 2행은 폭 칸이 아예 없다(나중에 더한 열, D-163) — 불러올 때 무관으로 채워 `-` 로 보이고 같은 붙여넣기를 받는다.
  it("OP 가 - 인 행들에 OP·값 2열 3행을 붙이면 6칸이 모두 들어가고, - 를 복사해 붙이면 무관으로 돌아간다", async () => {
    const rows = SAMPLE_ROWS.map((r) =>
      r.rowId === 1
        ? { ...r, cells: r.cells.replace('"2":{"op":"GT","left":"1000"}', '"2":{"op":"NA"}') }
        : r.rowId === 2
          ? { ...r, cells: r.cells.replace('"2":{"op":"GT","left":"1000"},', "") }
          : r,
    );
    await renderCard(draftView("e2e_mdm_steward", "e2e_mdm_steward", { rows }));
    const cellOf = (rowId: number, colId: string) =>
      container.querySelector<HTMLElement>(`.ag-center-cols-container .ag-row[row-id='${rowId}'] [col-id='${colId}']`)!;
    const ops = () => [1, 2, 3].map((id) => cellOf(id, "c2_op").textContent);
    const values = () => [1, 2, 3].map((id) => cellOf(id, "c2_left").textContent);
    expect(ops(), "없는 칸도 - 로 보인다").toEqual(["-", "-", "-"]);
    expect(container.querySelector('[data-testid="dt-dirty"]'), "채움은 저장 안 한 변경이 아니다").toBeNull();
    const press = async (el: HTMLElement) => {
      await act(async () => {
        el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, buttons: 1 }));
        el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
      });
      await settleGrid(container);
    };
    const sink = () => container.querySelector<HTMLTextAreaElement>('[data-testid="grid-clipboard-sink"]')!;
    const paste = async (on: HTMLElement, text: string) => {
      await act(async () => {
        on.dispatchEvent(new KeyboardEvent("keydown", { key: "v", code: "KeyV", ctrlKey: true, bubbles: true, cancelable: true }));
        const ev = new Event("paste", { bubbles: true, cancelable: true });
        Object.defineProperty(ev, "clipboardData", { value: { getData: () => text } });
        sink().dispatchEvent(ev);
      });
      await settleGrid(container);
    };

    await press(cellOf(1, "c2_op"));
    await paste(cellOf(1, "c2_op"), ">\t900\r\n<\t500\r\nGE\t800\r\n");
    expect(ops()).toEqual([">", "<", ">="]);
    expect(values()).toEqual(["900", "500", "800"]);
    expect(container.querySelector('[data-testid="dt-dirty"]')).not.toBeNull();

    // 3행 OP 를 - 로 되돌리려고 무관 칸을 복사한다 — 복사 글은 보이는 기호 「-」 이고 다시 붙이면 무관이다.
    await act(async () => {
      findButton(container, "되돌리기").click();
    });
    await settleGrid(container);
    expect(ops()).toEqual(["-", "-", "-"]);
    await paste(cellOf(1, "c2_op"), "GT\t900\r\n");
    let copied = "";
    await press(cellOf(2, "c2_op"));
    await act(async () => {
      cellOf(2, "c2_op").dispatchEvent(new KeyboardEvent("keydown", { key: "c", code: "KeyC", ctrlKey: true, bubbles: true, cancelable: true }));
      const ev = new Event("copy", { bubbles: true, cancelable: true });
      Object.defineProperty(ev, "clipboardData", { value: { setData: (t: string, v: string) => { if (t === "text/plain") copied = v; }, getData: () => "" } });
      sink().dispatchEvent(ev);
    });
    await settleGrid(container);
    expect(copied).toBe("-");
    await press(cellOf(1, "c2_op"));
    await paste(cellOf(1, "c2_op"), copied);
    expect(ops()[0]).toBe("-");
    expect(values()[0], "무관이 되면 값도 비운다").toBe("");

    await act(async () => {
      findButton(container, "되돌리기").click();
    });
    await settleGrid(container);
  });

  // 2026-12-02 — 칸을 누르면 편집이 열리지만(singleClickEdit) 아직 손대지 않았으면 엑셀처럼 Shift+화살표·Cmd+C 가 칸 키다.
  it("칸을 누르고 바로 Shift+↓·Shift+→ 로 범위를 고르고 Cmd+C 로 복사해 다른 행에 붙인다", async () => {
    await renderCard(draftView("e2e_mdm_steward"));
    const cellOf = (rowId: number, colId: string) =>
      container.querySelector<HTMLElement>(`.ag-center-cols-container .ag-row[row-id='${rowId}'] [col-id='${colId}']`)!;
    const keyOn = async (el: Element, key: string, init: KeyboardEventInit = {}) => {
      await act(async () => {
        el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
      });
      await settleGrid(container);
    };
    const start = cellOf(1, "c4_val");
    await act(async () => {
      start.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, buttons: 1 }));
      start.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
      start.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    await settleGrid(container);
    const editor = cellOf(1, "c4_val").querySelector("input");
    expect(editor, "누르면 편집이 열린다").not.toBeNull();
    await keyOn(editor!, "ArrowDown", { shiftKey: true });
    expect(container.querySelector(".ag-cell-inline-editing"), "편집을 취소한다").toBeNull();
    await keyOn(cellOf(1, "c4_val"), "ArrowRight", { shiftKey: true });
    const ranged = Array.from(container.querySelectorAll(".ag-center-cols-container .cm-grid-range-cell")).map(
      (el) => `${el.closest(".ag-row")!.getAttribute("row-id")}:${el.getAttribute("col-id")}`,
    );
    expect(ranged.sort()).toEqual(["1:c4_val", "1:c5_val", "2:c4_val", "2:c5_val"]);
    let copied = "";
    await act(async () => {
      cellOf(1, "c4_val").dispatchEvent(new KeyboardEvent("keydown", { key: "c", code: "KeyC", metaKey: true, bubbles: true, cancelable: true }));
      const ev = new Event("copy", { bubbles: true, cancelable: true });
      Object.defineProperty(ev, "clipboardData", { value: { setData: (t: string, v: string) => { if (t === "text/plain") copied = v; }, getData: () => "" } });
      container.querySelector('[data-testid="grid-clipboard-sink"]')!.dispatchEvent(ev);
    });
    await settleGrid(container);
    expect(copied).toBe("A\t1.05\nB\t1.00");
    expect(container.querySelector('[data-testid="dt-dirty"]'), "복사만으로는 바뀌지 않는다").toBeNull();
  });

  it("여러 칸 Delete 로 OP·값을 함께 지우면 그 칸은 무관이 된다(D-163)", async () => {
    await renderCard(draftView("e2e_mdm_steward"));
    const cellOf = (rowId: number, colId: string) =>
      container.querySelector<HTMLElement>(`.ag-center-cols-container .ag-row[row-id='${rowId}'] [col-id='${colId}']`)!;
    await act(async () => {
      cellOf(1, "c2_op").dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, buttons: 1 }));
      cellOf(1, "c2_left").dispatchEvent(new MouseEvent("mousemove", { bubbles: true, cancelable: true, button: 0, buttons: 1 }));
      cellOf(1, "c2_left").dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
    });
    await settleGrid(container);
    if (container.querySelector(".ag-cell-inline-editing")) {
      await act(async () => {
        container.querySelector(".ag-cell-inline-editing")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      await settleGrid(container);
    }
    await act(async () => {
      cellOf(1, "c2_op").dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true, cancelable: true }));
    });
    await settleGrid(container);
    expect([cellOf(1, "c2_op").textContent, cellOf(1, "c2_left").textContent]).toEqual(["-", ""]);
    await act(async () => {
      findButton(container, "표 저장").click();
    });
    await flush();
    const body = saveBodies[0] as { grids: { rows: { rows: Array<{ rowId: number; cells: string }> } } };
    expect(JSON.parse(body.grids.rows.rows.find((r) => r.rowId === 1)!.cells)["2"]).toEqual({ op: "NA" });
  });

  // 2026-12-02 — 칸을 누르면 편집이 열린다(singleClickEdit). 그 편집기에 엑셀 여러 칸 글을 붙이면 편집을 취소하고 그 칸부터 범위 붙여넣기 한다.
  it("편집기가 열린 칸(코드 콤보)에 엑셀 2x2 를 붙여도 편집기에 들어가지 않고 그 칸부터 칸이 바뀐다 — 한 칸 글은 편집기 몫", async () => {
    const vars = SAMPLE_VARS.map((v) => (v.varId === 4 ? { ...v, maruCodeId: "GRD_CD", domainId: 9 } : v));
    const codeOptions = { 4: [{ code: "A", name: "A급" }, { code: "S", name: "특급" }, { code: "T", name: null }] };
    await renderCard(draftView("e2e_mdm_steward", "e2e_mdm_steward", { vars, codeOptions }));
    const cellOf = (rowId: number, colId: string) =>
      container.querySelector<HTMLElement>(`.ag-center-cols-container .ag-row[row-id='${rowId}'] [col-id='${colId}']`)!;
    const start = cellOf(1, "c4_val");
    await act(async () => {
      start.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      start.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      start.focus();
      start.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await flush();
    await settleGrid(container);
    const input = cellOf(1, "c4_val").querySelector("input")!;
    expect(input, "편집기").not.toBeNull();
    const pasteInto = async (text: string) => {
      const ev = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(ev, "clipboardData", { value: { getData: () => text } });
      await act(async () => {
        input.dispatchEvent(ev);
      });
      await settleGrid(container);
      return ev.defaultPrevented;
    };
    expect(await pasteInto("Q\r\n"), "한 칸 글은 막지 않는다").toBe(false);
    expect(cellOf(1, "c4_val").querySelector("input"), "편집이 이어진다").not.toBeNull();
    expect(visibleText(container)).not.toContain("저장 안 한 변경");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Z9");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(await pasteInto("S\t2.5\r\nT\t3.5\r\n")).toBe(true);
    expect(container.querySelector(".ag-cell-inline-editing"), "편집을 닫는다").toBeNull();
    expect([cellOf(1, "c4_val").textContent, cellOf(1, "c5_val").textContent, cellOf(2, "c4_val").textContent, cellOf(2, "c5_val").textContent]).toEqual([
      "S",
      "2.5",
      "T",
      "3.5",
    ]);
    expect(container.querySelector('[data-testid="dt-dirty"]')).not.toBeNull();
    await act(async () => {
      findButton(container, "되돌리기").click();
    });
    await settleGrid(container);
    expect([cellOf(1, "c4_val").textContent, cellOf(2, "c5_val").textContent]).toEqual(["A", "1.00"]);
  });

  // D-160 — 1 타입 코드 조건 칸: IN·NOT IN 은 쉼표 목록(조각 단위 거르기·고르기), IN 카테고리는 카테고리 목록.
  it("1 타입 코드 칸 — IN 행은 칩으로 이어 고르고 × 로 하나씩 빼며, IN 카테고리 행은 카테고리를 고른다", async () => {
    const vars = SAMPLE_VARS.map((v) => (v.varId === 3 ? { ...v, maruCodeId: "SURF_CD" } : v));
    const rows = SAMPLE_ROWS.map((r) => (r.rowId === 3 ? { ...r, cells: r.cells.replace('"3":{"op":"NOT_IN","list":["C"]}', '"3":{"op":"CODE_IN","left":"BASE"}') } : r));
    const codeOptions = { 3: [{ code: "A", name: "가" }, { code: "B", name: "나" }, { code: "CC", name: "다" }, { code: "CD", name: "라" }] };
    const codeCates = { 3: [{ code: "BASE", name: "전체" }, { code: "HOT", name: "열연" }] };
    await renderCard(draftView("e2e_mdm_steward", "e2e_mdm_steward", { vars, rows, codeOptions, codeCates }));
    const cellOf = (rowId: number) => container.querySelector<HTMLElement>(`.ag-center-cols-container .ag-row[row-id='${rowId}'] [col-id='c3_left']`)!;
    const open = async (el: HTMLElement) => {
      await act(async () => {
        el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
        el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        el.focus();
        el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      });
      await flush();
    };
    const listed = () => [...document.querySelectorAll('[data-testid="grid-combo-list"] [role="option"]')].map((li) => li.textContent);

    expect(cellOf(1).textContent).toBe("A");
    await open(cellOf(1));
    // 여러 값 칸은 칸 위에 띄운 상자(popup) 안에서 편집한다.
    const box = () => document.querySelector<HTMLElement>('[data-testid="grid-combo-chips"]');
    const input = box()!.querySelector("input")!;
    const chips = () => [...(box()?.querySelectorAll("[data-chip]") ?? [])].map((c) => (c as HTMLElement).dataset.chip);
    expect(chips()).toEqual(["A"]); // 지금 값은 칩으로
    expect(input.value).toBe("");
    expect(listed()).toEqual(["B · 나", "CC · 다", "CD · 라"]); // 이미 고른 A 는 뺀다
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "c");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(listed()).toEqual(["CC · 다", "CD · 라"]);
    await act(async () => {
      // 실제 마우스처럼 mousedown → click. 그리드가 목록 누름을 팝업 밖 누름으로 보면 여기서 편집이 끝나 버린다(2026-12-02).
      const opt = document.querySelector<HTMLElement>('[data-testid="grid-combo-list"] [data-value="CC"]')!;
      opt.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      opt.click();
    });
    expect(box(), "목록을 눌러도 편집 상자는 열려 있다").not.toBeNull();
    expect(chips()).toEqual(["A", "CC"]); // 편집은 이어 간다
    await act(async () => {
      box()!.querySelector<HTMLButtonElement>('[data-chip="A"] button')!.click(); // × 로 하나만 뺀다
    });
    expect(chips()).toEqual(["CC"]);
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    await settleGrid(container);
    expect(box(), "편집이 끝나 띄운 상자가 닫힌다").toBeNull();
    expect(cellOf(1).textContent).toBe("CC");

    expect(cellOf(3).textContent).toBe("BASE");
    await open(cellOf(3));
    expect(listed()).toEqual(["BASE · 전체", "HOT · 열연"]);
    expect(document.querySelector('[data-testid="grid-combo-list"]')!.textContent).not.toContain("무관");
    await act(async () => {
      document.querySelector<HTMLElement>('[data-testid="grid-combo-list"] [data-value="HOT"]')!.click();
    });
    await settleGrid(container);
    expect(cellOf(3).textContent).toBe("HOT");
  });

  it("편집할 수 없는 버전이면 행 추가·표 저장이 꺼진다", async () => {
    await renderCard(draftView("e2e_mdm_steward2"));
    expect(findButton(container, "행 추가").disabled).toBe(true);
    expect(findButton(container, "표 저장").disabled).toBe(true);
  });

  // 기능설계서 「강조」 — 선택 행의 `-` 가 아닌 조건 칸(테두리, cell-emphasis). f7d9c47a 가 고른 행을 표시 행에서 빼며 규칙까지 지웠다.
  // 고른 행은 여전히 표시 행·토큰에 싣지 않는다(Local-Rules §16) — highlightedRowKey 가 이전·새 행 둘만 다시 그릴 때 규칙이 다시 판정한다.
  it("행을 고르면 그 행의 - 가 아닌 조건 칸만 강조하고, 다른 행을 고르면 옮겨 가며 나머지 행은 다시 그리지 않는다", async () => {
    await renderCard(draftView("e2e_mdm_steward"));
    const cell = (rowId: number, colId: string) =>
      container.querySelector<HTMLElement>(`.ag-center-cols-container .ag-row[row-id='${rowId}'] [col-id='${colId}']`);
    const emphasized = (rowId: number, colId: string) => {
      const c = cell(rowId, colId);
      expect(c, `행 ${rowId} ${colId} 칸`).toBeTruthy();
      return c!.classList.contains("cell-emphasis");
    };
    const rowEl = (rowId: number) => container.querySelector(`.ag-center-cols-container .ag-row[row-id='${rowId}']`);
    /** `pick` 동안 DOM 이 바뀐 행 ID — 행 요소가 붙거나 떨어진 행(redrawRows), 행 안 칸 내용이 바뀐 행(렌더러 다시 만들기 등). 고정 열 쪽 행도 센다. */
    const redrawnRows = async (pick: () => Promise<void>): Promise<string[]> => {
      const ids = new Set<string>();
      const rowIdOf = (n: Node) => (n instanceof Element ? n : n.parentElement)?.closest(".ag-row")?.getAttribute("row-id");
      const collect = (records: MutationRecord[]) => {
        for (const r of records) {
          const inside = rowIdOf(r.target);
          if (inside) ids.add(inside);
          for (const n of [...r.addedNodes, ...r.removedNodes]) {
            const id = n instanceof Element && n.matches(".ag-row") ? n.getAttribute("row-id") : null;
            if (id) ids.add(id);
          }
        }
      };
      const mo = new MutationObserver(collect);
      mo.observe(container.querySelector(".ag-root-wrapper")!, { childList: true, subtree: true, characterData: true });
      await pick();
      collect(mo.takeRecords());
      mo.disconnect();
      return [...ids].sort();
    };
    expect(emphasized(3, "c1_op")).toBe(false);
    const untouched = rowEl(2);
    expect(untouched).toBeTruthy();

    // 행 3 을 고르면 행 3 만 다시 그린다(앞서 고른 행 없음).
    const first = await redrawnRows(async () => {
      await act(async () => (container.querySelector("[data-testid='dt-row-3']") as HTMLButtonElement).click());
      await flush();
    });
    expect(first).toEqual(["3"]);
    // 행 3: 두께 GE·표면등급 NOT_IN 은 강조, 폭은 NA 라 강조하지 않는다. 고르지 않은 행 1 은 그대로.
    expect(emphasized(3, "c1_op")).toBe(true);
    expect(emphasized(3, "c1_left")).toBe(true);
    expect(emphasized(3, "c3_op")).toBe(true);
    expect(emphasized(3, "c2_op")).toBe(false);
    expect(emphasized(1, "c1_op")).toBe(false);
    // 결과 열은 조건이 아니다.
    expect(emphasized(3, "c4_val")).toBe(false);

    // 행 1 로 옮기면 이전·새 행(3·1)만 다시 그린다. 고르기에 끼지 않은 행 2·기본 행 4 는 DOM 이 그대로다.
    const second = await redrawnRows(async () => {
      await act(async () => (container.querySelector("[data-testid='dt-row-1']") as HTMLButtonElement).click());
      await flush();
    });
    expect(second).toEqual(["1", "3"]);
    expect(emphasized(1, "c1_op")).toBe(true);
    expect(emphasized(1, "c2_op")).toBe(true);
    expect(emphasized(3, "c1_op")).toBe(false);
    expect(emphasized(3, "c3_op")).toBe(false);
    // 고르기에 끼지 않은 행 2 는 DOM 이 그대로다 — 고를 때마다 표 전체를 다시 그리지 않는다(§16 성능 목표).
    expect(rowEl(2)).toBe(untouched);
  });

  // 2026-11-06 깜박임 — 칸 강조(검사 오류·경고·바뀐 칸)가 바뀔 때마다 표 전체를 redrawRows 하던 것을 없앴다.
  // 행 추가·되돌리기에서 즉시 검사 결과(ALL_NA_ROW)가 바뀌어도 있던 행의 행 요소는 그대로 남아야 한다.
  it("행 추가·되돌리기·행 복사로 검사 표시가 바뀌어도 있던 행은 다시 만들지 않는다", async () => {
    await renderCard(draftView("e2e_mdm_steward"));
    const rowEl = (rowId: number | string) => container.querySelector(`.ag-center-cols-container .ag-row[row-id='${rowId}']`);
    const kept = [1, 2, 3, 4].map((id) => rowEl(id));
    kept.forEach((el, i) => expect(el, `행 ${i + 1}`).toBeTruthy());
    await act(async () => {
      findButton(container, "행 추가").click();
    });
    await flush();
    expect(visibleText(container)).toContain("ALL_NA_ROW");
    const added = rowEl(-1);
    expect(added?.classList.contains("ag-row-inserted")).toBe(true);
    // 새 행의 검사 표시(행 단위 ALL_NA_ROW → 검사 칸 "오류 1")는 그 행을 처음 그릴 때 붙는다.
    expect(added?.querySelector("[col-id='check']")?.textContent).toContain("오류");
    [1, 2, 3, 4].forEach((id, i) => expect(rowEl(id), `행 ${id}`).toBe(kept[i]));
    await act(async () => {
      findButton(container, "되돌리기").click();
    });
    await flush();
    expect(rowEl(-1)).toBeNull();
    [1, 2, 3, 4].forEach((id, i) => expect(rowEl(id), `행 ${id}`).toBe(kept[i]));
    // 행 1 을 복사하면 같은 조건의 새 행이 생겨 원본 행 1 에도 겹침 표시(칸 강조·검사 칸)가 새로 붙는다 — 있던 행의 표시가 바뀌어도 행 요소는 그대로다.
    // 행 고르기는 이전·새 행을 다시 그리므로(위 시험) 고른 뒤의 행 요소를 기준으로 삼는다.
    await act(async () => (container.querySelector("[data-testid='dt-row-1']") as HTMLButtonElement).click());
    await flush();
    const picked = [1, 2, 3, 4].map((id) => rowEl(id));
    const marksOf = (rowId: number) => {
      const el = rowEl(rowId);
      const cls = [...(el?.querySelectorAll(".cell-warning, .cell-light-pink") ?? [])].length;
      return `${el?.querySelector("[col-id='check']")?.textContent ?? ""}#${cls}`;
    };
    const row1Before = marksOf(1);
    await act(async () => findButton(container, "행 복사").click());
    await flush();
    expect(container.querySelectorAll(".ag-center-cols-container .ag-row-inserted")).toHaveLength(1);
    expect(marksOf(1)).not.toBe(row1Before);
    // 복사하면 새 행을 고르므로 행 1 은 강조가 빠지며 다시 그려진다. 고르기에 끼지 않은 행 2·3·기본 행 4 는 그대로다
    // (전에는 칸 강조가 바뀌어 토큰이 바뀌면 표 전체를 다시 그려 이 행들도 새 요소였다).
    [2, 3, 4].forEach((id) => expect(rowEl(id), `행 ${id}`).toBe(picked[id - 1]));
  });

  it("산출 룰은 행 추가 버튼 없이 안내를 보인다", async () => {
    await renderCard(draftView("e2e_mdm_steward", "e2e_mdm_steward", { rule: { ...draftView(null).rule, ruleKind: "DERIVE" } }));
    expect(() => findButton(container, "행 추가")).toThrow();
    expect(visibleText(container)).toContain("산출 룰은 열 설정");
  });
});

// 포털 탭은 화면을 React StrictMode(개발 모드)와 MDM 메타 공급자(MdmMetaProvider) 아래에 그린다. 실제 mdm 포털 탭은 `mdm → mcm` 별칭(MDM_META_TAB_MODULES)으로
// mcm 의 mdmMeta 를 받아 칸 메타가 loading → 카드 있음(또는 없음)으로 바뀐다. 이 시험은 공급자에 module "mdm" 을 직접 주고 404 로 답해
// 같은 loading → 없음 전환을 재현한다(별칭을 거치지 않으므로 응답 내용은 시험이 정한다)
// 새 열 목록마다 칸 메타가 loading → 없음으로 한 번 바뀐다 — 그때 그리드가 같은 열 정의를 다시 넣어, 머리 그룹 칸이 처음 붙는 커밋에서
// `getProvidedColumnGroup of null` 로 화면이 깨졌다(2026-10-03, 열 없는 룰에 첫 열 적용). 그리드 열(그룹 머리·변수 머리·칸)까지 그린다.
describe("DecisionTableCard — 포털 탭(StrictMode·MDM 메타 공급자)에서 열 구조 바꾸기", () => {
  const me = "e2e_mdm_steward";
  let errors: string[] = [];

  function cardProps(view: RuleEditView): RuleEditCardProps {
    return {
      view,
      me: view.me,
      editable: view.editable,
      reload: async () => {},
      selectVer: async () => {},
      notify: () => {},
      runWrite: async (fn) => fn(),
      setDirty: () => {},
      canDo: () => true,
      busy: false,
    };
  }
  /** 열 구조만 바꾼 DRAFT view(행 없음) — 저장·다시 불러오기 뒤 view 와 같은 모양. */
  function structureView(varIds: number[]): RuleEditView {
    return draftView(me, me, {
      vars: SAMPLE_VARS.filter((v) => varIds.includes(v.varId)),
      rows: [],
      baseRows: [],
      varMeta: varIds.map((varId) => ({ varId, resGrp: null, grpCond: null })),
    });
  }
  /** 그리고 메타 묶음 요청(16ms)·404 응답·loading → 없음 전환까지 기다린다. act 가 모은 예외도 errors 로 모은다. */
  async function show(view: RuleEditView) {
    try {
      await act(async () => {
        root!.render(
          createElement(
            StrictMode,
            null,
            createElement(DmesUiProvider, null, createElement(MdmMetaProvider, { module: "mdm" }, createElement(DecisionTableCard, cardProps(view))))
          )
        );
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 60));
      });
    } catch (e) {
      for (const x of e instanceof AggregateError ? e.errors : [e]) errors.push(String((x as Error)?.message ?? x));
    }
  }
  const varHeads = () => [...container.querySelectorAll("[data-testid^='dt-var-header-']")].map((el) => el.getAttribute("data-testid"));
  const groupText = () => [...container.querySelectorAll(".ag-header-group-cell")].map((el) => visibleText(el)).join(" ");

  beforeEach(() => {
    installDomStorage();
    resetMdmMetaStore();
    errors = [];
    globalThis.fetch = vi.fn(async () => jsonResponse({}, 404)) as typeof fetch;
    delete (globalThis as Record<string, unknown>)[RBAC_STORE_KEY];
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container, { onUncaughtError: (e) => errors.push(String((e as Error)?.message ?? e)) });
  });
  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    root = null;
    container?.remove();
    globalThis.fetch = originalFetch;
  });

  it("열이 없던 룰에 조건·결과 열을 처음 적용해도 화면이 깨지지 않고 두 묶음·변수 머리가 보인다", async () => {
    await show(structureView([]));
    expect(varHeads()).toEqual([]);
    await show(structureView([1, 4]));
    expect(errors).toEqual([]);
    expect(varHeads()).toEqual(["dt-var-header-1", "dt-var-header-4"]);
    expect(groupText()).toContain("조건");
    expect(groupText()).toContain("결과");
  });

  it("결과 묶음을 더하고 조건 묶음을 지워도(열 구조 바꾸기) 화면이 깨지지 않는다", async () => {
    await show(structureView([1]));
    expect(groupText()).not.toContain("결과");
    await show(structureView([1, 4, 5]));
    expect(varHeads()).toEqual(["dt-var-header-1", "dt-var-header-4", "dt-var-header-5"]);
    await show(structureView([4, 5]));
    expect(varHeads()).toEqual(["dt-var-header-4", "dt-var-header-5"]);
    expect(groupText()).not.toContain("조건");
    expect(errors).toEqual([]);
  });

  it("고른 행의 조건 칸 강조(cell-emphasis)는 메타 응답 뒤에도 남고 다른 행으로 옮겨 간다", async () => {
    await show(draftView(me));
    const emphasized = (rowId: number, colId: string) => {
      const c = container.querySelector<HTMLElement>(`.ag-center-cols-container .ag-row[row-id='${rowId}'] [col-id='${colId}']`);
      expect(c, `행 ${rowId} ${colId} 칸`).toBeTruthy();
      return c!.classList.contains("cell-emphasis");
    };
    await act(async () => (container.querySelector("[data-testid='dt-row-3']") as HTMLButtonElement).click());
    await flush();
    expect(emphasized(3, "c1_op")).toBe(true);
    expect(emphasized(3, "c2_op")).toBe(false);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });
    expect(emphasized(3, "c1_op")).toBe(true);
    await act(async () => (container.querySelector("[data-testid='dt-row-1']") as HTMLButtonElement).click());
    await flush();
    expect(emphasized(1, "c1_op")).toBe(true);
    expect(emphasized(3, "c1_op")).toBe(false);
    expect(errors).toEqual([]);
  });
});

it("허용 값·BOOLEAN 열의 값 칸은 목록에서 고른다 — 조건 Equal 은 맨 앞 빈 줄(무관), 결과 Value 는 무관 없음, 1·2 타입은 글자 입력", () => {
  const noop = () => {};
  const eq = { ...SAMPLE_VARS[1], varId: 21, dispType: "Equal" as const, varName: "ITEM_GRP", label: "품목군", dataType: "STRING" as const, domainId: null, maruCodeId: null };
  const bool = { ...eq, varId: 22, varName: "IS_CR", label: "냉연여부", dataType: "BOOLEAN" as const };
  const res = { ...SAMPLE_VARS[3], varId: 23, varKind: "RESULT" as const, dispType: "Value" as const, varName: "GRADE", dataType: "STRING" as const };
  const meta = [
    { varId: 21, allowList: ["냉연", "도금", "칼라"] },
    { varId: 23, allowList: ["A", "B"] },
  ];
  expect(cellChoices(eq, meta[0], "left")).toEqual({ values: ["", "냉연", "도금", "칼라"], labels: {} });
  expect(cellChoices(bool, undefined, "left")).toEqual({ values: ["", "TRUE", "FALSE"], labels: {} });
  expect(cellChoices(res, meta[1], "val")).toEqual({ values: ["A", "B"], labels: {} });
  expect(cellChoices({ ...eq, dispType: "1" }, meta[0], "left")).toBeNull();
  expect(cellChoices(eq, undefined, "left")).toBeNull();

  const cols = buildTableColumns({ vars: [eq, res], varMeta: meta, editable: true, onEdit: noop, onSelectRow: noop, onDeleteRow: noop });
  const leaf = cols.flatMap((c) => c.children ?? [c]).find((c) => c.key === "c21_left")!;
  expect([leaf.cellEditor, leaf.cellEditorValues]).toEqual(["select", ["", "냉연", "도금", "칼라"]]);
});

it("코드 도메인 변수의 값 칸은 콤보(글자 입력 + 「코드 · 이름」 후보) — 허용 값·BOOLEAN 은 목록 고르기가 먼저, 1 타입은 행 OP 로 후보, 2 타입 구간·무관 줄 없음(D-160)", () => {
  const noop = () => {};
  const eq = { ...SAMPLE_VARS[1], varId: 31, dispType: "Equal" as const, varName: "PROC", label: "공정", dataType: "STRING" as const, domainId: 7, maruCodeId: "PROC_CD" };
  const res = { ...SAMPLE_VARS[3], varId: 32, varKind: "RESULT" as const, dispType: "Value" as const, varName: "NEXT_PROC", dataType: "STRING" as const, domainId: 7, maruCodeId: "PROC_CD" };
  const one = { ...eq, varId: 33, dispType: "1" as const };
  expect(isCodeComboCell(eq, undefined, "left")).toBe(true);
  expect(isCodeComboCell(res, undefined, "val")).toBe(true);
  expect(isCodeComboCell(one, undefined, "left")).toBe(true); // 1 타입 값·목록 칸도(후보는 행 OP 로)
  expect(isCodeComboCell(one, undefined, "op")).toBe(false);
  expect(isCodeComboCell({ ...eq, varId: 34, dispType: "2" }, undefined, "left")).toBe(false); // 2 타입 구간은 글자 입력
  expect(isCodeComboCell({ ...eq, maruCodeId: null }, undefined, "left")).toBe(false);
  expect(isCodeComboCell(eq, { varId: 31, allowList: ["1P"] }, "left")).toBe(false);
  expect(isCodeComboCell({ ...eq, dataType: "BOOLEAN" }, undefined, "left")).toBe(false);
  expect(codeComboOptions([{ code: "1P", name: "PLTCM" }, { code: "82", name: null }])).toEqual([
    { value: "1P", label: "1P · PLTCM" },
    { value: "82", label: "82" },
  ]);

  const options: Record<number, { code: string; name: string }[]> = { 31: [{ code: "1P", name: "PLTCM" }] };
  const cols = buildTableColumns({
    vars: [eq, one, res],
    editable: true,
    onEdit: noop,
    onSelectRow: noop,
    onDeleteRow: noop,
    codeOptionsOf: (varId) => options[varId],
  });
  const leaves = cols.flatMap((c) => c.children ?? [c]).flatMap((c) => c.children ?? [c]);
  const leaf = (key: string) => leaves.find((c) => c.key === key)!;
  expect(leaf("c31_left").cellEditor).toBe("combo");
  expect(leaf("c31_left").cellEditorValueLabels).toBeUndefined(); // 칸에는 코드 그대로
  expect(leaf("c31_left").cellEditorOptionsGetter!({})).toEqual([{ value: "1P", label: "1P · PLTCM" }]);
  // 후보는 편집을 열 때 읽는다 — 열을 다시 만들지 않아도 새 목록이 보인다.
  options[31] = [{ code: "82", name: "2CGL" }];
  expect(leaf("c31_left").cellEditorOptionsGetter!({})).toEqual([{ value: "82", label: "82 · 2CGL" }]);
  expect(leaf("c32_val").cellEditor).toBe("combo");
  expect(leaf("c32_val").cellEditorOptionsGetter!({})).toEqual([]);
  expect(leaf("c33_left").cellEditor).toBe("combo");
  expect(leaf("c33_op").cellEditor).toBe("select");
  // 1 타입 칸 후보는 편집을 열 때 그 행의 OP 로 고른다.
  const rowWith = (op: string) => ({ __row: { cells: { 33: { op } } } });
  options[33] = [{ code: "82", name: "2CGL" }];
  expect(leaf("c33_left").cellEditorOptionsGetter!(rowWith("EQ"))).toEqual([{ value: "82", label: "82 · 2CGL" }]);
  expect(leaf("c33_left").cellEditorOptionsGetter!(rowWith("CONTAINS"))).toEqual([]);
  expect(leaf("c33_left").cellEditorComboTokens).toBeTypeOf("function");
  const tokensOf = leaf("c33_left").cellEditorComboTokens as (row: Record<string, unknown>) => boolean;
  expect([tokensOf(rowWith("IN")), tokensOf(rowWith("NOT_IN")), tokensOf(rowWith("EQ"))]).toEqual([true, true, false]);

  const codes = [{ code: "1P", name: "PLTCM" }];
  const cates = [{ code: "BASE", name: "전체" }];
  const pick = (op: string | undefined) => codeCellCandidates(one, op, codes, cates);
  expect(pick("EQ")).toEqual({ options: [{ value: "1P", label: "1P · PLTCM" }], tokens: false });
  expect(pick("NE").tokens).toBe(false);
  expect(pick("IN")).toEqual({ options: [{ value: "1P", label: "1P · PLTCM" }], tokens: true });
  expect(pick("NOT_IN").tokens).toBe(true);
  expect(pick("CODE_IN")).toEqual({ options: [{ value: "BASE", label: "BASE · 전체" }], tokens: false });
  for (const op of ["CONTAINS", "INSTR", "NA", undefined]) expect(pick(op).options).toEqual([]);
  // Equal·결과 Value 칸은 OP 와 무관하게 코드 하나.
  expect(codeCellCandidates(eq, undefined, codes, cates)).toEqual({ options: [{ value: "1P", label: "1P · PLTCM" }], tokens: false });

  // 후보 함수를 주지 않는 표(값 테스트 결과 표 등)는 글자 입력 그대로.
  const plain = buildTableColumns({ vars: [eq], editable: true, onEdit: noop, onSelectRow: noop, onDeleteRow: noop });
  expect(plain.flatMap((c) => c.children ?? [c]).find((c) => c.key === "c31_left")!.cellEditor).toBeUndefined();
});
