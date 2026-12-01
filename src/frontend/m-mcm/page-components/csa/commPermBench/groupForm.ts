/**
 * 「역할 그룹 추가·편집」 창의 순수 계산 — 검사와 초안 줄 만들기. 창(GroupEditModal.tsx)은 이 결과를 그리기만 한다.
 * 추가 = ROLEGROUP ADD, 편집 = ROLEGROUP UPD(바꾼 칸만). 서버 검사(PermChangeValidator)가 최종이다.
 */
import { changeKey, putChange, revertChange, roleGroupAddRow, type DraftMap } from "./draft";
import { NAME_MAX, idError, idTaken, lenError } from "./roleRules";
import type { BenchGroupRow, PermChangeRow, YN } from "./types";

/** 그룹 설명 상한 — 역할 그룹 관리 화면 입력 상한(AsIs xfdl maxlength=100)과 같다. */
export const GROUP_DESC_MAX = 100;

/** SYSADMIN 역할을 주는 그룹은 작업대에서 사용 안 함으로 두지 않는다(서버도 PERM_FORBIDDEN). */
export const SYSADMIN_GROUP_OFF_TEXT = "시스템 관리자(SYSADMIN) 역할을 주는 그룹은 사용 안 함으로 둘 수 없습니다.";
/** SYSADMIN 역할을 주는 그룹의 다른 고침은 SYSADMIN 사용자만 한다(서버 PERM_FORBIDDEN). */
export const SYSADMIN_GROUP_EDIT_TEXT = "시스템 관리자(SYSADMIN) 역할을 주는 그룹은 SYSADMIN 사용자만 고칩니다.";
/** 서버는 초안으로 설명을 비우지 않는다(빈 글 = PERM_BAD_VALUE). */
export const GROUP_DESC_CLEAR_TEXT = "작업대에서는 설명을 비울 수 없습니다. 비우려면 역할 그룹 관리에서 합니다.";

export interface GroupForm {
  groupId: string;
  groupNm: string;
  groupDesc: string;
  useTp: YN;
}

export const groupFormOf = (g?: BenchGroupRow): GroupForm => ({
  groupId: g?.ROLE_GROUP_ID ?? "",
  groupNm: g?.ROLE_GROUP_NM ?? "",
  groupDesc: g?.ROLE_GROUP_DESC ?? "",
  useTp: g?.USE_TP === "N" ? "N" : "Y",
});

export type GroupErrors = Partial<Record<"ROLE_GROUP_ID" | "ROLE_GROUP_NM" | "ROLE_GROUP_DESC" | "USE_TP", string>>;

/** 새 그룹 검사 — ID 모양·중복, 이름 필수·길이, 설명 길이. */
export function checkGroupAdd(f: GroupForm, groupIds: Iterable<string>): GroupErrors {
  const e: GroupErrors = {};
  const gid = f.groupId.trim();
  const idErr = idError(gid);
  if (idErr) e.ROLE_GROUP_ID = idErr;
  else if (idTaken(gid, groupIds)) e.ROLE_GROUP_ID = "이미 있는 역할 그룹 ID 입니다.";
  if (!f.groupNm.trim()) e.ROLE_GROUP_NM = "그룹 이름을 적습니다.";
  else {
    const n = lenError("그룹 이름", f.groupNm, NAME_MAX);
    if (n) e.ROLE_GROUP_NM = n;
  }
  const d = lenError("설명", f.groupDesc, GROUP_DESC_MAX);
  if (d) e.ROLE_GROUP_DESC = d;
  return e;
}

/** 새 그룹 줄(ROLEGROUP ADD). 사용 여부는 늘 Y. */
export const groupAddRows = (f: GroupForm): PermChangeRow[] => [
  roleGroupAddRow(f.groupId.trim(), { roleGroupNm: f.groupNm.trim(), ...(f.groupDesc.trim() ? { roleGroupDesc: f.groupDesc.trim() } : {}) }),
];

/** 고칠 수 있는 칸. 안 건드린 칸은 넣지 않는다. */
export interface GroupUpdPatch {
  roleGroupNm?: string;
  roleGroupDesc?: string;
  useTp?: YN;
}

/** 바꾼 칸만 남긴다(지금 값과 같으면 뺀다). */
export function changedGroupFields(f: GroupForm, cur: BenchGroupRow): GroupUpdPatch {
  const out: GroupUpdPatch = {};
  if (f.groupNm.trim() !== (cur.ROLE_GROUP_NM ?? "")) out.roleGroupNm = f.groupNm.trim();
  if (f.groupDesc.trim() !== (cur.ROLE_GROUP_DESC ?? "")) out.roleGroupDesc = f.groupDesc.trim();
  if (f.useTp !== (cur.USE_TP === "N" ? "N" : "Y")) out.useTp = f.useTp;
  return out;
}

/** 바꾼 칸 검사(서버 PermChangeValidator 와 같다). 이름·설명 빈 글 = 거절, 길이 상한, SYSADMIN 그룹 사용 안 함 = 거절. */
export function checkGroupUpd(changed: GroupUpdPatch, sysadminGroup: boolean): GroupErrors {
  const e: GroupErrors = {};
  if (changed.roleGroupNm !== undefined) {
    const n = !changed.roleGroupNm ? "그룹 이름을 비울 수 없습니다." : lenError("그룹 이름", changed.roleGroupNm, NAME_MAX);
    if (n) e.ROLE_GROUP_NM = n;
  }
  if (changed.roleGroupDesc !== undefined) {
    const d = !changed.roleGroupDesc ? GROUP_DESC_CLEAR_TEXT : lenError("설명", changed.roleGroupDesc, GROUP_DESC_MAX);
    if (d) e.ROLE_GROUP_DESC = d;
  }
  if (changed.useTp === "N" && sysadminGroup) e.USE_TP = SYSADMIN_GROUP_OFF_TEXT;
  return e;
}

/** ROLEGROUP UPD 줄 — 바꾼 칸만 보낸다. 바뀐 게 없으면 null. */
export function groupUpdRow(groupId: string, c: GroupUpdPatch): PermChangeRow | null {
  if (!Object.keys(c).length) return null;
  const row: PermChangeRow = { TP: "ROLEGROUP", KEY1: groupId, KEY2: "", OP: "UPD", BTN_PERM: null, POPUP_PERM: null };
  if (c.roleGroupNm !== undefined) row.ROLE_GROUP_NM = c.roleGroupNm;
  if (c.roleGroupDesc !== undefined) row.ROLE_GROUP_DESC = c.roleGroupDesc;
  if (c.useTp !== undefined) row.USE_TP = c.useTp;
  return row;
}

/**
 * 「역할 그룹 편집」 확인 — 초안에 반영한 새 초안.
 * - 초안에서 새로 만든 그룹(isNew)은 UPD 가 아니라 ROLEGROUP ADD 줄을 다시 쓴다(같은 키의 ADD+UPD 는 서버가 거절).
 * - 이미 있는 그룹은 서버 값(base)과 비교해 바뀐 칸만 ROLEGROUP UPD 1줄로 둔다. 서버 값과 같아지면 그 줄을 지운다.
 */
export function applyGroupEdit(d: DraftMap, group: BenchGroupRow, base: BenchGroupRow | undefined, f: GroupForm): DraftMap {
  const key = changeKey("ROLEGROUP", group.ROLE_GROUP_ID, "");
  if (group.isNew) {
    const old = d.get(key);
    if (!old || old.OP !== "ADD") return d;
    return putChange(d, groupAddRows({ ...f, groupId: group.ROLE_GROUP_ID })[0]);
  }
  const row = groupUpdRow(group.ROLE_GROUP_ID, changedGroupFields(f, base ?? group));
  return row ? putChange(d, row) : revertChange(d, key);
}
