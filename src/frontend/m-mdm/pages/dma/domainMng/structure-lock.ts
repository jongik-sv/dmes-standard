/**
 * 기본 속성의 종류·타입·단위 잠금(기능설계서 §7.3, D-159).
 * - 하위 신규: 부모 값으로 고정.
 * - 수정: 운영은 고정(S01). 개발 환경(서버 설정 허용)이면 최상위 도메인만 연다 — 하위는 부모와 같아야 해서(S02) 열어도 바꿀 수 없다.
 */
export type DomainFormMode = "none" | "edit" | "new" | "child";

export function structureLockedFor(mode: DomainFormMode, structureChangeAllowed: boolean,
  parentDomainId: number | null | undefined): boolean {
  if (mode === "child") return true;
  if (mode !== "edit") return false;
  return !structureChangeAllowed || parentDomainId != null;
}
