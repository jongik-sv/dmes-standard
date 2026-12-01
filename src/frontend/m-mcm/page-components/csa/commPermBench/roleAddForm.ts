/**
 * 「역할 추가」·「팀 이동」 창의 순수 계산 — 검사와 초안 줄 만들기(2단계 F2b). 창(.tsx)은 이 결과를 그리기만 한다.
 * 서버 검사(PermChangeValidator)가 최종이다. 여기는 보내기 전 먼저 알리는 용도다.
 */
import { changeKey, putChange, revertChange, roleAddRow, roleGroupAddRow, userGrpEndRow, type DraftMap } from "./draft";
import { NAME_MAX, SYSADMIN_GROUP_PERIOD_TEXT, SYSADMIN_LOCK_TEXT, TEXT_MAX, descError, endDateError, idError, idTaken, isSysadminId, lenError, nameWarn, periodOrderError, startDateError } from "./roleRules";
import { periodOf, type BenchIndex } from "./model";
import type { BenchRoleRow, PermChangeRow, RoleKindTp } from "./types";

// ── 역할 추가(D6·D17·D22·D23·D24) ────────────────────────────

export interface RoleAddForm {
  roleId: string;
  roleNm: string;
  roleDesc: string;
  roleKindTp: RoleKindTp;
  exceptRsn: string;
  /** 「새 역할 그룹도 만듭니다」. 기본 꺼짐. */
  makeGroup: boolean;
  groupId: string;
  groupNm: string;
  /** 새 그룹에 같이 담을 기존 역할 ID. 새 역할은 늘 담긴다. */
  groupRoleIds: readonly string[];
}

export const emptyRoleAddForm = (init: Partial<RoleAddForm> = {}): RoleAddForm => ({
  roleId: "", roleNm: "", roleDesc: "", roleKindTp: "B", exceptRsn: "", makeGroup: false, groupId: "", groupNm: "", groupRoleIds: [], ...init,
});

export interface RoleAddCheck {
  /** 막는 오류(칸 이름 → 글). 비면 확인할 수 있다. */
  errors: Partial<Record<"roleId" | "roleNm" | "roleDesc" | "groupId" | "groupNm" | "exceptRsn", string>>;
  /** 막지 않는 경고(D23 이름). */
  nameWarn: string | null;
  /** 예외 사유 칸을 보이는가(D24 — 최하위 폴더 2곳 이상, 종류 B). */
  showExcept: boolean;
}

/** 예외 사유 칸 표시 — 종류 B 이고 폴더 2곳 이상일 때만. */
export const needExceptRsn = (kind: RoleKindTp, folderCnt: number): boolean => kind === "B" && folderCnt >= 2;

export function checkRoleAdd(f: RoleAddForm, ids: { roleIds: Iterable<string>; groupIds: Iterable<string> }, folderCnt = 0): RoleAddCheck {
  const errors: RoleAddCheck["errors"] = {};
  const rid = f.roleId.trim();
  const idErr = idError(rid);
  if (idErr) errors.roleId = idErr;
  else if (isSysadminId(rid)) errors.roleId = SYSADMIN_LOCK_TEXT;
  else if (idTaken(rid, ids.roleIds)) errors.roleId = "이미 있는 역할 ID 입니다.";
  if (!f.roleNm.trim()) errors.roleNm = "이름을 적습니다.";
  else {
    const e = lenError("이름", f.roleNm, NAME_MAX);
    if (e) errors.roleNm = e;
  }
  const dErr = descError(f.roleDesc) ?? lenError("목적", f.roleDesc, TEXT_MAX);
  if (dErr) errors.roleDesc = dErr;
  const xErr = needExceptRsn(f.roleKindTp, folderCnt) ? lenError("예외 사유", f.exceptRsn, TEXT_MAX) : null;
  if (xErr) errors.exceptRsn = xErr;
  if (f.makeGroup) {
    const gid = f.groupId.trim();
    const gErr = idError(gid);
    if (gErr) errors.groupId = gErr;
    else if (idTaken(gid, ids.groupIds)) errors.groupId = "이미 있는 역할 그룹 ID 입니다.";
    if (!f.groupNm.trim()) errors.groupNm = "그룹 이름을 적습니다.";
    else {
      const e = lenError("그룹 이름", f.groupNm, NAME_MAX);
      if (e) errors.groupNm = e;
    }
  }
  return { errors, nameWarn: nameWarn(f.roleNm), showExcept: needExceptRsn(f.roleKindTp, folderCnt) };
}

/** 확인 = 초안 줄: ROLE ADD (+ ROLEGROUP ADD + GRP_ROLE ADD: 새 역할 먼저, 고른 기존 역할). 사람은 붙이지 않는다. */
export function roleAddRows(f: RoleAddForm, folderCnt = 0): PermChangeRow[] {
  const rid = f.roleId.trim();
  const rows: PermChangeRow[] = [
    roleAddRow(rid, {
      roleNm: f.roleNm.trim(),
      roleDesc: f.roleDesc.trim(),
      roleKindTp: f.roleKindTp,
      ...(needExceptRsn(f.roleKindTp, folderCnt) && f.exceptRsn.trim() ? { exceptRsn: f.exceptRsn.trim() } : {}),
    }),
  ];
  if (f.makeGroup) {
    const gid = f.groupId.trim();
    rows.push(roleGroupAddRow(gid, { roleGroupNm: f.groupNm.trim() }));
    for (const r of [rid, ...f.groupRoleIds.filter((x) => x !== rid)]) {
      rows.push({ TP: "GRP_ROLE", KEY1: gid, KEY2: r, OP: "ADD", BTN_PERM: null, POPUP_PERM: null });
    }
  }
  return rows;
}

// ── 팀 이동(⑦, D26) ──────────────────────────────────────────

export interface TeamMoveOld {
  groupId: string;
  /** 종료일을 지정할 옛 그룹이면 true. */
  on: boolean;
  endDate: string;
  rsn: string;
}

export interface TeamMoveForm {
  userId: string;
  newGroupId: string;
  olds: readonly TeamMoveOld[];
  /** 새 그룹 소속 시작일(선택, yyyy-MM-dd). 비면 바로 시작. */
  newStartDate?: string;
}

/** 이동할 때 종료일을 줄 수 있는 옛 그룹 — 사람이 속하고 아직 끝나지 않은 소속, 새 그룹은 뺀다. */
export function moveCandidates(idx: BenchIndex, userId: string, newGroupId: string, today: string): string[] {
  return (idx.userGroups.get(userId) ?? []).filter((g) => {
    if (g === newGroupId) return false;
    const end = periodOf(idx, userId, g)?.end;
    return !(end && end < today);
  });
}

/** 옛 그룹 줄의 처음 값 = 종료일 오늘+1개월(addMonths 는 호출자가 넘김), 사유는 비어 있음. */
export const initialOlds = (groupIds: readonly string[], defaultEnd: string): TeamMoveOld[] =>
  groupIds.map((groupId) => ({ groupId, on: true, endDate: defaultEnd, rsn: "" }));

export interface TeamMoveCheck {
  newStart?: string;
  /** 옛 그룹 ID → 오류 글(칸마다). */
  olds: Record<string, { endDate?: string; rsn?: string }>;
  newGroup?: string;
  user?: string;
  ok: boolean;
}

export function checkTeamMove(f: TeamMoveForm, today: string): TeamMoveCheck {
  const out: TeamMoveCheck = { olds: {}, ok: true };
  if (!f.userId) out.user = "사람을 고릅니다.";
  if (!f.newGroupId) out.newGroup = "옮겨 갈 그룹을 고릅니다.";
  const se = startDateError(f.newStartDate);
  if (se) out.newStart = se;
  for (const o of f.olds) {
    if (!o.on || o.groupId === f.newGroupId) continue;
    const e: { endDate?: string; rsn?: string } = {};
    const ee = endDateError(o.endDate, today);
    if (ee) e.endDate = ee;
    if (!o.rsn.trim()) e.rsn = "사유를 적습니다.";
    else {
      const l = lenError("사유", o.rsn, TEXT_MAX);
      if (l) e.rsn = l;
    }
    if (e.endDate || e.rsn) out.olds[o.groupId] = e;
  }
  out.ok = !out.user && !out.newGroup && !out.newStart && Object.keys(out.olds).length === 0;
  return out;
}

/** 확인 = USER_GRP ADD(새 그룹, 상시) + 고른 옛 그룹마다 USER_GRP UPD(종료일·사유). 새 그룹과 같은 옛 그룹은 건너뛴다. */
export function teamMoveRows(f: TeamMoveForm): PermChangeRow[] {
  const rows: PermChangeRow[] = [
    { TP: "USER_GRP", KEY1: f.userId, KEY2: f.newGroupId, OP: "ADD", BTN_PERM: null, POPUP_PERM: null, ...(f.newStartDate ? { START_DATE: f.newStartDate } : {}) },
  ];
  for (const o of f.olds) if (o.on && o.groupId !== f.newGroupId) rows.push(userGrpEndRow(f.userId, o.groupId, o.endDate, o.rsn.trim()));
  return rows;
}

// ── 역할 고치기(ROLE UPD) ────────────────────────────────────

/** 고칠 수 있는 칸. 안 건드린 칸은 넣지 않는다(undefined = 안 보냄). exceptRsn "" = 지움. */
export interface RoleUpdPatch {
  roleNm?: string;
  roleDesc?: string;
  roleKindTp?: RoleKindTp;
  exceptRsn?: string;
}

/** 지금 값(역할 행). */
export type RoleUpdCur = { ROLE_NM?: string | null; ROLE_DESC?: string | null; ROLE_KIND_TP?: RoleKindTp; EXCEPT_RSN?: string | null };

/** 바꾼 칸만 남긴다(지금 값과 같으면 뺀다). 아무것도 안 바뀌면 빈 객체. */
export function changedRoleFields(patch: RoleUpdPatch, cur: RoleUpdCur = {}): RoleUpdPatch {
  const out: RoleUpdPatch = {};
  if (patch.roleNm !== undefined && patch.roleNm.trim() !== (cur.ROLE_NM ?? "")) out.roleNm = patch.roleNm.trim();
  if (patch.roleDesc !== undefined && patch.roleDesc.trim() !== (cur.ROLE_DESC ?? "")) out.roleDesc = patch.roleDesc.trim();
  if (patch.roleKindTp !== undefined && patch.roleKindTp !== (cur.ROLE_KIND_TP ?? "B")) out.roleKindTp = patch.roleKindTp;
  if (patch.exceptRsn !== undefined && patch.exceptRsn.trim() !== (cur.EXCEPT_RSN ?? "")) out.exceptRsn = patch.exceptRsn.trim();
  return out;
}

/** 바꾼 칸 검사. 서버: roleNm·roleDesc 빈 글 = 거절, roleDesc 를 보내면 10자 검사, 길이 상한, SYSADMIN 잠금. */
export function checkRoleUpd(roleId: string, changed: RoleUpdPatch): Partial<Record<keyof RoleUpdPatch | "roleId", string>> {
  const e: Partial<Record<keyof RoleUpdPatch | "roleId", string>> = {};
  if (isSysadminId(roleId)) e.roleId = SYSADMIN_LOCK_TEXT;
  if (changed.roleNm !== undefined) e.roleNm = !changed.roleNm.trim() ? "이름을 비울 수 없습니다." : lenError("이름", changed.roleNm, NAME_MAX) ?? undefined;
  if (changed.roleDesc !== undefined) e.roleDesc = descError(changed.roleDesc) ?? lenError("목적", changed.roleDesc, TEXT_MAX) ?? undefined;
  if (changed.exceptRsn !== undefined) e.exceptRsn = lenError("예외 사유", changed.exceptRsn, TEXT_MAX) ?? undefined;
  for (const k of Object.keys(e) as (keyof typeof e)[]) if (!e[k]) delete e[k];
  return e;
}

/** 검사 오류(roleNm·roleDesc…) → 상세 칸 키(ROLE_NM·ROLE_DESC…). RoleDetailFields 의 errors 로 넘긴다. */
export function roleFieldErrors(e: Partial<Record<string, string | undefined>>): Partial<Record<"ROLE_ID" | "ROLE_NM" | "ROLE_DESC" | "EXCEPT_RSN", string>> {
  const out: Partial<Record<"ROLE_ID" | "ROLE_NM" | "ROLE_DESC" | "EXCEPT_RSN", string>> = {};
  if (e.roleId) out.ROLE_ID = e.roleId;
  if (e.roleNm) out.ROLE_NM = e.roleNm;
  if (e.roleDesc) out.ROLE_DESC = e.roleDesc;
  if (e.exceptRsn) out.EXCEPT_RSN = e.exceptRsn;
  return out;
}

/** ROLE UPD 줄 — 바꾼 칸만 보낸다(null·undefined 는 안 보냄, exceptRsn "" 는 지움). 바뀐 게 없으면 null. */
export function roleUpdRow(roleId: string, patch: RoleUpdPatch, cur: RoleUpdCur = {}): PermChangeRow | null {
  const c = changedRoleFields(patch, cur);
  if (!Object.keys(c).length) return null;
  const row: PermChangeRow = { TP: "ROLE", KEY1: roleId, KEY2: "", OP: "UPD", BTN_PERM: null, POPUP_PERM: null };
  if (c.roleNm !== undefined) row.ROLE_NM = c.roleNm;
  if (c.roleDesc !== undefined) row.ROLE_DESC = c.roleDesc;
  if (c.roleKindTp !== undefined) row.ROLE_KIND_TP = c.roleKindTp;
  if (c.exceptRsn !== undefined) row.EXCEPT_RSN = c.exceptRsn;
  return row;
}

/**
 * 「역할 편집」 확인 — 초안에 반영한 새 초안.
 * - 초안에서 새로 만든 역할(isNew)은 UPD 가 아니라 ROLE ADD 줄을 다시 쓴다(같은 키의 ADD+UPD 는 서버가 거절).
 * - 이미 있는 역할은 서버 값(base)과 비교해 바뀐 칸만 ROLE UPD 1줄로 둔다. 서버 값과 같아지면 그 줄을 지운다. 줄에 있던 useTp 는 이어 둔다.
 */
export function applyRoleEdit(d: DraftMap, role: BenchRoleRow, base: BenchRoleRow | undefined, patch: RoleUpdPatch): DraftMap {
  const key = changeKey("ROLE", role.ROLE_ID, "");
  const old = d.get(key);
  if (role.isNew) {
    if (!old || old.OP !== "ADD") return d;
    const kind = patch.roleKindTp ?? (old.ROLE_KIND_TP === "A" ? "A" : "B");
    const exceptRsn = patch.exceptRsn ?? old.EXCEPT_RSN ?? "";
    return putChange(
      d,
      roleAddRow(role.ROLE_ID, { roleNm: patch.roleNm ?? old.ROLE_NM ?? role.ROLE_NM, roleDesc: patch.roleDesc ?? old.ROLE_DESC ?? "", roleKindTp: kind, ...(exceptRsn ? { exceptRsn } : {}) }),
    );
  }
  const row = roleUpdRow(role.ROLE_ID, patch, base ?? {});
  if (!row) return revertChange(d, key);
  if (old?.USE_TP) row.USE_TP = old.USE_TP;
  return putChange(d, row);
}

// ── 기간 소속 추가(지원 근무, 시나리오 2·7) ───────────────────

/** 사람을 그룹에 기간을 두고 넣는다 — 종료일·사유 필수, 최대 3개월, 시작일 선택. */
export interface MemberAddForm {
  userId: string;
  groupId: string;
  startDate: string;
  endDate: string;
  rsn: string;
}

export interface MemberAddCheck {
  user?: string;
  group?: string;
  startDate?: string;
  endDate?: string;
  rsn?: string;
  /** SYSADMIN 그룹이라 기간 칸을 잠그는 이유(있으면 확인 불가). */
  locked?: string;
  ok: boolean;
}

export function checkMemberAdd(f: MemberAddForm, today: string, sysadminGroup = false): MemberAddCheck {
  const out: MemberAddCheck = { ok: true };
  if (!f.userId) out.user = "사람을 고릅니다.";
  if (!f.groupId) out.group = "그룹을 고릅니다.";
  if (sysadminGroup) out.locked = SYSADMIN_GROUP_PERIOD_TEXT;
  const se = startDateError(f.startDate);
  if (se) out.startDate = se;
  const ee = endDateError(f.endDate, today);
  if (ee) out.endDate = ee;
  else if (!se) {
    const oe = periodOrderError(f.startDate, f.endDate);
    if (oe) out.startDate = oe;
  }
  if (!f.rsn.trim()) out.rsn = "사유를 적습니다.";
  else out.rsn = lenError("사유", f.rsn, TEXT_MAX) ?? undefined;
  if (!out.rsn) delete out.rsn;
  out.ok = !out.user && !out.group && !out.locked && !out.startDate && !out.endDate && !out.rsn;
  return out;
}

/** 확인 = USER_GRP ADD 1줄(시작일은 값이 있을 때만, 종료일·사유는 늘 보냄). */
export const memberAddRows = (f: MemberAddForm): PermChangeRow[] => [
  {
    TP: "USER_GRP", KEY1: f.userId, KEY2: f.groupId, OP: "ADD", BTN_PERM: null, POPUP_PERM: null,
    ...(f.startDate ? { START_DATE: f.startDate } : {}), END_DATE: f.endDate, PERIOD_RSN: f.rsn.trim(),
  },
];
