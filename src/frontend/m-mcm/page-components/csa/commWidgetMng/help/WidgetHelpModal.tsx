"use client";

/**
 * 위젯 관리 「도움말」 — 만드는 방법과 업무 화면 값 연결 안내(관리자·개발자 편)를 탭으로 보여 준다.
 * 글은 help/screen/mcm/commWidgetMng 의 it.md, it-link.md 이고 서버(helpDoc)가 준다. IT 담당자 문서라 readIt 권한이 있어야 보인다.
 */
import { HelpDocModal, type HelpDocTab } from "@/lib/help/HelpDocModal";

const DOCS: readonly HelpDocTab[] = [
  { key: "make", tab: "만드는 방법", title: "위젯 만드는 여러 가지 방법", ariaLabel: "위젯 만드는 방법", ref: "commWidgetMng/it", audience: "it", testId: "widget-help-doc" },
  { key: "link", tab: "업무 화면 값 연결", title: "업무 화면과 위젯 값 연결 안내", ariaLabel: "업무 화면과 위젯 값 연결 안내", ref: "commWidgetMng/it-link", audience: "it", testId: "widget-help-link-doc" },
];

export interface WidgetHelpModalProps {
  open: boolean;
  onClose: () => void;
}

export function WidgetHelpModal({ open, onClose }: WidgetHelpModalProps) {
  return <HelpDocModal open={open} onClose={onClose} docs={DOCS} className="cm-widget-help-modal" testIdPrefix="widget-help" />;
}
