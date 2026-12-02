/**
 * commPermBench 화면 전용 스타일 — 페이지 루트에서 React 19 `<style href precedence>` 로 한 번만 넣는다.
 * m-* 로컬 `.css` import 는 포털이 싣지 않으므로 쓰지 않는다(Local-Rules §17). 색은 의미 토큰과 그 섞음(color-mix)만 쓴다.
 * 모양 정본 = docs/perm-bench/mock-v16.html CSS(1~494줄). 클래스 이름은 시안 이름에 `pb-` 를 붙였다.
 *
 * 역할 색 칩 12가지: 공용 토큰에 역할 팔레트가 없어 기본 색 토큰(파랑·초록·주황·빨강·회색)을 섞어 만든다.
 */
export const PERM_BENCH_STYLE_HREF = "mcm-perm-bench";

export const PERM_BENCH_CSS = `
.pb-root { flex: 1 1 0; min-height: 0; display: flex; flex-direction: column; gap: 6px; overflow: hidden; font-size: 13px; }
.pb-muted { color: var(--color-text-muted); } .pb-faint { color: var(--color-text-placeholder); }
.pb-small { font-size: 12px; } .pb-mono { font-family: var(--font-family-mono); font-size: 12px; }
.pb-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding: 6px 10px; border: 1px solid var(--color-border-light); border-radius: var(--radius-md); background: var(--color-bg); }
.pb-bar__tag { font-weight: 700; color: var(--color-primary); }
.pb-crumb b { font-weight: 600; } .pb-crumb i { font-style: normal; color: var(--color-text-placeholder); margin: 0 4px; }
.pb-flash { padding: 2px 8px; border-radius: 8px; background: var(--color-success-soft); color: var(--color-success); font-size: 12px; }
.pb-err { padding: 2px 8px; border-radius: 8px; background: var(--color-danger-soft); color: var(--color-danger); font-size: 12px; }
.pb-sp { flex: 1; }
.pb-phase { padding: 2px 8px; border-radius: 10px; background: var(--color-warning-soft); color: var(--color-warning); font-size: 12px; font-weight: 600; }
.pb-work { flex: 1 1 0; min-height: 0; overflow: auto; padding-bottom: 6px; }
/* 칸 높이 = 작업 영역 높이(칸 안에서 스크롤). 격자 높이는 page.tsx 가 ResizableColumns style 로 준다 */
.pb-work > .cm-rc > .cm-rc-cell { min-height: 0; }
.pb-menu-grid { display: flex; flex-direction: column; }

/* 칸 */
.pb-panel { display: flex; flex-direction: column; min-width: 0; min-height: 0; max-height: 100%; background: var(--color-bg); border: 1px solid var(--color-border-light); border-radius: var(--radius-md); }
/* 머리 줄은 칸 폭을 기준으로 단추를 줄인다(@container). 줄 넘김 · 잘림 없이 넓으면 아이콘 + 글자, 좁으면 아이콘만 */
.pb-panel-head { container: pbhead / inline-size; display: flex; align-items: center; gap: 8px; padding: 7px 10px; border-bottom: 1px solid var(--color-border-light); flex-wrap: nowrap; position: relative; overflow: hidden; }
.pb-panel-head h3 { margin: 0; font-size: 14px; font-weight: 700; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pb-panel-head .pb-count, .pb-panel-head .pb-hicon { flex: 0 0 auto; }
.pb-count { font-size: 12px; padding: 0 7px; border-radius: 9px; background: var(--color-primary-soft); color: var(--color-primary); font-variant-numeric: tabular-nums; }
.pb-icobtns { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; flex: 0 0 auto; }
.pb-tb { display: contents; }
.pb-tb .pb-lbl { margin-left: 4px; white-space: nowrap; }
/* 글자 버튼이 들어갈 칸 폭(px) — 칸마다 버튼 수 · 글자 수에 맞춘다. 이보다 좁으면 글자를 감추고 아이콘만(마우스오버 = title) */
@container pbhead (max-width: 330px) { .pb-tb--people .pb-lbl { display: none; } }
@container pbhead (max-width: 500px) { .pb-tb--group .pb-lbl { display: none; } }
@container pbhead (max-width: 580px) { .pb-tb--role .pb-lbl { display: none; } }
@container pbhead (max-width: 680px) { .pb-tb--role.pb-tb--team .pb-lbl { display: none; } }
/* 아이콘만으로도 모자라면 제목 글자를 감춘다(화면 낭독 · 자리 차지만 없앰). 칸 최소 폭은 page.tsx 의 minWidth 가 정한다 */
@container pbhead (max-width: 190px) { .pb-panel-head:has(.pb-tb--people) h3 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
@container pbhead (max-width: 240px) { .pb-panel-head:has(.pb-tb--group) h3, .pb-panel-head:has(.pb-tb--role) h3 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
@container pbhead (max-width: 268px) { .pb-panel-head:has(.pb-tb--team) h3 { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }
/* 아이콘만으로도 넘치는 아주 좁은 칸은 건수 칩을 감춘다 */
@container pbhead (max-width: 300px) { .pb-panel-head .pb-count { display: none; } }
/* 칸 머리 아이콘 버튼 = 정렬 토글(.cm-sort-btn 24px·아이콘 14)과 같은 크기 */
.pb-icobtns .form-button { --button-height: 24px; height: 24px; min-height: 24px; min-width: 24px; padding: 0 var(--spacing-xs); }
.pb-colhint { padding: 7px 10px; font-size: 12px; color: var(--color-text-muted); border-bottom: 1px solid var(--color-border-light); display: flex; flex-direction: column; gap: 6px; }
.pb-scroll { flex: 1 1 0; min-height: 120px; overflow: auto; padding: 4px; }
.pb-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.pb-toolbar > .pb-grow { flex: 1 1 140px; min-width: 0; }

/* 원래 프로그램 링크 아이콘(↗) */
.pb-go { position: relative; }
.pb-go::after { content: "↗"; position: absolute; top: -3px; right: -2px; font-size: 9px; font-weight: 700; line-height: 1; color: var(--color-primary); pointer-events: none; }
/* Mantine Button 뿌리는 overflow: hidden 이라 단추 안쪽 모서리에 둔다 */
.form-button.pb-go::after { top: 1px; right: 2px; }
.pb-go:disabled::after, .pb-go[data-disabled]::after { color: var(--color-text-placeholder); }
.pb-pen { border: 0; background: none; padding: 0 2px; cursor: pointer; color: var(--color-text-placeholder); vertical-align: -2px; line-height: 0; }
.pb-pen:disabled { cursor: default; }
.pb-pen:not(:disabled):hover { color: var(--color-primary); }

/* 고르기 목록(사람·그룹·역할) */
.pb-pick { display: flex; align-items: center; gap: 6px; padding: 0 6px; border: 1px solid transparent; border-radius: var(--radius-md); }
.pb-pick:hover { background: var(--color-bg-hover); }
.pb-pick.is-on { background: var(--color-selection); border-color: var(--color-selection-border); }
.pb-pick__nm { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; padding: 5px 0; border: 0; background: none; cursor: pointer; text-align: left; font: inherit; color: inherit; }
.pb-pick__nm > span { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 0; min-width: 0; }
.pb-pick__nm small { font-size: 11px; color: var(--color-text-muted); line-height: 1.35; }
.pb-pick__nm:disabled { cursor: not-allowed; } .pb-pick__nm:disabled > span { color: var(--color-text-placeholder); }
.pb-pick__go { color: var(--color-primary); font-weight: 700; }
.pb-empty-note { padding: 8px; display: block; font-size: 12px; color: var(--color-text-muted); }

/* 상태 꼬리표 */
.pb-st { display: inline-flex; align-items: center; margin-left: 4px; padding: 0 6px; border-radius: 8px; font-size: 11px; font-weight: 600; line-height: 18px; white-space: nowrap; vertical-align: 1px; }
.pb-st.add { background: var(--color-success-soft); color: var(--color-success); }
.pb-st.del { background: var(--color-danger-soft); color: var(--color-danger); }
.pb-st.mod, .pb-st.block { background: var(--color-warning-soft); color: var(--color-warning); }

/* 역할·그룹 칩 */
.pb-rchip { --pb-rc: var(--color-chart-5); display: inline-block; padding: 0 7px; border: 1px solid color-mix(in srgb, var(--pb-rc) 30%, transparent); border-radius: 9px; background: color-mix(in srgb, var(--pb-rc) 14%, var(--color-bg)); color: color-mix(in srgb, var(--pb-rc) 82%, var(--color-text)); font-size: 11px; font-weight: 500; line-height: 18px; white-space: nowrap; }
.pb-rc0 { --pb-rc: var(--color-primary); }
.pb-rc1 { --pb-rc: color-mix(in srgb, var(--color-success) 60%, var(--color-primary)); }
.pb-rc2 { --pb-rc: var(--color-warning); }
.pb-rc3 { --pb-rc: color-mix(in srgb, var(--color-primary) 55%, var(--color-danger)); }
.pb-rc4 { --pb-rc: color-mix(in srgb, var(--color-danger) 80%, var(--color-primary)); }
.pb-rc5 { --pb-rc: var(--color-success); }
.pb-rc6 { --pb-rc: color-mix(in srgb, var(--color-chart-2) 55%, var(--color-success)); }
.pb-rc7 { --pb-rc: color-mix(in srgb, var(--color-danger) 60%, var(--color-primary)); }
.pb-rc8 { --pb-rc: color-mix(in srgb, var(--color-warning) 65%, var(--color-success)); }
.pb-rc9 { --pb-rc: color-mix(in srgb, var(--color-primary) 70%, var(--color-chart-5)); }
.pb-rc10 { --pb-rc: color-mix(in srgb, var(--color-warning) 55%, var(--color-danger)); }
.pb-rc11 { --pb-rc: var(--color-chart-5); }
.pb-rchip.is-off { text-decoration: line-through; opacity: 0.6; }
.pb-gchip { display: inline-block; padding: 0 7px; border: 1px solid var(--color-border-strong); border-radius: 9px; font-size: 11px; line-height: 18px; white-space: nowrap; background: var(--color-bg); }

/* 메뉴 칸 그리드 */
.pb-menu-grid { flex: 1 1 0; min-height: 240px; }
.pb-menu-grid .pb-row-lvl0 .ag-cell { font-weight: 600; background: var(--color-bg-header); }
.pb-mname { display: inline-flex; align-items: center; gap: 4px; min-width: 0; white-space: nowrap; }
.pb-mname .pb-tw { display: inline-block; width: 12px; color: var(--color-text-muted); }
/* 폴더 연필은 늘 보인다(D35, 예전에는 마우스를 올릴 때만). 색은 .pb-pen 그대로 */
.pb-mname.is-dim > .pb-nmt { color: var(--color-text-placeholder); }
/* 메뉴 셋 칩(「전체」 보기)·메뉴 여러 곳 배지·같은 오브젝트 줄 옅은 강조(m23) */
.pb-mset { padding: 0 5px; border-radius: 4px; font-size: 10px; font-weight: 600; line-height: 16px; background: var(--color-bg-light); color: var(--color-text-secondary); border: 1px solid var(--color-border-light); }
.pb-mset.is-mobil { background: var(--color-primary-soft); color: var(--color-primary); border-color: transparent; }
.pb-mcnt { padding: 0 6px; border-radius: 8px; font-size: 11px; line-height: 16px; white-space: nowrap; border: 1px solid var(--color-border-strong); color: var(--color-text-secondary); cursor: help; }
.pb-menu-grid .ag-row.pb-row-same { background-color: color-mix(in srgb, var(--cm-grid-row-selected-color) 45%, transparent); }
.pb-tri { margin: 0; vertical-align: middle; }
.pb-notice { font-size: 12px; color: var(--color-warning); }
.pb-hisq { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

/* 미리보기 */
.pb-pad { padding: 10px; }
.pb-appwin { border: 1px solid var(--color-border-strong); border-radius: 8px; overflow: hidden; background: var(--color-bg); }
.pb-appbar { display: flex; align-items: center; gap: 10px; padding: 6px 10px; background: var(--color-text); color: var(--color-bg); font-size: 12px; }
/* 왼쪽 메뉴 칸 높이는 오른쪽 내용이 정하고(contain: size) 메뉴 칸은 그 높이를 가득 채운다. 트리가 길면 칸 안에서 스크롤 */
.pb-appbody { display: grid; grid-template-columns: 220px minmax(0, 1fr); min-height: 520px; }
.pb-appnav { border-right: 1px solid var(--color-border-light); background: var(--color-bg-light); font-size: 12px; align-self: stretch; contain: size; overflow: auto; padding: 4px 0; }
.pb-appnav button { display: flex; width: 100%; align-items: center; gap: 4px; border: 0; background: none; text-align: left; padding: 3px 8px; cursor: pointer; font: inherit; color: inherit; }
.pb-appnav button:hover { background: var(--color-selection); }
.pb-appnav .lv0 { font-weight: 600; } .pb-appnav .lv1 { padding-left: 18px; color: var(--color-text-muted); } .pb-appnav .lv2 { padding-left: 30px; }
.pb-appnav .is-on { background: var(--color-selection); color: var(--color-primary); font-weight: 600; }
.pb-appnav .pb-n { margin-left: auto; color: var(--color-text-placeholder); font-variant-numeric: tabular-nums; }
.pb-appnav .pb-sl { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pb-appnav .pb-navtools { position: sticky; top: -4px; z-index: 1; display: flex; gap: 4px; margin-top: -4px; padding: 4px 6px; border-bottom: 1px solid var(--color-border-light); background: var(--color-bg-light); }
.pb-appnav .pb-navtools button { width: auto; flex: 1; justify-content: center; padding: 2px 6px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-bg); color: var(--color-text-muted); font-size: 11px; }
.pb-appnav .pb-navtools button:hover { background: var(--color-selection); color: var(--color-primary); }
.pb-rones { display: inline-flex; flex-shrink: 0; gap: 2px; margin-left: auto; padding-left: 4px; }
.pb-rone { width: 16px; padding: 0; border-radius: 4px; font-size: 10px; font-weight: 700; line-height: 15px; text-align: center; }
.pb-rmore { color: var(--color-text-placeholder); font-size: 10px; line-height: 15px; }
.pb-appmain { padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.pb-appmain h3 { margin: 0; font-size: 16px; }
.pb-appcrumb { font-size: 11px; color: var(--color-text-muted); }
.pb-apptools { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 6px; padding: 8px; border: 1px solid var(--color-border-light); border-radius: var(--radius-md); background: var(--color-bg-light); }
.pb-apppops { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 6px; padding: 8px; border: 1px dashed var(--color-border-strong); border-radius: var(--radius-md); background: var(--color-bg); }
.pb-apptools > .pb-lbl, .pb-apppops > .pb-lbl { align-self: center; margin-right: 2px; color: var(--color-text-muted); font-size: 12px; font-weight: 600; }
.pb-abwrap { display: inline-flex; flex-direction: column; align-items: flex-start; gap: 4px; }
.pb-abroles { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; min-height: 16px; }
.pb-abtn { display: inline-flex; align-items: center; gap: 5px; padding: 4px 12px; border: 1px solid var(--color-primary); border-radius: var(--radius-sm); background: var(--color-primary); color: var(--color-on-primary); font-size: 13px; cursor: help; }
.pb-abtn.is-locked { background: var(--color-bg); color: var(--color-text-placeholder); border-color: var(--color-border-strong); border-style: dashed; }
.pb-pbtn { display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px; border: 1px solid var(--color-primary); border-radius: 12px; background: var(--color-primary-soft); color: var(--color-primary); font-size: 12.5px; cursor: help; }
.pb-pbtn code { font-family: var(--font-family-mono); font-size: 10.5px; opacity: 0.75; }
.pb-pbtn.is-locked { border-color: var(--color-border-strong); background: var(--color-bg-light); color: var(--color-text-placeholder); }
.pb-rtag { padding: 0; border: 0; background: none; font: inherit; line-height: 0; }
button.pb-rtag { cursor: pointer; }
.pb-rtag .pb-rchip { font-size: 10px; line-height: 15px; padding: 0 5px; }
.pb-rtag.is-cur .pb-rchip { outline: 1.5px solid var(--color-primary); outline-offset: 1px; }
button.pb-rtag:hover .pb-rchip, button.pb-rtag:focus-visible .pb-rchip { border-color: currentColor; }
.pb-cantopen { padding: 18px; border: 1px dashed var(--color-border-strong); border-radius: var(--radius-md); color: var(--color-text-muted); }

/* 퍼미션 */
.pb-appperm { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border: 1px solid var(--color-border-light); border-radius: var(--radius-md); background: var(--color-bg-light); }
.pb-sub { margin: 0; font-size: 13px; display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.pb-sub .pb-small { font-weight: 400; }
.pb-stack { display: flex; flex-direction: column; gap: 10px; }
.pb-eye { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--color-text-muted); cursor: pointer; }
.pb-eye:hover { background: var(--color-bg-hover, rgba(0,0,0,.06)); color: var(--color-text); }
.pb-eye.is-off { color: var(--color-warning); }
.pb-eye.is-idle { opacity: .4; }
.pb-eye.is-idle:hover { opacity: 1; }
.pb-eye.is-add { color: var(--color-success); }
.pb-gones { display: inline-flex; gap: 2px; margin-left: 4px; vertical-align: middle; }
.pb-panel.is-folded { overflow: hidden; }
.pb-hicon { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; padding: 0; border: 0; border-radius: 4px; background: transparent; color: var(--color-primary); }
button.pb-hicon { cursor: pointer; }
button.pb-hicon:hover { background: var(--color-primary-soft); }
.pb-foldbar { flex: 1; display: flex; flex-direction: column; align-items: center; padding: 8px 0; border: 0; border-radius: var(--radius-md); background: transparent; cursor: pointer; }
.pb-foldbar:hover { background: var(--color-primary-soft); }
.pb-pick.is-offv > :not(.pb-eye) { opacity: .45; }
.pb-offnote { display: flex; align-items: center; gap: 8px; margin: 6px 10px 0; padding: 4px 8px; border-radius: var(--radius-md); background: var(--color-warning-soft, #fff7e6); color: var(--color-text); font-size: 12px; }
.pb-offnote > span { flex: 1; }
.pb-rpick { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.pb-rpick button { display: inline-flex; align-items: center; gap: 6px; padding: 3px 8px 3px 3px; border: 1px solid var(--color-border-light); border-radius: 13px; background: var(--color-bg); color: var(--color-text-muted); font: inherit; font-size: 12px; cursor: pointer; }
.pb-rpick button:hover { border-color: var(--color-border-strong); color: var(--color-text); }
.pb-rpick button[aria-pressed="true"] { border-color: var(--color-primary); box-shadow: 0 0 0 1px var(--color-primary); background: var(--color-primary-soft); color: var(--color-text); }
.pb-pk { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 12px; color: var(--color-text-muted); }
.pb-pk .pb-mono { padding: 1px 6px; border: 1px solid var(--color-border-light); border-radius: 4px; background: var(--color-bg-light); color: var(--color-text); }
.pb-psub { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; margin: 0; font-size: 12.5px; }
.pb-ripple { font-size: 11px; color: var(--color-primary); }
.pb-bad { color: var(--color-danger); }
.pb-openroles { display: flex; flex-direction: column; gap: 6px; padding-top: 10px; border-top: 1px solid var(--color-border-strong); }
.pb-openroles ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 3px; }
.pb-openroles li { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; padding: 4px 6px; border-radius: 4px; font-size: 12px; }
.pb-openroles li small { flex-basis: 100%; font-size: 11px; color: var(--color-text-muted); }
.pb-openroles li.is-on { background: var(--color-selection); }
.pb-openroles li.is-other { color: var(--color-text-placeholder); }
.pb-openroles li.is-other .pb-rchip { filter: grayscale(1); opacity: 0.55; }
.pb-openroles li.is-none { color: var(--color-text-muted); }
.pb-btnlist { font-family: var(--font-family-mono); font-size: 11px; }
.pb-who { border: 0; background: none; padding: 0; cursor: pointer; color: var(--color-primary); text-align: left; font: inherit; font-size: 12px; }
.pb-who:hover { text-decoration: underline; }

/* 2단계(f3): 초안 막대·비교·초안 영향 */
.pb-draftbar { border-style: dashed; }
/* D34 · D35: 초안 줄 작업 순서 · 적용 전 확인 펼침 · 칩 범례 · 흐린 버튼 이유 */
.pb-steps { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--color-text-muted); }
.pb-steps .is-on { color: var(--color-primary); font-weight: 700; }
.pb-steps i { font-style: normal; color: var(--color-text-placeholder); }
.pb-draftcheck { flex: 0 1 auto; max-height: 50vh; overflow: auto; border: 1px dashed var(--color-border); border-radius: var(--radius-md); background: var(--color-bg); }
.pb-draftcheck__foot { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-top: 1px solid var(--color-border-light); position: sticky; bottom: 0; background: var(--color-bg); }
.pb-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 12px; padding: 0 10px; }
.pb-legend .pb-st { margin-left: 0; }
.pb-why { display: inline-flex; }
.pb-dtag { font-weight: 700; color: var(--color-warning); }
.pb-pm { white-space: nowrap; } .pb-pm b { font-weight: 600; }
.pb-p { color: var(--color-success); } .pb-m { color: var(--color-danger); }
.pb-warn { color: var(--color-warning); }
.pb-abtn.is-gain, .pb-pbtn.is-gain { box-shadow: 0 0 0 2px var(--color-success); }
.pb-abtn.is-lose, .pb-pbtn.is-lose { box-shadow: 0 0 0 2px var(--color-danger); }
.pb-tag { font-size: 10px; padding: 0 4px; border-radius: 6px; background: var(--color-success-soft); color: var(--color-success); margin-left: 2px; }
.pb-tag.is-m { background: var(--color-danger-soft); color: var(--color-danger); }
.pb-rtag .pb-rchip.is-off { text-decoration: line-through; }
.pb-appnav .is-gone { color: var(--color-danger); text-decoration: line-through; }
.pb-appnav .is-gone .pb-rones { text-decoration: none; }
.pb-appnav .is-hidden .pb-sl { color: var(--color-text-secondary); font-style: italic; }
.pb-appnav .pb-hid { flex: none; font-size: 10px; padding: 0 4px; border-radius: 3px; border: 1px solid var(--color-border); color: var(--color-text-secondary); }
.pb-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--color-success); flex-shrink: 0; }
.pb-chd { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: var(--color-warning); }
.pb-draftstrip { border-top: 1px solid var(--color-border-light); }
.pb-tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.pb-tiles > div { padding: 6px 8px; border-radius: var(--radius-sm); background: var(--color-bg-light); border: 1px solid var(--color-border-light); }
.pb-tiles b { display: block; font-size: 18px; font-variant-numeric: tabular-nums; }
.pb-tiles span { font-size: 11px; color: var(--color-text-muted); }
.pb-tiles .pb-p b { color: var(--color-success); } .pb-tiles .pb-m b { color: var(--color-danger); }
.pb-chlist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 3px; max-height: 240px; overflow: auto; }
.pb-chlist li { display: flex; align-items: center; gap: 6px; font-size: 12px; padding: 3px 6px; border-radius: var(--radius-sm); background: var(--color-bg-light); }
.pb-chlist li > span:not(.pb-st) { flex: 1; min-width: 0; }
.pb-chlist .pb-st { margin-left: 0; }
.pb-x { border: 0; background: none; cursor: pointer; color: var(--color-text-muted); padding: 0 4px; line-height: 1; display: inline-flex; }
.pb-x:hover:not(:disabled) { color: var(--color-danger); }
.pb-x:disabled { cursor: default; opacity: 0.4; }
.pb-teams { border: 1px solid var(--color-border-light); border-radius: var(--radius-sm); background: var(--color-bg-light); padding: 6px 8px; margin-bottom: 6px; display: flex; flex-direction: column; gap: 4px; flex-shrink: 0; }
.pb-teams__h { font-size: 11px; font-weight: 700; color: var(--color-text-muted); }
.pb-teams__warn { font-size: 11px; color: var(--color-warning); }
.pb-teams ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.pb-teams li { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; font-size: 12px; }
.pb-teams li small { flex-basis: 100%; font-size: 11px; color: var(--color-text-muted); line-height: 1.35; }
.pb-teams li.is-off > b, .pb-teams li.is-off > small { text-decoration: line-through; opacity: 0.6; }
.pb-teams__act { display: inline-flex; align-items: center; gap: 4px; }
.pb-teamtp, .pb-teamchip { display: inline-block; padding: 0 6px; border: 1px solid var(--color-border); border-radius: 8px; font-size: 11px; font-weight: 600; line-height: 16px; white-space: nowrap; }
.pb-teamtp.is-main { border-color: var(--color-primary); color: var(--color-primary); }
.pb-teamtp.is-prev { border-color: var(--color-warning); color: var(--color-warning); }
.pb-modes { display: inline-flex; gap: 4px; }
.pb-pick.is-team { flex-wrap: wrap; }
.pb-teamline { flex-basis: 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 0 0 5px 26px; }
`;
