/**
 * 선 [+] 단추·찾기 위젯 곁 미니맵·단축키 도움말 스타일(3단계 계획 P4).
 * 우클릭·[+] 메뉴(`rsf-menu*`)와 찾기 위젯(`rsf-find-*`) 규칙은 shared `react-flow` 의 `ContextMenu`·`FindWidget` 이
 * `menuCss("rsf")`·`findCss("rsf")` 로 넣는다(화면 리팩토링 2026-12 R2 — 예전 사본 규칙은 archive/pages/dme/ruleSetEdit/styles-menu.ts).
 * 색은 의미 토큰만 쓴다. 한 변 색 바는 쓰지 않는다(Local-Rules §8).
 */
export const MENU_CSS = `
/* 선 [+] 단추 — 선 이름표 층(pointer-events: none) 위에서 누를 수 있게 한다. 보일 때 늘 변수 칩(z-index 1)·라벨보다 위다(U1). */
.rsf-edge-add {
  position: absolute; z-index: 2; pointer-events: all; display: inline-flex; align-items: center; justify-content: center;
  width: 18px; height: 18px; padding: 0; border-radius: 50%; cursor: pointer;
  background: var(--color-bg); border: 1px solid var(--color-border-strong); color: var(--color-text-secondary);
}
.rsf-edge-add:hover { border-color: var(--color-primary); color: var(--color-primary); }

/* 위젯이 열려 있는 동안 오른쪽 위 미니맵을 위젯 아래로 내린다(위젯 top 8 + 높이 36 + 간격 8). */
.rsf-canvas-host[data-find-open] .react-flow__minimap { margin-top: 52px; }

/* 단축키 도움말 */
.rsf-help-anchor { position: relative; }
.rsf-help-panel {
  position: absolute; top: 100%; right: 0; z-index: 300; margin-top: var(--spacing-xs); min-width: 300px; padding: var(--spacing-sm) var(--spacing-md);
  background: var(--color-bg); border: 1px solid var(--color-border); border-radius: var(--radius-md); box-shadow: var(--shadow-dropdown);
}
.rsf-help-list { margin: 0; }
.rsf-help-row { display: flex; gap: var(--spacing-md); padding: 2px 0; }
.rsf-help-row dt { flex: 0 0 150px; margin: 0; font-weight: 600; white-space: nowrap; }
.rsf-help-row dd { margin: 0; color: var(--color-text-secondary); }
.rsf-help-note { margin: var(--spacing-xs) 0 0; font-size: var(--font-size-sm); color: var(--color-text-muted); }
`;
