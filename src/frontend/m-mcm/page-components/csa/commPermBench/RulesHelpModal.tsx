"use client";

/**
 * 「업무 규칙」 도움말 창 — 권한 담당자 업무 규칙 문서를 목차가 있는 문서 보기로 연다.
 * 글은 help/screen/mcm/commPermBench/user.md 이고 서버(helpDoc)가 준다.
 * page.tsx 가 버튼을 누른 뒤에야 지연 로딩한다.
 */
import { Modal } from "@dk-oasis/shared/modal";

import { HelpDocStack } from "@/lib/help/HelpDocStack";

const TITLE = "권한 담당자 업무 규칙 — 시나리오별";

/** 창을 화면 거의 전체로 키운다(선택자를 한 단계 높여 shared 기본값을 덮어쓴다). */
const STYLE = `
.cm-modal.pb-rules-modal { --modal-size: min(92vw, 1600px); --modal-y-offset: 4dvh; min-height: 0; }
.mantine-Modal-inner:has(.pb-rules-modal) { --modal-inner-x-offset: 4vw; --modal-inner-y-offset: 4dvh; }
.pb-rules-modal .cm-doc-body-inner { max-width: 960px; }
`;

export default function RulesHelpModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal open onClose={onClose} title={TITLE} size="xl" className="pb-rules-modal" resizable={false}>
      <style>{STYLE}</style>
      {/* 본문 높이는 HelpDocStack 이 고정한다. 높이가 고정이라 크기 조절은 끈다 */}
      <HelpDocStack refId="commPermBench" audience="user" testId="pb-rules-doc" ariaLabel="업무 규칙" />
    </Modal>
  );
}
