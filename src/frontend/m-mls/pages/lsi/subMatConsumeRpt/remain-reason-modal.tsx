"use client";

/**
 * 잔량 사유 입력 창 — 현행 M302001050 save() 의 「기존 잔량을 소모하지 않은 사유」 prompt 를 대신한다(5자 이상).
 */
import { useEffect, useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";
import { Button, Textarea } from "@dk-oasis/shared/form";
import type { M30Row } from "../_data/m30-mock-data";

type Props = {
  /** 사유가 필요한 행. null 이면 닫혀 있다. */
  targets: M30Row[] | null;
  onCancel: () => void;
  onSubmit: (reason: string) => void;
};

export function RemainReasonModal({ targets, onCancel, onSubmit }: Props) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  useEffect(() => {
    if (targets) {
      setReason("");
      setError(undefined);
    }
  }, [targets]);

  const submit = () => {
    const text = reason.trim();
    if (!text) setError("사유입력필수");
    else if (text.length < 5) setError("5글자입력필수입니다");
    else onSubmit(text);
  };

  return (
    <Modal
      open={targets != null}
      title="잔량 사유"
      size="sm"
      onClose={onCancel}
      footer={
        <>
          <Button onClick={onCancel}>취소</Button>
          <Button variant="primary" onClick={submit}>
            확인
          </Button>
        </>
      }
    >
      <p style={{ margin: "0 0 8px" }}>
        직전 소모에서 기존잔량이 남아있어 사유작성바랍니다 — 포장ID {targets?.map((r) => String(r.smtlId)).join(", ")}
      </p>
      <Textarea
        value={reason}
        onChange={(v) => {
          setReason(v);
          setError(undefined);
        }}
        placeholder="기존 잔량을 소모하지 않은 사유(5자 이상)"
        rows={3}
        error={error}
        aria-label="잔량 사유"
      />
    </Modal>
  );
}
