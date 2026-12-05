"use client";

/**
 * 룰 화면 「도움말」 단추와 모달 — 「사용 방법」·「연산자와 검사」 두 문서를 탭으로 보여 준다.
 * 원문은 docs/guide/FrontEnd/Rule-Edit-User-Guide.md·Rule-Edit-Operator-Guide.md 이고 rule-edit-guide-content.ts 는 scripts/gen-rule-edit-guide.mjs 가 만든 사본이다.
 * 문서 보기(tiptap·marked)가 무거워 누른 뒤에만 읽는다. 업무 권한과 무관한 안내라 권한 단추에 넣지 않는다(권한 없는 사용자도 읽는다).
 */
import { Suspense, lazy, useState } from "react";

import { Button } from "@dk-oasis/shared/form";

import { RULE_EDIT_OPERATOR_GUIDE_MARKDOWN, RULE_EDIT_USER_GUIDE_MARKDOWN } from "./rule-edit-guide-content";

const DocHelpModal = lazy(() => import("@dk-oasis/shared/doc-help-modal").then((m) => ({ default: m.DocHelpModal })));

const DOCS = [
  { key: "use", tab: "사용 방법", title: "룰 화면 사용 방법", ariaLabel: "룰 화면 사용 방법", markdown: RULE_EDIT_USER_GUIDE_MARKDOWN, testId: "rule-edit-help-use" },
  { key: "op", tab: "연산자와 검사", title: "룰 연산자와 검사", ariaLabel: "룰 연산자와 검사", markdown: RULE_EDIT_OPERATOR_GUIDE_MARKDOWN, testId: "rule-edit-help-op" },
] as const;

export function RuleEditHelp() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button aiPress="direct" size="sm" aria-haspopup="dialog" data-testid="rule-edit-help-btn" onClick={() => setOpen(true)}>
        도움말
      </Button>
      {open && (
        <Suspense fallback={null}>
          <DocHelpModal open onClose={() => setOpen(false)} docs={DOCS} className="cm-rule-edit-help-modal" testIdPrefix="rule-edit-help" />
        </Suspense>
      )}
    </>
  );
}
