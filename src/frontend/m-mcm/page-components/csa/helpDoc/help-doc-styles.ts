/** helpDoc 화면 CSS — page.tsx 가 `<style href precedence>` 로 한 번 넣는다(Local-Rules §17). */
export const HELP_DOC_CSS = `
.hd-top { flex: none; display: flex; flex-direction: column; gap: var(--spacing-sm); padding: var(--spacing-sm); border-bottom: 1px solid var(--color-border); }
.hd-groups { display: flex; flex-wrap: wrap; gap: 4px; }
.hd-list { flex: 1 1 0; min-height: 0; overflow-y: auto; overflow-x: hidden; }
.hd-list[data-stale="true"] { opacity: .6; }
.hd-count { flex: none; display: flex; align-items: center; margin: 0; padding: 4px 10px; font-size: var(--font-size-xs); color: var(--color-text-muted); }
.hd-count__fold { margin-left: auto; padding: 0; border: 0; background: none; color: var(--color-primary); font: inherit; cursor: pointer; }
.hd-count__fold:hover { text-decoration: underline; }
.hd-sec { margin: 0; position: sticky; top: 0; z-index: 1; }
.hd-sec__btn { display: flex; align-items: center; gap: 6px; width: 100%; padding: 6px 10px; border: 0; border-left: 3px solid var(--color-primary); border-bottom: 1px solid var(--color-border); background: var(--color-primary-soft); color: var(--color-primary); font: inherit; font-size: var(--font-size-sm); font-weight: 700; text-align: left; cursor: pointer; }
.hd-sec__btn:hover { background: var(--color-primary-soft-hover); }
.hd-sec__btn:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; }
.hd-sec__chev { flex: none; width: 12px; transition: transform .15s; }
.hd-sec__btn[aria-expanded="false"] .hd-sec__chev { transform: rotate(-90deg); }
.hd-sec__title { flex: 1 1 auto; }
.hd-sec__n { flex: none; min-width: 20px; padding: 0 6px; border-radius: 9px; font-size: var(--font-size-xs); font-weight: 600; line-height: 18px; text-align: center; color: var(--color-primary); background: var(--color-bg); }
.hd-rows { margin: 0; padding: 0; list-style: none; }
.hd-row { display: block; width: 100%; padding: 6px 10px 6px 22px; border: 0; border-bottom: 1px solid var(--color-border-light); background: transparent; color: var(--color-text); font: inherit; font-size: var(--font-size-md); line-height: 1.45; text-align: left; cursor: pointer; overflow-wrap: anywhere; }
.hd-row:hover { background: var(--color-bg-hover); }
.hd-row:focus-visible { outline: 2px solid var(--color-primary); outline-offset: -2px; }
.hd-row[aria-current="true"] { background: var(--color-selection); box-shadow: inset 3px 0 0 var(--color-primary); }
.hd-list > section:not(:has(.hd-sec)) .hd-row { padding-left: 10px; }
.hd-pinned { border-bottom: 2px solid var(--color-border); }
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

/** 내용에 따라 바뀌는 href — React 는 같은 href 의 <style> 을 다시 쓰지 않아, CSS 를 고치면 이름도 바꿔야 새 CSS 가 들어간다. */
export const HELP_DOC_STYLE_HREF = `mcm-help-doc-${[...HELP_DOC_CSS].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36)}`;
