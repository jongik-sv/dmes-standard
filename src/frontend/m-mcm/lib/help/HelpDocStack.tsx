"use client";

/**
 * 도움말 문서 한 칸과 이동 기록 — 문서 안 링크를 같은 자리에서 열고 「이전 도움말」로 돌아간다.
 * 모달 본문 높이(92dvh 에서 머리·여백을 뺀 값)도 여기서 정해 본문만 스크롤한다.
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
}

export function HelpDocStack({ refId, audience, testId, ariaLabel, onName }: HelpDocStackProps) {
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
        <div style={{ marginBottom: 8 }}>
          <Button size="sm" data-testid={`${testId}-back`} onClick={() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s))}>
            이전 도움말
          </Button>
        </div>
      ) : null}
      <div style={{ height: `calc(92dvh - ${deep ? 176 : 140}px)`, minHeight: 320 }} data-testid={`${testId}-body-box`}>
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
        />
      </div>
    </>
  );
}
