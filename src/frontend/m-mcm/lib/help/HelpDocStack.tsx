"use client";

/**
 * 도움말 문서 한 칸과 이동 기록 — 문서 안 링크를 같은 자리에서 열고 「이전 도움말」로 돌아간다.
 * 도움말 창(DocHelpWindow)의 세로 flex 칸 안에서 남은 높이를 채워 본문만 스크롤한다(2026-12-07, 모달 높이 계산에서 바꿈).
 */
import { useState } from "react";
import { Button } from "@dk-oasis/shared/form";

import type { HelpAudience } from "./help-doc";
import { HelpDocPane } from "./HelpDocPane";
import { splitHelpRef, type HelpLinkTarget } from "./help-links";

export interface HelpDocStackProps {
  /** 처음 여는 문서 주소(`#절` 가능). */
  refId: string;
  audience: HelpAudience;
  testId: string;
  ariaLabel: string;
  /** 지금 보이는 문서 이름이 정해지면 부른다(모달 제목). */
  onName?: (name: string) => void;
  /** [AI와 따라 하기] 로 따라 하기를 시작한 뒤. */
  onGuide?: () => void;
}

export function HelpDocStack({ refId, audience, testId, ariaLabel, onName, onGuide }: HelpDocStackProps) {
  const [stack, setStack] = useState<(HelpLinkTarget & { no: number })[]>(() => [{ ...splitHelpRef(refId), audience, no: 0 }]);
  const now = stack[stack.length - 1];
  const deep = stack.length > 1;

  const openLink = (t: HelpLinkTarget) =>
    setStack((s) => {
      const top = s[s.length - 1];
      const next = { ...t, no: top.no + 1 };
      return top.ref === t.ref && top.audience === t.audience ? [...s.slice(0, -1), next] : [...s, next];
    });

  return (
    <>
      {deep ? (
        <div style={{ flex: "0 0 auto" }}>
          <Button size="sm" data-testid={`${testId}-back`} onClick={() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s))}>
            이전 도움말
          </Button>
        </div>
      ) : null}
      <div style={{ flex: "1 1 0", minHeight: 0 }} data-testid={`${testId}-body-box`}>
        <HelpDocPane
          key={`${now.audience}\n${now.ref}`}
          refId={now.ref}
          audience={now.audience}
          slug={now.slug}
          jumpNo={now.no}
          testId={testId}
          ariaLabel={ariaLabel}
          onOpenLink={openLink}
          onLoaded={(doc) => onName?.(doc.name)}
          onGuide={onGuide}
        />
      </div>
    </>
  );
}
