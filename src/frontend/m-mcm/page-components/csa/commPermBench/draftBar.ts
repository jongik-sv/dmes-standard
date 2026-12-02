/**
 * 작업대 초안 줄 · 못 쓰는 버튼 이유(D34 · D35) 순수 계산.
 * - editBlockedText: 편집 버튼을 흐리게 할 때 보일 이유(canEdit 이 거짓인 까닭)
 * - draftWarnCount: 초안 줄 「경고 n」 = 적용 전 확인에 나오는 줄 수
 * - draftStep: 작업 순서 3단계(고르기 → 바꾸기 → 적용) 중 지금 단계
 */
import type { ImpactResult } from "./types";
import type { DraftStatus } from "./useBenchDraft";

export interface EditState {
  phase: number;
  draftStatus: DraftStatus;
  discarding: boolean;
  benchLoading: boolean;
}

/** 편집할 수 없는 이유. 편집할 수 있으면 null. 순서 = useBenchState 의 canEdit 조건 순서. */
export function editBlockedText(s: EditState): string | null {
  if (s.phase < 2) return "1단계(보기만)에서는 고치지 않습니다";
  if (s.draftStatus === "loading") return "저장된 초안을 읽는 중입니다";
  if (s.draftStatus === "failed") return "저장된 초안을 읽지 못했습니다. 초안 줄에서 다시 읽습니다";
  if (s.draftStatus === "corrupt") return "초안이 깨졌습니다. 초안 줄에서 초안을 버린 뒤 고칩니다";
  if (s.discarding) return "초안을 버리는 중입니다";
  if (s.benchLoading) return "자료를 다시 읽는 중입니다";
  return null;
}

/**
 * 초안 줄 「경고 n」. 적용 전 확인에 나오는 줄을 센다:
 * 비슷한 역할(막음 · 사유) + 합치기 · 나누기 검사 실패 + 권한이 같은 그룹 + 이름 경고.
 */
export function draftWarnCount(impact: ImpactResult | null): number {
  if (!impact) return 0;
  const sim = (impact.similar ?? []).filter((r) => r.VERDICT === "BLOCK" || r.VERDICT === "WARN").length;
  const retire = (impact.retire ?? []).filter((r) => r.RETIRE_TP && r.FAIL_CD).length;
  return sim + retire + (impact.groupSame?.length ?? 0) + (impact.roleWarn?.length ?? 0);
}

export type DraftStep = 1 | 2 | 3;

/** 작업 순서 단계. 바꾼 것 있음 = 3(적용), 고른 것 있음 = 2(바꾸기), 아니면 1(고르기). */
export function draftStep(count: number, picked: boolean): DraftStep {
  if (count > 0) return 3;
  return picked ? 2 : 1;
}

export const DRAFT_STEPS: readonly { step: DraftStep; text: string }[] = [
  { step: 1, text: "고르기" },
  { step: 2, text: "바꾸기" },
  { step: 3, text: "적용" },
];

/** 빈 초안 안내(D34). */
export const DRAFT_EMPTY_TEXT = "초안은 따로 만들지 않음 — 버튼을 누르면 모임";
