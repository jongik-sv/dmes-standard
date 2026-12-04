"use client";

/**
 * 예약 작업 관리 「도움말」 — 운영자용 「사용 방법」과 개발자용 「처리기·BPMN 만들기」 두 문서를 탭으로 보여 준다.
 * 글은 help/screen/mcm/jobSchedMng 의 user.md, it.md 이고 서버(helpDoc)가 준다. 개발자용 탭은 readIt 권한이 있을 때만 보인다.
 */
import { HelpDocModal, type HelpDocTab } from "@/lib/help/HelpDocModal";

const DOCS: readonly HelpDocTab[] = [
  { key: "use", tab: "사용 방법", title: "예약 작업 관리 사용 방법", ariaLabel: "예약 작업 관리 사용 방법", ref: "jobSchedMng", audience: "user", testId: "job-sched-help-doc" },
  { key: "dev", tab: "처리기·BPMN 만들기", title: "예약 작업 처리기·BPMN 만들기", ariaLabel: "예약 작업 처리기와 BPMN 만들기", ref: "jobSchedMng/it", audience: "it", testId: "job-sched-help-dev-doc" },
];

export interface JobSchedHelpModalProps {
  open: boolean;
  onClose: () => void;
}

export function JobSchedHelpModal({ open, onClose }: JobSchedHelpModalProps) {
  return <HelpDocModal open={open} onClose={onClose} docs={DOCS} className="cm-job-sched-help-modal" testIdPrefix="job-sched-help" />;
}
