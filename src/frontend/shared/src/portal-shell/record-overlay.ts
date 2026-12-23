/**
 * 녹화 표시 층 — 「녹화」 중에만 화면 맨 위에 사용자 동작과 오류를 그린다(2026-12-18).
 *
 * <p>탭 녹화는 페이지 화면을 그대로 찍으므로, 페이지 안에 그린 표시도 영상에 들어간다. 영상만 보고
 * 「어디를 눌렀더니 어떤 오류가 났는지」 알 수 있게 한다.
 * <ul>
 *   <li>포인터 강조 원 — 마우스 자리를 노란 원으로 따라간다. 크롬 탭 녹화는 맥에서 진짜 커서도 찍으므로
 *       (2026-12-18 사용자 영상 확인) 화살표를 따로 그리지 않고 커서 둘레만 강조한다.</li>
 *   <li>클릭·더블클릭·오른쪽 클릭 — 누른 자리에 퍼지는 원, 눌린 부품 테두리, 이름표(약 1초).</li>
 *   <li>드래그 — 5px 넘게 움직이면 지나간 선을 그리고, 놓은 자리에 「드롭: 대상」. HTML5 끌어 놓기도 같다.</li>
 *   <li>키 — Enter·Esc·Tab·F1~F12·Ctrl/⌘ 조합만 화면 구석에 잠깐 보인다. 입력한 글자는 보이지도 남기지도 않는다.</li>
 *   <li>오류 — window error·unhandledrejection·console.error·Mantine 오류 알림을 화면 영역 위쪽에 빨간 띠로 보이고,
 *       바로 앞 동작을 함께 적는다.</li>
 * </ul>
 *
 * <p>같은 내용을 녹화 시작부터의 시각(초)과 함께 줄 단위로 모아 「동작 기록」 파일로 내려받는다.
 *
 * <p>성능: 표시는 transform 으로만 옮기고, pointermove 는 requestAnimationFrame 한 번으로 묶는다.
 * 표시 층은 document.body 에 붙으므로 화면 영역만 찍는 snapdom 캡처에는 들어가지 않는다.
 * 녹화가 끝나면 리스너·타이머·DOM·console.error 감싸기를 모두 걷는다.
 */
import { isValidElement, type ReactNode } from "react";
import { notificationsStore, type NotificationData } from "@mantine/notifications";

/** 이름표 최대 글자 수. */
export const RECORD_LABEL_MAX = 30;
/** 누른 뒤 이만큼 넘게 움직이면 드래그로 본다(px). */
export const RECORD_DRAG_THRESHOLD_PX = 5;

const CLICK_SHOW_MS = 1000;
const KEY_SHOW_MS = 1200;
const ERROR_SHOW_MS = 5000;
const ERROR_BAND_MAX = 3;
const ERROR_TEXT_MAX = 120;
const ERROR_LOG_MAX = 300;
/** 같은 오류가 이 시간 안에 또 나면 한 번만 보인다(그리기 반복 오류 등). */
const ERROR_REPEAT_MS = 1000;
const DRAG_POINTS_MAX = 400;
const OVERLAY_ATTR = "data-record-overlay";

/** Mantine 알림 중 오류로 보는 색. MessageProvider 오류는 danger, 셸 알림은 red 를 쓴다. */
const ERROR_NOTIFICATION_COLORS = new Set(["red", "danger", "error"]);
/** 오류가 아닌 브라우저 경고(그리드에서 흔하다). */
const IGNORED_ERROR_PATTERNS = [/ResizeObserver loop/i];

export type RecordEventKind = "녹화 시작" | "녹화 끝" | "클릭" | "더블클릭" | "오른쪽 클릭" | "드래그" | "키" | "오류";

export type RecordEvent = {
  /** 녹화 시작부터 지난 시간(ms). */
  at: number;
  kind: RecordEventKind;
  /** 대상 이름·키 이름·오류 글. 입력한 글자는 들어가지 않는다. */
  label: string;
  /** 덧붙임(오류의 바로 앞 동작 등). */
  detail?: string;
};

// ───────────────────────── 이름표 고르기 ─────────────────────────

/** 공백을 하나로 줄이고 max 글자로 자른다(넘으면 끝을 … 로). */
export function truncateLabel(text: string, max = RECORD_LABEL_MAX): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** 눌리는 부품 — 누른 자리에서 가장 가까운 이것을 이름표 대상으로 삼는다. */
const CONTROL_SELECTOR = [
  "button",
  "a[href]",
  '[role="button"]',
  '[role="link"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="treeitem"]',
  "input",
  "select",
  "textarea",
  "label",
  "summary",
].join(", ");

/** 글자를 이름으로 써도 되는 부품(단추·링크·탭·메뉴). 입력 칸 글자는 읽지 않는다. */
const TEXT_LABEL_SELECTOR = [
  "button",
  "a",
  '[role="button"]',
  '[role="link"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[role="treeitem"]',
  "label",
  "summary",
].join(", ");

const FIELD_SELECTOR = "input, select, textarea";

function asElement(target: EventTarget | null): Element | null {
  if (!target || typeof (target as Node).nodeType !== "number") return null;
  const node = target as Node;
  if (node.nodeType === 1) return node as Element;
  return node.parentElement;
}

function attr(el: Element, name: string): string {
  return el.getAttribute(name)?.trim() ?? "";
}

function textOf(el: Element): string {
  return (el.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** aria-label → title → (단추·링크면) 글자 → data-testid. */
function ownLabel(el: Element): string {
  return (
    attr(el, "aria-label") ||
    attr(el, "title") ||
    (el.matches(TEXT_LABEL_SELECTOR) ? textOf(el) : "") ||
    attr(el, "data-testid")
  );
}

function attrSelectorValue(value: string): string {
  return value.replace(/["\\]/g, "\\$&");
}

/** ag-grid 행 번호(1부터). 고정 행(t-0·b-0)은 그대로. */
function gridRowNo(el: Element): string {
  const rowIndex = el.closest('.ag-row, [role="row"]')?.getAttribute("row-index");
  if (rowIndex == null || rowIndex === "") return "";
  return /^\d+$/.test(rowIndex) ? `${Number(rowIndex) + 1}행` : `${rowIndex}행`;
}

/** ag-grid 칸이면 「열 이름 · N행」, 열 머리면 「열 머리: 이름」. 칸 글자(데이터)는 읽지 않는다. */
function gridLabel(el: Element): string {
  const cell = el.closest('.ag-cell, [role="gridcell"]');
  if (cell) {
    const colId = cell.getAttribute("col-id") ?? "";
    let header = "";
    if (colId) {
      const root = cell.closest(".ag-root-wrapper") ?? el.ownerDocument;
      const headerCell = root.querySelector(`.ag-header-cell[col-id="${attrSelectorValue(colId)}"]`);
      header = headerCell ? textOf(headerCell.querySelector(".ag-header-cell-text") ?? headerCell) : "";
    }
    const name = header || colId || "그리드 칸";
    const rowNo = gridRowNo(cell);
    return rowNo ? `${name} · ${rowNo}` : name;
  }
  const headerCell = el.closest('.ag-header-cell, [role="columnheader"]');
  if (headerCell) {
    const text = textOf(headerCell.querySelector(".ag-header-cell-text") ?? headerCell) || attr(headerCell, "col-id");
    return `열 머리: ${text}`;
  }
  return "";
}

/** 입력 칸 이름 — 연결된 label·aria-labelledby·placeholder. 값(value)은 절대 읽지 않는다. */
function fieldLabel(el: Element): string {
  if (!el.matches(FIELD_SELECTOR)) return "";
  const labels = (el as HTMLInputElement).labels;
  const fromLabel = labels && labels.length > 0 ? textOf(labels[0]) : "";
  if (fromLabel) return fromLabel;
  const labelledBy = attr(el, "aria-labelledby");
  if (labelledBy) {
    const text = labelledBy
      .split(/\s+/)
      .map((id) => el.ownerDocument.getElementById(id))
      .filter((node): node is HTMLElement => node != null)
      .map(textOf)
      .join(" ");
    if (text) return text;
  }
  return attr(el, "placeholder") || "입력 칸";
}

/** 글자 몇 개짜리 작은 요소의 글(배지·메뉴 글 등). 입력 칸·편집 영역 안이면 읽지 않는다. */
function shortText(el: Element): string {
  if (el.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return "";
  const text = textOf(el);
  return text.length > 0 && text.length <= 40 ? text : "";
}

/**
 * 누른 대상의 이름표.
 * 순서: 가까운 부품의 aria-label → title → 단추·링크 글자 → data-testid → 그리드 열 이름(칸이면 열·행 번호)
 * → 조상 4단계의 aria-label·title·data-testid → 입력 칸 이름(label·placeholder) → 짧은 글 → 태그 이름.
 * 30자에서 자른다. 입력 칸 값·그리드 칸 글자는 쓰지 않는다.
 */
export function describeTarget(target: EventTarget | null): string {
  const el = asElement(target);
  if (!el || el.closest(`[${OVERLAY_ATTR}]`)) return "";
  const control = el.closest(CONTROL_SELECTOR) ?? el;
  const own = ownLabel(control);
  if (own) {
    const rowNo = control.closest(".ag-row") ? gridRowNo(control) : "";
    return truncateLabel(rowNo ? `${own} · ${rowNo}` : own);
  }
  const grid = gridLabel(el);
  if (grid) return truncateLabel(grid);
  let node = control.parentElement;
  for (let depth = 0; node && depth < 4; depth += 1, node = node.parentElement) {
    const label = attr(node, "aria-label") || attr(node, "title") || attr(node, "data-testid");
    if (label) return truncateLabel(label);
  }
  const field = fieldLabel(control);
  if (field) return truncateLabel(field);
  const text = shortText(el);
  if (text) return truncateLabel(text);
  return el.tagName.toLowerCase();
}

// ───────────────────────── 드래그·키·오류 판정 ─────────────────────────

/** 누른 자리에서 threshold(px) 넘게 움직였는지. */
export function isDragDistance(dx: number, dy: number, threshold = RECORD_DRAG_THRESHOLD_PX): boolean {
  return Math.hypot(dx, dy) > threshold;
}

export type KeyLike = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"> & {
  isComposing?: boolean;
};

const NAMED_KEYS: Record<string, string> = { Enter: "Enter", Escape: "Esc", Tab: "Tab" };
const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "AltGraph", "Meta", "CapsLock", "Fn", "OS"]);

function isMacPlatform(): boolean {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || "");
}

/** 조합 키의 주 키 — 글자 키는 물리 자리(code)로 읽는다(⌥ 로 만든 특수 글자 등이 새지 않게). */
function mainKeyName(event: KeyLike): string {
  const fromCode = /^Key([A-Z])$/.exec(event.code) ?? /^Digit(\d)$/.exec(event.code);
  if (fromCode) return fromCode[1];
  if (event.key.length > 1) return event.key;
  return event.key.toUpperCase();
}

/**
 * 화면에 보일 특수 키 이름. 보이지 않을 키(일반 글자·한글 조합 중·수정 키만)면 null.
 * Enter·Esc·Tab·F1~F12 는 수정 키와 함께, 그 밖의 키는 Ctrl·⌘ 와 함께 눌렀을 때만 보인다.
 * Alt(⌥)·Shift 만 누른 글자는 입력이므로 보이지 않는다.
 */
export function specialKeyLabel(event: KeyLike, mac = isMacPlatform()): string | null {
  if (event.isComposing || event.key === "Process" || event.key === "Dead" || event.key === "Unidentified") return null;
  if (MODIFIER_KEYS.has(event.key)) return null;
  const named = NAMED_KEYS[event.key] ?? (/^F([1-9]|1[0-2])$/.test(event.key) ? event.key : null);
  if (!named && !event.ctrlKey && !event.metaKey) return null;
  const parts: string[] = [];
  if (event.ctrlKey) parts.push("Ctrl");
  if (event.metaKey) parts.push(mac ? "⌘" : "Win");
  if (event.altKey) parts.push(mac ? "⌥" : "Alt");
  if (event.shiftKey) parts.push(mac ? "⇧" : "Shift");
  parts.push(named ?? mainKeyName(event));
  return parts.join("+");
}

/** 오류 값 → 한 줄 글. */
export function errorMessageOf(value: unknown): string {
  let text: string;
  if (value instanceof Error) text = value.message || value.name;
  else if (typeof value === "string") text = value;
  else if (value && typeof (value as { message?: unknown }).message === "string") text = (value as { message: string }).message;
  else if (value === undefined) text = "";
  else {
    try {
      text = JSON.stringify(value) ?? String(value);
    } catch {
      text = String(value);
    }
  }
  return text.replace(/\s+/g, " ").trim();
}

/** console.error 인자 → 한 줄 글. 첫 인자의 %s·%d·%o 자리를 채운다. */
function consoleMessage(args: unknown[]): string {
  if (args.length === 0) return "";
  const [first, ...rest] = args;
  if (typeof first === "string" && /%[sdifoOc]/.test(first)) {
    const queue = [...rest];
    const filled = first.replace(/%[sdifoOc]/g, (token) => (token === "%c" ? (queue.shift(), "") : errorMessageOf(queue.shift())));
    return [filled, ...queue.map(errorMessageOf)].filter(Boolean).join(" ").trim();
  }
  return args.map(errorMessageOf).filter(Boolean).join(" ").trim();
}

/** 알림 제목·글(ReactNode) → 글자만. */
export function nodeText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join("");
  if (isValidElement(node)) return nodeText((node.props as { children?: ReactNode }).children);
  return "";
}

// ───────────────────────── 동작 기록 파일 ─────────────────────────

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function localTime(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function cell(text: string | undefined): string {
  return (text ?? "").replace(/[\t\r\n]+/g, " ");
}

/**
 * 동작 기록 파일 내용 — 머리 3줄 뒤에 「시각(초) 탭 동작 탭 대상 탭 참고」 줄.
 * 입력한 글자는 처음부터 모으지 않으므로 들어가지 않는다.
 */
export function formatRecordEvents(events: readonly RecordEvent[], meta: { title?: string; startedAt: number }): string {
  const lines = [
    "# 화면 녹화 동작 기록 — 입력한 글자는 남기지 않습니다",
    `# 화면: ${cell(meta.title) || "-"} · 녹화 시작: ${localTime(meta.startedAt)}`,
    "# 시각(초)\t동작\t대상\t참고",
    ...events.map((e) => [(e.at / 1000).toFixed(1), e.kind, cell(e.label), cell(e.detail)].join("\t").replace(/\t+$/, "")),
  ];
  return `${lines.join("\n")}\n`;
}

/** 영상 파일 이름에서 동작 기록 파일 이름을 만든다: 「…-2026-12-18T02-40-36.mp4」 → 「…-2026-12-18T02-40-36-events.txt」. */
export function recordingEventsFileName(videoFileName: string): string {
  return `${videoFileName.replace(/\.[a-z0-9]+$/i, "")}-events.txt`;
}

// ───────────────────────── 표시 층 ─────────────────────────

const OVERLAY_CSS = `
[${OVERLAY_ATTR}]{position:fixed;inset:0;pointer-events:none;z-index:2147483647;overflow:hidden;contain:strict;font:600 12px/1.35 system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif}
[${OVERLAY_ATTR}] *{pointer-events:none;box-sizing:border-box}
.record-overlay__pointer{position:absolute;left:0;top:0;width:28px;height:28px;margin:-14px 0 0 -14px;border-radius:50%;border:2px solid rgba(250,176,5,.95);background:rgba(255,212,59,.28);will-change:transform;display:none}
.record-overlay__ripple{position:absolute;left:0;top:0;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:50%;border:3px solid rgba(250,82,82,.95);animation:record-overlay-ripple .6s ease-out forwards}
.record-overlay__ripple[data-kind="오른쪽 클릭"]{border-color:rgba(132,94,247,.95)}
.record-overlay__ripple[data-kind="더블클릭"]{border-color:rgba(253,126,20,.95);border-width:5px}
@keyframes record-overlay-ripple{from{transform:translate3d(var(--x),var(--y),0) scale(.25);opacity:1}to{transform:translate3d(var(--x),var(--y),0) scale(1.5);opacity:0}}
.record-overlay__box{position:absolute;left:0;top:0;border:2px solid rgba(250,82,82,.95);border-radius:4px;background:rgba(250,82,82,.06);animation:record-overlay-fade 1s ease-in forwards}
.record-overlay__tag{position:absolute;left:0;top:0;max-width:280px;padding:3px 8px;border-radius:4px;background:rgba(33,37,41,.88);color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;animation:record-overlay-fade 1s ease-in forwards}
.record-overlay__tag[data-kind="드래그"]{background:rgba(25,113,194,.92)}
@keyframes record-overlay-fade{0%,70%{opacity:1}100%{opacity:0}}
.record-overlay__drag{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible}
.record-overlay__drag polyline{fill:none;stroke:rgba(25,113,194,.85);stroke-width:3;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:6 4}
.record-overlay__errors{position:absolute;left:0;top:0;display:flex;flex-direction:column;gap:4px}
.record-overlay__error{padding:6px 10px;border-radius:4px;background:rgba(224,49,49,.94);color:#fff;font-size:13px;box-shadow:0 2px 6px rgba(0,0,0,.25);animation:record-overlay-fade ${ERROR_SHOW_MS}ms ease-in forwards}
.record-overlay__error small{display:block;font-weight:400;font-size:11px;opacity:.9}
.record-overlay__keys{position:absolute;left:0;top:0;display:flex;gap:4px;transform-origin:right bottom}
.record-overlay__key{padding:4px 10px;border-radius:4px;background:rgba(33,37,41,.88);color:#fff;font-size:13px;animation:record-overlay-fade ${KEY_SHOW_MS}ms ease-in forwards}
`;

export type RecordOverlayOptions = {
  /** 녹화 시작 시각(Date.now). 기록 시각의 0초. */
  startedAt: number;
  /** 녹화하는 화면 영역 — 오류 띠·키 표시를 이 안에 둔다(영역만 잘라 녹화하므로). 없으면 화면 전체. */
  getArea?: () => Element | null;
};

export type RecordOverlay = {
  /** 지금까지 모은 동작(복사본). */
  events(): RecordEvent[];
  /** 동작 기록 파일 내용. */
  toText(title?: string): string;
  /** 표시 층을 걷는다. 여러 번 불러도 된다. */
  stop(): void;
};

type Point = [number, number];

/**
 * 녹화 표시 층을 켠다. 녹화가 끝나면 stop 을 부른다.
 */
export function startRecordOverlay({ startedAt, getArea }: RecordOverlayOptions): RecordOverlay {
  const doc = document;
  const win = window;
  const events: RecordEvent[] = [];
  const removers: Array<() => void> = [];
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let stopped = false;
  let frame = 0;

  const now = () => Math.max(0, Date.now() - startedAt);
  const record = (kind: RecordEventKind, label: string, detail?: string) => {
    events.push(detail ? { at: now(), kind, label, detail } : { at: now(), kind, label });
  };
  let lastAction: { kind: RecordEventKind; label: string; at: number } | null = null;
  const act = (kind: RecordEventKind, label: string, detail?: string) => {
    record(kind, label, detail);
    lastAction = { kind, label, at: now() };
  };

  // ── DOM
  const root = doc.createElement("div");
  root.setAttribute(OVERLAY_ATTR, "");
  root.setAttribute("aria-hidden", "true");
  const style = doc.createElement("style");
  style.textContent = OVERLAY_CSS;
  const pointer = doc.createElement("div");
  pointer.className = "record-overlay__pointer";
  const svgNs = "http://www.w3.org/2000/svg";
  const dragSvg = doc.createElementNS(svgNs, "svg");
  dragSvg.setAttribute("class", "record-overlay__drag");
  const dragLine = doc.createElementNS(svgNs, "polyline");
  dragSvg.appendChild(dragLine);
  const errorsBox = doc.createElement("div");
  errorsBox.className = "record-overlay__errors";
  const keysBox = doc.createElement("div");
  keysBox.className = "record-overlay__keys";
  root.append(style, pointer, dragSvg, errorsBox, keysBox);
  doc.body.appendChild(root);

  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  };
  const flash = (el: Element, ms: number) => {
    root.appendChild(el);
    later(() => el.remove(), ms);
  };
  const areaRect = (): { left: number; top: number; right: number; bottom: number; width: number } => {
    const rect = getArea?.()?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) return rect;
    return { left: 0, top: 0, right: win.innerWidth, bottom: win.innerHeight, width: win.innerWidth };
  };

  // ── 포인터 강조 원·드래그 선: rAF 한 번에 묶어 그린다
  let pointerAt: Point | null = null;
  let dragPoints: Point[] | null = null;
  const paint = () => {
    frame = 0;
    if (pointerAt) {
      pointer.style.display = "block";
      pointer.style.transform = `translate3d(${pointerAt[0]}px, ${pointerAt[1]}px, 0)`;
    }
    dragLine.setAttribute("points", dragPoints ? dragPoints.map(([x, y]) => `${x},${y}`).join(" ") : "");
  };
  const schedulePaint = () => {
    if (frame || stopped) return;
    frame = win.requestAnimationFrame(paint);
  };
  const addDragPoint = (x: number, y: number) => {
    if (!dragPoints) return;
    dragPoints.push([x, y]);
    if (dragPoints.length > DRAG_POINTS_MAX) dragPoints.splice(1, dragPoints.length - DRAG_POINTS_MAX);
  };
  const clearDragLine = (delay: number) => {
    later(() => {
      if (drag || html5) return;
      dragPoints = null;
      schedulePaint();
    }, delay);
  };

  // ── 클릭 표시
  const showTag = (kind: RecordEventKind, text: string, x: number, y: number) => {
    const tag = doc.createElement("div");
    tag.className = "record-overlay__tag";
    tag.dataset.kind = kind;
    tag.textContent = text;
    const left = Math.max(4, Math.min(x + 14, win.innerWidth - 284));
    const top = Math.max(4, Math.min(y + 16, win.innerHeight - 28));
    tag.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    flash(tag, CLICK_SHOW_MS);
  };
  const showClick = (kind: RecordEventKind, target: EventTarget | null, x: number, y: number) => {
    const label = describeTarget(target);
    const ripple = doc.createElement("div");
    ripple.className = "record-overlay__ripple";
    ripple.dataset.kind = kind;
    ripple.style.setProperty("--x", `${x}px`);
    ripple.style.setProperty("--y", `${y}px`);
    flash(ripple, 700);
    const el = asElement(target);
    const control = el?.closest(CONTROL_SELECTOR) ?? el?.closest('.ag-cell, [role="gridcell"]') ?? el;
    const rect = control?.getBoundingClientRect();
    // 화면 절반을 넘는 큰 요소(배경 등)는 테두리를 그리지 않는다.
    if (rect && rect.width > 0 && rect.height > 0 && rect.width * rect.height < (win.innerWidth * win.innerHeight) / 2) {
      const box = doc.createElement("div");
      box.className = "record-overlay__box";
      box.style.width = `${rect.width + 4}px`;
      box.style.height = `${rect.height + 4}px`;
      box.style.transform = `translate3d(${rect.left - 2}px, ${rect.top - 2}px, 0)`;
      flash(box, CLICK_SHOW_MS);
    }
    showTag(kind, label ? `${kind}: ${label}` : kind, x, y);
    act(kind, label);
  };

  // ── 오류 띠
  let lastError: { text: string; at: number } | null = null;
  let reporting = false;
  const showError = (message: string, source: string) => {
    if (stopped || reporting) return;
    const text = message || "알 수 없는 오류";
    if (IGNORED_ERROR_PATTERNS.some((pattern) => pattern.test(text))) return;
    const at = now();
    if (lastError && lastError.text === text && at - lastError.at < ERROR_REPEAT_MS) return;
    lastError = { text, at };
    reporting = true;
    try {
      const before = lastAction
        ? `바로 앞 동작: ${lastAction.kind}${lastAction.label ? ` ${lastAction.label}` : ""} (${((at - lastAction.at) / 1000).toFixed(1)}초 전)`
        : "";
      record("오류", truncateLabel(text, ERROR_LOG_MAX), [source, before].filter(Boolean).join(" · "));
      const rect = areaRect();
      errorsBox.style.width = `${Math.max(200, rect.width - 16)}px`;
      errorsBox.style.transform = `translate3d(${rect.left + 8}px, ${rect.top + 8}px, 0)`;
      const band = doc.createElement("div");
      band.className = "record-overlay__error";
      band.textContent = `오류: ${truncateLabel(text, ERROR_TEXT_MAX)}`;
      if (before) {
        const small = doc.createElement("small");
        small.textContent = before;
        band.appendChild(small);
      }
      errorsBox.appendChild(band);
      while (errorsBox.childElementCount > ERROR_BAND_MAX) errorsBox.firstElementChild?.remove();
      later(() => band.remove(), ERROR_SHOW_MS);
    } finally {
      reporting = false;
    }
  };

  // ── 키 표시
  const showKey = (label: string, target: EventTarget | null) => {
    const rect = areaRect();
    const key = doc.createElement("div");
    key.className = "record-overlay__key";
    key.textContent = `키: ${label}`;
    keysBox.appendChild(key);
    while (keysBox.childElementCount > 4) keysBox.firstElementChild?.remove();
    // 영역 오른쪽 아래 구석. 글자 폭을 재지 않으려고 오른쪽 끝에서 왼쪽으로 펼친다(translate -100%).
    keysBox.style.transform = `translate3d(${rect.right - 8}px, ${rect.bottom - 34}px, 0) translateX(-100%)`;
    later(() => key.remove(), KEY_SHOW_MS);
    act("키", label, describeTarget(target) || undefined);
  };

  // ── 리스너
  const listen = <K extends keyof WindowEventMap>(
    type: K,
    handler: (event: WindowEventMap[K]) => void,
    options: AddEventListenerOptions = { capture: true, passive: true }
  ) => {
    const wrapped = (event: Event) => {
      if (stopped) return;
      try {
        handler(event as WindowEventMap[K]);
      } catch {
        // 표시 층 오류가 화면 동작을 막지 않게 한다.
      }
    };
    win.addEventListener(type, wrapped, options);
    removers.push(() => win.removeEventListener(type, wrapped, options));
  };

  // 포인터 드래그(그리드 행 끌기 등 마우스로 하는 끌기)
  let drag: { x: number; y: number; from: string; moved: boolean } | null = null;
  let justDragged = false;
  listen("pointermove", (event) => {
    pointerAt = [event.clientX, event.clientY];
    if (drag) {
      if (!drag.moved && isDragDistance(event.clientX - drag.x, event.clientY - drag.y)) {
        drag.moved = true;
        dragPoints = [[drag.x, drag.y]];
      }
      if (drag.moved) addDragPoint(event.clientX, event.clientY);
    }
    schedulePaint();
  });
  listen("pointerdown", (event) => {
    pointerAt = [event.clientX, event.clientY];
    schedulePaint();
    if (event.button !== 0 || !event.isPrimary) return;
    drag = { x: event.clientX, y: event.clientY, from: describeTarget(event.target), moved: false };
  });
  listen("pointerup", (event) => {
    const current = drag;
    drag = null;
    if (!current?.moved) return;
    const to = describeTarget(doc.elementFromPoint(event.clientX, event.clientY));
    addDragPoint(event.clientX, event.clientY);
    schedulePaint();
    showTag("드래그", `드롭: ${to || "?"}`, event.clientX, event.clientY);
    act("드래그", `${current.from || "?"} → ${to || "?"}`);
    justDragged = true;
    later(() => {
      justDragged = false;
    }, 0);
    clearDragLine(CLICK_SHOW_MS);
  });
  listen("pointercancel", () => {
    // HTML5 끌기가 시작되면 pointercancel 이 온다 — 선은 dragstart 가 이어 받는다.
    if (drag && !html5) {
      drag = null;
      clearDragLine(0);
    }
  });
  listen("pointerout", (event) => {
    if (!event.relatedTarget) pointer.style.display = "none";
  });

  // HTML5 끌어 놓기
  let html5: { from: string } | null = null;
  const html5Point = (event: DragEvent): Point | null =>
    typeof event.clientX === "number" && (event.clientX !== 0 || event.clientY !== 0) ? [event.clientX, event.clientY] : null;
  listen("dragstart", (event) => {
    html5 = { from: describeTarget(event.target) };
    if (!dragPoints) {
      const point = html5Point(event) ?? (drag ? ([drag.x, drag.y] as Point) : null);
      dragPoints = point ? [point] : [];
    }
    drag = null;
    schedulePaint();
  });
  listen("dragover", (event) => {
    const point = html5Point(event);
    if (!html5 || !point) return;
    pointerAt = point;
    addDragPoint(point[0], point[1]);
    schedulePaint();
  });
  listen("drop", (event) => {
    if (!html5) return;
    const from = html5.from;
    html5 = null;
    const to = describeTarget(event.target);
    const point = html5Point(event) ?? pointerAt ?? [0, 0];
    showTag("드래그", `드롭: ${to || "?"}`, point[0], point[1]);
    act("드래그", `${from || "?"} → ${to || "?"}`);
    clearDragLine(CLICK_SHOW_MS);
  });
  listen("dragend", () => {
    if (!html5) return;
    act("드래그", `${html5.from || "?"} → 놓지 않음`);
    html5 = null;
    clearDragLine(0);
  });

  // 클릭·더블클릭(두 번째 click 의 detail 2)·오른쪽 클릭
  listen("click", (event) => {
    if (justDragged) return;
    const kind: RecordEventKind = event.detail >= 2 ? "더블클릭" : "클릭";
    let { clientX: x, clientY: y } = event;
    if (event.detail === 0 && x === 0 && y === 0) {
      // 키보드·프로그램(AI 도우미 등)이 누른 클릭 — 대상 가운데에 표시한다.
      const rect = asElement(event.target)?.getBoundingClientRect();
      if (rect) {
        x = rect.left + rect.width / 2;
        y = rect.top + rect.height / 2;
      }
    }
    showClick(kind, event.target, x, y);
  });
  listen("contextmenu", (event) => showClick("오른쪽 클릭", event.target, event.clientX, event.clientY));

  // 특수 키만 — 일반 글자는 보지 않는다(값도 읽지 않는다).
  listen("keydown", (event) => {
    const label = specialKeyLabel(event);
    if (label) showKey(label, event.target);
  });

  // 오류
  listen("error", (event) => {
    const errorEvent = event as ErrorEvent;
    if (!errorEvent.error && !errorEvent.message) return;
    showError(errorEvent.error ? errorMessageOf(errorEvent.error) : errorMessageOf(errorEvent.message), "스크립트 오류");
  }, { passive: true });
  listen("unhandledrejection", (event) => {
    showError(errorMessageOf((event as PromiseRejectionEvent).reason), "처리 안 된 Promise 거절");
  }, { passive: true });

  const originalConsoleError = console.error;
  const wrappedConsoleError = function (this: Console, ...args: unknown[]) {
    originalConsoleError.apply(this, args);
    if (!stopped) showError(consoleMessage(args), "console.error");
  };
  console.error = wrappedConsoleError;

  const seenNotifications = new Set<string>();
  const notificationState = notificationsStore.getState();
  for (const n of [...notificationState.notifications, ...notificationState.queue]) if (n.id) seenNotifications.add(n.id);
  const unsubscribeNotifications = notificationsStore.subscribe((state) => {
    for (const n of [...state.notifications, ...state.queue] as NotificationData[]) {
      if (!n.id || seenNotifications.has(n.id)) continue;
      seenNotifications.add(n.id);
      if (!ERROR_NOTIFICATION_COLORS.has(String(n.color ?? ""))) continue;
      const title = nodeText(n.title).trim();
      const message = nodeText(n.message).trim();
      showError(title && message && title !== message ? `${title}: ${message}` : title || message, "오류 알림");
    }
  });

  record("녹화 시작", "");

  return {
    events: () => events.map((e) => ({ ...e })),
    toText: (title) => formatRecordEvents(events, { title, startedAt }),
    stop() {
      if (stopped) return;
      record("녹화 끝", "");
      stopped = true;
      removers.forEach((remove) => remove());
      removers.length = 0;
      timers.forEach((id) => clearTimeout(id));
      timers.clear();
      if (frame) win.cancelAnimationFrame(frame);
      frame = 0;
      // 뒤에 다른 쪽이 감쌌으면 그쪽을 지우지 않는다(우리 감싸기는 stopped 로 아무 일도 안 한다).
      if (console.error === wrappedConsoleError) console.error = originalConsoleError;
      unsubscribeNotifications();
      root.remove();
    },
  };
}
