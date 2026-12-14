"use client";

import type { ReactNode } from "react";

/** PanelFrame 규칙 — 머리줄 모양은 GridPanel(`grid.css` 의 `.grid-panel-header`)과 같다. 색·간격은 토큰만 쓴다. */
const PANEL_FRAME_CSS = `
.cm-panel-frame {
  display: flex; flex-direction: column; min-height: 0; box-sizing: border-box;
  border: 1px solid var(--color-border-grid); border-radius: var(--radius-sm); background-color: var(--color-bg); overflow: hidden;
}
.cm-panel-frame-fill { height: 100%; }
.cm-panel-frame-header {
  display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-shrink: 0; box-sizing: border-box;
  min-height: 32px; padding: 6px 10px; background-color: var(--color-bg-header); border-bottom: 1px solid var(--color-border-grid);
}
.cm-panel-frame-heading { display: flex; align-items: center; gap: 8px; flex: 1 1 auto; min-width: 0; }
.cm-panel-frame-title {
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: var(--font-size-md); font-weight: 600; color: var(--color-text);
}
.cm-panel-frame-count {
  font-size: var(--font-size-xs); color: var(--color-text-muted); background-color: var(--color-border-light);
  padding: 2px 8px; border-radius: 10px; font-variant-numeric: tabular-nums; white-space: nowrap;
}
.cm-panel-frame-right { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
.cm-panel-frame-body { flex: 1 1 auto; min-height: 0; overflow: auto; }
`;

export interface PanelFrameProps {
  /** 머리줄 왼쪽 제목. */
  title: ReactNode;
  /** 주면 제목 옆에 「N건」 배지(GridPanel 과 같은 모양). */
  count?: number;
  /** 머리줄 오른쪽 자리(단추 등). */
  right?: ReactNode;
  /** 뿌리의 data-testid. */
  testId?: string;
  /** 놓인 패널 높이를 채운다(기본 true). 내용 높이만큼만 쓰려면 false. */
  fill?: boolean;
  children?: ReactNode;
}

/**
 * 제목 머리줄이 있는 틀 — 트리·상세 폼처럼 그리드가 아닌 내용을 `GridPanel` 과 같은 머리줄·테두리 안에 담는다(화면 리팩토링 2026-12 R5).
 * 그리드면 `GridPanel`, 편집 화면 카드면 `CardFrame` 을 쓴다. 본문은 넘치면 스스로 스크롤한다.
 */
export function PanelFrame({ title, count, right, testId, fill = true, children }: PanelFrameProps) {
  return (
    <section className={fill ? "cm-panel-frame cm-panel-frame-fill" : "cm-panel-frame"} data-testid={testId}>
      <style href="dk-oasis-panel-frame" precedence="default">
        {PANEL_FRAME_CSS}
      </style>
      <div className="cm-panel-frame-header">
        <div className="cm-panel-frame-heading">
          <span className="cm-panel-frame-title">{title}</span>
          {count !== undefined ? <span className="cm-panel-frame-count">{count}건</span> : null}
        </div>
        {right ? <div className="cm-panel-frame-right">{right}</div> : null}
      </div>
      <div className="cm-panel-frame-body">{children}</div>
    </section>
  );
}
