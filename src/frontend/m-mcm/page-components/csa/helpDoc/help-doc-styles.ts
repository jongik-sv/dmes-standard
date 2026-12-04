/** helpDoc 화면 CSS — page.tsx 가 `<style href precedence>` 로 한 번 넣는다(Local-Rules §17). */
export const HELP_DOC_STYLE_HREF = "mcm-help-doc";

export const HELP_DOC_CSS = `
.hd-top { flex: none; display: flex; flex-direction: column; gap: var(--spacing-sm); padding: var(--spacing-sm); border-bottom: 1px solid var(--color-border); }
.hd-groups { display: flex; flex-wrap: wrap; gap: 4px; }
.hd-list { flex: 1 1 0; min-height: 0; overflow-y: auto; overflow-x: hidden; }
.hd-list[data-stale="true"] { opacity: .6; }
.hd-count { flex: none; margin: 0; padding: 4px 10px; font-size: var(--font-size-xs); color: var(--color-text-muted); }
.hd-sec { margin: 0; padding: 4px 10px; font-size: var(--font-size-sm); font-weight: 700; color: var(--color-text-secondary); background: var(--color-bg-header); border-bottom: 1px solid var(--color-border-light); position: sticky; top: 0; }
.hd-rows { margin: 0; padding: 0; list-style: none; }
.hd-row { display: block; width: 100%; padding: 6px 10px; border: 0; border-bottom: 1px solid var(--color-border-light); background: transparent; color: var(--color-text); font: inherit; font-size: var(--font-size-md); line-height: 1.45; text-align: left; cursor: pointer; overflow-wrap: anywhere; }
.hd-row:hover { background: var(--color-bg-hover); }
.hd-row:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; }
.hd-row[aria-current="true"] { background: var(--color-selection); }
.hd-row__name { display: block; font-weight: 600; }
.hd-row__desc { display: block; font-size: var(--font-size-sm); color: var(--color-text-secondary); }
.hd-row__hit { display: block; font-size: var(--font-size-sm); color: var(--color-primary); }
.hd-state { display: flex; flex-direction: column; align-items: flex-start; gap: var(--spacing-sm); padding: var(--spacing-md); font-size: var(--font-size-md); color: var(--color-text-secondary); }
.hd-state > .oasis-spinner { align-self: center; }
.hd-bar { flex: none; display: flex; align-items: center; gap: var(--spacing-sm); padding: var(--spacing-sm) var(--spacing-md); border-bottom: 1px solid var(--color-border); }
.hd-bar__open { margin-left: auto; }
.hd-doc { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; }
.hd-doc[data-late="true"] { opacity: .6; transition: opacity .1s linear .3s; }
.hd-doc__head { flex: none; padding: var(--spacing-sm) var(--spacing-md); overflow-wrap: anywhere; }
.hd-doc__title { margin: 0; font-size: var(--font-size-title); font-weight: 700; line-height: 1.4; }
.hd-doc__desc { margin: 0; font-size: var(--font-size-md); color: var(--color-text-secondary); }
.hd-doc__keys { margin: 0; font-size: var(--font-size-sm); color: var(--color-text-muted); }
.hd-doc__tabs { flex: none; padding: 0 var(--spacing-md); }
.hd-doc__body { flex: 1 1 0; min-height: 0; padding: var(--spacing-sm); }
.hd-doc__body .cm-doc-body-inner { max-width: 960px; }
`;
