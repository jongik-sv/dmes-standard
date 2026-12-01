"use client";

/**
 * 「역할 그룹 추가·편집」 창 — 칸 모양은 역할 그룹 관리 상세와 같은 RoleGrpDetailFields(commRoleGrpMng)를 쓴다.
 * 추가 = 초안 ROLEGROUP ADD, 편집 = 초안 ROLEGROUP UPD(바꾼 칸만). 기간(유효 개시일·기한일)은 역할 그룹 관리에서 고친다.
 * 입력은 창 안 상태. 검사·줄 만들기는 groupForm.ts.
 */
import { memo, useMemo, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button } from "@dk-oasis/shared/form";
import { RoleGrpDetailFields, type RoleGrpFieldKey } from "@/page-components/csa/commRoleGrpMng/RoleGrpDetailFields";
import type { BenchGroupRow, PermChangeRow } from "./types";
import { SYSADMIN_GROUP_EDIT_TEXT, changedGroupFields, checkGroupAdd, checkGroupUpd, groupAddRows, groupFormOf, type GroupErrors, type GroupForm } from "./groupForm";
import { openLegacy } from "./nav";

export interface GroupEditModalProps {
  /** 고칠 그룹(초안을 얹은 행). 없으면 새 그룹 추가. */
  group?: BenchGroupRow;
  /** 서버 현재 값 행(바뀐 칸 비교 기준). 초안 새 그룹이면 없음. */
  base?: BenchGroupRow;
  /** 지금 있는 그룹 ID(추가 때 중복 검사). */
  groupIds: readonly string[];
  /** 이 그룹이 SYSADMIN 역할을 주는가 — 사용 안 함을 막고, SYSADMIN 이 아닌 관리자에게는 창을 잠근다. */
  sysadminGroup?: boolean;
  /** 로그인한 관리자가 SYSADMIN 인가. */
  isSysadmin?: boolean;
  onConfirmAdd: (rows: PermChangeRow[]) => void;
  onConfirmEdit: (form: GroupForm) => void;
  onClose: () => void;
}

export const GroupEditModal = memo(function GroupEditModal({ group, base, groupIds, sysadminGroup = false, isSysadmin = false, onConfirmAdd, onConfirmEdit, onClose }: GroupEditModalProps) {
  const adding = !group;
  const locked = !adding && sysadminGroup && !isSysadmin;
  const [f, setF] = useState<GroupForm>(() => groupFormOf(group));
  const [tried, setTried] = useState(false);
  const changed = useMemo(() => (group ? changedGroupFields(f, base ?? group) : {}), [f, group, base]);
  const errors = useMemo<GroupErrors>(
    () => (adding ? checkGroupAdd(f, groupIds) : checkGroupUpd(changed, sysadminGroup)),
    [adding, f, groupIds, changed, sysadminGroup],
  );
  const hasChange = adding || Object.keys(changed).length > 0;
  const bad = Object.keys(errors).length > 0;
  // 추가 창은 확인을 한 번 누르기 전에는 빈 칸 오류를 보이지 않는다. ID 중복은 바로 알린다
  const shown: GroupErrors = adding && !tried ? (f.groupId.trim() && errors.ROLE_GROUP_ID ? { ROLE_GROUP_ID: errors.ROLE_GROUP_ID } : {}) : errors;

  const onField = (k: RoleGrpFieldKey, v: string) => {
    if (k === "ROLE_GROUP_ID") setF((p) => ({ ...p, groupId: v }));
    else if (k === "ROLE_GROUP_NM") setF((p) => ({ ...p, groupNm: v }));
    else if (k === "ROLE_GROUP_DESC") setF((p) => ({ ...p, groupDesc: v }));
    else if (k === "USE_TP") setF((p) => ({ ...p, useTp: v === "N" ? "N" : "Y" }));
  };

  const submit = () => {
    setTried(true);
    if (locked || bad || !hasChange) return;
    if (adding) onConfirmAdd(groupAddRows(f));
    else onConfirmEdit(f);
  };

  return (
    <Modal
      open
      title={adding ? "역할 그룹 추가" : `역할 그룹 편집 — ${group.ROLE_GROUP_NM}`}
      size="md"
      onClose={onClose}
      footer={
        <>
          {group && !group.isNew && (
            <Button
              title="유효 기간은 역할 그룹 관리에서 고칩니다"
              onClick={() => {
                openLegacy("group", "edit", group.ROLE_GROUP_ID);
                onClose();
              }}
            >
              역할 그룹 관리에서 열기 ↗
            </Button>
          )}
          <Button onClick={onClose}>취소</Button>
          <Button variant="primary" onClick={submit} disabled={locked || (tried && !hasChange)}>
            초안에 담기
          </Button>
        </>
      }
    >
      <div className="pb-stack">
        {locked && (
          <div className="pb-err" role="alert">
            {SYSADMIN_GROUP_EDIT_TEXT}
          </div>
        )}
        <p className="pb-small" style={{ margin: 0 }}>
          {adding
            ? "새 그룹은 초안에만 담기고, 적용하면 만들어집니다. 사람·역할은 만든 뒤 칸에서 체크합니다."
            : "바꾼 칸만 초안에 담깁니다. 사용 안 함으로 두면 이 그룹으로 받던 권한이 멈춥니다 — 초안 영향에서 잃는 사람을 확인합니다."}
        </p>
        <RoleGrpDetailFields
          variant="bench"
          isNew={adding}
          value={{ ROLE_GROUP_ID: f.groupId, ROLE_GROUP_NM: f.groupNm, ROLE_GROUP_DESC: f.groupDesc, USE_TP: f.useTp }}
          onField={onField}
          errors={shown}
          disabled={locked}
          useEditable={!group?.isNew}
        />
        {shown.USE_TP && (
          <div className="pb-err" role="alert">
            {shown.USE_TP}
          </div>
        )}
        {tried && !hasChange && (
          <span className="pb-small pb-muted" role="status">
            바뀐 칸이 없습니다.
          </span>
        )}
      </div>
    </Modal>
  );
});
