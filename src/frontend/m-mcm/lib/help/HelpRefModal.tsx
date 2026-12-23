"use client";

/**
 * 도움말 문서 하나를 주소(ref, `#절` 가능)로 여는 도움말 창 — AI 채팅창의 근거와 「도움말」 화면이 쓴다.
 * 떠 있는 창(DocHelpWindow, 비모달)이라 도움말을 보면서 화면을 조작할 수 있다(2026-12-07, 큰 모달에서 바꿈).
 * 문서 안 링크는 같은 창에서 연다(HelpDocStack).
 */
import { useState } from "react";
import { DocHelpWindow } from "@dk-oasis/shared/doc-help-modal";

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

export function HelpRefModal({ open, onClose, refId, audience }: HelpRefModalProps) {
  if (!open || !refId) return null;
  // 다른 문서를 열면 이동 기록을 버리고 새로 시작한다.
  return <RefModal key={`${audience}\n${refId}`} onClose={onClose} refId={refId} audience={audience} />;
}

function RefModal({ onClose, refId, audience }: { onClose: () => void; refId: string; audience: HelpAudience }) {
  const [name, setName] = useState("도움말");
  return (
    <DocHelpWindow title={name} open onClose={onClose} className={CLASS} testId="help-ref-window">
      <HelpDocStack refId={refId} audience={audience} testId="help-ref" ariaLabel={name} onName={setName} onGuide={onClose} />
    </DocHelpWindow>
  );
}
