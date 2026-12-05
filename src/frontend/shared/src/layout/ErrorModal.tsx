"use client";

import { useEffect, useMemo, useRef } from "react";
import { Button } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { Modal } from "../components/modal";
import { CopyTextButton } from "../components/copy-text-button";
import { screenMessages } from "../screen-ops/message-bus";
import { useScreenActions } from "../screen-ops/useScreenActions";

export interface ErrorModalProps {
  message: string | null;
  onClose: () => void;
}

export function ErrorModal({ message, onClose }: ErrorModalProps) {
  // 새 글이 뜬 때 AI 가 단추를 누르고 결과를 듣는 중이었나 — 그러면 모달이 다음 단계를 막지 않게 닫을 때까지 남는 알림으로 띄운다.
  const asNotice = useMemo(() => message !== null && screenMessages.pressing(), [message]);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // 새 오류 글이 뜰 때마다 AI 채팅창이 읽게 남긴다. 닫기 전 같은 글은 한 번만 남긴다(StrictMode 의 effect 두 번 대비).
  const noted = useRef<string | null>(null);
  // [확인] 은 AI 단추 목록에 「바로」 로 올린다 — AI 가 값을 넣다 오류 창이 뜨면 글을 읽고 닫은 뒤 다음 일을 한다. 닫기만 하므로 확인 카드가 필요 없다.
  const okRef = useRef<HTMLButtonElement>(null);
  useScreenActions(() => okRef.current, [{ label: "확인", aiPress: "direct", source: "body", onClick: () => okRef.current?.click() }]);
  useEffect(() => {
    if (message === null) {
      noted.current = null;
      return;
    }
    if (noted.current === message) return;
    noted.current = message;
    screenMessages.note({ type: "error", text: message });
    if (!asNotice) return;
    // 알림으로 띄웠으면 사람이 [확인] 을 누른 것처럼 화면의 오류 상태를 비운다. 그래야 누르기가 끝난 뒤 모달이 다시 뜨지 않는다.
    notifications.show({ title: "오류", message, color: "danger", autoClose: false });
    onCloseRef.current();
  }, [message, asNotice]);

  return (
    <Modal
      open={message !== null && !asNotice}
      onClose={onClose}
      size="sm"
      title="오류"
      footer={
        <>
          <Button ref={okRef} className="cm-btn cm-btn-primary" color="danger" autoFocus onClick={onClose}>
            확인
          </Button>
          {message && <CopyTextButton text={`오류\n${message}`} style={{ order: -1, marginRight: "auto" }} />}
        </>
      }
    >
      <div className="error-modal__body">
        <p>{message}</p>
      </div>
    </Modal>
  );
}
