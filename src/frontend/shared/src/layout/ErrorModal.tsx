"use client";

import { useEffect, useRef } from "react";
import { Button } from "@mantine/core";
import { Modal } from "../components/modal";
import { CopyTextButton } from "../components/copy-text-button";
import { screenMessages } from "../screen-ops/message-bus";

export interface ErrorModalProps {
  message: string | null;
  onClose: () => void;
}

export function ErrorModal({ message, onClose }: ErrorModalProps) {
  // 새 오류 글이 뜰 때마다 AI 채팅창이 읽게 남긴다. 닫기 전 같은 글은 한 번만 남긴다(StrictMode 의 effect 두 번 대비).
  const noted = useRef<string | null>(null);
  useEffect(() => {
    if (message === null) {
      noted.current = null;
      return;
    }
    if (noted.current === message) return;
    noted.current = message;
    screenMessages.note({ type: "error", text: message });
  }, [message]);

  return (
    <Modal
      open={message !== null}
      onClose={onClose}
      size="sm"
      title="오류"
      footer={
        <>
          <Button className="cm-btn cm-btn-primary" color="danger" autoFocus onClick={onClose}>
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
