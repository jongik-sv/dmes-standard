"use client";

/**
 * commPermBench 화면 상태 — 고른 것(사람·그룹·역할·화면)·펼침·보는 기준·단계·초안을 한 곳에 둔다.
 *
 * 고르기 규칙 = 시안 mock-v16 fix()·H 처리기:
 *   - 사람 기준: 그룹은 그 사람이 속한 그룹만, 역할은 고른 그룹에 든 역할만 고른다. 어긋나면 첫 것으로 맞춘다.
 *   - 역할 기준: 사람·그룹 없이 역할만 고른다.
 *   - 고르기는 초안을 얹은 소속(viewBench)으로 맞춘다(시안 fix 가 DRAFT 를 보는 것과 같다).
 *
 * 단계(phase): 1 = 보기만(f2) · 2 = 초안 편집(f3) · 3 = 원래 프로그램 링크(f4).
 * 편집 처리기(`edit`)는 화면 초안(useBenchDraft)을 바꾼다. 칸·칩은 「현재 값 + 화면 초안」(draft.ts overlay*)으로 그린다.
 * 메뉴 셋(m23 D4·D5): 메뉴 칸·미리보기가 같은 셋(WEB · MOBIL · 전체)의 트리를 본다. 사람 기준·역할 기준이 같은 값을 쓰고, 마지막 고른 값을 브라우저에 둔다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { peekCurrentUser } from "@dk-oasis/shared/portal-shell";
import {
  allowedFromPermRow,
  ancestorsOf,
  defaultUserId,
  effectivePerm,
  firstUserWithRole,
  groupsGivingRole,
  groupsOfUser,
  hasPerm,
  objUseOf,
  rolesOfGroup,
  rolesOfUser,
  screenRowOf,
  type BenchBy,
  type BenchIndex,
  type BenchPhase,
  type MenuFilter,
  type MenuTree,
  type RolePermMap,
} from "./model";
import { PERM_SYSADMIN_ROLE_ID, type MenuSetChoice, type PermBenchApi, type PermChangeRow, type PermSource, type TeamListRow } from "./types";
import { useOpenWith, type OpenWith } from "./nav";
import { folderPermKey, offSpec, roleTreeKey, useBenchData, userTreeKey, type BenchData, type FreshRoles } from "./useBenchData";
import {
  changeKey,
  draftRoleIds,
  groupGivesSysadmin,
  linkSig,
  newRoleIds,
  overlayBench,
  overlayRolePerm,
  overlayRolePerms,
  permAiOf,
  permBaseOf,
  permSig,
  rebaseDraft,
  rowsOfSig,
  revertChange,
  roleSig,
  setLink,
  setPerm,
  setRegister,
  type DraftMap,
} from "./draft";
import { personalGroupsOf } from "./team";
import { useTeamList, withTeamStd, type TeamStd } from "./teamList";
import { activeTeamRoleIds, isTeamGroupOf, teamHeldRolesOf, teamRolesOf, teamStdGroupsOf } from "./teamView";
import { useBenchDraft, type BenchDraft } from "./useBenchDraft";

/**
 * 지금 만든 단계. 3 = 편집·초안(f3) + 원래 프로그램 링크(f4, nav.ts openLegacy·받는 화면 훅 연결됨).
 */
export const BENCH_PHASE: BenchPhase = 3;

export interface BenchSelection {
  phase: BenchPhase;
  by: BenchBy;
  userId: string | null;
  groupId: string | null;
  roleId: string | null;
  objectId: string | null;
  /** 고른 화면의 메뉴 줄 MENU_ID. 같은 화면이 여러 메뉴에 걸릴 때 누른 줄을 가린다. 모르면 null(먼저 나온 줄). */
  menuId: string | null;
  /** 원래 프로그램에서 넘어온 화면 — 역할 메뉴 트리를 읽으면 그 화면의 모듈·폴더를 펼치고 줄로 간다. */
  reveal: string | null;
  /** 메뉴 칸에서 펼친 모듈·폴더 MENU_ID. */
  open: ReadonlySet<string>;
  /** 미리보기 메뉴에서 펼친 모듈·폴더 MENU_ID. */
  nav: ReadonlySet<string>;
  mfilter: MenuFilter;
  /** 막대에 잠깐 보이는 안내. 다음 동작에서 지운다. */
  flash: string;
  /** 미리보기 「현재/초안」 보기(시안 look). 2단계부터 처음 값은 초안. */
  source: PermSource;
  /** 메뉴 셋(m23 D4). 메뉴 칸·미리보기 트리가 이 셋으로 거른 트리를 본다. 기본 WEB, 마지막 고른 값을 기억한다. */
  menuSet: MenuSetChoice;
  /**
   * 4단계 「팀」 모드(사람 기준 첫 두 칸 = 팀 · 팀 표준). 역할 · 메뉴 · 미리보기는 「이 팀 표준만 받은 사람」으로 본다.
   * 그룹 · 역할은 팀 표준 그룹 · 그 역할로만 고르고, 고르지 않으면(null) 팀 표준 역할 전부를 합쳐 본다.
   */
  team: boolean;
  /** 팀 모드에서 고른 팀(DEPT_CD). null = 목록 첫 팀. */
  teamSel: string | null;
  /** 팀 모드에 들어가기 전 사람 기준 그룹 · 역할 — 나오면 되돌린다. */
  personPick: { groupId: string | null; roleId: string | null } | null;
  /** 팀 모드: 팀 표준 칸에서 그룹을 열었다 — 역할 칸이 팀 표준 역할 목록 대신 그 그룹의 역할을 고친다. 역할만 고르면(그 역할을 주는 그룹이 따라 정해져도) false. */
  teamGroupOpen: boolean;
}

const INITIAL: BenchSelection = {
  phase: BENCH_PHASE,
  by: "person",
  userId: null,
  groupId: null,
  roleId: null,
  objectId: null,
  menuId: null,
  reveal: null,
  open: new Set(),
  nav: new Set(),
  mfilter: "granted",
  flash: "",
  source: BENCH_PHASE >= 2 ? "DRAFT" : "CUR",
  menuSet: "WEB",
  team: false,
  teamSel: null,
  personPick: null,
  teamGroupOpen: false,
};

// ── 메뉴 셋 기억(m23 D4) ────────────────────────────────────
// 칸 폭 저장(shared split-sizing `dmes:split:v1:{userId}:{key}`)과 같이 localStorage 에 사용자별로 둔다.
// 사용자를 아직 모르는 첫 그리기에서도 읽게 마지막 값(`…:last`)도 함께 적는다. 저장소가 막혀도 화면은 기본값(WEB)으로 돈다.

export const MENU_SET_KEY_PREFIX = "dmes:perm-bench:menu-set:v1:";
const MENU_SET_CHOICES: readonly MenuSetChoice[] = ["WEB", "MOBIL", "ALL"];

function localStore(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

const menuSetKeyOf = (userId: string) => `${MENU_SET_KEY_PREFIX}${userId || "last"}`;

/** 기억한 메뉴 셋. 없거나 모르는 값·저장소 오류면 WEB. */
export function loadMenuSet(): MenuSetChoice {
  try {
    const s = localStore();
    if (!s) return "WEB";
    const uid = peekCurrentUser()?.id ?? "";
    const v = (uid ? s.getItem(menuSetKeyOf(uid)) : null) ?? s.getItem(menuSetKeyOf(""));
    return MENU_SET_CHOICES.includes(v as MenuSetChoice) ? (v as MenuSetChoice) : "WEB";
  } catch {
    return "WEB";
  }
}

/** 메뉴 셋을 기억한다(사용자 키 + 마지막 값). 실패는 무시한다. */
export function saveMenuSet(set: MenuSetChoice): void {
  try {
    const s = localStore();
    if (!s) return;
    const uid = peekCurrentUser()?.id ?? "";
    if (uid) s.setItem(menuSetKeyOf(uid), set);
    s.setItem(menuSetKeyOf(""), set);
  } catch {
    // 저장 실패는 무시(고르기 자체는 동작)
  }
}

/**
 * 고른 것이 자료와 어긋나면 맞춘다(시안 fix). 바뀐 게 없으면 같은 객체를 돌려준다.
 * teamGroups = 팀 모드에서 고른 팀의 팀 표준 그룹(초안 얹은 값). 팀 모드면 그룹 · 역할을 이 그룹 · 그 역할로만 맞추고,
 * 어긋나면 첫 것이 아니라 비운다(비면 팀 표준 역할 전부를 합쳐 본다). 사람은 그대로 맞춰 둔다(팀 모드를 나오면 이어 본다).
 */
export function fixSelection(s: BenchSelection, idx: BenchIndex | null, teamGroups: readonly string[] = []): BenchSelection {
  if (!idx) return s;
  if (s.by === "role") {
    if (s.roleId && idx.roleById.has(s.roleId)) return s;
    const roleId = idx.roles.find((r) => r.ROLE_ID !== PERM_SYSADMIN_ROLE_ID)?.ROLE_ID ?? null;
    return roleId === s.roleId ? s : { ...s, roleId };
  }
  const userId = s.userId && idx.userById.has(s.userId) ? s.userId : defaultUserId(idx);
  if (s.team) {
    const groupId = s.groupId && teamGroups.includes(s.groupId) ? s.groupId : null;
    const roleId = groupId && s.roleId && rolesOfGroup(idx, groupId).includes(s.roleId) ? s.roleId : null;
    const teamGroupOpen = s.teamGroupOpen && !!groupId;
    return userId === s.userId && groupId === s.groupId && roleId === s.roleId && teamGroupOpen === s.teamGroupOpen ? s : { ...s, userId, groupId, roleId, teamGroupOpen };
  }
  const gs = userId ? groupsOfUser(idx, userId) : [];
  const groupId = s.groupId && gs.includes(s.groupId) ? s.groupId : gs[0] ?? null;
  const rs = rolesOfGroup(idx, groupId);
  const roleId = s.roleId && rs.includes(s.roleId) ? s.roleId : rs[0] ?? null;
  return userId === s.userId && groupId === s.groupId && roleId === s.roleId ? s : { ...s, userId, groupId, roleId };
}

const withAdded = (set: ReadonlySet<string>, ids: readonly string[]): ReadonlySet<string> =>
  ids.every((x) => set.has(x)) ? set : new Set([...set, ...ids]);

const toggled = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
};

export interface BenchActions {
  selectUser: (userId: string) => void;
  selectGroup: (groupId: string) => void;
  selectRole: (roleId: string) => void;
  /** 역할 기준에서 아무 역할이나 고른다. */
  selectRoleAny: (roleId: string) => void;
  /** 그룹과 역할을 함께 고른다(버튼 아래 역할 칩·「고칠 역할」·「고르기」). */
  goRole: (roleId: string, groupId: string) => void;
  setBy: (by: BenchBy) => void;
  /** 화면을 고른다. menuId = 누른 메뉴 줄(같은 화면이 여러 메뉴에 걸릴 때 그 줄의 모듈·폴더를 펼친다). */
  selectObject: (objectId: string, menuId?: string) => void;
  /** 원래 프로그램 → 작업대: 역할 기준으로 그 역할(과 화면)을 연다. 모르는 역할이면 false. */
  openRole: (roleId: string, objectId?: string) => boolean;
  /** reveal 로 넘어온 화면의 모듈·폴더를 펼친다(그 역할 트리가 온 뒤). */
  revealObject: (objectId: string) => void;
  toggleOpen: (menuId: string) => void;
  expandAll: () => void;
  collapseAll: () => void;
  setFilter: (f: MenuFilter) => void;
  toggleNav: (menuId: string) => void;
  /** 미리보기 메뉴: 모듈·폴더를 모두 펼친다(ids = 보이는 트리의 모듈·폴더 MENU_ID). */
  expandNav: (ids: readonly string[]) => void;
  /** 미리보기 메뉴: 모두 접는다. */
  collapseNav: () => void;
  /** 미리보기 「현재/초안」. */
  setSource: (source: PermSource) => void;
  /** 메뉴 셋(WEB · MOBIL · 전체). 사람 기준·역할 기준이 같은 값을 쓰고, 고른 값을 기억한다. */
  setMenuSet: (set: MenuSetChoice) => void;
  /** 막대 안내를 띄운다. */
  setFlash: (text: string) => void;
  /** 「사람 | 팀」 모드(4단계). 팀 모드로 들어가면 팀 표준 역할 전부를 보고, 나오면 앞 사람 기준 그룹 · 역할로 돌아간다. */
  setTeamMode: (on: boolean) => void;
  /** 팀 모드: 팀을 고른다(역할은 비워 그 팀 표준 전부를 본다). */
  selectTeam: (deptCd: string) => void;
  /** 팀 모드: 팀 표준 역할 하나를 고른다(그 역할을 주는 팀 표준 그룹도 함께). null = 팀 표준 역할 전부. */
  selectTeamRole: (roleId: string | null) => void;
  /** 팀 모드: 팀 표준 그룹 하나를 고른다(역할 칸이 그 그룹의 역할을 고친다). null = 팀 전체. */
  selectTeamGroup: (groupId: string | null) => void;
}

/** 2단계(f3) 편집 처리기. canEdit 이 아니면 아무 일도 하지 않는다. */
export interface BenchEditActions {
  /** 사람 ↔ 역할 그룹 체크(USER_GRP). 켜면 그 그룹을 고른다. */
  toggleMember: (groupId: string, on: boolean) => void;
  /** 역할 그룹 ↔ 역할 체크(GRP_ROLE). 켜면 그 역할을 고른다. */
  toggleGroupRole: (roleId: string, on: boolean) => void;
  /** 메뉴 칸 체크 = 퍼미션 줄 등록·해제(ROLE_OBJ). 모듈·폴더 체크는 아래 화면 전부. */
  toggleRegister: (objectIds: readonly string[], on: boolean) => void;
  /** 퍼미션 버튼·팝업 칩(ROLE_OBJ). 버튼이 비면 등록 해제(D14). */
  /** ai = 바꾼 뒤 AI 권한(D48). 없으면 지금 보이는 AI 값 — 새로 켠 버튼·팝업은 AI 에 더하고 끈 것은 뺀다(draft.setPerm). */
  setPermValues: (btn: readonly string[], popup: readonly string[], ai?: readonly string[]) => void;
  /** 고른 역할 × 화면 퍼미션을 현재 값으로 되돌린다. */
  resetPerm: () => void;
  /** 바꾼 것 한 줄 되돌리기(키 = TP|KEY1|KEY2). */
  revert: (key: string) => void;
}

/** 초안을 얹은 화면 값. */
export interface BenchView {
  /** 소속에 초안을 얹은 작업대 색인(칸·고르기). 소속 변경이 없으면 data.bench 와 같은 객체. */
  bench: BenchIndex | null;
  /** 읽은 역할 퍼미션 전부 + 초안. */
  rolePerms: ReadonlyMap<string, RolePermMap>;
  /** 고른 역할의 퍼미션 + 그 역할 초안(메뉴 칸 — 다른 역할을 고쳐도 같은 객체). */
  menuRolePerm: RolePermMap | undefined;
}

export interface BenchOff {
  /** 끈 그룹·역할 — 받은 것을 미리보기에서 뺀다. */
  groups: ReadonlySet<string>;
  roles: ReadonlySet<string>;
  /** 켠 그룹·역할 — 안 받은 것을 받았다고 보고 미리보기에 더한다. */
  onGroups: ReadonlySet<string>;
  onRoles: ReadonlySet<string>;
}

const NO_OFF: BenchOff = { groups: new Set(), roles: new Set(), onGroups: new Set(), onRoles: new Set() };

export interface BenchState {
  sel: BenchSelection;
  data: BenchData;
  view: BenchView;
  draft: BenchDraft;
  actions: BenchActions;
  edit: BenchEditActions;
  /** 미리보기가 실제로 보는 쪽. 「초안」이어도 서버에 저장한 초안이 없으면 CUR(현재와 같다). */
  look: PermSource;
  /** 체크·칩을 바꿀 수 있는가(2단계부터, 서버 초안을 읽은 뒤). */
  canEdit: boolean;
  /** 원래 프로그램 링크를 쓸 수 있는가(3단계부터). */
  canLink: boolean;
  /**
   * 로그인한 관리자가 SYSADMIN 인가 = searchBench `data.result.me[0].ME_SYSADMIN === "Y"`(BenchIndex.meSysadmin). 칸이 없으면 false.
   * SYSADMIN 이 걸린 소속 변경(GRP_ROLE·USER_GRP)은 SYSADMIN 사용자만 한다(BE PERM_FORBIDDEN).
   * ROLE_OBJ 의 SYSADMIN 역할 퍼미션(ADD·UPD)은 ME_SYSADMIN 과 상관없이 늘 막는다(BE 계약 ⑤-5).
   */
  isSysadmin: boolean;
  /** 등록 체크 전에 폴더 퍼미션 줄을 읽는 중(z2 F5) — 메뉴 칸 등록 체크를 끈다. */
  registerLoading: boolean;
  /**
   * 사람 기준 미리보기 눈 아이콘(2026-12-01). 받은 그룹·역할은 끄면 사용 안 함으로, 안 받은 것은 켜면 받았다고 보고
   * 서버가 계산에만 얹는다(초안·DB 그대로).
   * 메뉴 줄 눈 아이콘은 뺐다(2026-12-01 사용자 결정). 사람·기준을 바꾸면 비운다. 역할 기준에서는 늘 비어 있다.
   */
  off: BenchOff;
  /** off 의 그룹·역할 키 꼬리(offSpec). 비면 "". 미리보기 트리·explain 키에 붙인다. */
  offSpec: string;
  /** held = 그 사람이 지금 받은 것인가(받은 것 = 끄기·켜기 반복, 안 받은 것 = 켜기·끄기 반복). */
  toggleOff: (kind: "group" | "role", id: string, held: boolean) => void;
  clearOff: () => void;
  /** 고른 화면의 오브젝트 줄이 역할 줄 전부에 없을 때 그 폴더 읽기 상태(z2 F5). 줄이 있거나 해당 없음 = null. */
  objRowState: ObjRowState | null;
  /** 「팀」 모드 자료(4단계). 팀 모드가 아니어도 색인(base · bench)은 있다. */
  team: BenchTeam;
}

/** 「팀」 모드 자료(4단계). 칸 · 미리보기가 쓰는 색인과 고른 팀. */
export interface BenchTeam {
  /** 고른 팀(고른 적이 없거나 목록에 없으면 첫 팀). */
  teamCd: string | null;
  /** 팀 목록(searchTeams). */
  list: readonly TeamListRow[];
  /** 팀 목록을 읽지 못했다. */
  listFailed: boolean;
  /** 읽은 팀 표준(searchTeamStd). */
  stds: ReadonlyMap<string, TeamStd>;
  /** 읽은 팀 이름 · 팀 표준을 얹은 현재 값 색인. */
  base: BenchIndex | null;
  /** 같은 것 + 초안(DEPT_GRP 등 소속 초안). */
  bench: BenchIndex | null;
  /** 고른 팀의 현재 팀 표준을 안다(읽었거나 작업대 색인에 있다). 모르면 「없음」으로 보지 않는다. */
  ready: boolean;
  /** 메뉴 칸 · 미리보기 뼈대로 쓰는 역할 트리의 역할(팀 표준 역할 중 첫 역할, 현재 ∪ 초안). 없으면 null. */
  treeRoleId: string | null;
  /** 퍼미션을 읽는 팀 표준 역할(계산에 드는 것, 현재 ∪ 초안). */
  roleIds: readonly string[];
}

/** 폴더로 읽는 오브젝트 줄 상태: 읽는 중 · 다 읽었는데 줄 없음 · 읽기 실패. */
export type ObjRowState = "loading" | "none" | "failed";

export interface BenchStateOptions {
  /** 초안 저장·영향 읽기 실패 알림(화면이 메시지로 보인다). */
  onError?: (e: unknown) => void;
}

/** 서명 → 줄(draft.ts 가 방금 만든 서명이면 JSON.parse 없이, f3 리뷰 4). */
const parseRows = (sig: string): readonly PermChangeRow[] => rowsOfSig(sig);

/** 메뉴 줄 하나의 위 모듈·폴더 MENU_ID 들(가까운 쪽부터). */
function ancestorIds(tree: MenuTree, menuId: string): string[] {
  const out: string[] = [];
  let p = tree.byId.get(menuId)?.PARENT_MENU_ID ?? null;
  for (let i = 0; p && i < 64; i++) {
    out.push(p);
    p = tree.byId.get(p)?.PARENT_MENU_ID ?? null;
  }
  return out;
}

export function useBenchState(api: PermBenchApi, opts: BenchStateOptions = {}): BenchState {
  // 메뉴 셋은 기억한 값으로 시작한다. 이 화면은 작업대 자료를 받은 뒤에만 칸을 그려 서버 그리기와 어긋나지 않는다
  const [raw, setRaw] = useState<BenchSelection>(() => ({ ...INITIAL, menuSet: loadMenuSet() }));
  const data = useBenchData(api);
  const { bench, benchLoading, menuTrees, rolePerms, epoch, ensureMenuTree, ensureRolePerms, ensureFolderPerms, fetchFolderPerms, ensureExplain, invalidateDraft } = data;
  // 접힌 폴더 체크 전에 폴더 퍼미션 줄을 읽는 중(z2 F5) — 그동안 등록 체크를 끈다
  const [registerLoading, setRegisterLoading] = useState(false);
  const registerLoadingRef = useRef(false);
  const phaseEdit = raw.phase >= 2;
  const draft = useBenchDraft(api, { enabled: phaseEdit, onSaved: invalidateDraft, onError: opts.onError });
  // 다시 읽는 동안(benchLoading)에는 앞 현재 값이 보여 낡은 기준으로 OP 를 정하게 되므로 편집을 막는다(f3 리뷰 5). 버리는 중도 막는다(리뷰 2)
  const canEdit = phaseEdit && draft.status === "ready" && !draft.discarding && !benchLoading;
  const isSysadmin = bench?.meSysadmin === true;

  // 초안을 얹은 값 — 소속 변경·역할별 퍼미션 변경의 서명으로 memo 해서, 칩 하나를 바꿔도 작업대 색인은 그대로 둔다
  const d = draft.draft;
  const linkKey = useMemo(() => linkSig(d), [d]);
  const permKey = useMemo(() => permSig(d), [d]);
  // 초안에만 있는 새 역할(ROLE ADD) — 렌더 값. 조회 함수가 이 값으로 그 역할만 source=DRAFT 로 보낸다(효과 순서·ref 에 기대지 않는다).
  // 남은 저장 끝내기는 보내는 때 읽으므로 ref(효과에서 갱신)를 쓴다
  const flushRef = useRef<() => Promise<boolean>>(async () => true);
  useEffect(() => {
    flushRef.current = draft.flush;
  }, [draft.flush]);
  const freshKey = useMemo(() => newRoleIds(parseRows(linkKey)).join(","), [linkKey]);
  const fresh = useMemo<FreshRoles | undefined>(() => {
    if (!freshKey) return undefined;
    const ids = new Set(freshKey.split(","));
    return { has: (id) => ids.has(id), flush: () => flushRef.current() };
  }, [freshKey]);
  const viewBench = useMemo(() => (bench ? overlayBench(bench, parseRows(linkKey)) : null), [bench, linkKey]);
  const viewRolePerms = useMemo(() => overlayRolePerms(rolePerms, parseRows(permKey)), [rolePerms, permKey]);

  // 「팀」 모드(4단계): 팀 목록 · 팀 표준을 읽어 색인에 얹는다. 퍼미션 칩만 바꾼 초안에는 다시 만들지 않게 소속 서명(linkKey)을 키로 쓴다
  const teamData = useTeamList(api, raw.team, bench, raw.teamSel, d);
  const { teamCd } = teamData;
  const teamBase = useMemo(() => (bench ? withTeamStd(bench, teamData.list, teamData.stds) : bench), [bench, teamData]);
  const teamBench = useMemo(() => (viewBench ? withTeamStd(viewBench, teamData.list, teamData.stds, parseRows(linkKey)) : viewBench), [viewBench, teamData, linkKey]);
  // 고르기를 맞추는 팀 표준 그룹(초안 얹은 값). 내용이 같으면 같은 배열을 쓴다(고르기 memo 를 깨지 않게)
  const teamGroupKey = raw.team && teamBench ? teamStdGroupsOf(teamBench, teamCd).join(",") : "";
  const teamGroups = useMemo(() => (teamGroupKey ? teamGroupKey.split(",") : []), [teamGroupKey]);
  // 퍼미션 · 트리를 읽을 팀 표준 역할(현재 ∪ 초안). 팀 모드가 아니면 비운다
  const teamRoleKey = useMemo(() => {
    if (!raw.team || !teamBase || !teamBench) return "";
    const all = [...teamRolesOf(teamBench, teamCd), ...teamRolesOf(teamBase, teamCd)].map((r) => r.roleId);
    const active = [...activeTeamRoleIds(teamBench, teamCd), ...activeTeamRoleIds(teamBase, teamCd)];
    return `${[...new Set(active)].join(",")}|${all[0] ?? ""}`;
  }, [raw.team, teamBase, teamBench, teamCd]);

  // 처리기(이벤트)가 최신 자료를 읽도록 커밋 뒤 맞춘다
  const benchRef = useRef(viewBench);
  const teamGroupsRef = useRef(teamGroups);
  // 팀 모드 뼈대 역할(팀 표준 역할 중 첫 역할) — 「팀 전체」 메뉴 칸 「모두 펼치기」가 그 트리를 본다
  const teamTreeRole = teamRoleKey.slice(teamRoleKey.indexOf("|") + 1) || null;
  const teamTreeRoleRef = useRef(teamTreeRole);
  const baseRef = useRef(bench);
  const treesRef = useRef(menuTrees);
  const curPermsRef = useRef(rolePerms);
  const draftRef = useRef<DraftMap>(d);
  const canEditRef = useRef(canEdit);
  const freshRef = useRef(fresh);
  useEffect(() => {
    freshRef.current = fresh;
    benchRef.current = viewBench;
    teamGroupsRef.current = teamGroups;
    teamTreeRoleRef.current = teamTreeRole;
    baseRef.current = bench;
    treesRef.current = menuTrees;
    curPermsRef.current = rolePerms;
    draftRef.current = d;
    canEditRef.current = canEdit;
  }, [viewBench, teamGroups, teamTreeRole, bench, menuTrees, rolePerms, d, canEdit, fresh]);

  const sel = useMemo(() => fixSelection(raw, viewBench, teamGroups), [raw, viewBench, teamGroups]);
  const selRef = useRef(sel);
  useEffect(() => {
    selRef.current = sel;
  }, [sel]);

  // 고른 역할(sel — 초안 소속으로 맞춘 값)의 퍼미션 변경 서명
  const roleKey = useMemo(() => (sel.roleId ? roleSig(d, sel.roleId) : "[]"), [d, sel.roleId]);
  const menuRolePerm = useMemo(() => {
    const m = sel.roleId ? rolePerms.get(sel.roleId) : undefined;
    return m && sel.roleId ? overlayRolePerm(m, sel.roleId, parseRows(roleKey)) : undefined;
  }, [rolePerms, sel.roleId, roleKey]);

  /** 바꾼 뒤 자료에 맞춘다. 안내(flash)는 동작마다 지운다. */
  const update = useCallback((fn: (s: BenchSelection) => BenchSelection) => {
    setRaw((prev) => {
      const base = fixSelection(prev, benchRef.current, teamGroupsRef.current);
      const cleared = base.flash ? { ...base, flash: "" } : base;
      const next = fixSelection(fn(cleared), benchRef.current, teamGroupsRef.current);
      return next === base ? prev : next;
    });
  }, []);

  /** 편집 뒤 고르기: 초안을 얹은 색인은 다음 그리기에서야 바뀌므로 여기서는 맞추지 않는다(sel memo 가 맞춘다). */
  const updateRaw = useCallback((fn: (s: BenchSelection) => BenchSelection) => {
    setRaw((prev) => fn(fixSelection(prev, benchRef.current, teamGroupsRef.current)));
  }, []);

  /** 화면 하나의 모듈·폴더를 메뉴 칸·미리보기 메뉴에서 펼친다. */
  const ancestorsFor = useCallback((objectId: string, menuId?: string | null): string[] => {
    // 트리가 메뉴 셋마다 따로라(m23) 누른 줄이 든 트리를 먼저 본다 — 다른 셋 트리의 첫 줄 폴더를 펴지 않게
    if (menuId) {
      for (const t of treesRef.current.values()) {
        if (t.byId.get(menuId)?.OBJECT_ID === objectId) return ancestorsOf(t, objectId, menuId);
      }
    }
    for (const t of treesRef.current.values()) {
      if (t.byObject.has(objectId)) return ancestorsOf(t, objectId, menuId);
    }
    return [];
  }, []);

  const actions = useMemo<BenchActions>(
    () => ({
      selectUser: (userId) =>
        update((s) => {
          const idx = benchRef.current;
          if (s.by !== "role") return { ...s, userId };
          const keep = s.roleId && idx && rolesOfUser(idx, userId).includes(s.roleId);
          const groupId = keep && idx && s.roleId ? groupsGivingRole(idx, userId, s.roleId)[0] ?? null : null;
          return { ...s, by: "person", userId, groupId, roleId: keep ? s.roleId : null };
        }),
      selectGroup: (groupId) =>
        update((s) => {
          const idx = benchRef.current;
          return idx && s.userId && groupsOfUser(idx, s.userId).includes(groupId) ? { ...s, groupId } : s;
        }),
      selectRole: (roleId) =>
        update((s) => {
          const idx = benchRef.current;
          return idx && rolesOfGroup(idx, s.groupId).includes(roleId) ? { ...s, roleId } : s;
        }),
      selectRoleAny: (roleId) => update((s) => (s.roleId === roleId ? s : { ...s, roleId })),
      goRole: (roleId, groupId) => update((s) => ({ ...s, groupId, roleId, teamGroupOpen: false })),
      setBy: (by) =>
        update((s) => {
          if (s.by === by) return s;
          if (by === "role") return { ...s, by, flash: "사람 없이 역할만 고릅니다" };
          // 역할 기준 → 사람 기준: 고른 역할을 받은 사람으로 옮겨 같은 역할을 이어서 본다(시안 toPerson)
          const idx = benchRef.current;
          const rid = s.roleId;
          if (!idx || !rid) return { ...s, by };
          if (s.userId && rolesOfUser(idx, s.userId).includes(rid)) {
            return { ...s, by, groupId: groupsGivingRole(idx, s.userId, rid)[0] ?? null };
          }
          const h = firstUserWithRole(idx, rid);
          const rname = idx.roleById.get(rid)?.ROLE_NM ?? rid;
          if (!h) {
            const uname = (s.userId && idx.userById.get(s.userId)?.USER_NM) || "";
            return { ...s, by, flash: `「${rname}」을(를) 받은 사람이 없어 「${uname}」 기준으로 돌아갑니다` };
          }
          return {
            ...s,
            by,
            userId: h,
            groupId: groupsGivingRole(idx, h, rid)[0] ?? null,
            roleId: rid,
            flash: `「${rname}」을(를) 받은 「${idx.userById.get(h)?.USER_NM ?? h}」 기준으로 봅니다`,
          };
        }),
      selectObject: (objectId, menuId) =>
        update((s) => {
          const up = ancestorsFor(objectId, menuId);
          return { ...s, objectId, menuId: menuId ?? null, reveal: null, open: withAdded(s.open, up), nav: withAdded(s.nav, up) };
        }),
      openRole: (roleId, objectId) => {
        if (!benchRef.current?.roleById.has(roleId)) return false;
        update((s) => ({ ...s, by: "role", roleId, ...(objectId ? { objectId, menuId: null, reveal: objectId } : {}) }));
        return true;
      },
      revealObject: (objectId) =>
        update((s) => {
          if (s.reveal !== objectId) return s;
          const tree = s.roleId ? treesRef.current.get(roleTreeKey(s.roleId, s.menuSet)) : undefined;
          if (!tree) return s;
          if (!tree.byObject.has(objectId)) {
            // 고른 메뉴 셋에 없는 화면이면 「전체」로 바꿔 다시 찾는다(기억한 셋은 바꾸지 않는다, m23). 전체 트리가 오면 다시 부른다
            if (s.menuSet !== "ALL") return { ...s, menuSet: "ALL" };
            // 그 역할 메뉴에 없는 화면은 고르지 않는다(첫 화면 고르기가 이어받는다)
            return { ...s, reveal: null, objectId: s.objectId === objectId ? null : s.objectId, menuId: null };
          }
          const up = ancestorsOf(tree, objectId);
          return { ...s, reveal: null, open: withAdded(s.open, up), nav: withAdded(s.nav, up) };
        }),
      toggleOpen: (menuId) => update((s) => ({ ...s, open: toggled(s.open, menuId) })),
      expandAll: () =>
        update((s) => {
          // 팀 모드 「팀 전체」(역할 없음)는 뼈대 역할 트리를 본다
          const rid = s.roleId ?? (s.team && s.by === "person" ? teamTreeRoleRef.current : null);
          const t = rid ? treesRef.current.get(roleTreeKey(rid, s.menuSet)) : undefined;
          return t ? { ...s, open: withAdded(s.open, [...t.screensUnder.keys()]) } : s;
        }),
      collapseAll: () => update((s) => (s.open.size ? { ...s, open: new Set() } : s)),
      setFilter: (mfilter) => update((s) => (s.mfilter === mfilter ? s : { ...s, mfilter })),
      toggleNav: (menuId) => update((s) => ({ ...s, nav: toggled(s.nav, menuId) })),
      expandNav: (ids) => update((s) => ({ ...s, nav: withAdded(s.nav, ids) })),
      collapseNav: () => update((s) => (s.nav.size ? { ...s, nav: new Set() } : s)),
      setSource: (source) => update((s) => (s.source === source ? s : { ...s, source })),
      setMenuSet: (menuSet) => {
        // 저장은 updater 밖에서(StrictMode 에서 updater 가 두 번 돈다)
        saveMenuSet(menuSet);
        update((s) => (s.menuSet === menuSet ? s : { ...s, menuSet }));
      },
      setFlash: (flash) => update((s) => ({ ...s, flash })),
      setTeamMode: (on) =>
        update((s) => {
          if (s.team === on) return s;
          // 들어가면 팀 표준 역할 전부를 본다. 나오면 앞 사람 기준 그룹 · 역할로(어긋나면 fixSelection 이 맞춘다)
          if (on) return { ...s, team: true, personPick: { groupId: s.groupId, roleId: s.roleId }, groupId: null, roleId: null, teamGroupOpen: false };
          return { ...s, team: false, groupId: s.personPick?.groupId ?? null, roleId: s.personPick?.roleId ?? null, personPick: null, teamGroupOpen: false };
        }),
      selectTeam: (deptCd) =>
        update((s) => (s.teamSel === deptCd && !s.roleId && !s.groupId ? s : { ...s, teamSel: deptCd, groupId: null, roleId: null, teamGroupOpen: false })),
      selectTeamRole: (roleId) =>
        update((s) => {
          if (!s.team) return s;
          if (!roleId) return s.roleId || s.groupId ? { ...s, groupId: null, roleId: null, teamGroupOpen: false } : s;
          const idx = benchRef.current;
          if (!idx) return s;
          // 그 역할을 주는 팀 표준 그룹 — 사용 중인 그룹을 먼저
          const givers = teamGroupsRef.current.filter((g) => rolesOfGroup(idx, g).includes(roleId));
          const groupId = givers.find((g) => idx.groupById.get(g)?.USE_TP !== "N") ?? givers[0];
          return groupId ? { ...s, groupId, roleId, teamGroupOpen: false } : s;
        }),
      selectTeamGroup: (groupId) =>
        update((s) => {
          if (!s.team) return s;
          if (!groupId) return s.groupId || s.roleId ? { ...s, groupId: null, roleId: null, teamGroupOpen: false } : s;
          const idx = benchRef.current;
          if (!idx || !teamGroupsRef.current.includes(groupId)) return s;
          const keep = !!s.roleId && rolesOfGroup(idx, groupId).includes(s.roleId);
          return { ...s, groupId, roleId: keep ? s.roleId : null, teamGroupOpen: true };
        }),
    }),
    [update, ancestorsFor],
  );

  // ── 편집(2단계) ──────────────────────────────────────────
  const { mutate } = draft;
  const edit = useMemo<BenchEditActions>(() => {
    const rname = (id: string) => benchRef.current?.roleById.get(id)?.ROLE_NM ?? id;
    /** 등록·해제를 초안에 얹는다. cur = 그 역할의 현재 퍼미션 줄(폴더로 읽은 빈 줄 포함). */
    const applyRegister = (rid: string, objectIds: readonly string[], on: boolean, cur: RolePermMap) => {
      const baseOf = (oid: string) => permBaseOf(cur.get(oid));
      const regIn = (x: DraftMap) => (oid: string) => {
        const c = x.get(changeKey("ROLE_OBJ", rid, oid));
        return c ? c.OP !== "DEL" : hasPerm(cur.get(oid));
      };
      // 한 번만 계산한다 — updater 가 받은 초안이 계산한 기준과 같으면 결과를 그대로 쓴다(StrictMode 두 번 부름도 싸다, f3 리뷰 4)
      const from = draftRef.current;
      const probe = setRegister(from, rid, objectIds, on, baseOf, regIn(from));
      mutate((x) => (x === from ? probe.draft : setRegister(x, rid, objectIds, on, baseOf, regIn(x)).draft));
      if (objectIds.length === 1) {
        if (on) actions.selectObject(objectIds[0]);
        if (probe.skipped) actions.setFlash("버튼이 없는 화면이라 등록할 수 없습니다");
        return;
      }
      const skip = probe.skipped ? ` · 버튼이 없는 화면 ${probe.skipped}개는 건너뜀` : "";
      actions.setFlash(`${rname(rid)}: 메뉴 ${probe.changed}개를 ${on ? "등록" : "등록 해제"}했습니다(초안)${skip}`);
    };
    return {
      toggleMember: (groupId, on) => {
        const s = selRef.current;
        const base = baseRef.current;
        const view = benchRef.current;
        if (!canEditRef.current || !s.userId || !base || !view) return;
        // SYSADMIN 을 주는 그룹의 소속은 SYSADMIN 사용자만 바꾼다(BE PERM_FORBIDDEN)
        if (!isSysadmin && (groupGivesSysadmin(base, groupId) || groupGivesSysadmin(view, groupId))) return;
        const uid = s.userId;
        const curOn = personalGroupsOf(base, uid).includes(groupId);
        mutate((x) => setLink(x, "USER_GRP", uid, groupId, on, curOn));
        if (on) updateRaw((x) => ({ ...x, groupId, flash: "" }));
      },
      toggleGroupRole: (roleId, on) => {
        const s = selRef.current;
        const base = baseRef.current;
        if (!canEditRef.current || !s.groupId || !base) return;
        if (!isSysadmin && roleId === PERM_SYSADMIN_ROLE_ID) return;
        // 사람 화면: 팀 표준으로 받는 역할 · 팀 표준으로 받는 그룹의 역할은 고치지 않는다(팀 모드에서 고친다 — 역할 칸이 잠근 것과 같다)
        const view = benchRef.current;
        if (!s.team && s.by === "person" && view && (isTeamGroupOf(view, s.userId, s.groupId) || teamHeldRolesOf(view, s.userId).has(roleId))) return;
        const gid = s.groupId;
        const curOn = rolesOfGroup(base, gid).includes(roleId);
        mutate((x) => setLink(x, "GRP_ROLE", gid, roleId, on, curOn));
        if (on) updateRaw((x) => ({ ...x, roleId, flash: "" }));
      },
      toggleRegister: (objectIds, on) => {
        const s = selRef.current;
        const rid = s.roleId;
        if (!canEditRef.current || !rid || rid === PERM_SYSADMIN_ROLE_ID || registerLoadingRef.current) return;
        const cur0 = curPermsRef.current.get(rid);
        if (!cur0) return;
        // 퍼미션 없는 화면은 역할 줄 전부에 줄이 없다(bench-be #13). 등록하려면 그 화면 폴더 줄(허용 값)을 먼저 읽는다 — 조용히 건너뛰지 않는다(z2 F5)
        const missing = on ? objectIds.filter((oid) => !cur0.has(oid)) : [];
        if (!missing.length) {
          applyRegister(rid, objectIds, on, cur0);
          return;
        }
        const tree = treesRef.current.get(roleTreeKey(rid, s.menuSet));
        const folders = [...new Set(missing.map((oid) => tree?.byObject.get(oid)?.PARENT_MENU_ID).filter((f): f is string => !!f))];
        if (!folders.length) {
          actions.setFlash("메뉴를 읽지 못해 등록하지 않았습니다. 다시 읽은 뒤 눌러 주세요");
          return;
        }
        registerLoadingRef.current = true;
        setRegisterLoading(true);
        void fetchFolderPerms(rid, folders, freshRef.current).then((rows) => {
          registerLoadingRef.current = false;
          setRegisterLoading(false);
          // 그사이 역할을 바꿨거나 편집을 못 하게 됐으면 적용하지 않는다
          if (rows === "stale" || selRef.current.roleId !== rid || !canEditRef.current) return;
          if (rows === "failed") {
            actions.setFlash("퍼미션을 읽지 못해 등록하지 않았습니다. 다시 눌러 주세요");
            return;
          }
          const base = curPermsRef.current.get(rid) ?? cur0;
          const merged = new Map(base);
          for (const [oid, r] of rows) if (!merged.has(oid)) merged.set(oid, r);
          applyRegister(rid, objectIds, on, merged);
        });
      },
      setPermValues: (btn, popup, ai) => {
        const { roleId: rid, objectId: oid } = selRef.current;
        if (!canEditRef.current || !rid || !oid || rid === PERM_SYSADMIN_ROLE_ID) return;
        const cur = curPermsRef.current.get(rid);
        if (!cur) return;
        const base = permBaseOf(cur.get(oid));
        mutate((x) => setPerm(x, rid, oid, btn, popup, ai ?? permAiOf(x, rid, oid, base), base));
      },
      resetPerm: () => {
        const { roleId: rid, objectId: oid } = selRef.current;
        if (!canEditRef.current || !rid || !oid) return;
        mutate((x) => revertChange(x, changeKey("ROLE_OBJ", rid, oid)));
      },
      revert: (key) => {
        if (!canEditRef.current) return;
        mutate((x) => revertChange(x, key));
        actions.setFlash("되돌렸습니다");
      },
    };
  }, [mutate, updateRaw, actions, isSysadmin, fetchFolderPerms]);

  // ── 다시 읽은 현재 값에 초안 맞추기(f3 리뷰 3) ──────────────
  // 현재 값(bench·역할 퍼미션)이 새로 오면 초안 줄의 OP 를 새 현재 값에 맞추고, 현재와 같아진 줄을 지운다.
  // 서버 응답(새 현재 값)에 맞춘 동기화라 효과에서 부른다. rebaseDraft 는 바뀐 게 없으면 같은 초안을 돌려줘 다시 그리지 않는다.
  // draft 를 deps 에 두지 않는다(편집마다 돌지 않는다 — 편집은 처리기가 현재 값으로 OP 를 정한다).
  const { rebase } = draft;
  const draftReady = draft.status === "ready";
  useEffect(() => {
    if (!bench || benchLoading || !draftReady) return;
    rebase((x) => rebaseDraft(x, bench, rolePerms));
  }, [bench, benchLoading, rolePerms, draftReady, rebase]);

  // ── 필요한 자료 읽기 ──────────────────────────────────────
  // epoch: 다시 읽기(reload)·다시 시도(retry)·초안 저장 뒤 지금 보는 것의 자료를 다시 요청한다(받은 키는 건너뛴다).
  const { by, userId, roleId, objectId, reveal, menuSet, team } = sel;
  // 사람 기준이면서 팀 모드가 아님 = 고른 사람으로 본다(팀 모드는 「팀 표준만 받은 사람」으로 화면에서 계산한다 — 사람 트리 · explain 을 읽지 않는다)
  const personView = by === "person" && !team;
  const teamRoleIds = useMemo(() => {
    const ids = teamRoleKey.slice(0, teamRoleKey.indexOf("|"));
    return ids ? ids.split(",") : [];
  }, [teamRoleKey]);
  const treeRoleId = teamTreeRole;
  // 사람 기준 미리보기에서 끈 것(눈 아이콘). 주인(사람)이 바뀌거나 역할 기준 · 팀 모드면 비어 있는 것으로 본다(나오면 되살아난다)
  const [offRaw, setOffRaw] = useState<{ owner: string | null; off: BenchOff }>({ owner: null, off: NO_OFF });
  const offOwner = personView ? userId : null;
  const off = offOwner && offRaw.owner === offOwner ? offRaw.off : NO_OFF;
  const offKey = offSpec(off);
  const toggleOff = useCallback(
    (kind: "group" | "role", id: string, held: boolean) => {
      if (!offOwner) return;
      setOffRaw((p) => {
        const cur = p.owner === offOwner ? p.off : NO_OFF;
        const field = kind === "group" ? (held ? "groups" : "onGroups") : held ? "roles" : "onRoles";
        const next = new Set(cur[field]);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return { owner: offOwner, off: { ...cur, [field]: next } };
      });
    },
    [offOwner],
  );
  const clearOff = useCallback(() => setOffRaw({ owner: null, off: NO_OFF }), []);
  const look: PermSource = phaseEdit && sel.source === "DRAFT" && draft.savedCount > 0 ? "DRAFT" : "CUR";
  // 보는 사람이 받은 역할(현재 + 초안) — 초안에서 더한 역할의 퍼미션도 읽는다
  const userRoles = useMemo(() => {
    if (!userId) return [];
    const a = bench ? rolesOfUser(bench, userId) : [];
    const b = viewBench ? rolesOfUser(viewBench, userId) : [];
    return [...new Set([...a, ...b])];
  }, [bench, viewBench, userId]);
  // 초안에 든 역할(바꾼 것 글의 현재 값·화면 이름)
  const changedRoles = useMemo(() => draftRoleIds(parseRows(permKey)), [permKey]);

  useEffect(() => {
    if (!bench) return;
    // 고른 역할과 사람이 받은 역할은 한 번에 읽는다(m25 F1). 초안에 든 역할은 따로 — 지운 역할이 들어 있어도 사람 쪽을 막지 않게
    const want: string[] = [];
    if (roleId) {
      ensureMenuTree(roleTreeKey(roleId, menuSet), "CUR", fresh);
      want.push(roleId);
    }
    if (personView && userId) {
      ensureMenuTree(userTreeKey(userId, menuSet), "CUR", fresh);
      // 끈 그룹·역할이 있으면 미리보기 트리를 따로 읽는다(서버가 계산에만 사용 안 함으로 얹는다)
      if (offKey) ensureMenuTree(userTreeKey(userId, menuSet, offKey), "CUR", fresh);
      want.push(...userRoles);
    }
    // 팀 모드: 팀 표준 역할 퍼미션(현재 ∪ 초안)과 뼈대 역할 트리 하나 — 메뉴 · 미리보기를 화면에서 계산한다
    if (by === "person" && team) {
      if (treeRoleId) ensureMenuTree(roleTreeKey(treeRoleId, menuSet), "CUR", fresh);
      want.push(...teamRoleIds);
    }
    ensureRolePerms(want, "CUR", fresh);
    ensureRolePerms(changedRoles, "CUR", fresh);
    if (look === "DRAFT") {
      if (personView && userId) ensureMenuTree(userTreeKey(userId, menuSet, offKey), "DRAFT", fresh);
      else if (by === "role" && roleId) ensureMenuTree(roleTreeKey(roleId, menuSet), "DRAFT", fresh);
    }
  }, [bench, epoch, by, personView, team, userId, roleId, menuSet, userRoles, teamRoleIds, treeRoleId, changedRoles, look, fresh, offKey, ensureMenuTree, ensureRolePerms]);

  // 버튼 판정: 사람 기준은 그 사람(초안 보기면 서버 DRAFT 도). 역할 기준은 허용 값을 searchRolePerm 줄로, 오브젝트 사용 여부를
  // 메뉴 줄 OBJ_USE_TP 로 알므로 그 칸이 있으면 explain 을 부르지 않는다. 칸이 없으면(옛 서버) 아무 사람(첫 사람)으로 묻는다.
  const probeUserId = bench?.users[0]?.USER_ID ?? null;
  const roleTree = roleId ? menuTrees.get(roleTreeKey(roleId, menuSet)) : undefined;
  const roleRowKnowsUse = !!roleTree && !!objectId && objUseOf(roleTree.byObject.get(objectId)) !== undefined;
  // 팀 모드는 역할 기준과 같이 뼈대 역할 트리 줄의 OBJ_USE_TP 로 오브젝트 사용 여부를 안다(없으면 아무 사람으로 묻는다)
  const teamTree = by === "person" && team && treeRoleId ? menuTrees.get(roleTreeKey(treeRoleId, menuSet)) : undefined;
  const teamRowKnowsUse = !!teamTree && !!objectId && objUseOf(teamTree.byObject.get(objectId)) !== undefined;
  useEffect(() => {
    if (!bench || !objectId) return;
    if (personView && userId) {
      ensureExplain(userId, objectId, "CUR", offKey);
      if (look === "DRAFT") ensureExplain(userId, objectId, "DRAFT", offKey);
    } else if (by === "role" && roleTree && !roleRowKnowsUse && probeUserId) ensureExplain(probeUserId, objectId);
    else if (teamTree && !teamRowKnowsUse && probeUserId) ensureExplain(probeUserId, objectId);
  }, [bench, epoch, by, personView, userId, objectId, probeUserId, roleTree, roleRowKnowsUse, teamTree, teamRowKnowsUse, look, offKey, ensureExplain]);

  // 원래 프로그램에서 넘어온 화면: 역할 트리가 오면 그 화면의 모듈·폴더를 펼친다(메뉴 칸 그리드가 그 줄로 스크롤한다)
  const { revealObject } = actions;
  useEffect(() => {
    if (reveal && roleTree) revealObject(reveal);
  }, [reveal, roleTree, revealObject]);

  // 메뉴 셋을 바꿔 고른 화면이 그 셋 트리에 없으면 고르기를 푼다 — 아래 첫 화면 고르기가 이어받는다(m23 D5).
  // 역할 트리는 그 셋의 화면을 모두 담으므로 역할을 바꿀 때는 걸리지 않는다. 안내(flash)는 지우지 않는다
  useEffect(() => {
    if (!objectId || reveal || !roleTree || roleTree.byObject.has(objectId)) return;
    updateRaw((s) => (s.objectId === objectId ? { ...s, objectId: null, menuId: null } : s));
  }, [objectId, reveal, roleTree, updateRaw]);

  // 첫 화면 고르기: 고른 역할의 등록 화면 중 잠긴 버튼이 있는 첫 화면, 없으면 첫 등록 화면, 없으면 첫 화면
  const rolePermMap = roleId ? rolePerms.get(roleId) : undefined;

  // 퍼미션 없는 화면을 고름(z2 F5): 역할 줄 전부(menuFolderId 없음)에는 그 오브젝트 줄이 없다(bench-be #13).
  // 그 화면의 폴더로 한 번 더 읽어 허용 값이 든 빈 줄을 얹는다 — 없으면 버튼을 읽는 중에서 멈추고 등록할 수 없다.
  // 팀 모드도 역할 트리를 본다(사람 트리를 읽지 않는다). 역할 트리는 그 셋의 화면을 모두 담는다
  const folderTree = by === "role" || team ? roleTree : userId ? menuTrees.get(userTreeKey(userId, menuSet)) : undefined;
  const missingFolderId =
    roleId && roleId !== PERM_SYSADMIN_ROLE_ID && objectId && rolePermMap && !rolePermMap.has(objectId) && folderTree
      ? screenRowOf(folderTree, objectId, sel.menuId)?.PARENT_MENU_ID ?? null
      : null;
  // 메뉴 칸에서 펼친 폴더도 같다 — 폴더 체크(한꺼번에 등록)가 퍼미션 없는 화면을 「버튼 없는 화면」으로 건너뛰지 않게 한다
  const openFolderKey =
    by === "role" && roleId && roleId !== PERM_SYSADMIN_ROLE_ID && roleTree && rolePermMap
      ? [...sel.open]
          .filter((id) => (roleTree.menusUnder.get(id) ?? []).some((m) => m.PARENT_MENU_ID === id && m.OBJECT_ID && !rolePermMap.has(m.OBJECT_ID)))
          // 위 폴더도 읽을 목록에 있으면 뺀다(서버는 폴더 아래 전부를 준다)
          .filter((id, _i, list) => !ancestorIds(roleTree, id).some((a) => list.includes(a)))
          .sort()
          .join("\n")
      : "";
  useEffect(() => {
    if (!roleId) return;
    if (missingFolderId) ensureFolderPerms(roleId, missingFolderId, fresh);
    for (const f of openFolderKey ? openFolderKey.split("\n") : []) ensureFolderPerms(roleId, f, fresh);
  }, [epoch, roleId, missingFolderId, openFolderKey, fresh, ensureFolderPerms]);
  // 고른 화면의 오브젝트 줄 상태(역할 줄 전부에 없을 때만): 읽는 중 · 다 읽었는데 없음 · 읽기 실패 — 화면이 「읽는 중」과 「값 없음」을 가른다
  const folderSelKey = roleId && missingFolderId ? folderPermKey(roleId, missingFolderId) : null;
  const { hasFailed, folderDone } = data;
  const objRowState: ObjRowState | null =
    !roleId || roleId === PERM_SYSADMIN_ROLE_ID || !objectId || !rolePermMap || rolePermMap.has(objectId)
      ? null
      : !folderTree
        ? "loading"
        : !folderSelKey
          ? "none"
          : hasFailed("p", folderSelKey)
            ? "failed"
            : folderDone.has(folderSelKey)
              ? "none"
              : "loading";
  useEffect(() => {
    if (objectId || !roleTree || !roleId) return;
    if (roleId !== PERM_SYSADMIN_ROLE_ID && !rolePermMap) return;
    const screens = [...roleTree.byObject.keys()];
    const rows = rolePermMap ? [...rolePermMap.values()].filter((r) => hasPerm(r) && roleTree.byObject.has(r.OBJECT_ID)) : [];
    const locked = rows.find((r) => {
      const a = allowedFromPermRow(r);
      return effectivePerm(roleId, r, a).btn.length < a.btn.length;
    });
    const pick = locked?.OBJECT_ID ?? rows[0]?.OBJECT_ID ?? screens[0];
    if (pick) actions.selectObject(pick);
  }, [objectId, roleTree, roleId, rolePermMap, actions]);

  // 원래 프로그램(사용자·역할·오브젝트 관리 등)이 넘긴 약속: 역할 기준으로 그 역할을 열고, 화면이 있으면 그 줄로 간다
  const openWithRole = useCallback(
    (ow: OpenWith) => {
      if (ow.id) actions.openRole(ow.id, ow.objectId);
    },
    [actions],
  );
  useOpenWith("commPermBench", openWithRole, !!bench && bench.roles.length > 0);

  const view = useMemo<BenchView>(() => ({ bench: viewBench, rolePerms: viewRolePerms, menuRolePerm }), [viewBench, viewRolePerms, menuRolePerm]);

  const teamStd = teamCd ? teamData.stds.get(teamCd) : undefined;
  const teamReady = !!teamStd || !!(teamCd && bench?.teams?.deptGroups.has(teamCd));
  const teamView = useMemo<BenchTeam>(
    () => ({
      teamCd, list: teamData.list, listFailed: teamData.listFailed, stds: teamData.stds, base: teamBase, bench: teamBench,
      ready: teamReady, treeRoleId, roleIds: teamRoleIds,
    }),
    [teamCd, teamData, teamBase, teamBench, teamReady, treeRoleId, teamRoleIds],
  );

  return useMemo(
    () => ({ sel, data, view, draft, actions, edit, look, canEdit, canLink: sel.phase >= 3, isSysadmin, registerLoading, objRowState, off, offSpec: offKey, toggleOff, clearOff, team: teamView }),
    [sel, data, view, draft, actions, edit, look, canEdit, isSysadmin, registerLoading, objRowState, off, offKey, toggleOff, clearOff, teamView],
  );
}
