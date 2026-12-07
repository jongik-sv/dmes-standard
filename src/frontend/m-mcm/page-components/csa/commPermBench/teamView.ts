/**
 * 작업대 「팀」 모드의 역할 · 메뉴 · 미리보기 계산(4단계) — 화면 · API 와 떨어진 순수 함수.
 *
 * 팀 모드는 「이 팀 표준만 받은 사람」을 본다(사람 기준의 앞 사람이 아니다).
 *   - 역할 = 팀 표준 그룹(초안 DEPT_GRP 를 얹은 색인이면 초안까지)에 든 역할. 서버 PermGraph 와 같이 팀 표준 불가 그룹도 받는다(넣기만 막는다).
 *   - 쓰는 역할 = 사용 중 그룹으로 받고 역할도 사용 중(서버 PermEvaluator groupActive · 역할 사용 여부와 같다).
 *   - 메뉴 = 역할 트리 하나를 뼈대로, 화면 줄 VISIBLE 을 쓰는 역할 퍼미션으로 다시 정한다(역할 기준 미리보기의 화면 초안 규칙과 같다:
 *     퍼미션 줄이 있으면 보임 · 메뉴 · 오브젝트 사용 안 함이면 안 보임 · SYSADMIN 은 모두).
 *   - 버튼 = 쓰는 역할마다 effectivePerm 을 합친다(역할 기준 미리보기의 여러 역할판).
 */
import { PERM_SYSADMIN_ROLE_ID, type BenchMenuRow, type PermSource, type RolePermRow } from "./types";
import { personalGroupsOf, teamSourcesOf } from "./team";
import {
  buildMenuTree,
  effectivePerm,
  groupsOfUser,
  hasPerm,
  objUseOf,
  parseTokens,
  rolesOfGroup,
  type BenchIndex,
  type MenuTree,
  type ObjAllowed,
  type RolePermMap,
} from "./model";

/** 팀 표준에 넣을 수 없는 그룹인가(TeamStdCol 과 같은 판정 — 민감 그룹 · 서버가 막은 그룹 · 시스템 관리자를 주는 그룹). */
export function isTeamStdBlocked(idx: BenchIndex, groupId: string, blockedIds?: ReadonlySet<string>): boolean {
  return idx.groupById.get(groupId)?.TEAM_STD_BLOCK_YN === "Y" || !!blockedIds?.has(groupId) || (idx.groupRoles.get(groupId) ?? []).includes(PERM_SYSADMIN_ROLE_ID);
}

/** 팀 표준 그룹. 색인에 팀 표준이 없으면 빈 목록. */
export const teamStdGroupsOf = (idx: BenchIndex, deptCd: string | null): string[] => (deptCd && idx.teams?.deptGroups.get(deptCd)) || [];

export interface TeamRole {
  roleId: string;
  /** 이 역할을 주는 팀 표준 그룹(팀 표준 순서). */
  groups: string[];
  /** 계산에 든다 = 사용 중 그룹으로 받고 역할도 사용 중. */
  active: boolean;
  /** 주는 그룹이 모두 사용 안 함. */
  groupOff: boolean;
  /** 주는 그룹 가운데 팀 표준에 넣을 수 없는 그룹이 있다. */
  blocked: boolean;
}

/** 팀 표준이 주는 역할(그룹 순서, 겹치면 한 번). */
export function teamRolesOf(idx: BenchIndex, deptCd: string | null, blockedIds?: ReadonlySet<string>): TeamRole[] {
  const byRole = new Map<string, TeamRole>();
  for (const g of teamStdGroupsOf(idx, deptCd)) {
    const gOn = idx.groupById.get(g)?.USE_TP !== "N";
    const gBlocked = isTeamStdBlocked(idx, g, blockedIds);
    for (const r of rolesOfGroup(idx, g)) {
      let row = byRole.get(r);
      if (!row) {
        row = { roleId: r, groups: [], active: false, groupOff: true, blocked: false };
        byRole.set(r, row);
      }
      if (!row.groups.includes(g)) row.groups.push(g);
      if (gOn) row.groupOff = false;
      if (gBlocked) row.blocked = true;
    }
  }
  for (const row of byRole.values()) row.active = !row.groupOff && idx.roleById.get(row.roleId)?.USE_TP !== "N";
  return [...byRole.values()];
}

/** 계산에 드는 팀 표준 역할 ID. */
export const activeTeamRoleIds = (idx: BenchIndex, deptCd: string | null): string[] =>
  teamRolesOf(idx, deptCd).filter((r) => r.active).map((r) => r.roleId);

export interface TeamRoleRow extends TeamRole {
  /** 초안 차이: add = 초안에서 받게 됨 · del = 초안에서 잃음(초안 색인에 없음). */
  chg: "add" | "del" | null;
}

/** 역할 칸 줄 = 초안 색인의 역할 + 초안에서 잃는 역할(끝에, del). base 는 현재 값 색인. */
export function teamRoleRows(view: BenchIndex, base: BenchIndex, deptCd: string | null, blockedIds?: ReadonlySet<string>): TeamRoleRow[] {
  const now = teamRolesOf(view, deptCd, blockedIds);
  const was = teamRolesOf(base, deptCd, blockedIds);
  const wasIds = new Set(was.map((r) => r.roleId));
  const nowIds = new Set(now.map((r) => r.roleId));
  return [
    ...now.map((r) => ({ ...r, chg: wasIds.has(r.roleId) ? null : ("add" as const) })),
    ...was.filter((r) => !nowIds.has(r.roleId)).map((r) => ({ ...r, chg: "del" as const })),
  ];
}

// ── 사람 기준 역할 칸 잠금 ───────────────────────────────────

export interface TeamHeldRole {
  /** 이 역할을 그 사람에게 팀 표준으로 주는 그룹(살아 있는 팀 소속의 팀 표준). */
  teamGroups: string[];
  /** 개인 소속 그룹으로도 받는다(역할 그룹 칸 「개인 소속 겹침」과 같은 뜻). */
  overlap: boolean;
}

/**
 * 사람이 팀 표준으로 받는 역할. 사람 화면 역할 칸은 이 역할을 잠긴 체크로 보이고 고치지 않는다(팀 모드에서 고친다).
 * 휴직 · 퇴사로 팀 표준에서 빠진 사람은 없다(teamSourcesOf 와 같다).
 */
export function teamHeldRolesOf(idx: BenchIndex, userId: string | null): Map<string, TeamHeldRole> {
  const out = new Map<string, TeamHeldRole>();
  if (!userId) return out;
  const fromTeam = teamSourcesOf(idx, userId);
  if (!fromTeam.size) return out;
  const own = personalGroupsOf(idx, userId);
  for (const g of groupsOfUser(idx, userId)) {
    for (const r of rolesOfGroup(idx, g)) {
      const row = out.get(r) ?? { teamGroups: [], overlap: false };
      if (fromTeam.has(g)) row.teamGroups.push(g);
      if (own.includes(g)) row.overlap = true;
      out.set(r, row);
    }
  }
  for (const [r, row] of out) {
    if (!row.teamGroups.length) out.delete(r);
  }
  return out;
}

/** 고른 그룹을 그 사람이 팀 표준으로 받는가 — 그 그룹의 역할 넣기 · 빼기는 팀 표준을 바꾸므로 사람 화면에서 잠근다. */
export const isTeamGroupOf = (idx: BenchIndex, userId: string | null, groupId: string | null): boolean =>
  !!userId && !!groupId && teamSourcesOf(idx, userId).has(groupId);

/** 팀 모드 역할 · 메뉴 · 미리보기 칸의 빈 안내. 보일 역할이 있으면 null. */
export function teamEmptyText(teamCd: string | null, ready: boolean, groupCnt: number, roleCnt: number): string | null {
  if (!teamCd) return "팀을 고릅니다.";
  if (!ready) return "팀 표준을 읽는 중입니다.";
  if (!groupCnt) return "이 팀은 팀 표준이 없습니다.";
  return roleCnt ? null : "팀 표준 그룹에 든 역할이 없습니다.";
}

/** 퍼미션을 다 읽었는가(SYSADMIN 은 퍼미션 줄 없이 받는다). */
export const permsReady = (roleIds: readonly string[], perms: ReadonlyMap<string, RolePermMap>): boolean =>
  roleIds.every((r) => r === PERM_SYSADMIN_ROLE_ID || perms.has(r));

/**
 * 역할 여럿의 퍼미션을 오브젝트마다 합친 줄(메뉴 칸 「팀 전체」 보기). 버튼 · 팝업 = 각 역할 값의 합(앞 역할 순서),
 * 오브젝트 칸(허용 값 · 메뉴 경로)은 먼저 나온 줄. SYSADMIN 은 줄이 없어 넣지 않는다. 다 읽지 않았으면 undefined.
 */
export function unionRolePerm(roleIds: readonly string[], perms: ReadonlyMap<string, RolePermMap>): RolePermMap | undefined {
  if (!permsReady(roleIds, perms)) return undefined;
  const out = new Map<string, RolePermRow>();
  for (const r of roleIds) {
    for (const row of perms.get(r)?.values() ?? []) {
      const had: RolePermRow | undefined = out.get(row.OBJECT_ID);
      // 퍼미션 없는 빈 줄(BTN_PERM null — hasPerm 과 같은 판정)은 아직 줄이 없을 때만 둔다
      if (row.BTN_PERM === null) {
        if (!had) out.set(row.OBJECT_ID, row);
        continue;
      }
      if (!had || had.BTN_PERM === null) {
        // 빈 줄(퍼미션 없음)은 퍼미션 줄이 덮는다 — 오브젝트 칸은 먼저 나온 줄 그대로
        out.set(row.OBJECT_ID, had ? { ...had, BTN_PERM: row.BTN_PERM, POPUP_PERM: row.POPUP_PERM, AI_PERM: row.AI_PERM ?? null } : row);
        continue;
      }
      const btn = [...new Set([...parseTokens(had.BTN_PERM), ...parseTokens(row.BTN_PERM)])].join(",");
      const pop = [...new Set([...parseTokens(had.POPUP_PERM), ...parseTokens(row.POPUP_PERM)])].join(",");
      const ai = [...new Set([...parseTokens(had.AI_PERM), ...parseTokens(row.AI_PERM)])].join(",");
      out.set(row.OBJECT_ID, { ...had, BTN_PERM: btn, POPUP_PERM: pop || null, AI_PERM: ai || null });
    }
  }
  return out;
}

/**
 * 「팀 표준만 받은 사람」의 메뉴 트리. skeleton = 팀 표준 역할 하나의 역할 트리(역할 트리는 그 셋의 화면을 모두 담는다).
 * 화면 줄 VISIBLE = 메뉴 · 오브젝트가 사용 중이고, 쓰는 역할 가운데 SYSADMIN 이 있거나 그 화면 퍼미션 줄이 있는 역할이 있다.
 * 모듈 · 폴더 줄은 그대로 둔다. 퍼미션을 다 읽지 않았으면 undefined.
 */
export function teamMenuTree(skeleton: MenuTree, roleIds: readonly string[], perms: ReadonlyMap<string, RolePermMap>): MenuTree | undefined {
  if (!permsReady(roleIds, perms)) return undefined;
  const admin = roleIds.includes(PERM_SYSADMIN_ROLE_ID);
  const rows = skeleton.rows.map((m): BenchMenuRow => {
    const oid = m.OBJECT_ID;
    if (!oid) return m;
    const objOff = objUseOf(m) === true;
    const granted = admin || roleIds.some((r) => hasPerm(perms.get(r)?.get(oid)));
    const visible = granted && !objOff && m.USE_TP !== "N";
    const REASON = visible
      ? m.SHOW_TP === "N" ? "MENU_HIDDEN" : null
      : objOff ? "OBJ_UNUSED" : !roleIds.length ? "NO_ROLE" : "NO_PERM";
    return { ...m, VISIBLE: visible ? "Y" : "N", REASON };
  });
  return buildMenuTree(rows);
}

/** 버튼 · 팝업 값마다 그 값을 켠 역할(허용 값 순서). */
export interface TeamPermOf {
  btn: Map<string, string[]>;
  popup: Map<string, string[]>;
}

/** 오브젝트 하나에서 쓰는 역할마다 effectivePerm 을 합친다. 역할 · 오브젝트 사용 안 함은 빠진다. */
export function teamPermOf(
  idx: BenchIndex,
  roleIds: readonly string[],
  perms: ReadonlyMap<string, RolePermMap>,
  objectId: string,
  allowed: ObjAllowed,
  objUnused: boolean,
): TeamPermOf {
  const btn = new Map<string, string[]>(allowed.btn.map((c) => [c, []]));
  const popup = new Map<string, string[]>(allowed.popup.map((c) => [c, []]));
  for (const r of roleIds) {
    const eff = effectivePerm(r, perms.get(r)?.get(objectId), allowed, { roleUnused: idx.roleById.get(r)?.USE_TP === "N", objUnused });
    for (const c of eff.btn) btn.get(c)?.push(r);
    for (const c of eff.popup) popup.get(c)?.push(r);
  }
  return { btn, popup };
}

/**
 * 미리보기에 넘길 트리. 서버 초안 보기(DRAFT)면 초안 트리를 보이고 현재 트리와 비교한다.
 * 팀 모드는 서버 초안 트리를 읽지 않고 화면 초안으로 계산하므로 늘 뼈대(현재) 트리를 넘긴다.
 */
export function previewTreesOf<T>(look: PermSource, inTeam: boolean, cur: T | undefined, draft: T | undefined): { cmp: boolean; tree: T | undefined; baseTree: T | undefined } {
  const cmp = look === "DRAFT" && !inTeam;
  return { cmp, tree: cmp ? draft : cur, baseTree: cmp ? cur : undefined };
}
