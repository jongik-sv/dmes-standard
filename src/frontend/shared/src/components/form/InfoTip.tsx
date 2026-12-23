"use client";

/**
 * 설명 툴팁 아이콘(ⓘ) — 화면에 늘 보일 필요가 없는 설명 글(규칙·기준값·표시 뜻)을 접어 둔다. 마우스를 올리거나 Tab 으로 가면
 * 글이 떠 있는 상자로 보인다. 상자는 `useHoverTip`·`HoverTipPortal`(document.body 포털)을 써서 패널 스크롤에 잘리지 않는다.
 * 클릭 동작은 없다. 눌러야 하는 도움말 창은 [DocHelpModal] 이다.
 */
import { IconInfoCircle } from "@tabler/icons-react";
import type { ReactNode } from "react";

import { HoverTipPortal, useHoverTip } from "./useHoverTip";

export interface InfoTipProps {
  /** 툴팁 글. 줄을 나누려면 배열로 준다(줄마다 한 줄). */
  text: ReactNode | ReactNode[];
  /** 화면 낭독기·aria-label 에 쓸 짧은 이름. 기본 「설명」. */
  label?: string;
  /** 아이콘 크기(px). 기본 14. */
  size?: number;
  testId?: string;
}

export const INFO_TIP_CSS = `
.cm-info-tip{display:inline-flex;align-items:center;vertical-align:middle;color:var(--color-text-muted);cursor:help;border-radius:50%;}
.cm-info-tip:hover,.cm-info-tip:focus-visible{color:var(--color-primary);outline:none;}
.cm-info-tip-line{display:block;}
`;

export function InfoTip({ text, label = "설명", size = 14, testId }: InfoTipProps) {
  const { anchorRef, tipPos, showTip, hideTip } = useHoverTip<HTMLSpanElement>(true);
  const lines = Array.isArray(text) ? text : [text];
  return (
    <>
      <style>{INFO_TIP_CSS}</style>
      <span
        ref={anchorRef}
        className="cm-info-tip"
        role="img"
        tabIndex={0}
        aria-label={label}
        data-testid={testId}
        onMouseEnter={showTip}
        onMouseLeave={hideTip}
        onFocus={showTip}
        onBlur={hideTip}
      >
        <IconInfoCircle size={size} stroke={1.8} aria-hidden="true" focusable="false" />
      </span>
      <HoverTipPortal tipPos={tipPos}>
        {lines.map((l, i) => (
          <span key={i} className="cm-info-tip-line">
            {l}
          </span>
        ))}
      </HoverTipPortal>
    </>
  );
}
