"use client";

/**
 * 저장 때 비슷함 사유 창(계약 L4 · 시안 saveWhy) — 비슷한 역할이 있어 그래도 저장하려면 사유를 받는다.
 * 「비교 보기」 = 비슷한 역할과 아래 「비교」 탭으로(창은 닫힌다 — 저장은 하지 않는다).
 * 사유 최대 길이 = 1,000 − 서버가 붙이는 앞말(check.ts simReasonMax). 창 안 입력은 창 안 상태.
 */
import { memo, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button, Textarea } from "@dk-oasis/shared/form";
import { reasonHint, reasonOk } from "./check";

export interface SimReasonModalProps {
  /** 판정 글(제목 + 글, check.ts verdictLine). */
  message: string;
  /** 사유 최대 글자 수. */
  maxLen: number;
  /** 비교 보기 상대 역할(없으면 버튼 없음). */
  compareRoleId: string | null;
  onCompare: (roleId: string) => void;
  /** 「그래도 저장」. 던지면 창을 남긴다. */
  onSubmit: (reason: string) => Promise<void>;
  onClose: () => void;
}

export const SimReasonModal = memo(function SimReasonModal({ message, maxLen, compareRoleId, onCompare, onSubmit, onClose }: SimReasonModalProps) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = reasonOk(reason, maxLen);
  const run = async () => {
    setBusy(true);
    try {
      await onSubmit(reason.trim());
      onClose();
    } catch {
      // 오류 글은 부른 쪽이 보인다.
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title="비슷한 역할이 있습니다"
      size="md"
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <span role="status" style={{ marginRight: "auto", color: "var(--color-warning)", fontSize: "var(--font-size-xs)" }}>
            {reasonHint(reason, maxLen)}
          </span>
          {compareRoleId ? (
            <Button onClick={() => onCompare(compareRoleId)} disabled={busy}>
              비교 보기
            </Button>
          ) : null}
          <Button onClick={onClose} disabled={busy}>
            취소
          </Button>
          <Button variant="primary" onClick={() => void run()} disabled={!ok || busy}>
            그래도 저장
          </Button>
        </>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div
          role="alert"
          style={{ padding: "6px 8px", border: "1px solid var(--color-warning)", background: "var(--color-warning-soft)", borderRadius: 4 }}
        >
          {message}
        </div>
        <div style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-xs)" }}>
          기존 역할을 쓰면 새 역할을 만들지 않아도 됩니다. 그래도 저장하려면 사유를 쓰세요. 사유는 이력에 남습니다.
        </div>
        <Textarea
          value={reason}
          onChange={setReason}
          rows={3}
          maxLength={maxLen}
          placeholder="예: 2공장 라우팅 조회가 따로 필요(생산기술팀 요청)"
          aria-label="사유"
        />
      </div>
    </Modal>
  );
});
