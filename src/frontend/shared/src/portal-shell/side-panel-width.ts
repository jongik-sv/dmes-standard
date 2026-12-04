"use client";

/** 보이는 옆 칸(sidePanel) 폭 — 문서 루트의 CSS 변수로 알린다. 대화 상자가 이 폭만큼 비켜 놓인다(portal-shell.css). */
export const SIDE_PANEL_WIDTH_VAR = "--portal-side-panel-width";

/**
 * 옆 칸 `<aside>` 에 거는 ref. 폭이 바뀔 때마다 변수를 고치고, 숨기면(폭 0) 지운다. 칸이 내려가도 지운다.
 * 대화 상자는 body 로 옮겨 그리므로(Portal) 옆 칸 폭을 CSS 만으로는 알 수 없다.
 */
export function sidePanelWidthRef(node: HTMLElement | null): (() => void) | undefined {
  if (!node || typeof ResizeObserver === "undefined") return undefined;
  const root = document.documentElement;
  const ro = new ResizeObserver(([entry]) => {
    const w = Math.ceil(entry?.contentRect.width ?? 0);
    if (w > 0) root.style.setProperty(SIDE_PANEL_WIDTH_VAR, `${w}px`);
    else root.style.removeProperty(SIDE_PANEL_WIDTH_VAR);
  });
  ro.observe(node);
  return () => {
    ro.disconnect();
    root.style.removeProperty(SIDE_PANEL_WIDTH_VAR);
  };
}
