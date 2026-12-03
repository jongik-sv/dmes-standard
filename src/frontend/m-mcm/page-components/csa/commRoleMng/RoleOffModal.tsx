"use client";

/**
 * 「사용 안 함」 창(역할 관리, 5단계 M3) — 역할 하나를 끄고 바로 저장한다(초안 없음).
 * 흐름: 사유 → 저장(미리보기 → 잃는 사람이 있으면 한 번 더 확인 → 저장). 서버 호출 순서는 clean-flow.ts.
 */
import { memo, useMemo, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button, NoticeBox } from "@dk-oasis/shared/form";
import { fmtNum } from "../commPermBench/model";
import type { RoleCleanApi } from "./clean-api";
import { offChanges, reasonError, reasonRoom } from "./clean-change";
import { CLEAN_CSS, CleanPreviewNotes, CleanReasonField, defaultCleanApi, useCleanFlow } from "./clean-parts";

export interface RoleOffModalProps {
  roleId: string;
  roleName: (id: string) => string;
  userCnt: number;
  permCnt: number;
  onDone: (r: { applyId: string }) => void;
  onClose: () => void;
  /** 시험용 — 안 주면 운영 api. */
  api?: RoleCleanApi;
}

export const RoleOffModal = memo(function RoleOffModal({ roleId, roleName, userCnt, permCnt, onDone, onClose, api: apiProp }: RoleOffModalProps) {
  const api = useMemo(() => apiProp ?? defaultCleanApi(), [apiProp]);
  const [reason, setReason] = useState("");
  const flow = useCleanFlow(api, onDone);
  const nm = roleName(roleId);
  const why = reasonError(reason, reasonRoom(flow.preview?.similar));
  const locked = !!why || flow.busy || flow.blocked;

  const save = () => {
    if (why || flow.busy) return;
    void flow.run({ kind: "OFF", targetRoleId: roleId, reason, changes: offChanges(roleId) });
  };
  const close = () => {
    if (!flow.busy) onClose();
  };

  return (
    <Modal
      open
      title="사용 안 함"
      size="md"
      className="rc-fit-modal"
      onClose={close}
      footer={
        <>
          <span className="rc-why">{why ?? ""}</span>
          <Button onClick={close} disabled={flow.busy}>
            취소
          </Button>
          <Button variant="primary" onClick={save} disabled={locked}>
            {flow.needConfirm ? "줄어들어도 저장" : "저장"}
          </Button>
        </>
      }
    >
      <style href="mcm-role-clean" precedence="default">
        {CLEAN_CSS}
      </style>
      <div className="rc-stack">
        <div>
          「<b>{nm}</b>」을 사용 안 함으로 둡니다. 받은 사람 {fmtNum(userCnt)}명 · 멈추는 퍼미션 {fmtNum(permCnt)}건
        </div>
        {userCnt > 0 ? <NoticeBox tone="danger">받은 사람이 있어 권한이 줄어듭니다. 먼저 합치기를 권장합니다.</NoticeBox> : <NoticeBox tone="success">받은 사람이 없어 아무도 권한이 줄지 않습니다.</NoticeBox>}
        <CleanReasonField value={reason} onChange={setReason} preview={flow.preview} disabled={flow.busy} placeholder="예: 같은 권한 역할이 있고 쓰는 사람 없음" />
        <CleanPreviewNotes preview={flow.preview} roleName={roleName} />
        {flow.confirmMsg && (
          <NoticeBox tone="danger" alert>
            {flow.confirmMsg} 그래도 저장하려면 「줄어들어도 저장」을 누르세요.
          </NoticeBox>
        )}
        {flow.error && (
          <NoticeBox tone="danger" alert>
            {flow.error}
          </NoticeBox>
        )}
      </div>
    </Modal>
  );
});
