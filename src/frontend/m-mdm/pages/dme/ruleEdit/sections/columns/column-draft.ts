/**
 * 열 설정 초안(TSK-08-03 design §2.1) — 순수 함수. 초안 모델·줄별 검사·원자 적용 계산·seq 이동·dirty 판정.
 *
 * 검사 규칙은 서버 `RuleColumnsService.check()` 와 같은 목록이다(`COLUMN_RULES` 의 `serverMessage` 가 Java 소스에 있는지
 * `column-draft.test.ts` 가 대조한다, 수용 1). 식 파싱은 서버 EvalEx 가 단일 진원이라(불변 9) 이 파일에는 파서가 없다:
 * 식이 참조하는 변수는 서버 `parseExpr` 응답(`ColumnDraftContext.parsed`)만 읽고, 응답이 아직 없으면 판정을 미룬다(저장 때 서버 기준).
 */
import { EVAL_TS, RESERVED_CONSTANTS, RESERVED_PREFIX } from "@/evalex";
import { normVer } from "@/shell/version-format";

import type { ExprSlot } from "../../api";
import { isRangeOp } from "../../decision-table/ops";
import type { HitPolicyCode, ResolvedVar, RuleEditView, StoredDispType, StoredRow, VarCandidate } from "../../types";

type DataTypeCode = "BOOLEAN" | "NUMBER" | "STRING" | "DATE";

export interface ColumnDraftRow {
  /** 화면 안에서만 쓰는 고유 키 — 기존 열은 `v{varId}`, 새 열은 `n{번호}`. */
  key: string;
  /** 기존 열의 var_id, 새 열은 null. */
  varId: number | null;
  varKind: "COND" | "RESULT";
  dispType: StoredDispType;
  /** 조건 열은 변수 이름, 결과 열은 결과 변수명 — 이름만 적는다(2026-09-28). Expression 조건 열은 식을 행 칸마다 적으므로 비운다. */
  varName: string;
  label: string;
  /** 도메인으로 선언한 값 타입(저장 원값). */
  domainId: number | null;
  /** 기본 타입으로 선언한 값 타입(저장 원값). */
  dataType: DataTypeCode | null;
  /** 도메인이 정한 타입 — 그룹 안 타입 일치 검사용(화면 전용, 저장하지 않는다). */
  domainType: DataTypeCode | null;
  /** 도메인 이름 — 도메인 칸 표시용(화면 전용, 저장하지 않는다). */
  domainName: string | null;
  /** 코드 참조 마스터 코드 ID(D-162, 저장 원값) — 비면 ""(코드 변수 아님). 도메인·허용 값과 배타, 값 타입은 STRING. */
  refCodeId: string;
  /** 코드 참조 카테고리(저장 원값) — 비면 ""(BASE). */
  refCateId: string;
  resGrp: string;
  grpCond: string;
  collectAgg: string;
  prioList: string[];
  /** 허용 값(2026-12-02) — 도메인 없이 칸에서 고를 값 목록. 비면 제한 없음. */
  allowList: string[];
  description: string;
  /** 산출 룰 결과 식(그 열의 결과 셀에 반영한다). */
  expr: string;
  deleted: boolean;
}

/** 서버 파싱 결과 캐시 — 참조 변수 또는 서버 오류 문구. */
export type ParsedRef = { refVars: string[]; error?: undefined } | { error: string; refVars?: undefined };

export interface ColumnDraftContext {
  ruleKind: "DECISION" | "DERIVE";
  hitPolicy: HitPolicyCode | null;
  candidates: VarCandidate[];
  /** 서버에서 불러온 그대로의 초안(셀 비움 판정의 기준). */
  baseline: ColumnDraftRow[];
  storedRows: StoredRow[];
  /** `parsedKey(slot,text)` → 서버 parseExpr 결과. */
  parsed: Record<string, ParsedRef>;
}

export type CheckSeverity = "REJECT" | "WARN";

export interface ColumnCheck {
  code: string;
  severity: CheckSeverity;
  message: string;
  key: string;
}

export interface ColumnRule {
  code: string;
  /** 서버 RuleColumnsService 의 reject 문구 조각 — Java 소스에 그대로 있어야 한다. */
  serverMessage: string;
}

/** 화면 검사표 — 서버 `check()` 순서. 서버만 지키는 검사는 테스트의 SERVER_ONLY_MESSAGES 에 있다. */
export const COLUMN_RULES: readonly ColumnRule[] = [
  { code: "KIND", serverMessage: "구분은 COND·RESULT 중 하나여야 합니다" },
  { code: "NAME_REQUIRED", serverMessage: "은(는) 필수입니다" },
  { code: "DISP_TYPE", serverMessage: "표시 타입은 " },
  { code: "DERIVE_NO_COND", serverMessage: "산출 룰에는 조건 열을 둘 수 없습니다" },
  { code: "DERIVE_EXPR_ONLY", serverMessage: "산출 룰의 결과 열은 식(Expression)이어야 합니다" },
  { code: "GRP_RESULT_ONLY", serverMessage: "그룹은 결과 열에만 둡니다" },
  { code: "CALC_EXPR_COLUMN", serverMessage: "Expression 조건 열에는 계산식(열 조건)을 둘 수 없습니다" },
  { code: "CALC_TYPE", serverMessage: "계산식 조건 열은 값 타입(도메인 또는 기본 타입)을 선언해야 합니다" },
  { code: "EXPR_DERIVE_ONLY", serverMessage: "결과 식은 산출 룰의 결과 열에만 둡니다" },
  { code: "RESULT_TYPE_REQUIRED", serverMessage: "결과 열은 값 타입(도메인 또는 기본 타입)을 선언해야 합니다" },
  { code: "EXPR_LABEL", serverMessage: "Expression 조건 열은 표시명이 필수입니다" },
  { code: "EXPR_NAME_EMPTY", serverMessage: "Expression 조건 열은 변수 칸을 비웁니다" },
  { code: "NAME_FORMAT", serverMessage: "변수 칸에는 이름만 적습니다" },
  { code: "AGG_COLLECT", serverMessage: "집계는 COLLECT 적중 정책의 결과 열에만 둡니다" },
  { code: "PRIO_PRIORITY", serverMessage: "순위는 PRIORITY 적중 정책의 결과 열에만 둡니다" },
  { code: "RESERVED_NAME", serverMessage: "쓸 수 없는 변수명입니다" },
  { code: "PROG_TYPE", serverMessage: "프로그램 변수는 값 타입을 선언해야 합니다" },
  { code: "RESULT_NAME_DUP", serverMessage: "결과 변수명이 버전 안에서 중복됩니다" },
  { code: "GRP_POLICY", serverMessage: "결과 열 그룹은 FIRST·UNIQUE 적중 정책에서만 둘 수 있습니다" },
  { code: "GRP_COND_NO_GROUP", serverMessage: "그룹에 든 결과 열에만 열 조건을 둘 수 있습니다" },
  { code: "GRP_MIN2", serverMessage: "은(는) 열이 2개 이상이어야 합니다" },
  { code: "GRP_TYPE", serverMessage: "의 데이터 타입이 서로 다릅니다" },
  { code: "GRP_DEFAULT_ONE", serverMessage: "의 기본 열(열 조건 없음)은 하나여야 합니다" },
  { code: "GRP_DEFAULT_LAST", serverMessage: "의 기본 열은 그룹의 마지막 순서여야 합니다" },
  { code: "GRP_NAME_CLASH", serverMessage: "과(와) 같은 그룹 밖 결과 변수명이 있습니다" },
  { code: "GRP_COND_REF", serverMessage: "열 조건의 참조 변수가 컬럼 사전·앞 룰 결과에 없습니다" },
  { code: "CALC_NAME_DICT", serverMessage: "계산식 조건 열의 변수명이 컬럼 사전·앞 룰 결과의 이름과 겹칩니다" },
  { code: "CALC_NAME_DUP", serverMessage: "계산식 조건 열의 변수명이 다른 열의 변수명과 겹칩니다" },
  { code: "CALC_ORDER", serverMessage: "계산식은 자기 자신·뒤 순서의 계산식 열을 참조할 수 없습니다" },
  { code: "CALC_RESULT_REF", serverMessage: "계산식은 이 룰의 결과 변수를 참조할 수 없습니다" },
  { code: "CALC_REF", serverMessage: "계산식의 참조 변수가 컬럼 사전·앞 룰 결과·이 룰의 조건 변수에 없습니다" },
  { code: "DERIVE_NO_ROWS", serverMessage: "산출 룰에는 결과 식을 둘 NORMAL 행이 없습니다" },
  { code: "DERIVE_SELF_REF", serverMessage: "결과 식은 자기 자신·뒤 순서의 결과 변수를 참조할 수 없습니다" },
  { code: "EXPR_PARSE", serverMessage: "식을 파싱할 수 없습니다" },
  { code: "ALLOW_EXPR", serverMessage: "Expression 열에는 허용 값을 둘 수 없습니다" },
  { code: "ALLOW_DOMAIN", serverMessage: "도메인이 있는 열에는 허용 값을 둘 수 없습니다" },
  { code: "ALLOW_BOOLEAN", serverMessage: "BOOLEAN 열은 TRUE·FALSE 만 고르므로 허용 값을 두지 않습니다" },
  { code: "ALLOW_NUMBER", serverMessage: "허용 값이 숫자가 아닙니다" },
  { code: "ALLOW_PATTERN", serverMessage: "허용 값에는 % · _ 를 쓸 수 없습니다" },
  { code: "ALLOW_DUP", serverMessage: "허용 값이 겹칩니다" },
  { code: "CODE_CATE_ONLY", serverMessage: "카테고리는 마스터 코드와 함께 둡니다" },
  { code: "CODE_EXPR", serverMessage: "Expression 조건 열에는 마스터 코드를 둘 수 없습니다" },
  { code: "CODE_DOMAIN", serverMessage: "마스터 코드와 도메인은 함께 둘 수 없습니다" },
  { code: "CODE_TYPE", serverMessage: "마스터 코드가 있는 열의 값 타입은 STRING 입니다" },
  { code: "ALLOW_CODE", serverMessage: "마스터 코드가 있는 열에는 허용 값을 둘 수 없습니다" },
];

const MESSAGE = Object.fromEntries(COLUMN_RULES.map((r) => [r.code, r.serverMessage])) as Record<string, string>;

const COND_DISPS: readonly string[] = ["Equal", "1", "2", "Expression"];
const RESULT_DISPS: readonly string[] = ["Value", "Expression"];
/** 변수 칸에 쓸 수 있는 이름 — 서버 `RuleColumnsService.VAR_NAME` 과 같다. */
const VAR_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;
const RESERVED_UPPER = new Set<string>(RESERVED_CONSTANTS);

export function parsedKey(slot: ExprSlot, text: string): string {
  return `${slot}:${text}`;
}

/** 버전은 `normVer` 로 맞춘다 — 같은 버전이 `"1"`·`"1.000"` 두 키로 갈리지 않게(D-144). */
export function columnDraftStorageKey(ruleId: string, ver: string): string {
  return `mdm-ruleEdit-colDraft:${ruleId}:${normVer(ver) ?? ver}`;
}

// ── 초안 모델 ──

function cellsOf(row: StoredRow): Record<string, Record<string, unknown>> {
  try {
    const parsed: unknown = JSON.parse(row.cells);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, Record<string, unknown>>) : {};
  } catch {
    return {};
  }
}

/** view → 초안. 조건 열이 먼저, 각 묶음은 seq 순. 저장 원값은 `varMeta` 에서 읽는다(해석값을 되돌려 보내면 사전 타입이 선언 타입으로 바뀐다). */
export function draftFromView(view: RuleEditView): ColumnDraftRow[] {
  const metaOf = new Map((view.varMeta ?? []).map((m) => [m.varId, m]));
  const byOrder = (a: ResolvedVar, b: ResolvedVar) => a.seq - b.seq || a.varId - b.varId;
  const ordered = [
    ...view.vars.filter((v) => v.varKind === "COND").sort(byOrder),
    ...view.vars.filter((v) => v.varKind === "RESULT").sort(byOrder),
  ];
  const firstNormal = view.rows.find((r) => r.rowKind === "NORMAL");
  const firstCells = firstNormal ? cellsOf(firstNormal) : {};
  return ordered.map((v) => {
    const m = metaOf.get(v.varId);
    const derive = view.rule.ruleKind === "DERIVE" && v.varKind === "RESULT";
    const domainId = m?.domainId ?? null;
    return {
      key: `v${v.varId}`,
      varId: v.varId,
      varKind: v.varKind,
      dispType: v.dispType ?? (v.varKind === "COND" ? "Equal" : "Value"),
      varName: v.varName ?? "",
      label: v.label ?? "",
      domainId,
      // varMeta 가 없는 응답(옛 서버)이면 선언 타입만 해석값에서 복원한다 — 사전·도메인 해석값은 되돌려 보내지 않는다.
      dataType: m ? (m.dataType ?? null) : v.typeSource === "DECLARED" ? v.dataType : null,
      domainType: domainId != null ? v.dataType : null,
      domainName: domainId != null ? (v.domainName ?? null) : null,
      refCodeId: m?.refCodeId ?? "",
      refCateId: m?.refCateId ?? "",
      resGrp: m?.resGrp ?? "",
      grpCond: m?.grpCond ?? "",
      collectAgg: m?.collectAgg ?? "",
      prioList: m?.prioList ?? [],
      allowList: m?.allowList ?? [],
      description: v.description ?? "",
      expr: derive ? String(firstCells[String(v.varId)]?.expr ?? "") : "",
      deleted: false,
    };
  });
}

export function newColumn(kind: "COND" | "RESULT", key: string): ColumnDraftRow {
  return {
    key,
    varId: null,
    varKind: kind,
    dispType: kind === "COND" ? "Equal" : "Value",
    varName: "",
    label: "",
    domainId: null,
    dataType: null,
    domainType: null,
    domainName: null,
    refCodeId: "",
    refCateId: "",
    resGrp: "",
    grpCond: "",
    collectAgg: "",
    prioList: [],
    allowList: [],
    description: "",
    expr: "",
    deleted: false,
  };
}

/** 칸 편집을 반영한 줄 — Expression 조건 열이 되면 변수 칸·열 조건(계산식)을 비운다(식은 행 칸마다 적는다, 2026-09-28·D-161). */
export function patchColumn(row: ColumnDraftRow, change: Partial<ColumnDraftRow>): ColumnDraftRow {
  const next = { ...row, ...change };
  return isExprCondColumn(next) && (next.varName !== "" || next.grpCond !== "") ? { ...next, varName: "", grpCond: "" } : next;
}

/** 새 열을 자기 묶음의 끝에 넣는다(조건 열은 마지막 조건 열 뒤, 결과 열은 맨 끝). */
export function addColumn(rows: ColumnDraftRow[], kind: "COND" | "RESULT", key: string): ColumnDraftRow[] {
  const fresh = newColumn(kind, key);
  if (kind === "RESULT") return [...rows, fresh];
  const lastCond = rows.map((r) => r.varKind).lastIndexOf("COND");
  const at = lastCond + 1;
  return [...rows.slice(0, at), fresh, ...rows.slice(at)];
}

/**
 * 행 끌기(드래그) 결과 순서를 반영한다. keys = 그리드가 넘긴 끈 뒤의 행 key 순서(없는 key 는 무시, 빠진 행은 뒤에 그대로).
 * 조건 열은 늘 결과 열 앞이다 — 묶음 경계를 넘겨 놓아도 조건은 조건끼리, 결과는 결과끼리 끈 순서만 남긴다.
 */
export function reorderColumns(rows: ColumnDraftRow[], keys: (string | number)[]): ColumnDraftRow[] {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const keySet = new Set(keys.map(String));
  const ordered = keys.map((k) => byKey.get(String(k))).filter((r): r is ColumnDraftRow => !!r);
  const all = [...ordered, ...rows.filter((r) => !keySet.has(r.key))];
  // 순서가 그대로여도 새 배열을 돌려준다 — 그리드가 끈 자리에 그려 둔 행을 데이터 순서로 되돌려 그리게 한다(변경 여부는 내용 비교라 그대로다).
  return [...all.filter((r) => r.varKind === "COND"), ...all.filter((r) => r.varKind !== "COND")];
}

/** 저장 안 한 변경 여부 — baseline 과 다르면 dirty. */
export function isColumnDraftDirty(rows: ColumnDraftRow[], baseline: ColumnDraftRow[]): boolean {
  return JSON.stringify(rows) !== JSON.stringify(baseline);
}

/** 열 설정 초안이 있으면 표 저장을 막는다(불변 13 — 초안 버리기·적용으로만 풀린다). */
export function tableSaveBlocked(colDirty: boolean): boolean {
  return colDirty;
}

/**
 * 적중 정책을 바꿀 때 저장된 열 설정과 어긋나는 곳(D-133) — 서버 `RuleTableService.policyConflicts` 와 같은 규칙·문구다.
 * 열 설정 검사(`AGG_COLLECT`·`PRIO_PRIORITY`·`GRP_POLICY`)와 코드·문구가 같고, 하나라도 있으면 표 저장을 막는다.
 * 정책이 그대로면(`hitPolicy === loadedHit`) 검사하지 않는다 — 이미 저장된 상태를 표 저장이 새로 막지 않는다.
 *
 * 집계 `LIST` 는 어긋남으로 보지 않는다 — 열 설정이 COLLECT 결과 열에 채우는 기본값(DB 기본값)이라 고른 값과 구별되지 않고,
 * 서버가 정책을 COLLECT 밖으로 바꿀 때 비운다. 이것까지 막으면 COLLECT 에서 다른 정책으로 영영 못 바꾼다.
 */
export function hitPolicyColumnConflicts(
  view: Pick<RuleEditView, "vars" | "varMeta">,
  hitPolicy: HitPolicyCode | null,
  loadedHit: HitPolicyCode | null,
): ColumnCheck[] {
  if (hitPolicy === loadedHit) return [];
  const metaOf = new Map((view.varMeta ?? []).map((m) => [m.varId, m]));
  const out: ColumnCheck[] = [];
  let groupKey: string | null = null;
  for (const v of view.vars) {
    if (v.varKind !== "RESULT") continue;
    const m = metaOf.get(v.varId);
    const key = `v${v.varId}`;
    const name = v.varName ?? "";
    const agg = nonEmpty(m?.collectAgg);
    if (agg != null && agg !== "LIST" && hitPolicy !== "COLLECT") {
      out.push({ code: "AGG_COLLECT", severity: "REJECT", key, message: `집계는 COLLECT 적중 정책의 결과 열에만 둡니다: ${name}(${agg})` });
    }
    if ((m?.prioList ?? []).length > 0 && hitPolicy !== "PRIORITY") {
      out.push({ code: "PRIO_PRIORITY", severity: "REJECT", key, message: `순위는 PRIORITY 적중 정책의 결과 열에만 둡니다: ${name}` });
    }
    if (groupKey == null && nonEmpty(m?.resGrp) != null) groupKey = key;
  }
  if (groupKey != null && hitPolicy !== "FIRST" && hitPolicy !== "UNIQUE") {
    out.push({ code: "GRP_POLICY", severity: "REJECT", key: groupKey, message: `결과 열 그룹은 FIRST·UNIQUE 적중 정책에서만 둘 수 있습니다: ${hitPolicy ?? "없음"}` });
  }
  return out;
}

/** 열 설정 초안이 있으면 열 머리 드래그도 막는다(불변 13). */
export function columnDragBlocked(colDirty: boolean): boolean {
  return colDirty;
}

// ── 검사 ──

function isReservedName(name: string): boolean {
  const upper = name.toUpperCase();
  return RESERVED_UPPER.has(upper) || upper === EVAL_TS || name.startsWith(RESERVED_PREFIX);
}

/** 도메인·마스터 코드(STRING) 또는 기본 타입으로 선언한 값 타입. */
function declaredType(row: ColumnDraftRow): DataTypeCode | null {
  if (row.domainId != null) return row.domainType;
  return hasCodeRef(row) ? "STRING" : row.dataType;
}

/** 코드 변수(D-162) — 마스터 코드를 적은 열. */
export function hasCodeRef(row: Pick<ColumnDraftRow, "refCodeId">): boolean {
  return nonEmpty(row.refCodeId) != null;
}

/** 값 타입을 선언했는가 — 도메인·기본 타입·마스터 코드(서버 `domainId·dataType·refCodeId` 중 하나). */
function typed(row: ColumnDraftRow): boolean {
  return row.domainId != null || row.dataType != null || hasCodeRef(row);
}

function known(ctx: ColumnDraftContext, name: string): boolean {
  return ctx.candidates.some((c) => c.name === name);
}

function nonEmpty(v: string | null | undefined): string | null {
  const s = (v ?? "").trim();
  return s === "" ? null : s;
}

/** 행 칸마다 식을 적는 조건 열 — 변수 칸이 비고 표시명으로 가리킨다(06:1011). */
export function isExprCondColumn(row: Pick<ColumnDraftRow, "varKind" | "dispType">): boolean {
  return row.varKind === "COND" && row.dispType === "Expression";
}

/** 계산식 조건 열(D-161) — Expression 이 아닌 조건 열에 열 조건이 있다. 열 조건이 그 열 값을 계산하는 식이다. */
export function isCalcDraftColumn(row: Pick<ColumnDraftRow, "varKind" | "dispType" | "grpCond">): boolean {
  return row.varKind === "COND" && row.dispType !== "Expression" && nonEmpty(row.grpCond) != null;
}

/** 검사 문구·알림에 쓰는 열 이름 — 서버 `nameOf` 와 같다(변수 칸 → 표시명 → "Expression 열"). */
export function columnTitle(row: ColumnDraftRow): string {
  return nonEmpty(row.varName) ?? nonEmpty(row.label) ?? "Expression 열";
}

export interface ColumnCheckResult {
  byKey: Record<string, ColumnCheck[]>;
  /** 화면 표시 순서대로 모은 거부. */
  rejects: ColumnCheck[];
}

/** 줄별 검사 — 서버 check() 첫 루프(모든 줄, 삭제 줄 포함)와 같은 순서. */
function checkRow(row: ColumnDraftRow, ctx: ColumnDraftContext, out: (code: string, detail?: string) => void): void {
  const cond = row.varKind === "COND";
  const derive = ctx.ruleKind === "DERIVE";
  const exprColumn = isExprCondColumn(row);
  const varName = nonEmpty(row.varName);
  if (row.varKind !== "COND" && row.varKind !== "RESULT") {
    out("KIND", `: ${row.varKind}`);
    return;
  }
  if (varName == null && !exprColumn) {
    out("NAME_REQUIRED", `${cond ? "조건 변수" : "결과 변수명"}은(는) 필수입니다.`);
    return;
  }
  const name = columnTitle(row);
  const disps = cond ? COND_DISPS : RESULT_DISPS;
  if (!disps.includes(row.dispType)) out("DISP_TYPE", `표시 타입은 ${disps.join("·")} 중 하나여야 합니다: ${row.dispType}`);
  if (derive && cond) out("DERIVE_NO_COND", `산출 룰에는 조건 열을 둘 수 없습니다: ${name}`);
  if (derive && row.dispType !== "Expression") out("DERIVE_EXPR_ONLY", `산출 룰의 결과 열은 식(Expression)이어야 합니다: ${name}`);
  if (cond && nonEmpty(row.resGrp) != null) out("GRP_RESULT_ONLY", `그룹은 결과 열에만 둡니다: ${name}`);
  if (exprColumn && nonEmpty(row.grpCond) != null) out("CALC_EXPR_COLUMN", `Expression 조건 열에는 계산식(열 조건)을 둘 수 없습니다: ${name}`);
  if (isCalcDraftColumn(row) && !typed(row)) {
    out("CALC_TYPE", `계산식 조건 열은 값 타입(도메인 또는 기본 타입)을 선언해야 합니다: ${name}`);
  }
  if (nonEmpty(row.expr) != null && !derive) out("EXPR_DERIVE_ONLY", `결과 식은 산출 룰의 결과 열에만 둡니다: ${name}`);
  if (!cond && !typed(row)) {
    out("RESULT_TYPE_REQUIRED", `결과 열은 값 타입(도메인 또는 기본 타입)을 선언해야 합니다: ${name}`);
  }
  if (exprColumn && nonEmpty(row.label) == null) out("EXPR_LABEL", `Expression 조건 열은 표시명이 필수입니다: ${name}`);
  if (exprColumn && varName != null) out("EXPR_NAME_EMPTY", `Expression 조건 열은 변수 칸을 비웁니다(식은 행 칸마다 적습니다): ${name}`);
  if (!exprColumn && varName != null && !VAR_NAME.test(varName)) {
    out("NAME_FORMAT", `변수 칸에는 이름만 적습니다(영문자로 시작하는 영문·숫자·_): ${name}`);
  }
  if (nonEmpty(row.collectAgg) != null && ctx.hitPolicy !== "COLLECT") {
    out("AGG_COLLECT", `집계는 COLLECT 적중 정책의 결과 열에만 둡니다: ${name}`);
  }
  if (row.prioList.length > 0 && ctx.hitPolicy !== "PRIORITY") out("PRIO_PRIORITY", `순위는 PRIORITY 적중 정책의 결과 열에만 둡니다: ${name}`);
  if (cond && !exprColumn && varName != null && isReservedName(varName)) out("RESERVED_NAME", `쓸 수 없는 변수명입니다(EvalEx 상수·예약어): ${name}`);
  // 코드 참조 모양(D-162) — 서버 checkCodeRefShape 와 같은 순서·문구. 원장 존재는 서버만 본다.
  if (!hasCodeRef(row)) {
    if (nonEmpty(row.refCateId) != null) out("CODE_CATE_ONLY", `카테고리는 마스터 코드와 함께 둡니다: ${name}`);
  } else if (exprColumn) {
    out("CODE_EXPR", `Expression 조건 열에는 마스터 코드를 둘 수 없습니다: ${name}`);
  } else if (row.domainId != null) {
    out("CODE_DOMAIN", `마스터 코드와 도메인은 함께 둘 수 없습니다: ${name}`);
  } else if (row.dataType != null && row.dataType !== "STRING") {
    out("CODE_TYPE", `마스터 코드가 있는 열의 값 타입은 STRING 입니다: ${name}`);
  }
}

/** 초안 전체 검사 — 줄별 검사 뒤 남은 열(삭제 제외)에 대한 타입·이름·그룹·산출 식 검사. */
export function checkColumnDraft(rows: ColumnDraftRow[], ctx: ColumnDraftContext): ColumnCheckResult {
  const byKey: Record<string, ColumnCheck[]> = {};
  const rejects: ColumnCheck[] = [];
  const push = (key: string, code: string, message: string, severity: CheckSeverity = "REJECT") => {
    const check: ColumnCheck = { code, severity, message, key };
    (byKey[key] ??= []).push(check);
    if (severity === "REJECT") rejects.push(check);
  };
  const derive = ctx.ruleKind === "DERIVE";

  for (const row of rows) {
    checkRow(row, ctx, (code, detail) => push(row.key, code, detail ?? MESSAGE[code]));
  }
  const kept = rows.filter((r) => !r.deleted);

  // 타입 해석 — 프로그램 변수(사전·앞 룰 결과 아님)는 값 타입 선언이 필수(서버 resolveTypes 와 같은 판정).
  for (const row of kept) {
    const name = nonEmpty(row.varName);
    const plainCond = row.varKind === "COND" && row.dispType !== "Expression" && !isCalcDraftColumn(row);
    if (plainCond && name != null && !known(ctx, name) && !typed(row)) {
      push(row.key, "PROG_TYPE", `프로그램 변수는 값 타입을 선언해야 합니다(사전 물리명이 아니면 도메인·기본 타입 필수): ${name}`);
    }
    // 식 파싱 오류는 서버 응답 문구 그대로 거부 사유가 된다(화면은 식을 파싱하지 않는다).
    for (const [slot, text] of exprsOf(row)) {
      const parsed = ctx.parsed[parsedKey(slot, text)];
      if (parsed?.error) push(row.key, "EXPR_PARSE", parsed.error);
    }
  }

  for (const row of kept) checkAllowList(row, ctx, push);

  // 결과 변수명 유일.
  const names = new Set<string>();
  for (const row of kept) {
    const name = nonEmpty(row.varName);
    if (row.varKind !== "RESULT" || name == null) continue;
    if (names.has(name)) push(row.key, "RESULT_NAME_DUP", `결과 변수명이 버전 안에서 중복됩니다: ${name}`);
    names.add(name);
  }

  checkGroups(kept, ctx, push);
  checkCalcColumns(kept, ctx, push);
  if (derive) checkDerive(kept, ctx, push);
  return { byKey, rejects };
}

const ALLOW_NUMBER = /^[+-]?\d+(\.\d+)?$/;

/** 허용 값 비교 — NUMBER 는 값으로(1.0 = 1), 그 밖은 글자 그대로. 서버 `RuleAllowLists.contains` 와 같다. */
export function allowListHas(allowed: readonly string[], value: string, dataType: string | null | undefined): boolean {
  if (dataType === "NUMBER") {
    const v = Number(value);
    return ALLOW_NUMBER.test(value.trim()) && allowed.some((a) => ALLOW_NUMBER.test(a.trim()) && Number(a) === v);
  }
  return allowed.includes(value);
}

/** 셀 하나에서 허용 값과 견줄 값 — 서버 `AllowListCheck`(조건: =·대소·구간 경계·IN·NOT IN 목록, 결과: val). */
export function allowCheckedValues(cell: Record<string, unknown> | undefined, varKind: "COND" | "RESULT"): string[] {
  if (!cell) return [];
  const s = (x: unknown) => (x == null ? "" : String(x).trim());
  if (varKind === "RESULT") return s(cell.val) ? [s(cell.val)] : [];
  const op = s(cell.op);
  if (["EQ", "NE", "LT", "LE", "GT", "GE"].includes(op)) return s(cell.left) ? [s(cell.left)] : [];
  if (op.includes("변수")) return [s(cell.left), s(cell.right)].filter((x) => x !== "");
  if ((op === "IN" || op === "NOT_IN") && Array.isArray(cell.list)) return cell.list.map(s).filter((x) => x !== "");
  return [];
}

/**
 * 허용 값 검사 — 서버 `checkAllowLists` 와 같은 거부(Expression·도메인·마스터 코드·BOOLEAN·숫자 아님·패턴 글자·겹침). 사전 컬럼의 도메인·코드 참조는 서버만 안다.
 * 저장된 행에 목록 밖 값이 있으면 경고만 한다 — 열 설정은 저장되고 표 저장이 그 칸을 막는다(AllowListCheck).
 */
function checkAllowList(row: ColumnDraftRow, ctx: ColumnDraftContext, push: Push): void {
  if (row.allowList.length === 0) return;
  const name = columnTitle(row);
  if (row.dispType === "Expression") return push(row.key, "ALLOW_EXPR", `Expression 열에는 허용 값을 둘 수 없습니다: ${name}`);
  if (row.domainId != null) return push(row.key, "ALLOW_DOMAIN", `도메인이 있는 열에는 허용 값을 둘 수 없습니다(도메인 값을 씁니다): ${name}`);
  if (hasCodeRef(row)) return push(row.key, "ALLOW_CODE", `마스터 코드가 있는 열에는 허용 값을 둘 수 없습니다(코드 목록을 씁니다): ${name}`);
  const dataType = row.dataType ?? "STRING";
  if (dataType === "BOOLEAN") return push(row.key, "ALLOW_BOOLEAN", `BOOLEAN 열은 TRUE·FALSE 만 고르므로 허용 값을 두지 않습니다: ${name}`);
  const seen: string[] = [];
  for (const value of row.allowList) {
    if (dataType === "NUMBER" && !ALLOW_NUMBER.test(value)) return push(row.key, "ALLOW_NUMBER", `허용 값이 숫자가 아닙니다: ${name} — ${value}`);
    if (dataType !== "NUMBER" && (value.includes("%") || value.includes("_"))) {
      return push(row.key, "ALLOW_PATTERN", `허용 값에는 % · _ 를 쓸 수 없습니다(= · <> 칸의 패턴 글자): ${name} — ${value}`);
    }
    if (allowListHas(seen, value, dataType)) return push(row.key, "ALLOW_DUP", `허용 값이 겹칩니다: ${name} — ${value}`);
    seen.push(value);
  }
  if (row.varId == null) return;
  let out = 0;
  for (const stored of ctx.storedRows) {
    const cell = cellsOf(stored)[String(row.varId)];
    if (allowCheckedValues(cell, row.varKind).some((v) => !allowListHas(row.allowList, v, dataType))) out++;
  }
  if (out > 0) push(row.key, "ALLOW_OUT", `허용 값 밖의 칸이 ${out}개 행에 있습니다 — 표에서 고쳐야 표를 저장할 수 있습니다: ${name}`, "WARN");
}

/** 행이 가진 식 칸(slot, 텍스트) — 서버 파싱 호출 대상. 조건 열 변수 칸은 이름만(2026-09-28), 식은 계산식 열의 열 조건(D-161). */
export function exprsOf(row: ColumnDraftRow): Array<[ExprSlot, string]> {
  const out: Array<[ExprSlot, string]> = [];
  if ((row.varKind === "RESULT" || isCalcDraftColumn(row)) && nonEmpty(row.grpCond)) out.push(["RULE_GRP_COND", row.grpCond.trim()]);
  if (row.varKind === "RESULT" && nonEmpty(row.expr)) out.push(["RULE_RESULT_EXPR", row.expr.trim()]);
  return out;
}

type Push = (key: string, code: string, message: string, severity?: CheckSeverity) => void;

function checkGroups(kept: ColumnDraftRow[], ctx: ColumnDraftContext, push: Push): void {
  const results = kept.filter((r) => r.varKind === "RESULT");
  const grouped = results.some((r) => nonEmpty(r.resGrp) != null);
  if (grouped && ctx.hitPolicy !== "FIRST" && ctx.hitPolicy !== "UNIQUE") {
    const first = results.find((r) => nonEmpty(r.resGrp) != null)!;
    push(first.key, "GRP_POLICY", `결과 열 그룹은 FIRST·UNIQUE 적중 정책에서만 둘 수 있습니다: ${ctx.hitPolicy ?? "없음"}`);
  }
  const groups = new Map<string, ColumnDraftRow[]>();
  for (const r of results) {
    const g = nonEmpty(r.resGrp);
    if (g == null) {
      if (nonEmpty(r.grpCond) != null) push(r.key, "GRP_COND_NO_GROUP", `그룹에 든 결과 열에만 열 조건을 둘 수 있습니다: ${r.varName}`);
      continue;
    }
    const list = groups.get(g) ?? [];
    list.push(r);
    groups.set(g, list);
  }
  for (const [name, cols] of groups) {
    if (cols.length < 2) push(cols[0].key, "GRP_MIN2", `결과 열 그룹 '${name}' 은(는) 열이 2개 이상이어야 합니다.`);
    let type: DataTypeCode | null = null;
    let defaults = 0;
    let defaultLast = false;
    cols.forEach((c, i) => {
      const t = declaredType(c);
      if (type == null) type = t;
      else if (t != null && t !== type) push(c.key, "GRP_TYPE", `결과 열 그룹 '${name}' 의 데이터 타입이 서로 다릅니다: ${type} vs ${t}`);
      if (nonEmpty(c.grpCond) == null) {
        defaults++;
        defaultLast = i === cols.length - 1;
      }
    });
    if (defaults > 1) push(cols[0].key, "GRP_DEFAULT_ONE", `결과 열 그룹 '${name}' 의 기본 열(열 조건 없음)은 하나여야 합니다.`);
    if (defaults === 1 && !defaultLast) push(cols[0].key, "GRP_DEFAULT_LAST", `결과 열 그룹 '${name}' 의 기본 열은 그룹의 마지막 순서여야 합니다.`);
    const clash = results.find((r) => nonEmpty(r.resGrp) == null && nonEmpty(r.varName) === name);
    if (clash) push(clash.key, "GRP_NAME_CLASH", `그룹 이름 '${name}' 과(와) 같은 그룹 밖 결과 변수명이 있습니다.`);
  }
  for (const r of results) {
    const cond = nonEmpty(r.grpCond);
    if (cond == null || nonEmpty(r.resGrp) == null) continue;
    const parsed = ctx.parsed[parsedKey("RULE_GRP_COND", cond)];
    if (!parsed?.refVars) continue; // 아직 서버 파싱 전이면 판정을 미룬다 — 저장 때 서버가 기준.
    for (const ref of parsed.refVars) {
      if (!known(ctx, ref)) push(r.key, "GRP_COND_REF", `열 조건의 참조 변수가 컬럼 사전·앞 룰 결과에 없습니다: ${ref}`);
    }
  }
}

/**
 * 계산식 조건 열(D-161) — 서버 `checkCalcColumns` 와 같은 판정. 이름은 컬럼 사전·앞 룰 결과·다른 열 이름과 겹칠 수 없다(대소문자 무시).
 * 참조는 서버 파싱 결과(refVars)로 본다 — 위쪽 계산식 열·이 룰의 이름 조건 열·사전·앞 룰 결과만 허용하고, 파싱 전이면 판정을 미룬다.
 */
function checkCalcColumns(kept: ColumnDraftRow[], ctx: ColumnDraftContext, push: Push): void {
  const upper = (s: string) => s.toUpperCase();
  const knownUpper = new Set(ctx.candidates.map((c) => upper(c.name)));
  const conds = kept.filter((r) => r.varKind === "COND");
  const inputs = new Set(conds.filter((r) => !isCalcDraftColumn(r) && nonEmpty(r.varName) != null).map((r) => upper(r.varName.trim())));
  const results = new Set<string>();
  for (const r of kept) {
    if (r.varKind !== "RESULT") continue;
    if (nonEmpty(r.varName) != null) results.add(upper(r.varName.trim()));
    if (nonEmpty(r.resGrp) != null) results.add(upper(r.resGrp.trim()));
  }
  conds.forEach((row, i) => {
    const name = nonEmpty(row.varName);
    if (!isCalcDraftColumn(row) || name == null) return;
    if (knownUpper.has(upper(name))) push(row.key, "CALC_NAME_DICT", `계산식 조건 열의 변수명이 컬럼 사전·앞 룰 결과의 이름과 겹칩니다: ${name}`);
    if (kept.some((o) => o !== row && nonEmpty(o.varName) != null && upper(o.varName.trim()) === upper(name))) {
      push(row.key, "CALC_NAME_DUP", `계산식 조건 열의 변수명이 다른 열의 변수명과 겹칩니다: ${name}`);
    }
    const refVars = ctx.parsed[parsedKey("RULE_GRP_COND", row.grpCond.trim())]?.refVars;
    if (!refVars) return;
    for (const ref of refVars) {
      const at = conds.findIndex((c) => isCalcDraftColumn(c) && upper(c.varName.trim()) === upper(ref));
      if (at >= i) {
        push(row.key, "CALC_ORDER", `계산식은 자기 자신·뒤 순서의 계산식 열을 참조할 수 없습니다: ${ref} in ${name}`);
      } else if (at < 0 && !inputs.has(upper(ref))) {
        if (results.has(upper(ref))) push(row.key, "CALC_RESULT_REF", `계산식은 이 룰의 결과 변수를 참조할 수 없습니다: ${ref} in ${name}`);
        else if (!knownUpper.has(upper(ref))) push(row.key, "CALC_REF", `계산식의 참조 변수가 컬럼 사전·앞 룰 결과·이 룰의 조건 변수에 없습니다: ${ref}`);
      }
    }
  });
}

function checkDerive(kept: ColumnDraftRow[], ctx: ColumnDraftContext, push: Push): void {
  const results = kept.filter((r) => r.varKind === "RESULT");
  if (!results.some((r) => nonEmpty(r.expr) != null)) return;
  if (!ctx.storedRows.some((r) => r.rowKind === "NORMAL")) {
    push(results.find((r) => nonEmpty(r.expr) != null)!.key, "DERIVE_NO_ROWS", "산출 룰에는 결과 식을 둘 NORMAL 행이 없습니다.");
    return;
  }
  results.forEach((r, i) => {
    const text = nonEmpty(r.expr);
    if (text == null) return;
    const parsed = ctx.parsed[parsedKey("RULE_RESULT_EXPR", text)];
    if (!parsed?.refVars) return;
    for (const ref of parsed.refVars) {
      if (results.slice(i).some((later) => later.varName === ref)) {
        push(r.key, "DERIVE_SELF_REF", `결과 식은 자기 자신·뒤 순서의 결과 변수를 참조할 수 없습니다: ${ref} in ${r.varName}`);
      }
    }
  });
}

// ── 적용 ──

export type ColumnNotice =
  // naFill — Expression 조건 열은 서버가 NORMAL 행을 무관({op:"NA"})으로 채운다(식을 적은 행만 조건이 걸린다, 2026-09-28).
  | { kind: "NEW_COL"; varName: string; count: number; naFill?: true }
  // partial — op 칸 표시 타입끼리(Equal · 1 · 2) 바꿔 새 타입에 맞지 않는 칸만 비운다(나머지는 그대로, 2026-12-02).
  | { kind: "CELLS_CLEARED"; varName: string; count: number; naFill?: true; partial?: true }
  | { kind: "COL_DELETED"; varName: string; count: number };

export type ApplyResult =
  | { ok: true; request: Array<Record<string, unknown>>; notices: ColumnNotice[] }
  | { ok: false; rejects: ColumnCheck[] };

function cellCount(rows: StoredRow[], varId: number): number {
  return rows.filter((r) => r.rowKind === "NORMAL" && cellsOf(r)[String(varId)] !== undefined).length;
}

/** op 로 칸을 적는 조건 표시 타입 — 서로 바꿀 때 새 타입에 맞는 칸은 서버가 그대로 둔다(RuleCellRules.fitsDispType 와 같다). */
const OP_DISPS = new Set<string>(["Equal", "1", "2"]);

/** 조건 칸이 표시 타입의 op 자리에 맞는가 — Equal 은 = · 무관, 1 은 구간 op 밖, 2 는 모두. */
export function fitsDispType(disp: string, cell: Record<string, unknown> | undefined): boolean {
  const op = typeof cell?.op === "string" ? cell.op : undefined;
  if (op === undefined || !OP_DISPS.has(disp)) return false;
  if (disp === "Equal") return op === "EQ" || op === "NA";
  if (disp === "1") return !isRangeOp(op);
  return true;
}

/** 표시 타입을 바꾸면 비워지는 칸 수 — 새 타입에 맞지 않는 칸만 센다. */
function unfitCount(rows: StoredRow[], varId: number, disp: string): number {
  return rows.filter((r) => {
    if (r.rowKind !== "NORMAL") return false;
    const cell = cellsOf(r)[String(varId)];
    return cell !== undefined && !fitsDispType(disp, cell);
  }).length;
}

function lineOf(row: ColumnDraftRow, tempId: number): Record<string, unknown> {
  const cond = row.varKind === "COND";
  const line: Record<string, unknown> = {
    varId: row.varId ?? tempId,
    varKind: row.varKind,
    dispType: row.dispType,
    varName: isExprCondColumn(row) ? null : row.varName.trim(),
    label: nonEmpty(row.label),
    domainId: row.domainId,
    dataType: row.dataType,
    refCodeId: nonEmpty(row.refCodeId),
    refCateId: nonEmpty(row.refCodeId) == null ? null : nonEmpty(row.refCateId),
    resGrp: cond ? null : nonEmpty(row.resGrp),
    grpCond: cond && !isCalcDraftColumn(row) ? null : nonEmpty(row.grpCond),
    collectAgg: nonEmpty(row.collectAgg),
    prioList: row.prioList.length > 0 ? row.prioList : null,
    allowList: row.allowList.length > 0 ? row.allowList : null,
    description: nonEmpty(row.description),
    expr: nonEmpty(row.expr),
    deleted: row.deleted ? true : null,
  };
  return Object.fromEntries(Object.entries(line).filter(([, v]) => v !== null && v !== undefined));
}

/**
 * 원자 적용 계산(불변 2) — 거부가 하나라도 있으면 요청 본문 자체를 만들지 않는다. 검사를 통과하면 표시 순서대로 줄을 만들고
 * (seq 는 서버가 조건/결과 묶음별 1..n 으로 다시 매긴다), 표 셀에 미치는 영향을 알림 3종(새 열·셀 비움·삭제)으로 돌려준다(불변 8).
 */
export function applyColumnDraft(rows: ColumnDraftRow[], ctx: ColumnDraftContext): ApplyResult {
  const checked = checkColumnDraft(rows, ctx);
  if (checked.rejects.length > 0) return { ok: false, rejects: checked.rejects };
  const baseline = new Map(ctx.baseline.map((b) => [b.varId, b]));
  const notices: ColumnNotice[] = [];
  const request: Array<Record<string, unknown>> = [];
  let temp = 0;
  for (const row of rows) {
    if (row.varId == null) {
      if (row.deleted) continue; // 만들자마자 지운 열은 서버에 없다.
      temp--;
      request.push(lineOf(row, temp));
      notices.push({ kind: "NEW_COL", varName: columnTitle(row), count: 0, ...(isExprCondColumn(row) ? { naFill: true as const } : {}) });
      continue;
    }
    request.push(lineOf(row, row.varId));
    const old = baseline.get(row.varId);
    if (row.deleted) {
      notices.push({ kind: "COL_DELETED", varName: columnTitle(row), count: cellCount(ctx.storedRows, row.varId) });
    } else if (old && (old.dispType !== row.dispType || (row.varKind === "COND" && old.varName !== row.varName))) {
      const renamed = row.varKind === "COND" && old.varName !== row.varName;
      const partial = !renamed && row.varKind === "COND" && OP_DISPS.has(old.dispType) && OP_DISPS.has(row.dispType);
      const count = partial ? unfitCount(ctx.storedRows, row.varId, row.dispType) : cellCount(ctx.storedRows, row.varId);
      if (count > 0)
        notices.push({
          kind: "CELLS_CLEARED",
          varName: columnTitle(row),
          count,
          ...(isExprCondColumn(row) ? { naFill: true as const } : {}),
          ...(partial ? { partial: true as const } : {}),
        });
    }
  }
  return { ok: true, request, notices };
}
