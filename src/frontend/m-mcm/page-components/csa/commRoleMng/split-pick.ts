/**
 * 「이 역할의 퍼미션」 화면 체크 → 나누기(M5) 순수 함수.
 */

/** 그리드가 알려 준 선택 전체(next)와 지금 고른 것(picked)의 차이 → 켜질 화면 · 꺼질 화면. */
export function pickDiff(next: readonly (string | number)[], picked: ReadonlySet<string>): { on: string[]; off: string[] } {
  const n = new Set(next.map(String));
  return { on: [...n].filter((id) => !picked.has(id)), off: [...picked].filter((id) => !n.has(id)) };
}

/** 「고른 화면으로 나누기」를 켤 수 있나 — 1개 이상, 전부는 아님. */
export const canSplitPicked = (pickedCnt: number, screenCnt: number): boolean => pickedCnt >= 1 && pickedCnt < screenCnt;

/** 나누기를 잠그는 이유. 저장 안 한 퍼미션 변경이 있으면 서버 계획(조회 값 기준)이 화면과 달라 잠근다. 부모가 준 이유가 먼저. */
export const splitLockReason = (parentReason: string | null, pendingCnt: number): string | null =>
  parentReason ?? (pendingCnt > 0 ? "저장한 뒤 나눌 수 있습니다." : null);
