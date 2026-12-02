/**
 * 창이 고른 값 → `applyRoleClean` 의 변경 줄(PermChangeRow[]) 만드는 순수 함수 — phase5-contract.md §3.4.
 * 줄 만들기 규칙은 작업대 clean.ts(mergeDraft · splitDraft · reuseSplitPart)를 그대로 쓴다. 초안(DraftMap)은 거치지 않고 줄만 낸다.
 */
import { draftRows, EMPTY_DRAFT, keyOf } from "../commPermBench/draft";
import {
  mergeDraft,
  mergeReady,
  reuseSplitPart,
  screenPartsParam,
  splitDraft,
  type MergeChoice,
  type SplitPartInput,
} from "../commPermBench/clean";
import type { RolePermMap } from "../commPermBench/model";
import { SIM_MEMO_MAX, SIM_REASON_MIN, simPrefixRoom } from "../commPermBench/similar";
import type { ImpactResult, MergePlanResult, PermChangeRow, RetireRow, SimCheckRow, SplitPlanResult } from "../commPermBench/types";

export type { MergeChoice, SplitPartInput };

/**
 * 합치기 변경 줄 — 그룹 교체 · A 에 더함 · B 사용 안 함(MERGE). 「한쪽에만 있던 권한」을 아직 안 골랐으면 null.
 * onlyChoice = 한쪽에만 있던 권한 전체에 하는 하나의 선택(시안은 한 번에 고른다). 없앨 역할에만 있는 화면이 없으면 안 골라도 된다.
 */
export function mergeChanges(plan: MergePlanResult, onlyChoice: MergeChoice | null, keepPerms: RolePermMap): PermChangeRow[] | null {
  const choice = new Map<string, MergeChoice>();
  if (onlyChoice) for (const r of plan.onlyRetire) choice.set(r.OBJECT_ID, onlyChoice);
  if (!mergeReady(plan, choice)) return null;
  const rows = draftRows(mergeDraft(EMPTY_DRAFT, plan, choice, keepPerms));
  return rows.length ? rows : null;
}

/** 사용 안 함 변경 줄 — 역할 하나를 끈다(RETIRE_TP 없음). */
export const offChanges = (roleId: string): PermChangeRow[] => [
  { TP: "ROLE", KEY1: roleId, KEY2: "", OP: "UPD", BTN_PERM: null, POPUP_PERM: null, USE_TP: "N" },
];

/** 나누기 변경 줄 — 새 조각 만들기 · 그룹 교체 · 나눈 역할 사용 안 함(SPLIT). 막힌 계획 · 조각 없음 = null. */
export function splitChanges(plan: SplitPlanResult, parts: readonly SplitPartInput[]): PermChangeRow[] | null {
  const rows = draftRows(splitDraft(EMPTY_DRAFT, plan, parts));
  return rows.length ? rows : null;
}

/** 새 조각을 기존 역할로 바꿔 쓴다(중복 확인이 같음일 때) — 조각 값만 바꿔 돌려준다(reuse=true, roleId=기존 역할). */
export const reusePart = (p: SplitPartInput, existingRoleId: string): SplitPartInput => ({ ...p, roleId: existingRoleId, reuse: true });

/** 이미 만든 변경 줄에서 새 조각 하나를 기존 역할로 바꾼다(작업대 reuseSplitPart 와 같은 규칙, 줄 → 줄). */
export function reuseSplitRows(rows: readonly PermChangeRow[], retireRoleId: string, newRoleId: string, existingRoleId: string): PermChangeRow[] {
  const d = new Map(rows.map((r) => [keyOf(r), r]));
  return draftRows(reuseSplitPart(d, retireRoleId, newRoleId, existingRoleId));
}

/** 나누기 SCREEN: 고른 화면 → ②(1), 나머지 → ①(0). 서버는 안 적은 화면을 LOSS 로 본다. */
export function screenPartsOf(pickedObjectIds: readonly string[], allObjectIds: readonly string[]): string {
  const picked = new Set(pickedObjectIds);
  return screenPartsParam(new Map(allObjectIds.map((id) => [id, picked.has(id) ? 1 : 0] as const)));
}

// ── 사유 ────────────────────────────────────────────────────

/** 사유 최대 글자 수 = 합계 1,000자 − 서버가 메모 앞에 붙이는 「[유사] …」 글(A12·§3.4). */
export const reasonRoom = (similar: readonly SimCheckRow[] | undefined): number => Math.max(SIM_MEMO_MAX - simPrefixRoom(similar ?? []), SIM_REASON_MIN);

/** 사유 오류 글. 바르면 null. */
export function reasonError(reason: string, room: number = SIM_MEMO_MAX): string | null {
  const n = [...reason.trim()].length;
  if (n < SIM_REASON_MIN) return `사유를 ${SIM_REASON_MIN}자 이상 씁니다.`;
  if (n > room) return `사유는 ${room}자까지 쓸 수 있습니다.`;
  return null;
}

// ── 미리보기 읽기 ───────────────────────────────────────────

/** 미리보기 `summary[0]` 의 얻는 · 잃는 사람 · 화면 수. 없으면 0. */
export function impactCounts(r: ImpactResult | null): { gain: number; lose: number; screens: number } {
  const s = r?.summary?.[0];
  return { gain: s?.GAIN_USER_CNT ?? 0, lose: s?.LOSE_USER_CNT ?? 0, screens: s?.SCREEN_CNT ?? 0 };
}

/** 미리보기 `similar` 중 사람이 눈여겨볼 줄(경고 · 막음). */
export const warnedSimilar = (r: ImpactResult | null): SimCheckRow[] => (r?.similar ?? []).filter((x) => x.VERDICT !== "OK");

/** 없앤 역할 검사에서 막힌 줄(FAIL_CD 있음). */
export const failedRetire = (r: ImpactResult | null): RetireRow[] => (r?.retire ?? []).filter((x) => !!x.FAIL_CD);

// ── 그룹 이름 ───────────────────────────────────────────────

/** 합치기 · 나누기 계획의 그룹 줄. 서버가 ROLE_GROUP_NM 을 주면(S4) 이름을, 없으면 ID 를 보인다. */
export const groupLabel = (g: { ROLE_GROUP_ID: string; ROLE_GROUP_NM?: string | null }): string => g.ROLE_GROUP_NM?.trim() || g.ROLE_GROUP_ID;
