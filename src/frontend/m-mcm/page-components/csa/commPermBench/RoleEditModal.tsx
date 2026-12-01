"use client";

/**
 * 「역할 편집」 창(2단계 F2d, 계약 Q11) — 이름·설명(목적)·종류·예외 사유를 고친다. 확인 = 초안 ROLE UPD 1줄(바뀐 칸만).
 * 초안에서 새로 만든 역할은 ROLE ADD 줄을 다시 쓴다(applyRoleEdit). 사용 여부·기간은 읽기만(역할 관리에서 고친다).
 * SYSADMIN ID 는 잠그고 이유를 보인다. 민감 역할은 서버가 PERM_FORBIDDEN 으로 알려 준다.
 * 칸 모양은 역할 관리 상세와 같은 RoleDetailFields(commRoleMng)를 쓴다. 검사는 roleAddForm.ts(checkRoleUpd·changedRoleFields).
 */
import { memo, useMemo, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button } from "@dk-oasis/shared/form";
import { RoleDetailFields, type RoleFieldKey } from "@/page-components/csa/commRoleMng/RoleDetailFields";
import type { BenchRoleRow, RoleKindTp } from "./types";
import { SYSADMIN_LOCK_TEXT, isSysadminId } from "./roleRules";
import { changedRoleFields, checkRoleUpd, needExceptRsn, roleFieldErrors, type RoleUpdPatch } from "./roleAddForm";
import { openLegacy } from "./nav";

export interface RoleEditModalProps {
  /** 초안을 얹은 역할 행(창 처음 값). */
  role: BenchRoleRow;
  /** 서버 현재 값 행(바뀐 칸 비교 기준). 초안 새 역할이면 없음. */
  base?: BenchRoleRow;
  onConfirm: (patch: RoleUpdPatch) => void;
  onClose: () => void;
}

export const RoleEditModal = memo(function RoleEditModal({ role, base, onConfirm, onClose }: RoleEditModalProps) {
  const [nm, setNm] = useState(role.ROLE_NM ?? "");
  const [kind, setKind] = useState<RoleKindTp>(role.ROLE_KIND_TP === "A" ? "A" : "B");
  const [desc, setDesc] = useState(role.ROLE_DESC ?? "");
  const [rsn, setRsn] = useState(role.EXCEPT_RSN ?? "");
  const [tried, setTried] = useState(false);
  const locked = isSysadminId(role.ROLE_ID);
  const showExcept = needExceptRsn(kind, role.FOLDER_CNT ?? 0);
  // 비교 기준 = 서버 값(없으면 초안 새 역할의 지금 값). 예외 사유 칸이 안 보이면 건드리지 않은 것으로 본다
  const ref = base ?? role;
  const changed = useMemo(
    () => changedRoleFields({ roleNm: nm, roleKindTp: kind, roleDesc: desc, ...(showExcept ? { exceptRsn: rsn } : {}) }, ref),
    [nm, kind, desc, rsn, showExcept, ref],
  );
  const errors = useMemo(() => checkRoleUpd(role.ROLE_ID, changed), [role.ROLE_ID, changed]);
  const hasChange = Object.keys(changed).length > 0;
  const bad = Object.keys(errors).length > 0;

  const onField = (f: RoleFieldKey, v: string) => {
    if (f === "ROLE_NM") setNm(v);
    else if (f === "ROLE_DESC") setDesc(v);
    else if (f === "ROLE_KIND_TP") setKind(v === "A" ? "A" : "B");
    else if (f === "EXCEPT_RSN") setRsn(v);
  };

  const submit = () => {
    setTried(true);
    if (locked || bad || !hasChange) return;
    onConfirm(changed);
  };

  return (
    <Modal
      open
      title={`역할 편집 — ${role.ROLE_NM}`}
      size="md"
      onClose={onClose}
      footer={
        <>
          {!role.isNew && (
            <Button
              title="사용 여부·유효 기간은 역할 관리에서 고칩니다"
              onClick={() => {
                openLegacy("role", "edit", role.ROLE_ID);
                onClose();
              }}
            >
              역할 관리에서 열기 ↗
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
            {SYSADMIN_LOCK_TEXT}
          </div>
        )}
        <p className="pb-small" style={{ margin: 0 }}>
          바꾼 칸만 초안에 담깁니다. 적용하기 전까지 역할 관리에는 보이지 않습니다.
        </p>
        <RoleDetailFields
          variant="bench"
          isNew={false}
          value={{ ROLE_ID: role.ROLE_ID, ROLE_NM: nm, ROLE_DESC: desc, ROLE_KIND_TP: kind, EXCEPT_RSN: rsn, USE_TP: role.USE_TP }}
          onField={onField}
          showExcept={showExcept}
          errors={roleFieldErrors(errors)}
          disabled={locked}
        />
        {tried && !hasChange && !locked && (
          <span className="pb-small pb-muted" role="status">
            바뀐 칸이 없습니다.
          </span>
        )}
      </div>
    </Modal>
  );
});
