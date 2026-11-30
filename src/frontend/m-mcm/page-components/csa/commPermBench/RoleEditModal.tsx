"use client";

/**
 * 「역할 편집」 창(2단계 F2d, 계약 Q11) — 종류·예외 사유·목적을 고친다. 확인 = 초안 ROLE UPD 1줄(바뀐 칸만).
 * 초안에서 새로 만든 역할은 ROLE ADD 줄을 다시 쓴다(applyRoleEdit). 사용 여부(useTp)는 3단계가 쓴다.
 * SYSADMIN ID 는 잠그고 이유를 보인다. 민감 역할은 서버가 PERM_FORBIDDEN 으로 알려 준다.
 * 입력은 창 안 상태. 검사는 roleAddForm.ts(checkRoleUpd·changedRoleFields).
 */
import { memo, useMemo, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button, FormGroup, Radio, Textarea } from "@dk-oasis/shared/form";
import type { BenchRoleRow, RoleKindTp } from "./types";
import { DESC_MIN, SYSADMIN_LOCK_TEXT, TEXT_MAX, isSysadminId } from "./roleRules";
import { changedRoleFields, checkRoleUpd, needExceptRsn, type RoleUpdPatch } from "./roleAddForm";

export interface RoleEditModalProps {
  /** 초안을 얹은 역할 행(창 처음 값). */
  role: BenchRoleRow;
  /** 서버 현재 값 행(바뀐 칸 비교 기준). 초안 새 역할이면 없음. */
  base?: BenchRoleRow;
  onConfirm: (patch: RoleUpdPatch) => void;
  onClose: () => void;
}

const KINDS = [
  { value: "B", label: "기본 역할" },
  { value: "A", label: "추가 역할(더한 화면만)" },
];

export const RoleEditModal = memo(function RoleEditModal({ role, base, onConfirm, onClose }: RoleEditModalProps) {
  const [kind, setKind] = useState<RoleKindTp>(role.ROLE_KIND_TP === "A" ? "A" : "B");
  const [desc, setDesc] = useState(role.ROLE_DESC ?? "");
  const [rsn, setRsn] = useState(role.EXCEPT_RSN ?? "");
  const [tried, setTried] = useState(false);
  const locked = isSysadminId(role.ROLE_ID);
  const showExcept = needExceptRsn(kind, role.FOLDER_CNT ?? 0);
  // 비교 기준 = 서버 값(없으면 초안 새 역할의 지금 값). 예외 사유 칸이 안 보이면 건드리지 않은 것으로 본다
  const ref = base ?? role;
  const changed = useMemo(
    () => changedRoleFields({ roleKindTp: kind, roleDesc: desc, ...(showExcept ? { exceptRsn: rsn } : {}) }, ref),
    [kind, desc, rsn, showExcept, ref],
  );
  const errors = useMemo(() => checkRoleUpd(role.ROLE_ID, changed), [role.ROLE_ID, changed]);
  const hasChange = Object.keys(changed).length > 0;
  const bad = Object.keys(errors).length > 0;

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
          역할 ID <b>{role.ROLE_ID}</b> — 바꾼 칸만 초안에 담깁니다.
        </p>
        <FormGroup label="종류">
          <Radio value={kind} onChange={(v) => setKind(v as RoleKindTp)} options={KINDS} disabled={locked} aria-label="역할 종류" />
        </FormGroup>
        <FormGroup label="목적">
          <Textarea
            value={desc}
            onChange={setDesc}
            rows={2}
            maxLength={TEXT_MAX}
            disabled={locked}
            error={errors.roleDesc}
            placeholder={`누가 무엇을 하려고 쓰는 역할인지 ${DESC_MIN}자 이상`}
            aria-label="역할 목적"
          />
        </FormGroup>
        {showExcept && (
          <FormGroup label="예외 사유">
            <Textarea
              value={rsn}
              onChange={setRsn}
              rows={2}
              maxLength={TEXT_MAX}
              disabled={locked}
              error={errors.exceptRsn}
              placeholder="기본 역할이 폴더 여러 곳에 걸치는 이유(비우면 지웁니다)"
              aria-label="예외 사유"
            />
          </FormGroup>
        )}
        {tried && !hasChange && !locked && (
          <span className="pb-small pb-muted" role="status">
            바뀐 칸이 없습니다.
          </span>
        )}
      </div>
    </Modal>
  );
});
