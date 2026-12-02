/**
 * 역할 관리 나누기 창(RoleSplitModal) 순수 흐름 — phase5-contract.md §3.4 · §3.6 · A11 · A12.
 * 방법 셋(FOLDER · SCREEN · PLUS) 쓸 수 있는지, 계획 읽기(SCREEN 은 두 번), 조각 중복 확인, 저장 막는 이유, 저장 흐름(미리보기 → 확인 → 저장).
 * 창은 이 함수 결과만 그린다. 서버 호출 순서는 여기서만 정한다.
 */
import { splitBlockText, splitPartInputs, splitPartsOk, type SplitPartCheck, type SplitPartInput } from "../commPermBench/clean";
import { fmtNum } from "../commPermBench/model";
import type { ImpactResult, PermChangeRow, SimCheckRow, SplitPlanResult } from "../commPermBench/types";
import { cleanErrorText, type RoleCleanApi } from "./clean-api";
import { failedRetire, impactCounts, reusePart, screenPartsOf } from "./clean-change";

export type RoleSplitTp = "FOLDER" | "SCREEN" | "PLUS";

/** 역할 관리 나누기 방법(A11). READEDIT 은 작업대에서만. */
export const SPLIT_TPS: readonly RoleSplitTp[] = ["FOLDER", "SCREEN", "PLUS"];

/** 미리보기 사유 칸(서버가 미리보기도 5~1,000자를 검사). 저장 때는 절대 보내지 않는다. */
export const PREVIEW_REASON = "나누기 미리보기";

/** 일치율 경고 기준(D37 90%). */
export const WARN_PCT = 90;

export const PART_MARKS = "①②③④⑤⑥⑦⑧⑨⑩";
export const partMark = (i: number): string => PART_MARKS[i] ?? `(${i + 1})`;

// ── 방법 ────────────────────────────────────────────────────

export interface SplitMethodCtx {
  pickedObjectIds: readonly string[];
  plusBaseRoleId: string | null;
  /** 이 역할 화면 ID 들(계획 screens). 아직 모르면 null. */
  screenIds: readonly string[] | null;
  /** 화면 폴더 수. 아직 모르면 null. */
  folderCnt: number | null;
}

export interface SplitMethod {
  value: RoleSplitTp;
  label: string;
  disabled: boolean;
  /** 못 쓰는 이유(쓸 수 있으면 null). */
  reason: string | null;
}

/** 고른 화면 중 이 역할에 있는 것 수(화면 목록을 모르면 고른 수 그대로). */
export function pickedCount(picked: readonly string[], screenIds: readonly string[] | null): number {
  if (!screenIds) return new Set(picked).size;
  const all = new Set(screenIds);
  return new Set(picked.filter((id) => all.has(id))).size;
}

export const SCREEN_PICK_TEXT = "아래 「이 역할의 퍼미션」에서 떼어 낼 화면을 체크하세요(전부는 안 됨).";
export const PLUS_NONE_TEXT = "이 역할을 담는 기존 역할이 없어 「기존 역할 + 나머지」로 나눌 수 없습니다.";

/** 방법 셋 — 못 쓰는 방법은 흐리게(숨기지 않음). FOLDER 는 계획을 읽어야 알므로 늘 켬(조각 2개 미만이면 막힘 글). */
export function splitMethods(ctx: SplitMethodCtx): SplitMethod[] {
  const pk = pickedCount(ctx.pickedObjectIds, ctx.screenIds);
  const screenOk = pk > 0 && (ctx.screenIds == null || pk < ctx.screenIds.length);
  return [
    { value: "FOLDER", label: ctx.folderCnt == null ? "폴더별" : `폴더별 (${ctx.folderCnt}곳)`, disabled: false, reason: null },
    { value: "SCREEN", label: `고른 화면 (${pk}개)`, disabled: !screenOk, reason: screenOk ? null : SCREEN_PICK_TEXT },
    { value: "PLUS", label: "기존 역할 + 나머지", disabled: ctx.plusBaseRoleId == null, reason: ctx.plusBaseRoleId == null ? PLUS_NONE_TEXT : null },
  ];
}

/** 고른 방법을 못 쓰면 앞에서부터 처음 쓸 수 있는 방법. */
export function usableTp(want: RoleSplitTp, methods: readonly SplitMethod[]): RoleSplitTp {
  if (methods.some((m) => m.value === want && !m.disabled)) return want;
  return methods.find((m) => !m.disabled)?.value ?? "FOLDER";
}

/** 계획 화면 → 폴더 수(폴더 없는 화면은 한 곳으로 셈). */
export const folderCountOf = (plan: SplitPlanResult): number => new Set(plan.screens.map((s) => s.FOLDER_ID ?? "")).size;

// ── 계획 읽기 ───────────────────────────────────────────────

export interface LoadedSplitPlan {
  tp: RoleSplitTp;
  plan: SplitPlanResult;
  screenIds: string[];
  /** SCREEN 인데 고른 화면이 0개이거나 전부(두 번째로 읽지 않음). */
  screenUnusable: boolean;
}

/**
 * 나누기 계획 읽기. SCREEN 은 서버가 안 적은 화면을 LOSS 로 보므로
 * 먼저 screenParts "" 로 화면 목록을 받고, 고른 화면 → 1 · 나머지 → 0 으로 다시 읽는다.
 */
export async function loadSplitPlan(api: Pick<RoleCleanApi, "searchSplitPlan">, roleId: string, tp: RoleSplitTp, picked: readonly string[]): Promise<LoadedSplitPlan> {
  if (tp !== "SCREEN") {
    const plan = await api.searchSplitPlan({ roleId, splitTp: tp });
    return { tp, plan, screenIds: plan.screens.map((s) => s.OBJECT_ID), screenUnusable: false };
  }
  const first = await api.searchSplitPlan({ roleId, splitTp: "SCREEN", screenParts: "" });
  const screenIds = first.screens.map((s) => s.OBJECT_ID);
  const pk = pickedCount(picked, screenIds);
  if (pk === 0 || pk >= screenIds.length) return { tp, plan: first, screenIds, screenUnusable: true };
  const plan = await api.searchSplitPlan({ roleId, splitTp: "SCREEN", screenParts: screenPartsOf(picked, screenIds) });
  return { tp, plan, screenIds, screenUnusable: false };
}

/** 계획을 쓸 수 없는 이유 글(막힘 · 조각 2개 미만). 쓸 수 있으면 null. */
export function planBlockText(plan: SplitPlanResult): string | null {
  const s = plan.summary[0];
  if (!s) return "나누기 계획을 받지 못했습니다.";
  const block = splitBlockText(s.BLOCK_CD, s.LOST_TOKENS);
  if (block) return block;
  return plan.parts.length < 2 ? "이 방법으로는 나눌 것이 없습니다." : null;
}

// ── 조각 값 ─────────────────────────────────────────────────

/** 사람이 고친 값(조각 번호별). */
export type PartEdits = Readonly<Record<number, Partial<Pick<SplitPartInput, "roleId" | "roleNm" | "roleDesc">>>>;
/** 「기존 역할 쓰기」로 바꾼 조각(조각 번호 → 기존 역할 ID). */
export type PartReuse = Readonly<Record<number, string>>;

/** 계획 값 + 고친 값 + 기존 역할로 바꾼 조각. 계획이 다시 쓰는 조각(REUSE_ROLE_ID)은 고친 값을 받지 않는다. */
export function partInputs(plan: SplitPlanResult, roleNm: string, edits: PartEdits, reuse: PartReuse): SplitPartInput[] {
  return splitPartInputs(plan, roleNm).map((p, i) => {
    const no = plan.parts[i].PART_NO;
    if (p.reuse) return p;
    if (reuse[no]) return reusePart(p, reuse[no]);
    return { ...p, ...(edits[no] ?? {}) };
  });
}

// ── 중복 확인 ───────────────────────────────────────────────

export type PartDup =
  /** 계획 · 사람이 기존 역할을 다시 씀. byUser = 「기존 역할 쓰기」로 바꿈(되돌릴 수 있음). */
  | { kind: "reuse"; roleId: string; byUser: boolean }
  /** 미리보기 SAME — 같은 기존 역할이 있음(저장 막음, 「기존 역할 쓰기」 권함). */
  | { kind: "same"; simRoleId: string }
  /** 미리보기 90% 이상 — 경고만. */
  | { kind: "warn"; simRoleId: string; pct: number }
  | { kind: "new" };

/** 비슷함 줄의 상대 역할(PLUS 면 기존 역할). */
const simTarget = (r: SimCheckRow): string | null => (r.REASON_CD === "PLUS" ? r.PLUS_BASE_ROLE_ID ?? r.SIM_ROLE_ID : r.SIM_ROLE_ID ?? r.PLUS_BASE_ROLE_ID);

/** 조각마다 중복 확인. similar = 지금 값과 맞는 미리보기의 similar(없으면 빈 목록). */
export function partDups(inputs: readonly SplitPartInput[], similar: readonly SimCheckRow[], reuse: PartReuse, partNos: readonly number[]): PartDup[] {
  const byRole = new Map(similar.map((r) => [r.ROLE_ID, r] as const));
  return inputs.map((p, i) => {
    if (p.reuse) return { kind: "reuse", roleId: p.roleId, byUser: !!reuse[partNos[i]] };
    const r = byRole.get(p.roleId.trim());
    const sim = r ? simTarget(r) : null;
    if (r && sim && r.REASON_CD === "SAME") return { kind: "same", simRoleId: sim };
    if (r && sim && r.VERDICT !== "OK" && (r.SAME_PCT ?? 0) >= WARN_PCT) return { kind: "warn", simRoleId: sim, pct: r.SAME_PCT ?? 0 };
    return { kind: "new" };
  });
}

/** 조각이 가리키는 역할 ID 가 겹치나(다시 쓰는 조각끼리 같은 역할 등). */
export function dupPartIds(inputs: readonly SplitPartInput[]): string[] {
  const seen = new Set<string>();
  const out = new Set<string>();
  for (const p of inputs) {
    const id = p.roleId.trim().toUpperCase();
    if (!id) continue;
    if (seen.has(id)) out.add(p.roleId.trim());
    seen.add(id);
  }
  return [...out];
}

// ── 저장 막는 이유 ──────────────────────────────────────────

export interface SplitSaveState {
  planBlock: string | null;
  partCnt: number;
  checks: readonly SplitPartCheck[];
  dupIds: readonly string[];
  dups: readonly PartDup[];
  reasonErr: string | null;
  retireFails: number;
  busy: boolean;
}

/** 저장 버튼을 막는 첫 이유(하단 글). 저장할 수 있으면 null. */
export function saveBlockText(s: SplitSaveState): string | null {
  if (s.busy) return "처리 중입니다.";
  if (s.planBlock) return s.planBlock;
  if (s.partCnt < 2) return "나눌 조각이 2개 이상이어야 합니다";
  if (!splitPartsOk(s.checks)) return "조각의 역할 ID · 이름 · 목적을 고치세요";
  if (s.dupIds.length) return `두 조각이 같은 역할(${s.dupIds.join(", ")})을 가리킵니다`;
  if (s.dups.some((d) => d.kind === "same")) return "기존 역할과 같은 조각은 「기존 역할 쓰기」를 누르세요";
  if (s.retireFails) return "없앨 역할 검사에서 막혔습니다";
  if (s.reasonErr) return s.reasonErr;
  return null;
}

// ── 저장 흐름 ───────────────────────────────────────────────

export const loseText = (n: number): string => `받는 사람 ${fmtNum(n)}명의 권한이 줄어듭니다.`;

export type SplitSaveOutcome =
  | { type: "done"; applyId: string }
  /** 잃는 사람이 있다 — 「줄어들어도 저장」을 한 번 더 눌러야 한다. */
  | { type: "confirm"; preview: ImpactResult | null; lose: number }
  /** 없앨 역할 검사에서 막힘. */
  | { type: "blocked"; preview: ImpactResult }
  /** 실패 — 창은 열어 둔다. */
  | { type: "error"; message: string };

export interface SplitSaveInput {
  roleId: string;
  reason: string;
  changes: readonly PermChangeRow[];
}

/** 미리보기(사유 칸 = 미리보기용 글). 중복 확인 · 잃는 사람 · 사유 최대 길이를 얻는다. */
export const previewSplit = (api: Pick<RoleCleanApi, "applyRoleClean">, roleId: string, changes: readonly PermChangeRow[]): Promise<ImpactResult> =>
  api.applyRoleClean({ kind: "SPLIT", targetRoleId: roleId, reason: PREVIEW_REASON, previewYn: "Y", confirmLoss: "N", changes });

/**
 * 저장 버튼 한 번.
 * - confirmed=false: 진짜 사유로 미리보기 → 막힘이면 blocked · 잃는 사람이 있으면 confirm · 없으면 이어서 저장(confirmLoss N).
 * - confirmed=true: 확인을 마쳤으니 confirmLoss Y 로 바로 저장.
 * - 저장 중 PERM_NEED_CONFIRM 이 오면 confirm 으로 돌아간다.
 */
export async function runSplitSave(api: Pick<RoleCleanApi, "applyRoleClean">, input: SplitSaveInput, confirmed: boolean): Promise<SplitSaveOutcome> {
  const base = { kind: "SPLIT" as const, targetRoleId: input.roleId, reason: input.reason.trim(), changes: input.changes };
  let preview: ImpactResult | null = null;
  if (!confirmed) {
    try {
      preview = await api.applyRoleClean({ ...base, previewYn: "Y", confirmLoss: "N" });
    } catch (e) {
      return { type: "error", message: cleanErrorText(e).message };
    }
    if (failedRetire(preview).length) return { type: "blocked", preview };
    const lose = impactCounts(preview).lose;
    if (lose > 0) return { type: "confirm", preview, lose };
  }
  try {
    const r = await api.applyRoleClean({ ...base, previewYn: "N", confirmLoss: confirmed ? "Y" : "N" });
    return { type: "done", applyId: r.APPLY_ID };
  } catch (e) {
    const err = cleanErrorText(e);
    if (err.needConfirm != null) return { type: "confirm", preview, lose: err.needConfirm };
    return { type: "error", message: err.message };
  }
}
