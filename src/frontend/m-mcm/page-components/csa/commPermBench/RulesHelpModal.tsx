"use client";

/**
 * 「업무 규칙」 도움말 창 — 권한 담당자 업무 규칙 문서를 목차가 있는 문서 보기로 연다.
 * 글은 help/screen/mcm/commPermBench/user.md 이고 서버(helpDoc)가 준다.
 * 떠 있는 창(DocHelpWindow, 비모달)이라 규칙을 보면서 작업대를 조작할 수 있다(2026-12-07, 큰 모달에서 바꿈).
 * page.tsx 가 버튼을 누른 뒤에야 지연 로딩한다.
 */
import { DocHelpWindow } from "@dk-oasis/shared/doc-help-modal";

import { HelpDocStack } from "@/lib/help/HelpDocStack";

const TITLE = "권한 담당자 업무 규칙 — 시나리오별";

export default function RulesHelpModal({ onClose }: { onClose: () => void }) {
  return (
    <DocHelpWindow title={TITLE} open onClose={onClose} className="pb-rules-modal" testId="pb-rules-window">
      <HelpDocStack refId="commPermBench" audience="user" testId="pb-rules-doc" ariaLabel="업무 규칙" />
    </DocHelpWindow>
  );
}
