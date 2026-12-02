/**
 * 역할 관리 「점검」 action 호출 — 계약 §3.3. 호출 방식 = api.ts 의 callAction(POST /api/mcm/oasis/commRoleMng/{action}).
 * 줄 목록은 응답 `grids.<칸>.rows` 가 callAction 에서 칸 이름 그대로 풀린다. 칸이 빠진 응답은 빈 목록으로 맞춘다.
 */
import { callAction } from "./api";
import type {
  CheckRolePermsParams,
  CheckRolePermsResult,
  SaveCleanStateParams,
  SaveCleanStateResult,
  SearchRoleCheckResult,
  SearchRoleMapResult,
  SearchRoleRankResult,
} from "./check-types";

/** 목록 칸 · 띠 — 입력 없음. */
export async function searchRoleCheck(): Promise<SearchRoleCheckResult> {
  const r = await callAction<Partial<SearchRoleCheckResult>>("searchRoleCheck", {});
  return { checks: r.checks ?? [], summary: r.summary ?? [] };
}

/** 한 역할 대 전체 순위. limit 기본 20(1-200). */
export async function searchRoleRank(roleId: string, limit?: number): Promise<SearchRoleRankResult> {
  const r = await callAction<Partial<SearchRoleRankResult>>("searchRoleRank", limit ? { roleId, limit } : { roleId });
  return { rank: r.rank ?? [], summary: r.summary ?? [] };
}

/** 중복 지도. folderId = 메뉴 폴더 고르기, limit 기본 40(2-80). */
export async function searchRoleMap(p: { folderId?: string; limit?: number } = {}): Promise<SearchRoleMapResult> {
  const params: Record<string, unknown> = {};
  if (p.folderId) params.folderId = p.folderId;
  if (p.limit) params.limit = p.limit;
  const r = await callAction<Partial<SearchRoleMapResult>>("searchRoleMap", params);
  return { roles: r.roles ?? [], cells: r.cells ?? [], summary: r.summary ?? [] };
}

/** 만들기 전 · 저장 전 확인(읽기 전용). perms = 저장 전 퍼미션 전부. */
export async function checkRolePerms(p: CheckRolePermsParams): Promise<CheckRolePermsResult> {
  const r = await callAction<Partial<CheckRolePermsResult>>(
    "checkRolePerms",
    p.roleId ? { roleId: p.roleId } : {},
    { perms: { rows: p.perms } },
  );
  return { summary: r.summary ?? [], rank: r.rank ?? [] };
}

/** 그대로 둠(KEEP) · 되돌리기(UNDO). */
export async function saveCleanState(p: SaveCleanStateParams): Promise<SaveCleanStateResult> {
  const params: Record<string, unknown> = { roleId: p.roleId, state: p.state };
  if (p.reason) params.reason = p.reason;
  const r = await callAction<Partial<SaveCleanStateResult>>("saveCleanState", params);
  return { checks: r.checks ?? [], summary: r.summary ?? [] };
}
