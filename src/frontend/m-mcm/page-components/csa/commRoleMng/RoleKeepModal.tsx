"use client";

/**
 * 「그대로 둠」 창 — 정리하지 않고 두는 사유를 받는다(시안 keep 창, 계약 saveCleanState).
 * 사유 입력은 창 안 상태라 한 글자마다 화면 루트를 다시 그리지 않는다. 사유 5자 이상 1,000자 이하.
 */
import { memo, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button, Textarea } from "@dk-oasis/shared/form";
import { REASON_MAX, reasonHint, reasonOk } from "./check";

export interface RoleKeepModalProps {
  roleName: string;
  /** 저장. 던지면 창을 그대로 둔다(화면 루트가 오류 창을 띄운다). */
  onSubmit: (reason: string) => Promise<void>;
  onClose: () => void;
}

export const RoleKeepModal = memo(function RoleKeepModal({ roleName, onSubmit, onClose }: RoleKeepModalProps) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = reasonOk(reason);
  const run = async () => {
    setBusy(true);
    try {
      await onSubmit(reason.trim());
      onClose();
    } catch {
      // 오류 글은 부른 쪽이 보인다. 창은 남겨 사유를 고칠 수 있게 한다.
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title="그대로 둠"
      size="md"
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <span role="status" style={{ marginRight: "auto", color: "var(--color-warning)", fontSize: "var(--font-size-xs)" }}>
            {reasonHint(reason)}
          </span>
          <Button onClick={onClose} disabled={busy}>
            취소
          </Button>
          <Button variant="primary" onClick={() => void run()} disabled={!ok || busy}>
            확인
          </Button>
        </>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div>
          「<b>{roleName}</b>」을 정리하지 않고 둡니다. 정리할 것에서 빠지고, 권한이 바뀌면 다시 나옵니다.
        </div>
        <Textarea
          value={reason}
          onChange={setReason}
          rows={3}
          maxLength={REASON_MAX}
          placeholder="예: 품질팀 전용 화면이 따로 있어 분리 유지"
          aria-label="사유"
        />
      </div>
    </Modal>
  );
});
