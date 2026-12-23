"use client";

/**
 * 도움말 문서 하나를 서버에서 받아 목차와 함께 보이는 칸 — 모달 본문에 넣는다(높이는 부모에서 받는다).
 * 불러오는 중, 실패, 권한 없음 문구도 여기서 보인다. slug 를 주면 그 절로 옮긴다.
 * 문서 제목은 모달 제목에 보이므로 제목 줄만 빼고, 첫 절 앞의 머리글은 보인다.
 */
import { useEffect, useRef } from "react";
import { MarkdownDocViewer } from "@dk-oasis/shared/markdown-editor";

import type { HelpAudience, HelpDocument } from "./help-doc";
import { HelpLinkArea, scrollToHelpSection } from "./HelpLinkArea";
import { withoutTitle, type HelpLinkTarget } from "./help-links";
import { useHelpDocs } from "./use-help-docs";

export interface HelpDocPaneProps {
  /** 문서 주소(절 없음). */
  refId: string;
  audience: HelpAudience;
  slug?: string | null;
  /** 같은 절을 다시 열 때 올리는 번호. */
  jumpNo?: number;
  testId: string;
  ariaLabel: string;
  onOpenLink: (target: HelpLinkTarget) => void;
  onLoaded?: (doc: HelpDocument) => void;
  /** [AI와 따라 하기] 로 따라 하기를 시작한 뒤(창을 닫을 때 쓴다). */
  onGuide?: () => void;
}

export function HelpDocPane({ refId, audience, slug = null, jumpNo = 0, testId, ariaLabel, onOpenLink, onLoaded, onGuide }: HelpDocPaneProps) {
  const key = { ref: refId, audience };
  const state = useHelpDocs([key], true).stateOf(key);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const doc = state.status === "ready" ? state.doc : null;
  useEffect(() => {
    if (doc) onLoaded?.(doc);
  }, [doc, onLoaded]);

  useEffect(() => {
    if (doc && slug && rootRef.current) scrollToHelpSection(rootRef.current, doc.sections, slug);
  }, [doc, slug, jumpNo]);

  if (state.status !== "ready") {
    return (
      <div role={state.status === "loading" ? "status" : "alert"} data-testid={`${testId}-${state.status}`}>
        {state.message}
      </div>
    );
  }
  return (
    <div ref={rootRef} style={{ height: "100%" }}>
      <HelpLinkArea onOpen={onOpenLink} onGuide={onGuide}>
        <MarkdownDocViewer key={state.doc.ref} markdown={withoutTitle(state.markdown)} testId={testId} ariaLabel={ariaLabel} />
      </HelpLinkArea>
    </div>
  );
}
