/** 채팅창 스타일 — 컴포넌트가 `<style href precedence>` 로 한 번만 넣는다. 색·간격은 공통 토큰만 쓴다. */
const CHAT_PANEL_CSS = `
.cm-chat { position: relative; display: flex; flex-direction: column; box-sizing: border-box; height: 100%; min-height: 0; background: var(--color-bg); color: var(--color-text); font-size: var(--font-size-md); }
.cm-chat__grip { position: absolute; left: 0; top: 0; bottom: 0; width: 6px; cursor: col-resize; touch-action: none; z-index: 1; }
.cm-chat__grip:hover, .cm-chat__grip:focus-visible, .cm-chat__grip[data-dragging="true"] { background: var(--color-selection); outline: none; }
.cm-chat__head { flex: 0 0 auto; display: flex; align-items: center; gap: var(--spacing-sm); padding: 6px var(--spacing-md) 6px var(--spacing-lg); border-bottom: 1px solid var(--color-border-light); background: var(--color-bg-header); }
.cm-chat__titles { flex: 1 1 auto; min-width: 0; }
.cm-chat__title { font-weight: 600; }
.cm-chat__subtitle { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--font-size-sm); color: var(--color-text-muted); }
.cm-chat__close { display: inline-grid; place-items: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--color-text-muted); cursor: pointer; }
.cm-chat__close:hover { background: var(--color-bg-hover); color: var(--color-text); }
.cm-chat__close:focus-visible { outline: 2px solid var(--color-focus); outline-offset: -2px; }
.cm-chat__list { flex: 1 1 0; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: var(--spacing-sm); padding: var(--spacing-lg); }
.cm-chat__empty { color: var(--color-text-muted); white-space: pre-line; }
.cm-chat__user { align-self: flex-end; max-width: 90%; padding: 6px 10px; border-radius: var(--radius-md); background: var(--color-primary-soft); white-space: pre-wrap; overflow-wrap: anywhere; }
.cm-chat__assistant { overflow-wrap: anywhere; }
.cm-chat__status { font-size: var(--font-size-sm); color: var(--color-text-muted); }
.cm-chat__error { padding: 6px 10px; border-radius: var(--radius-md); background: var(--color-danger-soft); color: var(--color-danger); overflow-wrap: anywhere; }
.cm-chat__error .cm-chat__row { margin-top: 6px; }
.cm-chat__card { padding: 8px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-bg-light); }
.cm-chat__card ul { margin: 4px 0 6px; padding: 0; list-style: none; font-size: var(--font-size-sm); }
.cm-chat__card li { overflow-wrap: anywhere; }
.cm-chat__card--ask { border-color: var(--color-warning); background: var(--color-warning-soft); white-space: pre-line; }
.cm-chat__row { display: flex; align-items: center; gap: 6px; }
.cm-chat__row--end { justify-content: flex-end; margin-top: 6px; }
.cm-chat__muted { color: var(--color-text-muted); font-size: var(--font-size-sm); }
.cm-chat__code summary { cursor: pointer; font-size: var(--font-size-sm); color: var(--color-text-muted); }
.cm-chat__code pre, .cm-chat-text pre { margin: 4px 0 0; padding: 8px; max-height: 240px; overflow: auto; border-radius: var(--radius-sm); background: var(--color-bg-light); font-family: var(--font-family-mono); font-size: var(--font-size-sm); white-space: pre-wrap; overflow-wrap: anywhere; }
.cm-chat__busy { flex: 0 0 auto; display: flex; align-items: center; justify-content: space-between; gap: var(--spacing-sm); padding: 6px var(--spacing-lg); border-top: 1px solid var(--color-border-light); color: var(--color-text-secondary); font-size: var(--font-size-sm); }
.cm-chat__busy-text { display: inline-flex; align-items: center; gap: 6px; min-width: 0; color: var(--color-primary); font-weight: 600; }
.cm-chat__spinner { flex: none; width: 12px; height: 12px; border: 2px solid var(--color-primary-soft); border-top-color: var(--color-primary); border-radius: 50%; animation: cm-chat-spin .8s linear infinite; }
.cm-chat__elapsed { color: var(--color-text-secondary); font-weight: 400; font-variant-numeric: tabular-nums; }
.cm-chat__pending { align-self: flex-start; display: inline-flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: var(--radius-md); background: var(--color-bg-hover); color: var(--color-text-secondary); font-size: var(--font-size-sm); }
.cm-chat__dots { display: inline-flex; gap: 3px; }
.cm-chat__dots i { width: 6px; height: 6px; border-radius: 50%; background: var(--color-primary); animation: cm-chat-dot 1.2s ease-in-out infinite; }
.cm-chat__dots i:nth-child(2) { animation-delay: .15s; }
.cm-chat__dots i:nth-child(3) { animation-delay: .3s; }
@keyframes cm-chat-spin { to { transform: rotate(360deg); } }
@keyframes cm-chat-dot { 0%, 80%, 100% { opacity: .25; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-3px); } }
@media (prefers-reduced-motion: reduce) { .cm-chat__spinner, .cm-chat__dots i { animation: none; } .cm-chat__dots i { opacity: .7; } }
.cm-chat__composer { flex: 0 0 auto; padding: var(--spacing-sm) var(--spacing-lg) var(--spacing-lg); border-top: 1px solid var(--color-border-light); }
.cm-chat__composer[data-dropping="true"] { background: var(--color-primary-soft); }
.cm-chat__thumbs { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 6px; padding: 0; list-style: none; }
.cm-chat__thumb { position: relative; width: 56px; height: 56px; }
.cm-chat__thumb img { display: block; box-sizing: border-box; width: 100%; height: 100%; object-fit: cover; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-bg); }
.cm-chat__thumb button { position: absolute; top: -4px; right: -4px; display: inline-grid; place-items: center; width: 18px; height: 18px; padding: 0; border: 1px solid var(--color-border); border-radius: 50%; background: var(--color-bg); color: var(--color-text-secondary); cursor: pointer; }
.cm-chat__thumb button:hover:not(:disabled) { background: var(--color-bg-hover); color: var(--color-text); }
.cm-chat__image-error { margin-bottom: 6px; font-size: var(--font-size-sm); color: var(--color-danger); white-space: pre-line; overflow-wrap: anywhere; }
.cm-chat__links, .cm-chat__chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 6px; }
.cm-chat__link { max-width: 100%; padding: 0; border: 0; background: transparent; color: var(--color-primary); font: inherit; font-size: var(--font-size-sm); text-align: left; text-decoration: underline; overflow-wrap: anywhere; cursor: pointer; }
.cm-chat__chip { max-width: 100%; padding: 4px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-bg); color: var(--color-text); font: inherit; font-size: var(--font-size-sm); text-align: left; white-space: normal; overflow-wrap: anywhere; cursor: pointer; }
.cm-chat__chip:hover { border-color: var(--color-primary); background: var(--color-primary-soft); }
.cm-chat__feedback { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; margin-top: 4px; }
.cm-chat__feedback .cm-chat__row { flex-wrap: wrap; }
.cm-chat__feedback-open, .cm-chat__feedback-close { padding: 0 2px; border: 0; background: transparent; color: var(--color-text-muted); font: inherit; font-size: var(--font-size-sm); cursor: pointer; display: inline-flex; align-items: center; }
.cm-chat__feedback-open:hover, .cm-chat__feedback-close:hover { color: var(--color-text); text-decoration: underline; }
.cm-chat__score { min-width: 24px; height: 24px; padding: 0 6px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-bg); color: var(--color-text); font: inherit; font-size: var(--font-size-sm); cursor: pointer; }
.cm-chat__score:hover:not(:disabled):not([aria-pressed="true"]) { border-color: var(--color-primary); background: var(--color-primary-soft); }
.cm-chat__score[aria-pressed="true"] { border-color: var(--color-primary); background: var(--color-primary); color: var(--color-bg); }
.cm-chat__score:disabled, .cm-chat__feedback-close:disabled { cursor: default; opacity: 0.6; }
.cm-chat__feedback-comment { width: 100%; }
.cm-chat__feedback-comment > :first-child { flex: 1 1 auto; min-width: 0; }
.cm-chat__toggle { flex: 0 0 auto; height: 24px; padding: 0 10px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-bg); color: var(--color-text-muted); font: inherit; font-size: var(--font-size-sm); cursor: pointer; }
.cm-chat__toggle:hover:not(:disabled) { border-color: var(--color-primary); color: var(--color-text); }
.cm-chat__toggle[aria-pressed="true"] { border-color: var(--color-primary); background: var(--color-primary-soft); color: var(--color-primary); font-weight: 600; }
.cm-chat__toggle--warn[aria-pressed="true"] { border-color: var(--color-warning); background: var(--color-warning-soft); color: var(--color-text); }
.cm-chat__confirm-note { margin-top: 4px; white-space: normal; }
:is(.cm-chat__thumb button, .cm-chat__toggle):disabled { cursor: not-allowed; opacity: 0.5; }
:is(.cm-chat__thumb button, .cm-chat__link, .cm-chat__chip, .cm-chat__toggle, .cm-chat__score, .cm-chat__feedback-open, .cm-chat__feedback-close):focus-visible { outline: 2px solid var(--color-focus); outline-offset: 1px; }
.cm-chat__bar { display: flex; align-items: center; justify-content: space-between; gap: var(--spacing-sm); margin-top: 6px; }
.cm-chat__bar > .cm-chat__muted { flex: 1 1 auto; }
.cm-a2ui { position: relative; display: flex; flex-direction: column; gap: 8px; margin-top: 8px; padding: 14px 10px 10px; border: 1.5px dashed var(--color-ai, #8b5cf6); border-radius: var(--radius-md); background: var(--color-bg); }
.cm-a2ui[data-locked] { opacity: 0.6; }
.cm-a2ui__tag { position: absolute; top: -9px; left: 8px; padding: 0 6px; border-radius: var(--radius-sm); background: var(--color-bg); color: var(--color-ai, #8b5cf6); font-size: var(--font-size-xs, 11px); font-weight: 600; }
.cm-a2ui__col { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.cm-a2ui__row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.cm-a2ui__row--end { justify-content: flex-end; }
.cm-a2ui__row--center { justify-content: center; }
.cm-a2ui__row--spaceBetween { justify-content: space-between; }
.cm-a2ui__card { padding: 8px 10px; border: 1px solid var(--color-border-light); border-radius: var(--radius-sm); background: var(--color-bg-light); }
.cm-a2ui__divider { width: 100%; margin: 2px 0; border: 0; border-top: 1px solid var(--color-border-light); }
.cm-a2ui__caption { color: var(--color-text-muted); font-size: var(--font-size-sm); }
.cm-a2ui__field { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.cm-a2ui__label { font-size: var(--font-size-sm); color: var(--color-text-secondary); }
.cm-a2ui__error { font-size: var(--font-size-sm); color: var(--color-danger); }
.cm-a2ui__choices { display: flex; flex-direction: column; gap: 4px; }
.cm-a2ui__note { font-size: var(--font-size-sm); color: var(--color-text-muted); }
.cm-a2ui__title { font-weight: 600; }
.cm-a2ui__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; margin-top: 2px; }
.cm-a2ui .cm-a2ui__choices .form-radio-group { height: auto; align-items: flex-start; padding: 0; }
.cm-a2ui__choices .mantine-Group-root { flex-direction: column; align-items: flex-start; gap: 8px; }
.cm-a2ui__picks { display: flex; flex-direction: column; gap: 4px; }
.cm-a2ui__pick { display: flex; align-items: flex-start; gap: 8px; width: 100%; padding: 6px 10px; border: 1px solid var(--color-border-light); border-radius: var(--radius-sm); background: var(--color-bg); color: var(--color-text); font: inherit; text-align: left; cursor: pointer; }
.cm-a2ui__pick:hover:not(:disabled) { border-color: var(--color-ai, #8b5cf6); }
.cm-a2ui__pick[data-on] { border-color: var(--color-ai, #8b5cf6); background: color-mix(in srgb, var(--color-ai, #8b5cf6) 10%, var(--color-bg)); }
.cm-a2ui__pick:disabled { cursor: default; }
.cm-a2ui__pick:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 1px; }
.cm-a2ui__pick-mark { flex: 0 0 auto; width: 14px; height: 14px; margin-top: 3px; border: 1.5px solid var(--color-border); border-radius: 50%; box-sizing: border-box; }
.cm-a2ui__pick[role="checkbox"] .cm-a2ui__pick-mark { border-radius: 3px; }
.cm-a2ui__pick[data-on] .cm-a2ui__pick-mark { border: 4px solid var(--color-ai, #8b5cf6); }
.cm-a2ui__pick-text { display: flex; flex-direction: column; min-width: 0; }
.cm-a2ui__pick-title { font-weight: 500; overflow-wrap: anywhere; }
.cm-a2ui__pick-sub { font-size: var(--font-size-sm); color: var(--color-text-muted); overflow-wrap: anywhere; }
.cm-a2ui__more { align-self: flex-start; padding: 0; border: 0; background: transparent; color: var(--color-primary); font: inherit; font-size: var(--font-size-sm); cursor: pointer; }
@keyframes cm-a2ui-flash { from { box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-ai, #8b5cf6) 45%, transparent); } to { box-shadow: 0 0 0 3px transparent; } }
.cm-a2ui [data-flash] { border-radius: var(--radius-sm); animation: cm-a2ui-flash 1.2s ease-out; }
@media (prefers-reduced-motion: reduce) { .cm-a2ui [data-flash] { animation: none; outline: 2px solid var(--color-ai, #8b5cf6); outline-offset: 1px; } }
.cm-a2ui__example { align-self: flex-start; margin-top: 2px; padding: 0; border: 0; background: transparent; color: var(--color-primary); font: inherit; font-size: var(--font-size-sm); cursor: pointer; text-decoration: underline; }
.cm-chat__card--ask .cm-a2ui { margin: 4px 0; white-space: normal; }
.cm-chat__ask > .cm-a2ui { margin-top: 10px; }
.cm-a2ui--ask { border-style: solid; }
.cm-a2ui--ask .cm-a2ui__table td { white-space: normal; overflow-wrap: anywhere; }
.cm-a2ui--ask .cm-a2ui--plain { margin-top: 0; }
.cm-a2ui--plain { padding: 0; border: 0; background: transparent; }
.cm-a2ui--plain .cm-a2ui__table td { white-space: normal; overflow-wrap: anywhere; }
.cm-a2ui__table { overflow-x: auto; }
.cm-a2ui__table table { border-collapse: collapse; width: 100%; font-size: var(--font-size-sm); font-variant-numeric: tabular-nums; }
.cm-a2ui__table th, .cm-a2ui__table td { padding: 3px 8px; border: 1px solid var(--color-border-light); white-space: nowrap; }
.cm-a2ui__table th { background: var(--color-bg-grid-header); font-weight: 600; }
.cm-a2ui__table tfoot td { font-weight: 600; background: var(--color-bg-light); }
.cm-chat-text > :first-child { margin-top: 0; }
.cm-chat-text > :last-child { margin-bottom: 0; }
.cm-chat-text p, .cm-chat-text ul, .cm-chat-text ol, .cm-chat-text pre { margin: 6px 0; }
.cm-chat-text ul, .cm-chat-text ol { padding-left: 20px; }
.cm-chat-text ul { list-style: disc; }
.cm-chat-text ol { list-style: decimal; }
.cm-chat-text code { padding: 0 3px; border-radius: var(--radius-sm); background: var(--color-bg-hover); font-family: var(--font-family-mono); font-size: var(--font-size-sm); }
.cm-chat-text__table { overflow-x: auto; margin: 6px 0; }
.cm-chat-text table { border-collapse: collapse; font-size: var(--font-size-sm); font-variant-numeric: tabular-nums; }
.cm-chat-text th, .cm-chat-text td { padding: 3px 8px; border: 1px solid var(--color-border-light); text-align: left; white-space: nowrap; }
.cm-chat-text th { background: var(--color-bg-grid-header); font-weight: 600; }
`;

export function ChatPanelStyle() {
  return (
    <style href="cm-chat-panel" precedence="default">
      {CHAT_PANEL_CSS}
    </style>
  );
}
