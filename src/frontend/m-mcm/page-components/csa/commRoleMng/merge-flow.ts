/**
 * 합치기 창(RoleMergeModal) 순수 계산 — 어떤 값이 모이면 저장할 수 있나, 못 하면 이유는 무엇인가.
 * 서버 호출 순서는 clean-flow.ts. 여기는 계획 · 고른 것 · 사유만 본다.
 */
import { mergeCounts, mergeView, type MergeChoice } from "../commPermBench/clean";
import type { RolePermMap } from "../commPermBench/model";
import type { MergePlanResult, PermChangeRow } from "../commPermBench/types";
import { mergeChanges, reasonError } from "./clean-change";

export interface MergeSaveState {
  /** 저장에 보낼 변경 줄. 막힘이면 null. */
  rows: PermChangeRow[] | null;
  /** 저장 못 하는 이유(푸터 글). 저장 가능이면 null. */
  why: string | null;
  /** 한쪽에만 있던 권한을 골라야 하나(없으면 안 골라도 됨). */
  needChoice: boolean;
  dataPerm: boolean;
}

/** 저장 가능 판정. 데이터 권한 → 고르기 → 사유 순으로 막는 이유를 하나만 낸다. */
export function mergeSaveState(plan: MergePlanResult | null, choice: MergeChoice | null, keepPerms: RolePermMap, reason: string, room: number): MergeSaveState {
  if (!plan) return { rows: null, why: "합치기 계획을 읽는 중입니다", needChoice: false, dataPerm: false };
  const dataPerm = plan.summary[0]?.DATA_PERM_YN === "Y";
  const needChoice = plan.onlyRetire.length > 0;
  if (dataPerm) return { rows: null, why: "데이터 권한이 있어 합칠 수 없습니다", needChoice, dataPerm };
  const rows = mergeChanges(plan, choice, keepPerms);
  if (needChoice && !choice) return { rows: null, why: "「넣기 / 버림」을 고르세요", needChoice, dataPerm };
  const re = reasonError(reason, room);
  if (re) return { rows: null, why: re, needChoice, dataPerm };
  if (!rows) return { rows: null, why: "바꿀 것이 없습니다", needChoice, dataPerm };
  return { rows, why: null, needChoice, dataPerm };
}

/** 고른 처리에 따라 늘어나는 · 줄어드는 사람(화면별 수의 합 — 근사). 안 골랐으면 null. */
export function mergeEffect(plan: MergePlanResult, choice: MergeChoice | null): { gain: number; lose: number } | null {
  if (!choice) return null;
  return mergeCounts(plan, new Map(plan.onlyRetire.map((r) => [r.OBJECT_ID, choice] as const)));
}

/** 합치기 창에 보일 모양(그룹 수 · 한쪽에만 있던 권한 줄). */
export const mergeShape = (plan: MergePlanResult) => mergeView(plan);

/** 그룹 ID 를 n개까지만 보이는 글 — 「RG_A, RG_B 외 3개」. */
export function groupListText(ids: readonly string[], max = 4): string {
  if (ids.length <= max) return ids.join(", ");
  return `${ids.slice(0, max).join(", ")} 외 ${ids.length - max}개`;
}
