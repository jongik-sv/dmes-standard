/**
 * 합치기 · 사용 안 함 창이 같이 쓰는 저장 흐름 — phase5-contract.md §3.4.
 * 미리보기(previewYn=Y) → 잃는 사람이 있으면 한 번 더 확인 → 저장(previewYn=N).
 * 화면(clean-parts.tsx 의 useCleanFlow)은 이 함수가 돌려준 결과만 그린다. 서버 호출 순서는 여기서만 정한다.
 */
import { fmtNum } from "../commPermBench/model";
import type { ImpactResult, PermChangeRow } from "../commPermBench/types";
import { cleanErrorText, type CleanKind, type RoleCleanApi } from "./clean-api";
import { failedRetire, impactCounts } from "./clean-change";

export interface CleanSaveInput {
  kind: CleanKind;
  targetRoleId: string;
  reason: string;
  changes: readonly PermChangeRow[];
}

/** 한 번 누른 저장이 끝난 모양. */
export type CleanSaveOutcome =
  /** 저장함. */
  | { type: "done"; applyId: string }
  /** 잃는 사람이 있다 — 「줄어들어도 저장」을 한 번 더 눌러야 한다. */
  | { type: "confirm"; preview: ImpactResult | null; message: string }
  /** 없앨 역할 검사에서 막힘 — 저장할 수 없다. */
  | { type: "blocked"; preview: ImpactResult }
  /** 실패 — 창은 열어 둔다. */
  | { type: "error"; preview: ImpactResult | null; message: string };

/** 잃는 사람 확인 글. */
export const loseText = (n: number): string => `${fmtNum(n)}명의 권한이 줄어듭니다.`;

/**
 * 저장 버튼 한 번.
 * - confirmed=false: 미리보기(없으면 부름) → 막힘이면 blocked · 잃는 사람이 있으면 confirm · 없으면 이어서 저장.
 * - confirmed=true: 확인을 마쳤으니 미리보기를 건너뛰고 confirmLoss=Y 로 저장.
 * - 저장 중 PERM_NEED_CONFIRM 이 오면(그새 사람이 바뀜) confirm 으로 돌아간다.
 */
export async function runCleanSave(api: RoleCleanApi, input: CleanSaveInput, state: { confirmed: boolean; preview: ImpactResult | null }): Promise<CleanSaveOutcome> {
  const base = { kind: input.kind, targetRoleId: input.targetRoleId, reason: input.reason.trim(), changes: input.changes };
  let preview = state.preview;
  if (!state.confirmed) {
    if (!preview) {
      try {
        preview = await api.applyRoleClean({ ...base, previewYn: "Y", confirmLoss: "N" });
      } catch (e) {
        return { type: "error", preview: null, message: cleanErrorText(e).message };
      }
    }
    if (failedRetire(preview).length > 0) return { type: "blocked", preview };
    const { lose } = impactCounts(preview);
    if (lose > 0) return { type: "confirm", preview, message: loseText(lose) };
  }
  try {
    const r = await api.applyRoleClean({ ...base, previewYn: "N", confirmLoss: state.confirmed ? "Y" : "N" });
    return { type: "done", applyId: r.APPLY_ID };
  } catch (e) {
    const c = cleanErrorText(e);
    if (c.needConfirm != null) return { type: "confirm", preview, message: c.message };
    return { type: "error", preview, message: c.message };
  }
}
