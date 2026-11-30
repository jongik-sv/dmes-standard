"use client";

/**
 * 「업무 규칙」 도움말 창 — 권한 담당자 업무 규칙 문서를 목차가 있는 문서 보기로 연다.
 * 정본은 ./rules.md, rules-content.ts 는 scripts/gen-perm-rules.mjs 가 만든 사본이다.
 * page.tsx 가 버튼을 누른 뒤에야 지연 로딩한다.
 */
import { Modal } from "@dk-oasis/shared/modal";
import { MarkdownDocViewer } from "@dk-oasis/shared/markdown-editor";
import { PERM_RULES_MARKDOWN } from "./rules-content";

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
      {/* 모달 최대 높이(92dvh)에서 머리·본문 여백을 뺀 높이 — 본문만 스크롤한다. 높이가 고정이라 크기 조절은 끈다 */}
      <div style={{ height: "calc(92dvh - 140px)", minHeight: 320 }}>
        <MarkdownDocViewer markdown={PERM_RULES_MARKDOWN} testId="pb-rules-doc" skipTitle ariaLabel="업무 규칙" />
      </div>
    </Modal>
  );
}
