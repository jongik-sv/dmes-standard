"use client";

/**
 * 도움말 본문을 감싸 문서 사이 링크(use-help-docs 가 바꿔 둔 표시 주소)의 누름을 받는다. 바깥 링크는 건드리지 않는다.
 * 모달은 포털로 그려져도 React 이벤트는 부품 트리를 따라 오므로, 모달을 여는 쪽에서 감싸도 된다. 링크(a)가 누름을 위로 보내지 않아 capture 로 받는다.
 */
import type { MouseEvent, ReactNode } from "react";

import { requestHelpGuide } from "@/lib/help-guide/guide-bus";
import { parseGuideHref } from "@/lib/help-guide/guide-steps";
import type { HelpDocument } from "./help-doc";
import { headingKey, headingOf, parseHelpHref, type HelpLinkTarget } from "./help-links";

/** onGuide — [AI와 따라 하기] 링크로 따라 하기를 시작한 뒤(모달을 닫을 때 쓴다). */
export function HelpLinkArea({ onOpen, onGuide, children }: { onOpen: (target: HelpLinkTarget) => void; onGuide?: () => void; children: ReactNode }) {
  const onClick = (e: MouseEvent) => {
    const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
    const href = a?.getAttribute("href") ?? "";
    const guide = a ? parseGuideHref(href, window.location.origin) : null;
    if (guide) {
      e.preventDefault();
      if (requestHelpGuide(guide.ref, guide.task)) onGuide?.();
      return;
    }
    const target = a ? parseHelpHref(href, window.location.origin) : null;
    if (!target) return;
    e.preventDefault();
    onOpen(target);
  };
  return (
    <div style={{ display: "contents" }} onClickCapture={onClick} onAuxClickCapture={onClick}>
      {children}
    </div>
  );
}

/** 문서 보기(root 안)에서 절로 옮긴다. ##·### 은 목차 단추를 눌러 목차 표시까지 맞추고, #### 은 제목을 찾아 옮긴다. */
export function scrollToHelpSection(root: ParentNode, sections: HelpDocument["sections"], slug: string): void {
  const target = headingOf(sections, slug);
  if (!target) return;
  const heads = [...root.querySelectorAll<HTMLElement>(`.cm-doc-body h${target.level}`)].filter((h) => headingKey(h.textContent ?? "") === target.key);
  const head = heads[heads.length - 1 - target.fromEnd];
  if (!head) {
    // 머리글(「개요」 절)은 제목이 없다 — 맨 위가 그 자리다.
    const body = root.querySelector<HTMLElement>(".cm-doc-body");
    if (body) body.scrollTop = 0;
    return;
  }
  const id = target.level <= 3 ? head.closest("section")?.id : undefined;
  const toc = id ? root.querySelector<HTMLElement>(`button[data-toc-id="${id}"]`) : null;
  if (toc) toc.click();
  else head.scrollIntoView({ block: "start" });
}
