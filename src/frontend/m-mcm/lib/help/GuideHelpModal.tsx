"use client";

/**
 * 문서 탭 도움말 모달(위젯 관리·예약 작업 관리 「도움말」) — shared `DocHelpModal` 을 이 앱의 옛 이름으로 다시 내보낸다.
 * 모달 클래스(className)와 테스트 id 접두(testIdPrefix)는 호출 화면이 정한다.
 */
export { DocHelpModal as GuideHelpModal } from "@dk-oasis/shared/doc-help-modal";
export type { DocHelpDoc as GuideHelpDoc, DocHelpModalProps as GuideHelpModalProps } from "@dk-oasis/shared/doc-help-modal";
