/** 팀 기본 권한 화면 고유 모양(할 일 줄·팀 표준 줄·안내 상자). 색은 의미 토큰만 쓴다. */
export const TEAM_STD_STYLE_HREF = "cm-team-std-mng";

export const TEAM_STD_CSS = `
.tsm-strip { display: flex; flex-wrap: wrap; align-items: center; gap: var(--spacing-sm); padding: var(--spacing-xs) var(--spacing-md); }
.tsm-strip__sp { flex: 1; }
.tsm-faint { color: var(--color-text-muted); }
.tsm-mono { font-family: var(--font-mono, monospace); }
.tsm-side { display: flex; flex-direction: column; gap: var(--spacing-sm); padding: var(--spacing-sm); }
.tsm-box { border: 1px solid var(--color-border); border-radius: var(--radius-sm); padding: var(--spacing-sm); display: flex; flex-direction: column; gap: var(--spacing-xs); }
.tsm-box--warn { background: var(--color-warning-soft); }
.tsm-box--bad { background: var(--color-danger-soft); }
.tsm-box--info { background: var(--color-primary-soft); }
.tsm-line { border: 1px solid var(--color-border); border-radius: var(--radius-sm); padding: var(--spacing-xs) var(--spacing-sm); display: grid; grid-template-columns: 1fr auto; gap: var(--spacing-xs); align-items: center; }
.tsm-line--add { background: var(--color-success-soft); }
.tsm-line--del { background: var(--color-danger-soft); }
.tsm-line--del .tsm-line__name { text-decoration: line-through; }
.tsm-line__name { font-weight: 700; }
.tsm-line__sub { grid-column: 1 / -1; }
.tsm-row, .tsm-line__sub { display: flex; flex-wrap: wrap; align-items: center; gap: var(--spacing-xs); }
.tsm-chips { display: inline-flex; gap: var(--spacing-xs); align-items: center; }
.tsm-loss { color: var(--color-danger); font-weight: 700; }
.tsm-fail { color: var(--color-danger); }
.cm-data-grid .tsm-dim { opacity: 0.55; }
`;
