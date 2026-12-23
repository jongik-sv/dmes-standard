"use client";

/**
 * 화면 「도움말」 모달 — 문서를 열 때 서버(helpDoc)에서 받아 GuideHelpModal 에 넘긴다(모습은 GuideHelpModal 그대로).
 * 권한이 없는 탭은 숨기고, 볼 수 있는 탭이 하나도 없으면 권한 없음 문구를 보인다. 막는 것은 서버다.
 * 문서 안 링크를 누르면 같은 모달에 탭을 더해 연다. 불러오는 중, 실패, 권한 없음은 본문 자리에 글로 보인다.
 */
import { useEffect, useState } from "react";

import { GuideHelpModal, type GuideHelpDoc } from "./GuideHelpModal";
import type { HelpAudience } from "./help-doc";
import { HelpLinkArea, scrollToHelpSection } from "./HelpLinkArea";
import { splitHelpRef, type HelpLinkTarget } from "./help-links";
import { useHelpDocs } from "./use-help-docs";

/** 모달에 보일 문서 하나 — 글은 ref 로 서버에서 받는다. */
export interface HelpDocTab extends Omit<GuideHelpDoc, "markdown"> {
  ref: string;
  audience: HelpAudience;
}

export interface HelpDocModalProps {
  open: boolean;
  onClose: () => void;
  docs: readonly HelpDocTab[];
  className: string;
  testIdPrefix: string;
}

const sameDoc = (a: { ref: string; audience: HelpAudience }, b: { ref: string; audience: HelpAudience }): boolean =>
  a.audience === b.audience && splitHelpRef(a.ref).ref === splitHelpRef(b.ref).ref;

export function HelpDocModal({ open, onClose, docs, className, testIdPrefix }: HelpDocModalProps) {
  // 링크로 연 문서 — 탭 뒤에 더한다. 닫으면 비운다.
  const [linked, setLinked] = useState<HelpDocTab[]>([]);
  const [jump, setJump] = useState<{ key: string; slug: string | null } | null>(null);
  const { access, stateOf } = useHelpDocs([...docs, ...linked], open);

  const close = () => {
    setLinked([]);
    setJump(null);
    onClose();
  };

  const visible = docs.filter((d) => (d.audience === "it" ? access.readIt : access.read));
  // 권한 확인 전이거나 볼 수 있는 탭이 없으면 첫 문서 자리에 안내 문구를 보인다.
  const shown = visible.length > 0 ? visible : docs.slice(0, 1);
  const tabs = [...shown, ...linked];
  const guideDocs: GuideHelpDoc[] = tabs.map((d) => {
    const state = stateOf(d);
    const isLinked = !shown.includes(d);
    const name = state.status === "ready" && isLinked ? state.doc.name : null;
    const text = state.status === "ready" ? state.markdown : state.message;
    return { key: d.key, tab: name ?? d.tab, title: name ?? d.title, ariaLabel: name ?? d.ariaLabel, testId: d.testId, markdown: text };
  });

  const openLink = (target: HelpLinkTarget) => {
    const known = tabs.find((d) => sameDoc(d, target));
    const key = known?.key ?? `link${linked.length + 1}`;
    if (!known) {
      const tab: HelpDocTab = { key, tab: "도움말", title: "도움말", ariaLabel: "도움말", testId: `${testIdPrefix}-${key}-doc`, ref: target.ref, audience: target.audience };
      setLinked((list) => [...list, tab]);
    }
    setJump({ key, slug: target.slug });
  };

  // 고른 탭은 GuideHelpModal 안의 상태라 그 탭 단추를 눌러 옮긴다.
  useEffect(() => {
    if (!jump) return;
    document.querySelector<HTMLElement>(`.${className} [data-testid="${testIdPrefix}-tab-${jump.key}"]`)?.click();
  }, [jump, className, testIdPrefix]);

  const jumpTab = jump ? tabs.find((d) => d.key === jump.key) : undefined;
  const jumpState = jumpTab ? stateOf(jumpTab) : null;
  const jumpDoc = jumpState?.status === "ready" ? jumpState.doc : null;
  useEffect(() => {
    if (!jump?.slug || !jumpDoc) return;
    const slug = jump.slug;
    // 탭이 바뀐 화면이 그려진 다음에 찾는다.
    const timer = setTimeout(() => {
      const root = document.querySelector(`.${className}`);
      if (root) scrollToHelpSection(root, jumpDoc.sections, slug);
    }, 0);
    return () => clearTimeout(timer);
  }, [jump, jumpDoc, className]);

  // 글이 안내 문구에서 문서로 바뀌면 목차의 현재 절을 맞추게 한다(문서 보기는 스크롤 때만 현재 절을 다시 잡는다).
  const readyCount = tabs.filter((d) => stateOf(d).status === "ready").length;
  useEffect(() => {
    if (open && readyCount > 0) document.querySelector(`.${className} .cm-doc-body`)?.dispatchEvent(new Event("scroll"));
  }, [open, readyCount, className]);

  return (
    <HelpLinkArea onOpen={openLink} onGuide={close}>
      <GuideHelpModal open={open} onClose={close} docs={guideDocs} className={className} testIdPrefix={testIdPrefix} />
    </HelpLinkArea>
  );
}
