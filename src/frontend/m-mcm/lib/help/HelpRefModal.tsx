"use client";

/**
 * 도움말 문서 하나를 주소(ref, `#절` 가능)로 여는 모달 — AI 채팅창의 근거와 「도움말」 화면이 쓴다.
 * 문서 안 링크는 같은 모달에서 연다(HelpDocStack).
 */
import { useState } from "react";
import { Modal } from "@dk-oasis/shared/modal";

import type { HelpAudience } from "./help-doc";
import { HelpDocStack } from "./HelpDocStack";

export interface HelpRefModalProps {
  open: boolean;
  onClose: () => void;
  /** 열 문서 주소. `ruleEdit#연산자-한눈에-보기` 처럼 절을 붙일 수 있다. null 이면 그리지 않는다. */
  refId: string | null;
  audience: HelpAudience;
}

const CLASS = "cm-help-ref-modal";

/** 도움말 모달 크기 — GuideHelpModal 과 같은 값. */
const STYLE = `
.cm-modal.${CLASS} { --modal-size: min(92vw, 1600px); --modal-y-offset: 4dvh; min-height: 0; }
.mantine-Modal-inner:has(.${CLASS}) { --modal-inner-x-offset: 4vw; --modal-inner-y-offset: 4dvh; }
.${CLASS} .cm-doc-body-inner { max-width: 960px; }
`;

export function HelpRefModal({ open, onClose, refId, audience }: HelpRefModalProps) {
  if (!open || !refId) return null;
  // 다른 문서를 열면 이동 기록을 버리고 새로 시작한다.
  return <RefModal key={`${audience}\n${refId}`} onClose={onClose} refId={refId} audience={audience} />;
}

function RefModal({ onClose, refId, audience }: { onClose: () => void; refId: string; audience: HelpAudience }) {
  const [name, setName] = useState("도움말");
  return (
    <Modal open onClose={onClose} title={name} size="xl" className={CLASS} resizable={false}>
      <style>{STYLE}</style>
      <HelpDocStack refId={refId} audience={audience} testId="help-ref" ariaLabel={name} onName={setName} />
    </Modal>
  );
}
