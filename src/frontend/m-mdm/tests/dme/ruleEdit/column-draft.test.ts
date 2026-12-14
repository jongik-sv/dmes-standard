// TSK-08-03 design §3.2 — 열 설정 초안(순수 함수). 줄별 검사표·알림 3종·원자 적용·seq 이동 경계·초안 dirty 차단.
// 서버 RuleColumnsService 의 검사 목록과 같은 목록인지는 마지막 describe 가 Java 소스와 대조한다(수용 1).
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  COLUMN_RULES,
  applyColumnDraft,
  fitsDispType,
  checkColumnDraft,
  columnDragBlocked,
  columnDraftStorageKey,
  draftFromView,
  exprsOf,
  hitPolicyColumnConflicts,
  isColumnDraftDirty,
  reorderColumns,
  newColumn,
  parsedKey,
  patchColumn,
  tableSaveBlocked,
  type ColumnDraftContext,
  type ColumnDraftRow,
} from "../../../pages/dme/ruleEdit/sections/columns/column-draft";
import type { RuleEditView, VarCandidate } from "../../../pages/dme/ruleEdit/types";
import { SAMPLE_VARS, draftView } from "./fixtures";

const CANDIDATES: VarCandidate[] = [
  { name: "COIL_THK", label: "두께", kind: "COLUMN" },
  { name: "COIL_WID", label: "폭", kind: "COLUMN" },
  { name: "SURF_GRD", label: "표면등급", kind: "COLUMN" },
  { name: "TOP_RESIN_CD", label: "상면수지", kind: "COLUMN" },
  { name: "PREV_GRADE", label: "앞 룰", kind: "RULE_RESULT" },
];

function ctxOf(view: RuleEditView, over: Partial<ColumnDraftContext> = {}): ColumnDraftContext {
  return {
    ruleKind: view.rule.ruleKind,
    hitPolicy: "FIRST",
    candidates: CANDIDATES,
    baseline: draftFromView(view),
    storedRows: view.rows,
    parsed: {},
    ...over,
  };
}

const view = () => draftView("e2e_mdm_steward");
const load = () => draftFromView(view());

function edit(rows: ColumnDraftRow[], key: string, patch: Partial<ColumnDraftRow>): ColumnDraftRow[] {
  return rows.map((r) => (r.key === key ? { ...r, ...patch } : r));
}
const keyOf = (rows: ColumnDraftRow[], name: string) => rows.find((r) => r.varName === name)!.key;
const codes = (rows: ColumnDraftRow[], ctx: ColumnDraftContext) =>
  checkColumnDraft(rows, ctx).rejects.map((c) => c.code);

describe("draftFromView", () => {
  it("조건 열 다음에 결과 열, 각 묶음은 seq 순이고 저장 원값(도메인)을 싣는다", () => {
    const v = { ...view(), varMeta: [{ varId: 1, domainId: null, dataType: null }] };
    const rows = draftFromView(v);
    expect(rows.map((r) => r.varName)).toEqual(["COIL_THK", "COIL_WID", "SURF_GRD", "QLTY_GRD", "PRC_FCT"]);
    expect(rows[0].domainId).toBeNull();
  });

  it("산출 룰 결과 열은 첫 NORMAL 행의 결과 식을 초안 expr 로 가져온다", () => {
    const v = draftView("e2e_mdm_steward", "e2e_mdm_steward", {
      rule: { ...draftView(null).rule, ruleKind: "DERIVE" },
      vars: [{ ...SAMPLE_VARS[3], dispType: "Expression", varId: 1, seq: 1, varName: "WGT" }],
      rows: [{ rowId: 1, seq: 1, rowKind: "NORMAL", cells: '{"1":{"expr":"A * 2","ast":{}}}', note: null }],
    });
    expect(draftFromView(v)[0].expr).toBe("A * 2");
  });

  it("저장된 도메인이 있으면 해석값의 도메인 이름을 표시용으로 싣고, 없으면 null 이다", () => {
    const base = view();
    const v = {
      ...base,
      vars: base.vars.map((x) => (x.varId === 1 ? { ...x, domainId: 10, domainName: "코일 두께", typeSource: "COLUMN" as const } : x)),
      varMeta: [
        { varId: 1, domainId: 10, dataType: null },
        { varId: 2, domainId: null, dataType: null },
      ],
    };
    const rows = draftFromView(v);
    expect(rows[0]).toMatchObject({ domainId: 10, domainName: "코일 두께" });
    expect(rows[1].domainName).toBeNull();
  });
});

describe("줄별 검사표 — 거부(서버와 같은 목록)", () => {
  it("값 타입 없는 프로그램 변수는 거부하고, 사전 컬럼·앞 룰 결과 이름이면 허용한다", () => {
    const rows = load();
    const ctx = ctxOf(view());
    expect(codes(rows, ctx)).toEqual([]);
    const prog = edit(rows, keyOf(rows, "COIL_WID"), { varName: "MY_PROG_VAR" });
    expect(codes(prog, ctx)).toContain("PROG_TYPE");
    expect(codes(edit(prog, keyOf(prog, "MY_PROG_VAR"), { dataType: "NUMBER" }), ctx)).not.toContain("PROG_TYPE");
    expect(codes(edit(rows, keyOf(rows, "COIL_WID"), { varName: "PREV_GRADE" }), ctx)).not.toContain("PROG_TYPE");
  });

  it("결과 열은 도메인 또는 기본 타입이 필수다", () => {
    const rows = load();
    const bad = edit(rows, keyOf(rows, "QLTY_GRD"), { dataType: null, domainId: null });
    expect(codes(bad, ctxOf(view()))).toContain("RESULT_TYPE_REQUIRED");
  });

  it("Expression 조건 열은 변수 칸을 비우고 표시명만 필수다", () => {
    const rows = edit(load(), keyOf(load(), "COIL_WID"), { dispType: "Expression", varName: "", label: "" });
    expect(codes(rows, ctxOf(view()))).toEqual(["EXPR_LABEL"]);
    const labeled = edit(load(), keyOf(load(), "COIL_WID"), { dispType: "Expression", varName: "", label: "폭 확인" });
    expect(codes(labeled, ctxOf(view()))).toEqual([]);
    const named = edit(load(), keyOf(load(), "COIL_WID"), { dispType: "Expression", varName: "COIL_WID * 2", label: "폭 확인" });
    expect(codes(named, ctxOf(view()))).toEqual(["EXPR_NAME_EMPTY"]);
  });

  it("변수 칸에는 이름만 받는다(식·숫자 시작·한글 거부)", () => {
    const rows = load();
    for (const bad of ["COIL_WGT * 1000 / COIL_WID", "1ST", "두께", "A-B"]) {
      const r = edit(rows, keyOf(rows, "COIL_WID"), { varName: bad, dataType: "NUMBER" });
      expect(codes(r, ctxOf(view())), bad).toContain("NAME_FORMAT");
    }
    expect(codes(edit(rows, keyOf(rows, "COIL_WID"), { varName: "UNIT_WID_WGT", dataType: "NUMBER" }), ctxOf(view()))).toEqual([]);
  });

  it("Expression 조건 열이 되면 변수 칸을 비우고, 요청에도 변수를 싣지 않으며, 조건 열에는 식 칸이 없다", () => {
    const rows = load();
    const key = keyOf(rows, "COIL_WID");
    const changed = rows.map((r) => (r.key === key ? patchColumn(r, { dispType: "Expression", label: "폭 확인" }) : r));
    const row = changed.find((r) => r.key === key)!;
    expect(row.varName).toBe("");
    expect(exprsOf(row)).toEqual([]);
    expect(patchColumn(rows.find((r) => r.varName === "QLTY_GRD")!, { dispType: "Expression" }).varName).toBe("QLTY_GRD");

    const res = applyColumnDraft(changed, ctxOf(view()));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const line = res.request.find((l) => l.varId === row.varId)!;
    expect(line).not.toHaveProperty("varName");
    expect(line).toMatchObject({ dispType: "Expression", label: "폭 확인" });
    expect(res.notices.find((x) => x.kind === "CELLS_CLEARED")).toMatchObject({ varName: "폭 확인", naFill: true });
  });

  it("결과 변수명은 버전 안에서 유일하다", () => {
    const rows = load();
    const dup = edit(rows, keyOf(rows, "PRC_FCT"), { varName: "QLTY_GRD" });
    expect(codes(dup, ctxOf(view()))).toContain("RESULT_NAME_DUP");
  });

  it("변수명 _ 접두·EvalEx 상수·EVAL_TS 는 예약어로 거부한다(대소문자 무시)", () => {
    const rows = load();
    for (const bad of ["_X", "true", "PI", "eval_ts", "DT_FORMAT_LOCAL_DATE"]) {
      const r = edit(rows, keyOf(rows, "COIL_WID"), { varName: bad, dataType: "NUMBER" });
      expect(codes(r, ctxOf(view())), bad).toContain("RESERVED_NAME");
    }
  });

  it("표시 타입은 조건 Equal·1·2·Expression, 결과 Value·Expression 만 허용한다", () => {
    const rows = load();
    expect(codes(edit(rows, keyOf(rows, "COIL_THK"), { dispType: "Value" }), ctxOf(view()))).toContain("DISP_TYPE");
    expect(codes(edit(rows, keyOf(rows, "QLTY_GRD"), { dispType: "2" }), ctxOf(view()))).toContain("DISP_TYPE");
  });

  it("그룹은 결과 열에만, 집계·순위는 적중 정책에 맞을 때만", () => {
    const rows = load();
    const ctx = ctxOf(view());
    expect(codes(edit(rows, keyOf(rows, "COIL_THK"), { resGrp: "G" }), ctx)).toContain("GRP_RESULT_ONLY");
    expect(codes(edit(rows, keyOf(rows, "QLTY_GRD"), { collectAgg: "SUM" }), ctx)).toContain("AGG_COLLECT");
    expect(codes(edit(rows, keyOf(rows, "QLTY_GRD"), { prioList: ["A"] }), ctx)).toContain("PRIO_PRIORITY");
    expect(codes(edit(rows, keyOf(rows, "QLTY_GRD"), { collectAgg: "SUM" }), ctxOf(view(), { hitPolicy: "COLLECT" }))).not.toContain("AGG_COLLECT");
  });

  it("식이 없는 이름·구분 오류도 거부한다", () => {
    const rows = load();
    expect(codes(edit(rows, keyOf(rows, "COIL_THK"), { varName: "" }), ctxOf(view()))).toContain("NAME_REQUIRED");
    expect(codes(edit(rows, keyOf(rows, "COIL_THK"), { varKind: "X" as never }), ctxOf(view()))).toContain("KIND");
  });
});

/** BASE_SPD_LKP 모양 — 그룹 BASE_SPD 결과 열 3개. */
function groupedView(): RuleEditView {
  const res = (varId: number, seq: number, name: string) => ({
    ...SAMPLE_VARS[3],
    varId,
    seq,
    varName: name,
    label: name,
    dataType: "NUMBER" as const,
  });
  return draftView("e2e_mdm_steward", "e2e_mdm_steward", {
    vars: [SAMPLE_VARS[0], res(10, 1, "SPD_A"), res(11, 2, "SPD_B"), res(12, 3, "SPD_C")],
    rows: [],
    baseRows: [],
    varMeta: [
      { varId: 1 },
      { varId: 10, resGrp: "BASE_SPD", grpCond: "TOP_RESIN_CD == \"A\"", dataType: "NUMBER" },
      { varId: 11, resGrp: "BASE_SPD", grpCond: "TOP_RESIN_CD == \"B\"", dataType: "NUMBER" },
      { varId: 12, resGrp: "BASE_SPD", grpCond: null, dataType: "NUMBER" },
    ],
  });
}

describe("결과 열 그룹 검사(불변 5)", () => {
  const gv = groupedView();
  const rows = () => draftFromView(gv);
  const ctx = (over: Partial<ColumnDraftContext> = {}) => ctxOf(gv, over);

  it("정상 그룹은 통과한다", () => {
    expect(codes(rows(), ctx())).toEqual([]);
  });

  it("FIRST·UNIQUE 밖 적중 정책은 거부한다", () => {
    for (const hit of ["PRIORITY", "COLLECT", "ANY"] as const) {
      expect(codes(rows(), ctx({ hitPolicy: hit })), hit).toContain("GRP_POLICY");
    }
    expect(codes(rows(), ctx({ hitPolicy: "UNIQUE" }))).toEqual([]);
  });

  it("그룹 열이 2개 미만이면 거부한다", () => {
    const r = edit(rows(), keyOf(rows(), "SPD_B"), { resGrp: "" , grpCond: ""});
    const r2 = edit(r, keyOf(r, "SPD_C"), { resGrp: "", grpCond: "" });
    expect(codes(r2, ctx())).toContain("GRP_MIN2");
  });

  it("그룹 안 데이터 타입이 다르면 거부한다", () => {
    const r = edit(rows(), keyOf(rows(), "SPD_B"), { domainId: null, dataType: "STRING" });
    expect(codes(r, ctx())).toContain("GRP_TYPE");
  });

  it("기본 열(열 조건 없음)은 하나뿐이고 그룹의 마지막이어야 한다", () => {
    const first = edit(rows(), keyOf(rows(), "SPD_A"), { grpCond: "" });
    expect(codes(first, ctx())).toContain("GRP_DEFAULT_ONE");
    const notLast = edit(edit(rows(), keyOf(rows(), "SPD_C"), { grpCond: 'X == "Z"' }), keyOf(rows(), "SPD_A"), { grpCond: "" });
    expect(codes(notLast, ctx())).toContain("GRP_DEFAULT_LAST");
  });

  it("그룹 이름이 그룹 밖 결과 변수명과 같으면 거부한다", () => {
    const r = [...rows(), { ...newColumn("RESULT", "n1"), varName: "BASE_SPD", dataType: "NUMBER" as const }];
    expect(codes(r, ctx())).toContain("GRP_NAME_CLASH");
  });

  it("그룹 아닌 열의 열 조건은 거부한다", () => {
    const r = edit(rows(), keyOf(rows(), "SPD_A"), { resGrp: "", grpCond: 'X == "1"' });
    expect(codes(r, ctx())).toContain("GRP_COND_NO_GROUP");
  });

  it("열 조건의 참조 변수는 서버 파싱 결과(refVars)로 컬럼 사전·앞 룰 결과 여부를 본다 — 화면이 식을 파싱하지 않는다", () => {
    const text = 'PROG_ONLY == "A"';
    const parsed = { [parsedKey("RULE_GRP_COND", text)]: { refVars: ["PROG_ONLY"] } };
    const r = edit(rows(), keyOf(rows(), "SPD_A"), { grpCond: text });
    expect(codes(r, ctx({ parsed }))).toContain("GRP_COND_REF");
    const ok = { [parsedKey("RULE_GRP_COND", text)]: { refVars: ["TOP_RESIN_CD"] } };
    expect(codes(r, ctx({ parsed: ok }))).not.toContain("GRP_COND_REF");
    // 아직 서버 파싱 결과가 없으면 화면은 판정하지 않는다(서버가 저장 때 기준).
    expect(codes(r, ctx({ parsed: {} }))).not.toContain("GRP_COND_REF");
    // 파싱 오류는 서버 오류 문구 그대로 거부 사유가 된다.
    const err = { [parsedKey("RULE_GRP_COND", text)]: { error: "식을 파싱할 수 없습니다" } };
    expect(codes(r, ctx({ parsed: err }))).toContain("EXPR_PARSE");
  });
});

describe("산출(DERIVE) 룰 검사(불변 4)", () => {
  const derive = (): RuleEditView => {
    const res = (varId: number, seq: number, name: string) => ({
      ...SAMPLE_VARS[3],
      varId,
      seq,
      varName: name,
      dispType: "Expression" as const,
      dataType: "NUMBER" as const,
    });
    return draftView("e2e_mdm_steward", "e2e_mdm_steward", {
      rule: { ...draftView(null).rule, ruleKind: "DERIVE" },
      vars: [res(1, 1, "VOL"), res(2, 2, "WGT")],
      rows: [{ rowId: 1, seq: 1, rowKind: "NORMAL", cells: '{"1":{"expr":"A * B"},"2":{"expr":"VOL * 7.85"}}', note: null }],
      baseRows: [],
      varMeta: [{ varId: 1, dataType: "NUMBER" }, { varId: 2, dataType: "NUMBER" }],
    });
  };
  const dctx = (v: RuleEditView, parsed: ColumnDraftContext["parsed"]) => ctxOf(v, { hitPolicy: null, parsed });

  it("앞 순서 결과 참조는 허용하고 자기 자신·뒤 순서 참조는 거부한다(서버 파싱 refVars 기준)", () => {
    const v = derive();
    const rows = draftFromView(v);
    const parsedOf = (refs: Record<string, string[]>) =>
      Object.fromEntries(Object.entries(refs).map(([t, r]) => [parsedKey("RULE_RESULT_EXPR", t), { refVars: r }]));
    expect(codes(rows, dctx(v, parsedOf({ "A * B": ["A", "B"], "VOL * 7.85": ["VOL"] })))).toEqual([]);
    const selfRef = edit(rows, keyOf(rows, "VOL"), { expr: "VOL + 1" });
    expect(codes(selfRef, dctx(v, parsedOf({ "VOL + 1": ["VOL"], "VOL * 7.85": ["VOL"] })))).toContain("DERIVE_SELF_REF");
    const later = edit(rows, keyOf(rows, "VOL"), { expr: "WGT / 2" });
    expect(codes(later, dctx(v, parsedOf({ "WGT / 2": ["WGT"], "VOL * 7.85": ["VOL"] })))).toContain("DERIVE_SELF_REF");
  });

  it("산출 룰에 조건 열을 두거나 결과 열이 Expression 이 아니거나 결과 식을 둘 행이 없으면 거부한다", () => {
    const v = derive();
    const rows = draftFromView(v);
    expect(codes([...rows, { ...newColumn("COND", "n1"), varName: "X", dataType: "NUMBER" as const }], dctx(v, {}))).toContain("DERIVE_NO_COND");
    expect(codes(edit(rows, keyOf(rows, "VOL"), { dispType: "Value" }), dctx(v, {}))).toContain("DERIVE_EXPR_ONLY");
    expect(codes(rows, ctxOf({ ...v, rows: [] }, { hitPolicy: null, storedRows: [], parsed: {} }))).toContain("DERIVE_NO_ROWS");
  });

  it("결과 식은 산출 룰에서만 둘 수 있다", () => {
    const rows = load();
    expect(codes(edit(rows, keyOf(rows, "QLTY_GRD"), { expr: "1 + 1" }), ctxOf(view()))).toContain("EXPR_DERIVE_ONLY");
  });
});

describe("원자 적용(불변 2)과 알림 3종(불변 8)", () => {
  it("거부 줄이 하나라도 있으면 요청 본문을 만들지 않는다", () => {
    const rows = load();
    const bad = edit(rows, keyOf(rows, "COIL_WID"), { varName: "MY_PROG_VAR" });
    const res = applyColumnDraft(bad, ctxOf(view()));
    expect(res.ok).toBe(false);
    expect(res).not.toHaveProperty("request");
    if (!res.ok) expect(res.rejects.map((c) => c.code)).toContain("PROG_TYPE");
  });

  it("검사를 통과하면 새 열은 임시 음수 ID·기존 열은 원래 var_id 로 보내고 빈 칸은 뺀다", () => {
    const rows = [...load(), { ...newColumn("RESULT", "n1"), varName: "NEW_RES", label: "새 결과", dataType: "STRING" as const }];
    const res = applyColumnDraft(rows, ctxOf(view()));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const fresh = res.request.find((r) => r.varName === "NEW_RES")!;
    expect(fresh.varId).toBeLessThan(0);
    expect(fresh).not.toHaveProperty("resGrp");
    expect(fresh.deleted).toBeUndefined();
    expect(res.request.find((r) => r.varName === "COIL_THK")!.varId).toBe(1);
    expect(res.request.map((r) => r.varName)).toEqual(["COIL_THK", "COIL_WID", "SURF_GRD", "QLTY_GRD", "PRC_FCT", "NEW_RES"]);
    expect(res.notices).toEqual([{ kind: "NEW_COL", varName: "NEW_RES", count: 0 }]);
  });

  it("1 → Equal 은 새 타입에 맞지 않는 칸 수만 알린다(GT 2칸, 무관 1칸은 남는다)", () => {
    const rows = load();
    const changed = edit(rows, keyOf(rows, "COIL_WID"), { dispType: "Equal" });
    const res = applyColumnDraft(changed, ctxOf(view()));
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.notices).toEqual([{ kind: "CELLS_CLEARED", varName: "COIL_WID", count: 2, partial: true }]);
  });

  it("1 → 2 처럼 모든 칸이 새 타입에 맞으면 알림이 없다", () => {
    const rows = load();
    const res = applyColumnDraft(edit(rows, keyOf(rows, "COIL_WID"), { dispType: "2" }), ctxOf(view()));
    expect(res.ok && res.notices).toEqual([]);
  });

  it("fitsDispType — Equal 은 = · 무관, 1 은 구간 op 밖, 2 는 모두, Expression·op 없는 칸은 아니다", () => {
    expect(fitsDispType("Equal", { op: "EQ", left: "4" })).toBe(true);
    expect(fitsDispType("Equal", { op: "NA" })).toBe(true);
    expect(fitsDispType("Equal", { op: "IS_NULL" })).toBe(false);
    expect(fitsDispType("1", { op: "IN", list: ["A"] })).toBe(true);
    expect(fitsDispType("1", { op: "<= 변수 <", left: "1", right: "2" })).toBe(false);
    expect(fitsDispType("2", { op: "<= 변수 <", left: "1", right: "2" })).toBe(true);
    expect(fitsDispType("Expression", { op: "NA" })).toBe(false);
    expect(fitsDispType("1", { expr: "A > 1" })).toBe(false);
  });

  it("조건 변수를 바꾼 열도 셀을 비우지만 변수명이 같으면 알림이 없다", () => {
    const rows = load();
    const renamed = edit(rows, keyOf(rows, "COIL_WID"), { varName: "COIL_LEN" });
    const res = applyColumnDraft(renamed, ctxOf(view(), { candidates: [...CANDIDATES, { name: "COIL_LEN", kind: "COLUMN" }] }));
    expect(res.ok && res.notices.map((n) => n.kind)).toEqual(["CELLS_CLEARED"]);
    const same = applyColumnDraft(edit(rows, keyOf(rows, "COIL_WID"), { label: "폭2" }), ctxOf(view()));
    expect(same.ok && same.notices).toEqual([]);
  });

  it("삭제한 열은 삭제 알림(셀 수)을 내고 요청에는 deleted 줄로 원래 칸을 모두 싣는다", () => {
    const rows = load();
    const res = applyColumnDraft(edit(rows, keyOf(rows, "SURF_GRD"), { deleted: true }), ctxOf(view()));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.notices).toEqual([{ kind: "COL_DELETED", varName: "SURF_GRD", count: 3 }]);
    const line = res.request.find((r) => r.varName === "SURF_GRD")!;
    expect(line).toMatchObject({ varId: 3, varKind: "COND", dispType: "1", deleted: true });
  });

  it("새로 만든 뒤 지운 열은 요청에 넣지 않는다", () => {
    const rows = [...load(), { ...newColumn("COND", "n1"), varName: "GONE", dataType: "NUMBER" as const, deleted: true }];
    const res = applyColumnDraft(rows, ctxOf(view()));
    expect(res.ok && res.request.some((r) => r.varName === "GONE")).toBe(false);
  });

  it("삭제 열은 그룹·이름 중복 검사에서 빠진다", () => {
    const rows = load();
    const dupOk = edit(edit(rows, keyOf(rows, "PRC_FCT"), { varName: "QLTY_GRD" }), keyOf(rows, "QLTY_GRD"), { deleted: true });
    expect(codes(dupOk, ctxOf(view()))).not.toContain("RESULT_NAME_DUP");
  });
});

describe("seq 순서(행 끌기)", () => {
  it("행 끌기 순서를 반영하고, 묶음 경계를 넘겨 놓아도 조건 열은 결과 열 앞에 남는다(2026-12-02)", () => {
    const rows = load();
    const k = (n: string) => keyOf(rows, n);
    const names = (rs: typeof rows) => rs.map((r) => r.varName);
    expect(names(reorderColumns(rows, [k("SURF_GRD"), k("COIL_THK"), k("COIL_WID"), k("QLTY_GRD"), k("PRC_FCT")]))).toEqual([
      "SURF_GRD", "COIL_THK", "COIL_WID", "QLTY_GRD", "PRC_FCT",
    ]);
    // 조건 열 COIL_THK 를 결과 열 사이로 끌어도 조건 묶음의 끝에 머문다
    expect(names(reorderColumns(rows, [k("COIL_WID"), k("SURF_GRD"), k("QLTY_GRD"), k("COIL_THK"), k("PRC_FCT")]))).toEqual([
      "COIL_WID", "SURF_GRD", "COIL_THK", "QLTY_GRD", "PRC_FCT",
    ]);
    // 순서가 그대로면 변경 없음(dirty 아님)
    expect(isColumnDraftDirty(reorderColumns(rows, rows.map((r) => r.key)), rows)).toBe(false);
  });

  it("삭제 표시된 열도 끈 순서대로 자리를 지킨다(seq 는 배열 순서)", () => {
    const rows = edit(load(), keyOf(load(), "COIL_WID"), { deleted: true });
    const k = (n: string) => keyOf(rows, n);
    const res = reorderColumns(rows, [k("COIL_THK"), k("SURF_GRD"), k("COIL_WID"), k("QLTY_GRD"), k("PRC_FCT")]);
    expect(res.map((r) => r.varName).slice(0, 3)).toEqual(["COIL_THK", "SURF_GRD", "COIL_WID"]);
    expect(res[2].deleted).toBe(true);
  });
});

describe("초안 dirty 와 차단(불변 13)", () => {
  it("baseline 과 같으면 dirty 가 아니고 한 칸이라도 바뀌면 dirty 다", () => {
    const rows = load();
    expect(isColumnDraftDirty(rows, load())).toBe(false);
    expect(isColumnDraftDirty(edit(rows, keyOf(rows, "COIL_THK"), { label: "다른 이름" }), load())).toBe(true);
    expect(isColumnDraftDirty([...rows, newColumn("COND", "n1")], load())).toBe(true);
  });

  it("초안이 dirty 면 표 저장과 열 머리 드래그를 막는다", () => {
    expect(tableSaveBlocked(true)).toBe(true);
    expect(tableSaveBlocked(false)).toBe(false);
    expect(columnDragBlocked(true)).toBe(true);
    expect(columnDragBlocked(false)).toBe(false);
  });

  it("초안 sessionStorage 키는 룰·버전별이다(시안 ST.cd 관례)", () => {
    expect(columnDraftStorageKey("QLTY_GRD_JDG", "2.000")).toBe("mdm-ruleEdit-colDraft:QLTY_GRD_JDG:2.000");
    expect(columnDraftStorageKey("QLTY_GRD_JDG", "1.001")).toBe("mdm-ruleEdit-colDraft:QLTY_GRD_JDG:1.001");
  });

  it("같은 버전은 표기가 달라도 한 키다(D-144 — \"2\" 와 \"2.000\")", () => {
    expect(columnDraftStorageKey("QLTY_GRD_JDG", "2")).toBe(columnDraftStorageKey("QLTY_GRD_JDG", "2.000"));
  });
});

describe("적중 정책 변경과 저장된 열 설정의 어긋남(D-133)", () => {
  const view = (meta: RuleEditView["varMeta"]) => ({ vars: SAMPLE_VARS, varMeta: meta });
  const codesOf = (meta: RuleEditView["varMeta"], hit: "FIRST" | "UNIQUE" | "PRIORITY" | "COLLECT" | "ANY", loaded: "FIRST" | "COLLECT" | "PRIORITY" = "FIRST") =>
    hitPolicyColumnConflicts(view(meta), hit, loaded).map((c) => `${c.code}:${c.key}`);

  it("정책이 그대로면 검사하지 않는다 — 이미 저장된 상태를 표 저장이 새로 막지 않는다", () => {
    expect(codesOf([{ varId: 4, collectAgg: "SUM", prioList: ["A"], resGrp: "G" }], "FIRST", "FIRST")).toEqual([]);
  });

  it("고른 집계(LIST 밖)는 COLLECT 밖으로, 순위는 PRIORITY 밖으로 못 나간다 — 기본 집계 LIST 는 어긋남이 아니다", () => {
    expect(codesOf([{ varId: 4, collectAgg: "SUM" }, { varId: 5, collectAgg: "LIST" }], "FIRST", "COLLECT")).toEqual(["AGG_COLLECT:v4"]);
    expect(codesOf([{ varId: 4, prioList: ["A", "B"] }], "UNIQUE", "PRIORITY")).toEqual(["PRIO_PRIORITY:v4"]);
    expect(codesOf([{ varId: 4, prioList: ["A", "B"] }], "PRIORITY", "FIRST")).toEqual([]);
  });

  it("결과 열 그룹이 있으면 FIRST·UNIQUE 밖으로 못 나가고 문구는 열 설정 검사와 같다", () => {
    const out = hitPolicyColumnConflicts(view([{ varId: 4, resGrp: "G" }, { varId: 5, resGrp: "G" }]), "COLLECT", "FIRST");
    expect(out.map((c) => c.code)).toEqual(["GRP_POLICY"]);
    expect(out[0].message).toBe("결과 열 그룹은 FIRST·UNIQUE 적중 정책에서만 둘 수 있습니다: COLLECT");
    expect(codesOf([{ varId: 4, resGrp: "G" }], "UNIQUE")).toEqual([]);
  });

  it("문구는 서버 표 저장(RuleTableService.policyConflicts)과 같다", () => {
    const java = readFileSync(
      path.resolve(__dirname, "../../../../../backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dme/ruleEdit/service/RuleTableService.java"),
      "utf8",
    );
    for (const code of ["AGG_COLLECT", "PRIO_PRIORITY", "GRP_POLICY"]) {
      expect(java, code).toContain(COLUMN_RULES.find((r) => r.code === code)!.serverMessage);
    }
  });
});

describe("계산식 조건 열(D-161)", () => {
  // 조건 열의 열 조건 = 그 열 값을 계산하는 식. 위쪽 계산식 열·이 룰의 조건 변수·컬럼 사전·앞 룰 결과만 읽는다.
  const calc = (key: string, name: string, grpCond: string, over: Partial<ColumnDraftRow> = {}): ColumnDraftRow => ({
    ...newColumn("COND", key),
    dispType: "Equal",
    varName: name,
    dataType: "STRING",
    grpCond,
    ...over,
  });
  const withCalc = (...cols: ColumnDraftRow[]) => {
    const rows = load();
    const lastCond = rows.map((r) => r.varKind).lastIndexOf("COND");
    return [...rows.slice(0, lastCond + 1), ...cols, ...rows.slice(lastCond + 1)];
  };
  const refs = (text: string, refVars: string[]) => ({ [parsedKey("RULE_GRP_COND", text)]: { refVars } });

  it("값 타입을 선언한 계산식 열은 열 조건을 요청에 싣고 서버 파싱 대상이다", () => {
    const text = 'IF(COIL_THK >= 1, "T", "N")';
    const rows = withCalc(calc("c1", "THK_GRP", text));
    const applied = applyColumnDraft(rows, ctxOf(view(), { parsed: refs(text, ["COIL_THK"]) }));
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const req = applied.request.find((r) => r.varName === "THK_GRP")!;
    expect(req.grpCond).toBe(text);
    expect(req.resGrp).toBeUndefined();
    expect(exprsOf(rows.find((r) => r.key === "c1")!)).toEqual([["RULE_GRP_COND", text]]);
  });

  it("타입 없음·그룹·Expression 열의 계산식은 거부한다(타입 없음은 프로그램 변수 사유보다 앞선다)", () => {
    const untyped = codes(withCalc(calc("c1", "THK_GRP", "STR_LEFT(SURF_GRD, 1)", { dataType: null })), ctxOf(view()));
    expect(untyped).toContain("CALC_TYPE");
    expect(untyped).not.toContain("PROG_TYPE");
    expect(codes(withCalc(calc("c1", "THK_GRP", "X", { resGrp: "G" })), ctxOf(view()))).toContain("GRP_RESULT_ONLY");
    const exprCol = calc("c1", "", "COIL_THK > 1", { dispType: "Expression", label: "두께 확인", dataType: null });
    expect(codes(withCalc(exprCol), ctxOf(view()))).toContain("CALC_EXPR_COLUMN");
  });

  it("표시 타입을 Expression 으로 바꾸면 변수 칸과 열 조건을 비운다", () => {
    const row = patchColumn(calc("c1", "THK_GRP", "X"), { dispType: "Expression" });
    expect(row.varName).toBe("");
    expect(row.grpCond).toBe("");
  });

  it("이름은 컬럼 사전·앞 룰 결과·다른 열 이름과 겹칠 수 없다(대소문자 무시)", () => {
    expect(codes(withCalc(calc("c1", "coil_thk", "COIL_WID * 2")), ctxOf(view()))).toContain("CALC_NAME_DICT");
    expect(codes(withCalc(calc("c1", "prev_grade", "COIL_WID * 2")), ctxOf(view()))).toContain("CALC_NAME_DICT");
    expect(codes(withCalc(calc("c1", "Prc_Fct", "COIL_WID * 2")), ctxOf(view()))).toContain("CALC_NAME_DUP");
  });

  it("참조는 위쪽 계산식 열·조건 변수·사전·앞 룰 결과만 — 자기 자신·뒤 계산식 열·이 룰 결과·모르는 이름은 거부한다", () => {
    const a = calc("a", "A_N", "B_N * 2", { dataType: "NUMBER" });
    const b = calc("b", "B_N", "a_n + COIL_WID + PREV_GRADE", { dataType: "NUMBER" });
    const parsed = { ...refs("B_N * 2", ["B_N"]), ...refs("a_n + COIL_WID + PREV_GRADE", ["a_n", "COIL_WID", "PREV_GRADE"]) };
    const checked = checkColumnDraft(withCalc(a, b), ctxOf(view(), { parsed }));
    expect(checked.byKey.a?.map((c) => c.code)).toContain("CALC_ORDER");
    expect(checked.byKey.b ?? []).toEqual([]);

    const self = calc("s", "S_N", "s_n + 1", { dataType: "NUMBER" });
    expect(codes(withCalc(self), ctxOf(view(), { parsed: refs("s_n + 1", ["s_n"]) }))).toContain("CALC_ORDER");
    const result = calc("r", "R_N", "PRC_FCT * 2", { dataType: "NUMBER" });
    expect(codes(withCalc(result), ctxOf(view(), { parsed: refs("PRC_FCT * 2", ["PRC_FCT"]) }))).toContain("CALC_RESULT_REF");
    const unknown = calc("u", "U_N", "NOPE * 2", { dataType: "NUMBER" });
    expect(codes(withCalc(unknown), ctxOf(view(), { parsed: refs("NOPE * 2", ["NOPE"]) }))).toContain("CALC_REF");
    // 서버 파싱 전이면 참조 판정을 미룬다.
    expect(codes(withCalc(unknown), ctxOf(view()))).not.toContain("CALC_REF");
  });
});

describe("서버 검사 목록과의 대조(수용 1)", () => {
  const javaPath = path.resolve(
    __dirname,
    "../../../../../backend/mdm/lib/src/main/java/com/dongkuk/dmes/mdm/dme/ruleEdit/service/RuleColumnsService.java",
  );
  const java = readFileSync(javaPath, "utf8");

  it("화면 검사 규칙마다 서버 RuleColumnsService 가 같은 문구의 reject 를 갖는다", () => {
    for (const rule of COLUMN_RULES) {
      expect(java, `${rule.code} → ${rule.serverMessage}`).toContain(rule.serverMessage);
    }
  });

  it("서버가 reject 하는 문구는 모두 화면 규칙에 있거나 화면이 다루지 않는다고 명시한 목록에 있다", () => {
    // reject( 인자 전체의 문자열 리터럴을 이어 붙인다(문구가 변수와 이어 붙여져 있다).
    const rejects = [...java.matchAll(/reject\(([^;]*)\);/gs)].map((m) => [...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((l) => l[1]).join("\u0000")).filter((m) => m !== "");
    expect(rejects.length).toBeGreaterThan(20);
    const known = [...COLUMN_RULES.map((r) => r.serverMessage), ...SERVER_ONLY_MESSAGES];
    for (const message of rejects) {
      expect(known.some((k) => message.includes(k) || message.split("\u0000").some((frag) => frag.length > 1 && k.includes(frag))), `화면에 없는 서버 검사: ${message}`).toBe(true);
    }
  });
});

/** 화면 초안이 만들 수 없는 상황이라 화면에는 없고 서버만 지키는 검사(design 검사표 「서버 전용」). */
const SERVER_ONLY_MESSAGES = [
  "이 초안에 없는 var_id 입니다",
  "var_id 가 중복됩니다",
  "산출 룰에는 적중 정책을 두지 않습니다",
  "없는 도메인입니다",
  "결과 열의 값 타입을 확인할 수 없습니다",
  "식을 파싱할 수 없습니다",
  "검사 실패(",
  "없는 마스터 코드입니다",
  "에 없는 카테고리입니다",
];

describe("허용 값(2026-12-02)", () => {
  it("쉼표 목록을 요청에 싣고 비면 칸을 싣지 않는다(서버는 NULL 로 지운다)", () => {
    const rows = edit(load(), keyOf(load(), "QLTY_GRD"), { allowList: ["A", "B", "C"] });
    const applied = applyColumnDraft(rows, ctxOf(view()));
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const req = applied.request.find((r) => r.varName === "QLTY_GRD")!;
    expect(req.allowList).toEqual(["A", "B", "C"]);
    expect(applied.request.find((r) => r.varName === "PRC_FCT")!.allowList).toBeUndefined();
  });

  it("도메인·Expression·BOOLEAN 열, 숫자 아님, 패턴 글자, 값으로 겹침은 거부한다", () => {
    const rows = load();
    const ctx = ctxOf(view());
    const q = keyOf(rows, "QLTY_GRD");
    const p = keyOf(rows, "PRC_FCT");
    expect(codes(edit(rows, q, { allowList: ["A"], domainId: 7 }), ctx)).toContain("ALLOW_DOMAIN");
    expect(codes(edit(rows, q, { allowList: ["A"], dispType: "Expression" }), ctx)).toContain("ALLOW_EXPR");
    expect(codes(edit(rows, q, { allowList: ["TRUE"], dataType: "BOOLEAN" }), ctx)).toContain("ALLOW_BOOLEAN");
    expect(codes(edit(rows, p, { allowList: ["1", "x"] }), ctx)).toContain("ALLOW_NUMBER");
    expect(codes(edit(rows, p, { allowList: ["1", "1.0"] }), ctx)).toContain("ALLOW_DUP");
    expect(codes(edit(rows, q, { allowList: ["A_1"] }), ctx)).toContain("ALLOW_PATTERN");
    expect(codes(edit(rows, q, { allowList: ["A", "B", "C"] }), ctx)).toEqual([]);
  });

  it("저장된 행에 목록 밖 값이 있으면 거부하지 않고 행 수를 경고한다(숫자는 값으로 견준다)", () => {
    const rows = load();
    const ctx = ctxOf(view());
    const q = keyOf(rows, "QLTY_GRD");
    const result = checkColumnDraft(edit(rows, q, { allowList: ["A", "B"] }), ctx);
    expect(result.rejects).toEqual([]);
    expect(result.byKey[q].map((c) => [c.code, c.severity, c.message.includes("1개 행")])).toEqual([["ALLOW_OUT", "WARN", true]]);
    const p = keyOf(rows, "PRC_FCT");
    expect(checkColumnDraft(edit(rows, p, { allowList: ["1.05", "1", "0.98", "0.9"] }), ctx).byKey[p]).toBeUndefined();
  });
});


describe("코드 참조(D-162)", () => {
  it("마스터 코드·카테고리를 요청에 싣고 varMeta 에서 초안을 되살린다", () => {
    const v = view();
    const q4 = v.vars.find((x) => x.varName === "QLTY_GRD")!.varId;
    v.varMeta = [{ varId: q4, dataType: "STRING", refCodeId: "PROC_CD", refCateId: "COATING" }];
    const rows = draftFromView(v);
    const q = rows.find((r) => r.varId === q4)!;
    expect([q.refCodeId, q.refCateId]).toEqual(["PROC_CD", "COATING"]);
    const applied = applyColumnDraft(rows, ctxOf(v));
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const req = applied.request.find((r) => r.varId === q4)!;
    expect([req.refCodeId, req.refCateId]).toEqual(["PROC_CD", "COATING"]);
    expect(applied.request.find((r) => r.varName === "PRC_FCT")!.refCodeId).toBeUndefined();
  });

  it("도메인·허용 값·STRING 아닌 타입·Expression 조건 열과 함께 두거나 카테고리만 두면 거부한다", () => {
    const rows = load();
    const ctx = ctxOf(view());
    const q = keyOf(rows, "QLTY_GRD");
    const p = keyOf(rows, "PRC_FCT");
    expect(codes(edit(rows, q, { refCodeId: "PROC_CD", domainId: 7 }), ctx)).toContain("CODE_DOMAIN");
    expect(codes(edit(rows, q, { refCodeId: "PROC_CD", allowList: ["A"] }), ctx)).toContain("ALLOW_CODE");
    expect(codes(edit(rows, p, { refCodeId: "PROC_CD" }), ctx)).toContain("CODE_TYPE");
    expect(codes(edit(rows, q, { refCateId: "COATING" }), ctx)).toContain("CODE_CATE_ONLY");
    const exprCol = [...rows, { ...rows.find((r) => r.key === q)!, key: "n9", varId: null, varKind: "COND" as const, dispType: "Expression" as const, varName: "", label: "식", refCodeId: "PROC_CD", dataType: null }];
    expect(codes(exprCol, ctx)).toContain("CODE_EXPR");
    // 결과 열은 마스터 코드만으로 값 타입을 선언한 것으로 본다
    expect(codes(edit(rows, q, { refCodeId: "PROC_CD", dataType: null }), ctx)).toEqual([]);
  });
});
