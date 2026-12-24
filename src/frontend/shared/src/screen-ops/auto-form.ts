import { flushSync } from "react-dom";
import { isNewButtonLabel } from "./button-kind";
import { checkFormValue, type FormFieldType } from "./form-value";
import type { ScreenCellCheck, ScreenGridHandle, ScreenOption } from "./types";

/** 공통 입력 부품 하나. 함수는 부를 때의 값을 준다. */
export interface ScreenControlHandle {
  el(): HTMLElement | null;
  type(): FormFieldType;
  /** 부품이 스스로 가진 이름(체크박스 글자, aria-label, 안내 글). */
  ownLabel(): string;
  value(): string;
  options(): readonly ScreenOption[] | undefined;
  /** 칸의 안내 글(placeholder). */
  hint(): string;
  /** 입력을 막았거나 읽기 전용인가. */
  locked(): boolean;
  /** 값이 밖에 나가면 안 되는 칸(비밀번호). */
  hidden(): boolean;
  limits(): { maxLength?: number; min?: string; max?: string };
  /** 사람이 고친 것과 같은 길(부품의 onChange). */
  set(text: string): void;
}

/** 이 안의 입력은 폼이 아니다 — 조회 영역과 그리드는 따로 올라온다. */
const SKIP = ".search-area, .ag-root-wrapper, .ag-popup";
const DIALOG = '[aria-modal="true"]';
/** 화면 하나의 틀(PageLayout). */
const PAGE = ".page-layout";
/** 목록 패널의 머리(제목 줄) — 여기 놓인 칸은 목록을 거르거나 보는 도구다. */
const LIST_HEAD = ".grid-panel-header";
const CONTAINER = `${DIALOG}, .grid-panel, .content-panel`;
/**
 * 저장할 건이 아니라 도구 입력을 담은 자리 — 화면이 감싸개에 펼쳐 붙인다(`<div {...SCREEN_TOOL_AREA}>`).
 * 컬럼 사전 「컬럼명 자동 생성」 처럼 칸은 그 자리 단추([분해])가 쓰고 화면 [저장] 은 쓰지 않는 곳이다.
 */
export const SCREEN_TOOL_AREA = { "data-screen-ops": "tool" } as const;
const TOOL_AREA = '[data-screen-ops="tool"]';
/**
 * 제목 없는 자리의 이름표 — 화면이 감싸개에 펼쳐 붙인다(`<div {...screenPlace("쿼리 목록")}>`).
 * 그 안의 단추·조회 영역의 자리 이름이 된다. 더 안쪽 자리(그리드 패널·대화 상자)의 단추는 그 자리 제목을 쓴다.
 */
export function screenPlace(name: string): { "data-screen-place": string } {
  return { "data-screen-place": name };
}
const PLACE_MARK = "[data-screen-place]";
/** 머리줄을 스스로 그리는 그리드(GridPanel 밖의 제목 있는 AgDataGrid). 그 제목은 그 그리드의 것이다. */
const SELF_HEADED_GRID = ".cm-grid-with-header";
const LABEL_TEXT_MAX = 60;
const SECTION_MAX = 30;
/** 펼친 목록·달력 — 포털로 몸통 밑에 뜬다. */
const FLOATING = '.mantine-Popover-dropdown, [role="listbox"]';
/** 사람이 칸을 고칠 때 내는 이벤트. AI 는 내지 않는다(누르기는 click, 값 넣기는 부품 처리기를 바로 부른다). */
const HAND_EVENTS = ["pointerdown", "mousedown", "keydown", "input", "paste", "drop"] as const;
/** 손짓 뒤 이 안에 바뀐 값만 사람이 고친 값으로 본다. */
const HAND_MS = 1_000;
/** 누르면 다른 건을 불러오거나 고친 것을 되돌리는 단추 이름 — 새로 쓰기 단추와 함께 건 열기로 본다. */
const LOAD_LABEL = /^(조회|검색|새로고침|취소|초기화)$/;
/** 사람이 누른 뒤 화면이 저장한 값을 다시 읽는 단추 — 사람 손짓 규칙에서 「단추가 넣은 값」 으로 보지 않는다. */
const WRITE_LABEL = /저장|삭제|확정|승인/;
/** 대화 상자 안의 입력 칸 — 없으면 확인·알림 창이다(값을 넣는 창이 아니다). */
const FORM_CONTROL = 'input:not([type="hidden"]), textarea, select, [role="combobox"]';

/**
 * AI 가 누르는 중인 단추(세션 pressButton 이 누르기 앞에 켜고 끝나면 끈다). load 면 건을 여는 단추다([신규]·[조회]).
 * AI 는 손짓 이벤트를 내지 않으므로 이것으로 「단추가 넣은 값」 을 안다. shared 는 여러 벌 실리므로 globalThis 에 둔다.
 */
interface PressMark {
  load: boolean;
}
const pressMarks = (): { now: PressMark | null } => ((globalThis as typeof globalThis & { __dkOasisPressMark?: { now: PressMark | null } }).__dkOasisPressMark ??= { now: null });

/** 누르면 다른 건을 불러오거나 되돌리는 단추인가 — 새로 쓰기 단추, [조회]·[검색]·[새로고침]·[취소]·[초기화], action cancel. */
export function isLoadButton(label: string, startsNew = false, action?: string): boolean {
  const t = label.replace(/\s+/g, " ").trim();
  return startsNew || action === "cancel" || isNewButtonLabel(t) || LOAD_LABEL.test(t);
}

/**
 * AI 가 단추를 누르기 시작한다 — 끝나면 돌려준 함수를 부른다. 그 사이 폼 칸이 바뀌면
 * 건을 여는 단추면 다른 건이 열린 것으로, 그 밖의 단추([상세에 적용]·찾기 창 [확인] 등)면 그 단추가 넣은 값(고친 것)으로 본다.
 */
export function markPress(label: string, startsNew = false, action?: string): () => void {
  const marks = pressMarks();
  const mark: PressMark = { load: isLoadButton(label, startsNew, action) };
  marks.now = mark;
  return () => {
    if (marks.now === mark) marks.now = null;
  };
}

/** 마지막 손짓 — 누른 요소와 그때 놓인 곳. 펼친 목록은 고른 뒤 사라지므로 누를 때 본다. */
let hand: { target: Element; at: number; floating: boolean; dialog: boolean } | null = null;
let listening = false;

function listenHands(): void {
  if (listening || typeof document === "undefined") return;
  listening = true;
  const note = (e: Event) => {
    const t = e.target;
    if (t instanceof Element) hand = { target: t, at: Date.now(), floating: t.closest(FLOATING) !== null, dialog: t.closest(DIALOG) !== null };
  };
  for (const type of HAND_EVENTS) document.addEventListener(type, note, true);
}

/**
 * 방금 사람이 이 자리의 값을 고쳤는가 — 자리 안, 펼친 목록, 대화 상자(찾기 창에서 고르기)에서 손짓한 직후다.
 * 다른 자리(목록 행·도구 막대)를 누른 뒤나 AI 가 연 뒤 화면이 불러온 값은 아니다.
 */
function handIn(box: HTMLElement): boolean {
  if (!hand || Date.now() - hand.at > HAND_MS) return false;
  return hand.floating || hand.dialog || box.contains(hand.target);
}

/** 커서(포커스)가 이 자리 안의 요소에 있는가. */
/** 사람 손짓 규칙에서 값을 넣는 단추로 보지 않는 자리 — 트리 노드·탭(누르면 다른 건이 열린다). */
const NOT_APPLY = '[role="treeitem"], [role="tab"], [role="tablist"]';

/**
 * 방금 사람이 이 자리와 같은 화면에서 누른 단추가 값을 넣는 단추인가([상세에 적용]·찾기 창 [확인] 등) — AI 가 누를 때의 규칙과 같다(13g A1·A4).
 * 같은 화면 = 같은 화면 틀(.page-layout) 안이거나 대화 상자 안의 단추(찾기 창이 화면 폼을 채운다). 채팅 창 등 화면 밖 단추는 아니다.
 * 건을 여는 단추·[저장]·[삭제]·조회 영역·목록 안 단추·트리 노드·탭은 아니다.
 */
function handApply(box: HTMLElement): boolean {
  if (!hand || Date.now() - hand.at > HAND_MS) return false;
  const btn = hand.target.closest("button");
  if (!btn || btn.closest(SKIP) || btn.closest(NOT_APPLY)) return false;
  const page = btn.closest(PAGE);
  const dialog = btn.closest(DIALOG);
  // 입력 칸 없는 대화 상자(확인·알림 창)의 [확인] 뒤에는 화면이 저장·삭제한 값을 다시 읽는다 — 값을 넣는 단추가 아니다.
  if (dialog && !dialog.querySelector(FORM_CONTROL)) return false;
  if (!dialog && (!page || page !== box.closest(PAGE))) return false;
  const label = (btn.textContent ?? "").replace(/\s+/g, " ").trim();
  return label !== "" && !isLoadButton(label) && !WRITE_LABEL.test(label);
}

function focusIn(box: HTMLElement): boolean {
  const at = typeof document === "undefined" ? null : document.activeElement;
  return at instanceof HTMLElement && at !== document.body && box.contains(at);
}

const clean = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").replace(/^\*\s*|\s*\*$/g, "").trim().slice(0, LABEL_TEXT_MAX);
/** 필수 표시 — 라벨 글 앞이나 뒤의 *(표의 「코드 *」, FormGroup required 의 앞 *). */
const starred = (s: string | null | undefined): boolean => /^\s*\*|\*\s*$/.test(s ?? "");

/** 입력 요소에 붙은 필수 표시 — required·aria-required(Mantine required 도 여기로 온다). 라벨에 * 가 없어도 필수다. */
function markedRequired(el: HTMLElement): boolean {
  const field = el.matches("input, textarea, select") ? el : el.querySelector<HTMLElement>("input, textarea, select");
  return !!field && (field.hasAttribute("required") || field.getAttribute("aria-required") === "true");
}

/** 칸 이름과 필수 표시. */
interface GroupLabel {
  text: string;
  row?: number;
  required?: boolean;
}
const named = (raw: string | null | undefined, row?: number): GroupLabel => ({ text: clean(raw), ...(row === undefined ? {} : { row }), ...(starred(raw) ? { required: true } : {}) });

export function isVisible(el: HTMLElement): boolean {
  // 닫히는 효과가 도는 창(modal.tsx)은 이미 닫힌 것으로 본다.
  if (!el.isConnected || el.closest("[data-closing]")) return false;
  return typeof el.checkVisibility === "function" ? el.checkVisibility({ visibilityProperty: true }) : true;
}

/**
 * 대화 상자를 처음 본 순번(열린 순서). openDialogs 가 부를 때마다 새로 보인 창에 다음 순번을 매기고, 안 보이게 된 창은 지운다.
 * AI 는 단추를 누르거나 화면을 읽을 때마다 이것을 부르므로 「앞 조작 뒤 새로 뜬 창」 이 위로 간다. 한꺼번에 새로 뜬 창끼리는 문서 순서다.
 * shared 는 진입마다 따로 묶여(목록·색인 번들 등) 여러 벌 실리므로 globalThis 에 둔다(modal-stack 과 같은 이유).
 */
interface DialogSeen {
  at: Map<Element, number>;
  seq: number;
}
const dialogSeen = (): DialogSeen => ((globalThis as typeof globalThis & { __dkOasisDialogSeen?: DialogSeen }).__dkOasisDialogSeen ??= { at: new Map(), seq: 0 });

/** 창이 쌓인 높이 — 창을 품은 요소 가운데 가장 바깥의 z-index. 없으면 0(알림 창은 modal.css 로 10000). */
function stackOf(el: HTMLElement): number {
  let z = 0;
  for (let at: HTMLElement | null = el; at && at !== document.body; at = at.parentElement) {
    const v = Number.parseInt(getComputedStyle(at).zIndex, 10);
    if (Number.isFinite(v)) z = v;
  }
  return z;
}

/**
 * 보이는 대화 상자(닫히는 중인 것은 뺀다) — 아래에서 위 순서. z-index(바깥 요소) → 처음 본 순서 → 문서 순서로 정한다.
 * Mantine 은 닫힌 창의 뿌리도 그려 두므로 문서 순서만으로는 나중에 뜬 알림 창이 화면 창 아래로 셀 수 있다.
 */
export function openDialogs(): HTMLElement[] {
  if (typeof document === "undefined") return [];
  const list = Array.from(document.querySelectorAll<HTMLElement>(DIALOG)).filter(isVisible);
  const seen = dialogSeen();
  const next = new Map<Element, number>();
  for (const d of list) next.set(d, seen.at.get(d) ?? (seen.seq += 1));
  seen.at = next;
  const key = new Map(list.map((d, at) => [d, { z: stackOf(d), seq: next.get(d)!, at }]));
  return list.sort((a, b) => {
    const x = key.get(a)!;
    const y = key.get(b)!;
    return x.z - y.z || x.seq - y.seq || x.at - y.at;
  });
}

const visibleDialogs = openDialogs;

/** 입력이 놓인 자리 — 대화 상자, 그리드 패널, 내용 패널. 없으면 화면 전체. */
function containerOf(el: HTMLElement): HTMLElement {
  return el.closest<HTMLElement>(CONTAINER) ?? el.closest<HTMLElement>(".page-layout") ?? document.body;
}

function textOf(id: string): string {
  return clean(document.getElementById(id)?.textContent);
}

/** aria-labelledby 가 가리키는 글들(다듬기 전). */
const rawTextsOf = (ids: string): string[] => ids.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "");

/** 글 칸에 `<label for>` 로 붙인 이름. 체크·라디오의 label 은 부품 자기 이름(ownLabel)이라 뺀다. */
function labelFor(el: HTMLElement): GroupLabel {
  const field = el.matches("input, textarea, select") ? el : el.querySelector<HTMLElement>("input, textarea, select");
  if (!field || field.matches('[type="checkbox"], [type="radio"]')) return { text: "" };
  const labels = (field as HTMLInputElement).labels;
  return labels ? named(Array.from(labels, (l) => l.textContent).join(" ")) : { text: "" };
}

/**
 * 화면이 붙인 이름 — aria-labelledby·FormGroup·표의 th·`<label for>` 순서. `row` 는 같은 이름을 여러 줄이 나눠 쓰는 표의 줄 번호.
 * `required` 는 그 이름에 * 가 붙은 필수 칸이다. 목록 머리글의 * 는 칸 하나의 필수 표시로 보지 않는다.
 */
function groupLabel(el: HTMLElement): GroupLabel {
  const holder = el.matches("[aria-labelledby]") ? el : el.querySelector<HTMLElement>("[aria-labelledby]");
  const by = holder?.getAttribute("aria-labelledby");
  if (by) {
    const raws = rawTextsOf(by).filter((r) => clean(r));
    const t = raws.map(clean).join(" ");
    if (t) return { text: t, ...(raws.some(starred) ? { required: true } : {}) };
  }
  const group = el.closest(".form-group");
  if (group) {
    const g = named(group.querySelector(".form-group-label")?.textContent);
    if (g.text) return g;
  }
  const cell = el.closest<HTMLTableCellElement>("td");
  const tr = cell?.parentElement;
  if (!cell || !tr) return labelFor(el);
  for (let p = cell.previousElementSibling; p; p = p.previousElementSibling) {
    if (p.tagName === "TH") return named(p.textContent);
  }
  const table = cell.closest("table");
  const head = table?.tHead?.rows[(table.tHead?.rows.length ?? 1) - 1]?.cells[cell.cellIndex];
  const t = clean(head?.textContent);
  return t ? { text: t, row: Array.from(tr.parentElement?.children ?? []).indexOf(tr) + 1 } : labelFor(el);
}

/** 칸이 놓인 묶음의 제목 — 앞쪽에 가장 가까운 제목 글(제목 태그나 굵은 짧은 글). */
function sectionOf(el: HTMLElement, box: HTMLElement): string {
  for (let at: HTMLElement | null = el.closest<HTMLElement>("table, .form-group") ?? el; at && at !== box; at = at.parentElement) {
    if (at.matches("td, tr, tbody")) continue;
    for (let p = at.previousElementSibling; p; p = p.previousElementSibling) {
      if (!(p instanceof HTMLElement) || p.matches(".form-group, label, .grid-panel-header")) continue;
      const text = clean(p.textContent);
      if (!text || text.length > SECTION_MAX) continue;
      if (/^(H[1-6]|LEGEND|STRONG)$/.test(p.tagName) || Number(getComputedStyle(p).fontWeight) >= 600) return text;
    }
  }
  return "";
}

interface Found {
  handle: ScreenControlHandle;
  el: HTMLElement;
  key: string;
  required?: boolean;
}

/** 자리 하나에 보이는 입력을 놓인 순서로 모으고 이름을 붙인다. 이름이 없는 입력은 뺀다. */
function nameControls(list: readonly { handle: ScreenControlHandle; el: HTMLElement }[]): Found[] {
  const sorted = [...list].sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  const groups = sorted.map((x) => groupLabel(x.el));
  const id = (g: GroupLabel) => `${g.text}\u0000${g.row ?? ""}`;
  const shared = new Map<string, number>();
  for (const g of groups) if (g.text) shared.set(id(g), (shared.get(id(g)) ?? 0) + 1);
  const used = new Map<string, number>();
  return sorted.flatMap((x, i) => {
    const g = groups[i];
    const own = clean(x.handle.ownLabel());
    let label = g.text;
    if (g.row !== undefined) label = `${label} (${g.row}행)`;
    if (!label) label = own;
    else if ((shared.get(id(g)) ?? 0) > 1 && own && !own.includes(g.text)) label = `${label} ${own}`;
    if (!label) return [];
    const n = (used.get(label) ?? 0) + 1;
    used.set(label, n);
    return [{ ...x, key: n > 1 ? `${label}#${n}` : label, ...(g.required || markedRequired(x.el) ? { required: true } : {}) }];
  });
}

/** 자리 제목으로 보는 요소. */
const TITLE = ".grid-panel-title-text, h1, h2, h3, h4";
/** 여기에 닿으면 앞에 제목 글이 없었던 것이다 — 입력·단추·표·묶음이 먼저 나왔다. */
const CONTENT = "input, textarea, select, button, table, label, .form-group, [role]";

/**
 * 자리 맨 앞의 굵은 짧은 글(「<p style="font-weight:600">컬럼 상세</p>」) — 자리의 첫 글이 그것일 때만 제목이다.
 * 안에 든 다른 자리와 조회 영역·그리드는 건너뛴다. 입력·단추·표가 먼저 나오거나 첫 글이 굵지 않으면 "".
 */
function leadTitle(box: HTMLElement): string {
  const walk = document.createTreeWalker(box, NodeFilter.SHOW_ELEMENT, {
    acceptNode: (n) => ((n as HTMLElement).matches(`${CONTAINER}, ${SKIP}`) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walk.nextNode() as HTMLElement | null; n; n = walk.nextNode() as HTMLElement | null) {
    if (n.matches(CONTENT)) return "";
    const own = Array.from(n.childNodes).some((c) => c.nodeType === Node.TEXT_NODE && (c.textContent ?? "").trim() !== "");
    if (!own) continue;
    const text = clean(n.textContent);
    const bold = /^(H[5-6]|LEGEND|STRONG|B)$/.test(n.tagName) || Number(getComputedStyle(n).fontWeight) >= 600;
    return bold && n.children.length === 0 && text.length <= SECTION_MAX ? text : "";
  }
  return "";
}

/**
 * 자리의 제목 글. 대화 상자는 이름이 없어도 「대화 상자」, 다른 자리는 제목이 없으면 "".
 * 자리 안에 든 목록 패널의 제목은 그 목록의 것이다 — 빌리지 않는다(#6: 「컬럼 상세」 칸이 「시스템별 실제 필드명」 아래에 적힘).
 */
function boxTitle(box: HTMLElement): string {
  if (box.matches(DIALOG)) {
    const by = box.getAttribute("aria-labelledby");
    return (by && textOf(by)) || clean(box.getAttribute("aria-label")) || "대화 상자";
  }
  // 머리줄을 스스로 그리는 그리드의 제목도 그 그리드의 것이다(#6·#8: 「컬럼명 자동 생성」 이 「분해 토큰」 으로 적힘).
  const heading = Array.from(box.querySelectorAll<HTMLElement>(TITLE)).find((t) => t.closest(CONTAINER) === box && !box.contains(t.closest(SELF_HEADED_GRID)));
  return heading ? clean(heading.textContent) : leadTitle(box);
}

/** 머리줄을 스스로 그리는 그리드 안의 요소면 그 그리드 제목. */
function selfHeadedTitle(el: HTMLElement, box: HTMLElement): string {
  const grid = el.closest<HTMLElement>(SELF_HEADED_GRID);
  if (!grid || !box.contains(grid)) return "";
  const title = Array.from(grid.querySelectorAll<HTMLElement>(".grid-panel-title-text")).find((t) => t.closest(SELF_HEADED_GRID) === grid);
  return clean(title?.textContent);
}

function titleOf(box: HTMLElement): string {
  return boxTitle(box) || "입력";
}

/** 요소가 대화 상자·그리드 패널·내용 패널 안에 있는가. 밖이면 화면 위 도구 막대 같은 화면 전체의 자리다. */
export function inPlace(el: HTMLElement): boolean {
  return el.closest(CONTAINER) !== null;
}

/**
 * 요소를 품은 대화 상자가 지금 열린 창 가운데 몇 번째인가(1부터). 대화 상자 밖이면 0.
 * 이 수만큼의 창은 열려 있어도 그 요소를 만질 수 있다 — 맨 위 창의 요소면 열린 창 모두.
 * 겹쳐 뜬 창은 몸통 밑에 나란히 붙으므로 품은 창 수(DOM 안 겹침)가 아니라 열린 순서로 센다.
 */
export function dialogLayer(el: Element | null | undefined): number {
  const box = el?.closest<HTMLElement>(DIALOG);
  return box ? visibleDialogs().indexOf(box) + 1 : 0;
}

/** 요소를 품은 대화 상자의 제목(이름이 없으면 「대화 상자」). 대화 상자 밖이면 "". */
export function dialogTitle(el: Element | null | undefined): string {
  const box = el?.closest<HTMLElement>(DIALOG);
  return box ? boxTitle(box) : "";
}

/**
 * 화면이 띄운 떠 있는 창(공통 FloatingPanel) 표시 — 그 창은 비모달 대화 상자(role dialog, aria-modal false)지만 화면의 일부다.
 * 안의 목록·단추는 화면 것처럼 도우미에게 보인다(위젯 도크 창 같은 다른 비모달 창은 아니다).
 */
export const SCREEN_WINDOW_ATTR = "data-screen-window";

/** 요소를 품은 화면의 떠 있는 창(FloatingPanel)의 제목. 그 창 밖이면 "". */
export function screenWindowTitle(el: Element | null | undefined): string {
  const box = el?.closest<HTMLElement>(`[${SCREEN_WINDOW_ATTR}]`);
  return box ? clean(box.getAttribute(SCREEN_WINDOW_ATTR)) : "";
}

/** 요소가 놓인 가장 안쪽 자리(대화 상자·그리드 패널·내용 패널). 자리 밖이면 null. */
export function placeBox(el: HTMLElement): HTMLElement | null {
  return el.closest<HTMLElement>(CONTAINER);
}

/** 단추가 놓인 자리(대화 상자·그리드 패널·내용 패널)의 제목 — 입력 폼 제목과 같은 글. 더 가까운 이름표(`screenPlace`)가 있으면 그 이름. 자리 밖이거나 제목이 없으면 "". */
export function placeTitle(el: HTMLElement): string {
  const box = el.closest<HTMLElement>(CONTAINER);
  // 자리 안(또는 자리 밖 화면)에 붙인 이름표가 자리 제목보다 가깝다.
  const mark = el.closest<HTMLElement>(PLACE_MARK);
  const named = mark && (!box || box.contains(mark)) ? clean(mark.getAttribute("data-screen-place")) : "";
  if (named) return named;
  return box ? selfHeadedTitle(el, box) || boxTitle(box) : "";
}

/** 요소를 품은 화면(PageLayout)의 제목. 없으면 "". */
export function screenTitleOf(el: HTMLElement): string {
  return clean(el.closest(".page-layout")?.querySelector(".page-layout__title")?.textContent);
}

/** 탭 하나의 입력 부품들. */
export interface ScreenControlSet {
  add(owner: string, handle: ScreenControlHandle): () => void;
  size(): number;
  /**
   * 값이 바뀐 채 그려졌다. AI 가 누르는 단추(건을 여는 단추가 아님)가 바꾼 것이면 칸 수와 상관없이 고친 것이다.
   * 그 밖에 한꺼번에 여럿이 바뀌면 다른 건이 열린 것으로 본다. 한 칸만 바뀌면 사람이 손짓한 직후일 때만 고친 것으로 본다.
   */
  noteChange(owner: string): void;
  /** 지금 보이는 입력 폼들. 같은 자리는 늘 같은 핸들이다. 대화 상자가 열려 있으면 그 안의 폼만 준다. */
  forms(): ScreenGridHandle[];
}

/** 공통 입력 부품이 올린 것을 자리마다 입력 폼 하나로 묶는다 — 화면은 아무것도 적지 않는다. */
export function createControlSet(): ScreenControlSet {
  listenHands();
  const controls = new Map<string, ScreenControlHandle>();
  const handles = new WeakMap<HTMLElement, ScreenGridHandle>();
  const generations = new WeakMap<HTMLElement, number>();
  const touched = new WeakSet<HTMLElement>();
  /** touched 가운데 사람이 손으로 고친 자리 — AI 가 넣은 값(setCell·AI 가 누른 값 넣는 단추)은 넣지 않는다(최종 검토 2 G9). */
  const handTouched = new WeakSet<HTMLElement>();
  let changed = new Set<string>();
  let writing = false;

  const collect = (): Map<HTMLElement, { handle: ScreenControlHandle; el: HTMLElement }[]> => {
    const out = new Map<HTMLElement, { handle: ScreenControlHandle; el: HTMLElement }[]>();
    for (const handle of controls.values()) {
      const el = handle.el();
      if (!el || handle.hidden() || el.closest(SKIP) || !isVisible(el)) continue;
      const box = containerOf(el);
      const list = out.get(box);
      if (list) list.push({ handle, el });
      else out.set(box, [{ handle, el }]);
    }
    return out;
  };

  const fieldsOf = (box: HTMLElement): Found[] => (box.isConnected ? nameControls(collect().get(box) ?? []) : []);
  /** 칸이 모두 목록 머리줄·도구 자리 안에 있는 자리(도구 폼). */
  const toolOnly = (box: HTMLElement): boolean => {
    const list = fieldsOf(box);
    return list.length > 0 && list.every((f) => f.el.closest(`${LIST_HEAD}, ${TOOL_AREA}`) !== null);
  };
  const recordOf = (box: HTMLElement): string => {
    const n = generations.get(box) ?? 1;
    return n === 1 ? "입력" : `입력#${n}`;
  };

  const build = (box: HTMLElement): ScreenGridHandle => {
    let version = 0;
    let seen: string | null = null;
    const find = (column: string) => fieldsOf(box).find((f) => f.key === column);
    const check = (rowKey: string, column: string, raw: unknown): ScreenCellCheck => {
      const no = (reason: string): ScreenCellCheck => ({ ok: false, reason });
      const list = fieldsOf(box);
      if (list.length === 0) return no("입력 폼이 닫혔습니다.");
      if (rowKey !== recordOf(box)) return no(`지금 폼의 행 키는 ${JSON.stringify(recordOf(box))} 입니다.`);
      const f = list.find((x) => x.key === column);
      if (!f) return no(`없는 칸입니다. 쓸 수 있는 칸: ${list.filter((x) => !x.handle.locked()).map((x) => x.key).join(", ") || "없음"}`);
      if (f.handle.locked()) return no("지금 막힌 칸입니다(읽기 전용이거나, 먼저 목록에서 고르거나 새로 쓰기를 시작해야 합니다).");
      const type = f.handle.type();
      const c = checkFormValue({ type, options: f.handle.options(), ...f.handle.limits() }, typeof raw === "boolean" ? (raw ? "Y" : "N") : raw);
      return c.ok ? { ok: true, before: f.handle.value(), after: c.text, columnLabel: f.key } : no(c.reason);
    };
    return {
      get gridId() {
        return box.matches(DIALOG) ? "dialog" : "form";
      },
      rowKey: "__key",
      title: () => titleOf(box),
      columns: () => fieldsOf(box).map((f) => ({ key: f.key, label: f.key, type: "string" as const, editable: !f.handle.locked(), options: f.handle.options(), section: sectionOf(f.el, box) || undefined, hint: f.handle.hint() || undefined, ...(f.required && !f.handle.locked() ? { required: true } : {}) })),
      rows() {
        const list = fieldsOf(box);
        return { rows: list.length === 0 ? [] : [{ __key: recordOf(box), ...Object.fromEntries(list.map((f) => [f.key, f.handle.value()])) }], hidden: 0 };
      },
      rowCount: () => (fieldsOf(box).length > 0 ? 1 : 0),
      loading: () => false,
      version() {
        const now = `${recordOf(box)}|${fieldsOf(box).map((f) => `${f.key}=${f.handle.value()}${f.handle.locked() ? "!" : ""}`).join("|")}`;
        if (seen !== null && seen !== now) version += 1;
        seen = now;
        return version;
      },
      editedCount: () => 0,
      acceptsValues: () => true,
      checkCell: check,
      setCell(rowKey, column, v) {
        const c = check(rowKey, column, v);
        const f = c.ok ? find(column) : undefined;
        if (!c.ok || !f) return false;
        writing = true;
        try {
          // 다음 칸을 넣기 전에 그린다 — 화면이 이전 값을 펼쳐 쓰는 처리기여도 앞 칸이 지워지지 않는다.
          flushSync(() => f.handle.set(String(c.after)));
          // 화면이 칸을 벗어날 때 초안을 반영하기도 한다.
          f.el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        } finally {
          writing = false;
        }
        const done = f.handle.value() === String(c.after);
        if (done) touched.add(box);
        return done;
      },
      getCell: (rowKey, column) => (rowKey === recordOf(box) ? find(column)?.handle.value() : undefined),
      form: {
        recordKey: () => (fieldsOf(box).length > 0 ? recordOf(box) : null),
        canNew: () => false,
        startNew: () => {},
        dialog: () => box.matches(DIALOG),
        // 도구 폼(검색 줄 등)은 저장할 건이 아니다 — 채워도 고친 폼으로 세지 않는다.
        touched: () => box.isConnected && touched.has(box) && !toolOnly(box),
        handTouched: () => box.isConnected && handTouched.has(box) && !toolOnly(box),
        markClean: () => {
          touched.delete(box);
          handTouched.delete(box);
        },
        box: () => box,
        toolbar: () => toolOnly(box),
        layers: () => (box.matches(DIALOG) ? visibleDialogs().indexOf(box) + 1 : 0),
        fieldType: (column) => find(column)?.handle.type() ?? "text",
      },
    };
  };

  const settle = () => {
    const owners = changed;
    changed = new Set();
    const boxes = new Map<HTMLElement, number>();
    for (const owner of owners) {
      const el = controls.get(owner)?.el();
      if (!el || el.closest(SKIP)) continue;
      const box = containerOf(el);
      boxes.set(box, (boxes.get(box) ?? 0) + 1);
    }
    // AI 가 누른 단추(건을 여는 단추가 아님)가 바꾼 값은 칸 수와 상관없이 고친 것이다 — 같은 건에 값을 넣었다(13g A1).
    // AI 가 누르는 중이면 그 단추로, 아니면 사람이 방금 누른 단추로 가른다.
    const mark = pressMarks().now;
    for (const [box, n] of boxes) {
      if (mark ? !mark.load : handApply(box)) {
        touched.add(box);
        // AI 가 누른 단추가 넣은 값은 AI 의 것이다 — 사람이 누른 값 넣는 단추만 손으로 고친 것이다.
        // AI 가 누르는 동안이라도 사람 손짓·커서가 이 자리에 있으면 사람이 고친 것으로도 센다(재검토 2) — aiOnly 가 그 값을 지우지 않게.
        if (!mark || handIn(box) || focusIn(box)) handTouched.add(box);
        continue;
      }
      if (n === 1) {
        // 한 칸만 바뀐 것은 사람이 고쳤을 때만 고친 것이다 — 화면이 상세를 나중에 한 칸 채우거나 저장 뒤 다시 읽은 값은 아니다.
        // 커서가 이 자리 안에 있으면 손짓을 놓쳤어도(글자 입력기 등) 사람이 고친 것으로 본다 — 안전 쪽.
        if (handIn(box) || focusIn(box)) {
          touched.add(box);
          handTouched.add(box);
        }
        continue;
      }
      generations.set(box, (generations.get(box) ?? 1) + 1);
      touched.delete(box);
      handTouched.delete(box);
    }
  };

  return {
    add(owner, handle) {
      controls.set(owner, handle);
      return () => {
        if (controls.get(owner) === handle) controls.delete(owner);
      };
    },
    size: () => controls.size,
    noteChange(owner) {
      if (writing) return;
      if (changed.size === 0) queueMicrotask(settle);
      changed.add(owner);
    },
    forms() {
      if (controls.size === 0) return [];
      const boxes = [...collect().entries()].filter(([, list]) => nameControls(list).length > 0).map(([box]) => box);
      boxes.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
      // 대화 상자가 열려 있으면 가장 위에 쌓인 창의 폼만(열린 순서·z-index, 문서 순서가 아니다).
      const stack = visibleDialogs();
      const dialogs = boxes.filter((b) => b.matches(DIALOG)).sort((a, b) => stack.indexOf(a) - stack.indexOf(b));
      return (dialogs.length > 0 ? dialogs.slice(-1) : boxes).map((box) => {
        let h = handles.get(box);
        if (!h) handles.set(box, (h = build(box)));
        return h;
      });
    },
  };
}
