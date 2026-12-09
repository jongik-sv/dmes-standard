import { dialogLayer, inPlace, isVisible, markPress, openDialogs, placeBox, placeTitle, screenTitleOf } from "./auto-form";
import { aiDeniedText } from "./ai-denied";
import { isCopyButtonLabel } from "./button-kind";
import { particle } from "./josa";
import { screenMessages } from "./message-bus";
import type {
  ScreenExcelWork,
  ScreenAction,
  ScreenArrangeResult,
  ScreenButtonDescription,
  ScreenCellChange,
  ScreenColumnPlace,
  ScreenRowPlace,
  ScreenDescription,
  ScreenEntry,
  ScreenField,
  ScreenFormOps,
  ScreenGridChanges,
  ScreenGridHandle,
  ScreenPressResult,
  ScreenPressTarget,
  ScreenSearchHandle,
  ScreenSort,
  ScreenTreeHandle,
  ScreenTreeNode,
} from "./types";
import { isRealDate } from "./values";

/** 한 번에 체크하는 행 수와 돌려주는 체크 행 수 상한. */
const CHECK_ROWS_MAX = 50;
/** `rows()` 로 넘기는 행 수 상한. */
export const SCREEN_ROWS_MAX = 50_000;
/** moveRows 가 돌려주는 행 키 수. */
const MOVE_ROWS_ORDER_MAX = 50;
/** 한 번에 넣는 칸 수 상한. */
export const SCREEN_FILL_MAX = 500;
/** 조건 값이 화면에 반영되기를 기다리는 시간. */
const COMMIT_WAIT_MS = 500;
/** 대화 상자가 열리기를 기다리는 시간. */
const DIALOG_WAIT_MS = 3_000;
/** 조회했는데 아무 변화가 없다고 보는 시간. */
const NO_CHANGE_MS = 1_500;
/** 조회를 기다리는 한도. */
const SEARCH_WAIT_MS = 15_000;
/** 화면 설명에 싣는 트리 노드 수 상한. */
const TREE_NODES_MAX = 200;
/** 변화가 잦아들기를 기다리는 시간. */
const QUIET_MS = 150;
const STEP_MS = 25;
/** 단추를 누른 뒤 결과를 기다리는 한도. 확인 창에 대신 답하는 시간도 같다. */
const PRESS_WAIT_MS = 10_000;
/** 이 안에 단추가 막히지도 글이 뜨지도 않으면 결과 글이 없는 단추로 본다. */
const PRESS_QUIET_MS = 300;
/** 결과 글이 없는 단추를 기다리는 시간. */
const PRESS_NO_RESULT_MS = 1_500;
/** 처리 함수의 Promise 가 끝나고 이만큼 지나면 확인 창에 더 답하지 않는다(그 뒤 뜬 확인 창은 이 누름의 것이 아니다). */
const PRESS_ANSWER_AFTER_SETTLE_MS = 300;
/** 값을 넣은 뒤 화면이 다시 그려져 단추의 막힘이 풀리기를 기다리는 시간. */
const BUTTON_ENABLE_WAIT_MS = 1_000;
/** 행 추가 단추를 누른 뒤 행이 늘기를 기다리는 시간. */
const ADD_ROW_WAIT_MS = 1_500;
const DIALOG = '[aria-modal="true"]';
/** 누른 결과에 싣는 자리 알림 글 수와 글자 수. */
const PLACE_ALERTS_MAX = 5;
const PLACE_ALERT_TEXT_MAX = 300;
/** 빨간 색 이름 — Mantine Alert 는 색과 상관없이 role="alert" 라 색으로 오류만 고른다. */
const RED_COLOR = /red|danger|error/i;
/** 오류가 아닌 알림의 표지 — data-kind 값, data-testid·class 의 낱말(cron-mode-notice, …-count-warning, pb-notice). */
const NON_ERROR_MARK = /(?:^|[-_\s])(?:notice|info|warning|warn|success|hint)(?:$|[-_\s])/i;

export type ScreenSearchState = "완료" | "변화 없음" | "시간 초과";

export interface ScreenSearchResult {
  state: ScreenSearchState;
  grids: { gridId: string; count: number }[];
  limited: boolean;
}

export interface ScreenCommitResult {
  applied: ScreenCellChange[];
  skipped: { gridId: string; rowKey: string; column: string; reason: string }[];
  /** 화면에 이미 같은 값이 있어 넣을 것이 없던 칸. 못 넣은 것이 아니다(누르기를 막지 않는다). 없으면 없다. */
  unchanged?: { gridId: string; rowKey: string; column: string }[];
}

export interface ScreenArrangement {
  columns: string[];
  sort: ScreenSort[];
}

export interface ScreenGridMenuResult {
  gridId: string;
  shown: string[];
  hidden: string[];
  filters: string[];
  rowCount: number;
  /** 첫 조회 상한에 걸려 일부만 받은 화면. */
  limited?: boolean;
  filterRow?: boolean;
  autoSave?: boolean;
  rangeMode?: boolean;
  thisPageOnly?: boolean;
  /** 엑셀 작업 지시서로 내려받은 파일의 요약. */
  work?: ScreenExcelWork;
}

export interface ScreenSession {
  describe(): ScreenDescription | null;
  /** 대상 화면에서 저장 전에 고친 칸 수. */
  editedCount(): number;
  /** 목록의 저장 전 변경(행 단위, 걸러 숨은 행 포함). 셀 수 없는 목록이면 null. */
  gridChanges(gridId: unknown): ScreenGridChanges | null;
  setCond(values: unknown): Promise<Record<string, string>>;
  /**
   * 조회한다. 조회 영역이 여럿이면 이름(`"쿼리 결과"` 나 `{ place: "쿼리 결과" }`)으로 고른다 — 이름 없이 부르면 영역 이름을 알리며 던진다.
   * 영역 이름은 영역이 놓인 자리 이름이다(단추 place 와 같은 규칙). 숨은 영역은 고르지 않는다.
   */
  search(area?: unknown): Promise<ScreenSearchResult>;
  /**
   * search(area) 가 영역을 못 고르거나 창에 막혀 거절할 일이면 지금 던진다 — 조회는 하지 않는다.
   * 호출 쪽이 「저장하지 않은 변경」 카드를 띄우기 전에 부른다(13k K1).
   */
  checkSearch(area?: unknown): void;
  /** setCond 가 값을 넣기 전에 거절할 일(창에 막힘·없는 조건·읽기만 되는 칸·값 모양·날짜)이면 지금 던진다. 값은 넣지 않는다(13k 고침 1회 #4). */
  checkCond(values?: unknown): void;
  /** 조회 중이면 끝난 뒤의 행을 준다. 예약한 값(아직 넣지 않음)은 그 칸에 보이고 행의 `__pending` 에 열 키로 적는다. */
  rows(gridId?: unknown): Promise<{ rows: Record<string, unknown>[]; hidden: number; limited: boolean }>;
  /** 목록을 정렬한다(빈 배열 = 정렬 없음). 지금 열 순서와 정렬을 돌려준다. */
  sort(gridId: unknown, sort: unknown): Promise<ScreenArrangement>;
  /** 열을 옮긴다. 지금 열 순서와 정렬을 돌려준다. */
  moveColumns(gridId: unknown, columns: unknown, place: unknown): Promise<ScreenArrangement>;
  /** 행 순서를 바꾼다(저장 안 됨). 바뀐 뒤 보이는 행 키 순서(최대 50)를 돌려준다. */
  moveRows(gridId: unknown, rowKeys: unknown, place: unknown): Promise<{ order: string[] }>;
  /** 새로 쓰기를 시작한다 — 폼 이름이나 [신규]·[추가] 단추 이름. 값을 넣을 때 쓸 행 키를 준다. */
  newForm(name?: unknown): Promise<{ key: string | null; forms: { gridId: string; key: string | null }[]; grids: { gridId: string; count: number }[] }>;
  /** 목록의 행을 눌러 연다(상세가 있는 화면). 바뀐 목록 건수와 폼의 행 키를 준다. */
  openRow(gridId: unknown, rowKey: unknown): Promise<{ grids: { gridId: string; count: number }[]; forms: { gridId: string; key: string | null }[] }>;
  /**
   * 목록의 행을 더블클릭한다 — 사람처럼 행을 누른 뒤(누르는 처리가 있으면) 더블클릭 처리 함수를 부른다. 확인 카드 없이 한다.
   * 처리 함수가 띄운 글(경고 등)은 `messages` 로 준다. 듣는 동안 경고·안내는 창 대신 알림으로 뜬다. 확인 창은 답하지 않는다(사람 몫).
   * `stillValid`·`tabId` 는 글을 들을 탭이다(press 와 같다). 바뀐 목록 건수와 폼의 행 키를 준다.
   */
  doubleClickRow(
    gridId: unknown,
    rowKey: unknown,
    opts?: { tabId?: string; stillValid?: () => boolean },
  ): Promise<{ grids: { gridId: string; count: number }[]; forms: { gridId: string; key: string | null }[]; messages?: { type: string; text: string }[] }>;
  /** 목록의 행을 체크·체크 해제한다(저장 안 됨). `only` 면 나머지 체크를 푼다. 지금 체크한 행 키(최대 50)와 걸러져 숨은 체크 수를 준다. */
  checkRows(gridId: unknown, rowKeys: unknown, on: unknown, only?: unknown): Promise<{ checked: string[]; hiddenChecked: number; limited?: true }>;
  /**
   * 목록의 행을 트리 노드(폴더)로 끌어 놓은 것과 같다. 저장하지 않는다. `treeId` 를 비우면 첫 트리.
   * `rowCount` 는 화면이 알려 준 실제로 옮긴 행 수다. 화면이 알려 주지 않으면 넘긴 행 수.
   */
  dropRows(gridId: unknown, rowKeys: unknown, nodeId: unknown, treeId?: unknown): Promise<{ rowCount: number }>;
  /** 입력 폼에 고친 것이 남아 있을 수 있는가(저장한 뒤에도 참일 수 있다). */
  touched(): boolean;
  /**
   * 누른 단추의 일이 성공했다 — 그 단추에 묶인 입력 폼만 깨끗함으로 본다. 그 뒤 다시 고치면 touched 가 다시 참이 된다.
   * 단추 이름은 보지 않는다. 언제 부를지(성공 글을 알아본 확인 단추 등)는 부른 쪽이 정한다(최종 검토 2 G9).
   * aiOnly 면 사람이 손으로 고친 것이 없는 폼(handTouched 가 거짓)만 지운다. handTouched 가 없는 폼은 가를 수 없어 지우지 않는다
   * — 이름에 「저장」 이 없는 단추가 저장하지 않은 사람의 값을 잃지 않게.
   * 묶인 폼 = 단추를 품은 자리의 폼, 자리 제목이 place 와 같은 폼. 화면 위 도구 막대 단추면 대화 상자가 아닌 폼 전부.
   * el 은 누르기 전에 잡아 둔 단추 요소(누른 뒤 사라질 수 있다).
   */
  markClean(button: { el: HTMLElement | null; place: string }, opts?: { aiOnly?: boolean }): void;
  /**
   * 단추에 묶인 입력 폼(gridId) — markClean 과 같은 규칙. 단추를 품은 자리의 폼, 자리 제목이 place 와 같은 폼,
   * 화면 위 도구 막대 단추면 대화 상자가 아닌 폼 전부. el 은 누르기 전에 잡아 둔 단추 요소. 화면이 닫혔으면 [].
   */
  boundForms(button: { el: HTMLElement | null; place: string }): string[];
  /**
   * 단추를 품은 가장 안쪽 자리의 폼(gridId). 자리 제목이 없어도 같은 패널·대화 상자의 폼을 짝짓는다 — 확인 카드가 쓴다.
   * 단추가 어느 폼 자리에도 없으면 [].
   */
  formsAround(el: HTMLElement | null): string[];
  /** 트리의 모든 노드(접힌 노드 아래도 포함). */
  tree(treeId: unknown): ScreenTreeNode[];
  /** 트리 노드를 누른다. 바뀐 목록 건수와 폼의 행 키를 준다(openRow 와 같다). */
  selectNode(treeId: unknown, id: unknown): Promise<{ grids: { gridId: string; count: number }[]; forms: { gridId: string; key: string | null }[] }>;
  /** 트리 노드를 펼치거나 접는다. 바뀐 펼친 노드 목록을 준다. */
  expandNode(treeId: unknown, id: unknown, open: unknown): { expanded: string[] };
  /** 그리드 설정 메뉴의 일. 바뀐 상태를 준다. */
  gridMenu(gridId: unknown, command: unknown, arg?: unknown): Promise<ScreenGridMenuResult>;
  /** 조회 영역 설정 메뉴를 누른다. 창이나 확인 창은 사람이 답한다. */
  searchMenu(command: unknown): Promise<{ opened: boolean }>;
  /** 값 넣기를 예약한다. `commit` 때 넣는다. 예약한 칸에 같은 값을 다시 넣으면 예약을 늘리지 않는다. */
  fillCell(gridId: unknown, rowKey: unknown, column: unknown, value: unknown): { reserved: number };
  pending(): number;
  commit(): ScreenCommitResult;
  discard(): void;
  /** 되돌린다. `left` 는 되돌리지 못한 것(그 뒤 사람이 고쳤거나 화면에 없음). */
  undo(changes: readonly ScreenCellChange[]): { undone: number; left: ScreenCellChange[] };
  /** 지금 보이는 단추(막힌 것 포함, aiPress 「never」 뺌). */
  buttons(): ScreenButtonDescription[];
  /**
   * 이름(「저장」 또는 「저장 (컬럼 상세)」)·id 로 고른다. 없음·여럿·막힘이면 던진다.
   * `disabledOk` 면 막힌 단추도 준다 — 예약한 값이 그 단추를 켤 수 있어 값을 넣은 뒤 `waitButton` 으로 다시 본다.
   */
  findButton(name: unknown, opts?: { row?: unknown; disabledOk?: boolean }): ScreenAction;
  /** findButton 과 같되 막힌 단추면 화면이 다시 그려지기를 잠깐(1초) 기다린다. 그래도 막혀 있으면 막힘으로 던진다. */
  waitButton(name: unknown, opts?: { row?: unknown }): Promise<ScreenAction>;
  /**
   * 고른 행에 일하는 단추(target selected, [행삭제]·[행복사])가 지금 일할 행. 다른 단추는 null.
   * 고른 행이 없거나, 체크한 행이 있는데 고른 행이 그 가운데 없거나, 그 행이 든 목록·행을 알 수 없으면 던진다 — 카드에 보일 행과 처리 함수의 행이 어긋날 수 있다(13i).
   * findButton·waitButton·pressButton·newForm 도 같은 검사를 한다.
   */
  pressTarget(button: ScreenAction): ScreenPressTarget | null;
  /** 누르고 화면 글을 기다린다. confirmed 면 첫 확인 창 하나에 답한다(tabId 를 주면 그 탭이 띄운 창만). 한 번에 하나만 누른다. */
  pressButton(button: ScreenAction, opts: { confirmed: boolean; stillValid: () => boolean; waitMs?: number; tabId?: string }): Promise<ScreenPressResult>;
  /** 그 그리드가 놓인 GridPanel 의 [행추가]·[추가] 단추를 누른다. */
  addRow(gridId: unknown): Promise<{ added: boolean; rowCount: number }>;
}

export interface ScreenSessionDeps {
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /**
   * 화면을 만지면 안 되는 이유(대화 상자가 열려 있음 등). 없으면 null. `dialogs` 는 열려 있어도 되는 대화 상자 수.
   * `topPressable` 이 false 면 맨 위 창에 도우미가 누를 단추가 없다(알림 창 [확인] 은 탭 밖) — 사용자에게 창을 닫아 달라고 안내한다.
   */
  blocked?: (dialogs: number, opts?: { topPressable: boolean }) => string | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isThenable = (v: unknown): v is PromiseLike<unknown> => isRecord(v) && typeof v.then === "function";
const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * 단추를 누를 때 열려 있어도 되는 대화 상자 수. 단추를 품은 창이 열린 창 가운데 몇 번째인가다 — 겹쳐 뜬 창(퇴직 처리 위 받을 사람 검색)은
 * 몸통 밑에 나란히 붙어 서로 품지 않으므로 열린 순서로 센다. 품은 창이 보이지 않으면(닫히는 중 등) 품은 창 수로 센다.
 */
function dialogsAround(el: HTMLElement | null): number {
  const layer = dialogLayer(el);
  if (layer > 0) return layer;
  let n = 0;
  for (let at = el?.closest(DIALOG) ?? null; at; at = at.parentElement?.closest(DIALOG) ?? null) n += 1;
  return n;
}

/** 맨 위에 열린 대화 상자의 제목(이름이 없으면 「대화 상자」). 열린 것이 없으면 null. */
function topDialogTitle(): string | null {
  if (typeof document === "undefined") return null;
  const open = openDialogs();
  const top = open[open.length - 1];
  return top ? placeTitle(top) || "대화 상자" : null;
}

/** 글 조각을 띄어 이은 글 — 제목과 본문이 붙지 않게 한다. */
function spacedText(el: HTMLElement): string {
  const parts: string[] = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const t = (n.textContent ?? "").replace(/\s+/g, " ").trim();
    if (t) parts.push(t);
  }
  return parts.join(" ");
}

/**
 * role="alert" 요소가 오류 글인가.
 * - Mantine Alert 는 색과 상관없이 role="alert" 다 — 빨간(red·danger·error) 색만 오류다.
 * - 안내 상자(NoticeBox, data-tone)는 danger 만 오류다.
 * - data-kind 가 error·danger 면 오류, notice 등 안내 낱말이면 아니다.
 * - data-testid·class 에 notice·warning 같은 안내 표지가 있으면 아니다. 그 밖의 role="alert" 는 오류로 본다.
 */
function isErrorAlert(el: HTMLElement): boolean {
  if (el.matches(".mantine-Alert-root")) return RED_COLOR.test(el.getAttribute("style") ?? "");
  const tone = el.getAttribute("data-tone");
  if (tone !== null) return tone === "danger";
  const kind = el.getAttribute("data-kind");
  if (kind === "error" || kind === "danger") return true;
  if (kind !== null && NON_ERROR_MARK.test(kind)) return false;
  return !NON_ERROR_MARK.test(el.getAttribute("data-testid") ?? "") && !NON_ERROR_MARK.test(el.getAttribute("class") ?? "");
}

/** 자리 안에 보이는 오류 알림 글(입력 칸 오류 글·화면 오류 띠). 알림 안의 알림은 바깥 것 하나로 본다. 같은 글은 한 번. */
function placeAlerts(box: HTMLElement | null): string[] {
  const out = new Set<string>();
  if (!box?.isConnected) return [];
  const all = Array.from(box.querySelectorAll<HTMLElement>('[role="alert"]')).filter(isVisible);
  for (const el of all) {
    if (all.some((o) => o !== el && o.contains(el)) || !isErrorAlert(el)) continue;
    const text = spacedText(el);
    if (text) out.add(text.length > PLACE_ALERT_TEXT_MAX ? `${text.slice(0, PLACE_ALERT_TEXT_MAX)}…` : text);
  }
  return [...out];
}

/** 새로 쓰기 단추라도 확인이 필요한 단추는 newForm·addRow 가 누르지 않는다. */
function needsPress(a: ScreenAction): Error | null {
  return a.kind === "direct" ? null : new Error(`「${a.label}」는 확인이 필요한 단추입니다. press 로 누르세요.`);
}

/** 단추를 가리키는 이름 — 자리 제목이 있으면 「저장 (컬럼 상세)」. */
const fullName = (a: ScreenAction): string => (a.place ? `${a.label} (${a.place})` : a.label);

function describeButton(a: ScreenAction): ScreenButtonDescription | null {
  if (a.kind === "never") return null;
  return {
    id: a.id,
    label: a.label,
    place: a.place,
    kind: a.kind,
    disabled: a.disabled,
    ...(a.disabledBy ? { disabledBy: a.disabledBy } : {}),
    ...(a.row === undefined ? {} : { row: a.row }),
    ...(a.target === "selected" ? { acts: "고른 행에 일함" as const } : {}),
  };
}

/** 뿌리와 펼친 노드의 자식 — 화면에 보이는 노드. 부모가 먼저 나온다. */
function shownNodes(nodes: readonly ScreenTreeNode[]): ScreenTreeNode[] {
  const open = new Set<string>();
  const out: ScreenTreeNode[] = [];
  for (const n of nodes) {
    if (n.parentId !== null && !open.has(n.parentId)) continue;
    out.push(n);
    if (n.expanded) open.add(n.id);
  }
  return out;
}

/** 칸 값 비교 — 화면이 초안을 글자로 들고 있어도(1 과 "1", null 과 "") 같은 값으로 본다. */
export function sameCellValue(a: unknown, b: unknown): boolean {
  return a === b || String(a ?? "") === String(b ?? "");
}

function optionHint(f: ScreenField): string {
  const list = (f.options ?? []).slice(0, 30).map((o) => `${JSON.stringify(o.value)}(${o.label})`);
  return list.join(", ");
}

/**
 * 화면 머리 단추(자리 밖, 행 밖)의 이름이 등록된 다른 단추와 겹치면 화면 제목을 자리로 준다 —
 * 맞춤 레포트의 머리 [조회] 와 「쿼리 목록」 [조회] 가 「조회 (맞춤 레포트 조회)」·「조회 (쿼리 목록)」 으로 갈린다(13j J1).
 * 겹치지 않으면 그대로 "" 다. 겹침은 지금 그려진 단추(등록소 목록)로 센다 — 창 단추도 든다.
 * 그래서 같은 이름의 단추가 있는 창이 열린 동안에는 머리 단추 자리가 화면 제목으로 바뀐다(그동안 머리 단추는 누를 수 없다).
 */
function withHeaderPlaces(actions: readonly ScreenAction[]): readonly ScreenAction[] {
  const count = new Map<string, number>();
  for (const a of actions) if (a.kind !== "never") count.set(a.label, (count.get(a.label) ?? 0) + 1);
  if (![...count.values()].some((n) => n > 1)) return actions;
  return actions.map((a) => {
    if (a.place !== "" || a.row !== undefined || a.source === "body" || (count.get(a.label) ?? 0) < 2) return a;
    const el = a.el();
    const title = el && !inPlace(el) ? screenTitleOf(el) : "";
    // 본래 자리("")는 ownPlace 로 남긴다 — 확인 카드·저장 기억은 자리 없는 머리 단추로 본다(13j 고침 1회 #2).
    return title ? { ...a, place: title, ownPlace: "" } : a;
  });
}

/**
 * 화면 하나를 조작한다. `getEntry` 가 지금 등록된 것을 준다(화면이 닫히면 null).
 * 던지는 오류 문구는 AI 가 읽고 고칠 수 있게 쓸 수 있는 값을 함께 알린다.
 */
export function createScreenSession(registered: () => ScreenEntry | null, given: ScreenSessionDeps = {}): ScreenSession {
  /** 등록된 것 — 이름이 겹치는 머리 단추에는 화면 제목을 자리로 붙인다. */
  const getEntry = (): ScreenEntry | null => {
    const e = registered();
    return e?.actions ? { ...e, actions: withHeaderPlaces(e.actions) } : e;
  };
  /** 맨 위 대화 상자 안의 단추(누를 수 있는 것). 열린 창이 없으면 null. */
  const topActions = (): ScreenAction[] | null => {
    const top = openDialogs().at(-1);
    if (!top) return null;
    return (getEntry()?.actions ?? []).filter((a) => a.kind !== "never" && top.contains(a.el()));
  };
  // 막힘 글마다 맨 위 창에 누를 단추가 있는지 알린다 — 부르는 곳은 그대로 deps.blocked 를 쓴다.
  const deps: ScreenSessionDeps = {
    ...given,
    blocked: given.blocked && ((n) => given.blocked!(n, { topPressable: (topActions() ?? [null]).length > 0 })),
  };
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = deps.now ?? (() => Date.now());
  /** 예약한 값. after 는 칸이 받을 모양으로 고친 값(rows() 에 보인다). */
  let reserved: { gridId: string; grid: ScreenGridHandle; rowKey: string; column: string; value: unknown; after: unknown }[] = [];
  /** 누르는 중인 단추가 있다 — 확인 창에 답할 듣기가 겹치지 않게 한 번에 하나만 누른다. */
  let pressing = false;

  const entry = (): ScreenEntry => {
    const e = getEntry();
    if (!e) throw new Error("대상 화면이 닫혔거나 조회 조건·목록이 없는 화면입니다.");
    return e;
  };

  const guard = () => {
    const why = deps.blocked?.(0);
    if (why) throw new Error(why);
  };

  /** 값을 넣을 때 열려 있어도 되는 대화 상자 수. 대화 상자 안 목록은 그 창까지(목록의 layers). */
  const layersOf = (g: ScreenGridHandle | undefined): number => g?.form?.layers?.() ?? g?.layers?.() ?? (g?.form?.dialog() ? 1 : 0);

  /** 막고 있는 대화 상자가 있는가 — 안에 입력 폼이나 목록이 있는 맨 위 대화 상자는 막는 것으로 보지 않는다. */
  const asking = (): string | null => {
    const layers = Math.max(0, ...[...(getEntry()?.grids.values() ?? [])].filter((g) => !g.form || g.form.recordKey() !== null).map(layersOf));
    return deps.blocked?.(layers) ?? null;
  };

  /** 저장 전 지움 표시한 행 수 — 있을 때만, 걸러 숨은 행 포함(gridChanges 와 같다). 보이는 지움 표시 행은 목록에 남아 행 수에 든다(13i I2). */
  const deletedOf = (g: ScreenGridHandle): { deleted?: number } => {
    const n = g.changes?.().deleted ?? 0;
    return n > 0 ? { deleted: n } : {};
  };

  const places = () => {
    const grids = [...(getEntry()?.grids.entries() ?? [])];
    return {
      grids: grids.filter(([, g]) => !g.form).map(([gridId, g]) => ({ gridId, count: g.rowCount(), ...deletedOf(g) })),
      forms: grids.flatMap(([gridId, g]) => (g.form ? [{ gridId, key: g.form.recordKey() }] : [])),
    };
  };

  /** 화면 상태의 요약 — 바뀌었는지 볼 때 쓴다. */
  const stateOf = (skip?: string) =>
    [...(getEntry()?.grids.entries() ?? [])].filter(([k]) => k !== skip).map(([k, x]) => `${k}:${x.version()}:${x.form?.recordKey() ?? ""}:${x.form?.dialog() ? x.title() : ""}`).join("|");

  /** 화면이 바뀌고 잦아들기를 기다린다. 확인 창이 뜨면 던진다. */
  const settle = async (before: string, skip?: string): Promise<boolean> => {
    const startedAt = now();
    let last = before;
    let quietSince = startedAt;
    for (;;) {
      await sleep(STEP_MS);
      const s = stateOf(skip);
      const t = now();
      if (s !== last || anyLoading()) quietSince = t;
      last = s;
      // 입력 대화 상자가 막 열리는 중일 수 있어 조금 기다렸다 본다.
      if (asking() && t - quietSince >= QUIET_MS * 2) throw new Error("화면에 확인 창이나 도우미가 채울 수 없는 대화 상자가 떴습니다. 사용자에게 그 창에서 직접 하도록 안내하세요.");
      if (s !== before && t - quietSince >= QUIET_MS * 2) return true;
      if (s === before && t - quietSince >= NO_CHANGE_MS) return false;
      if (t - startedAt >= SEARCH_WAIT_MS) return s !== before;
    }
  };

  /** 입력 폼을 뺀 목록. */
  const listsOf = (grids: ScreenEntry["grids"]) => [...grids.entries()].filter(([, g]) => !g.form);

  const gridOf = (id: unknown): [string, ScreenGridHandle] => {
    const { grids } = entry();
    if (grids.size === 0) throw new Error("이 화면에는 지금 목록이 없습니다.");
    if (id === undefined || id === null || id === "") {
      const lists = listsOf(grids);
      if (lists.length === 1) return lists[0];
      throw new Error(`목록이 여러 개입니다. gridId 를 적으세요: ${[...grids.keys()].join(", ")}`);
    }
    const g = grids.get(String(id));
    if (!g) throw new Error(`없는 gridId 입니다: ${String(id)}. 쓸 수 있는 값: ${[...grids.keys()].join(", ")}`);
    return [String(id), g];
  };

  /**
   * 목록을 만질 수 있는가 — 그 목록을 품은 대화 상자 말고 다른 대화 상자가 열려 있으면 던진다.
   * 창이 열린 동안 뒤 화면 목록은 막히고 창 안 목록은 된다. 목록을 못 고르면(여럿·없음) gridOf 의 글을 그대로 던진다.
   */
  const gridGuard = (gridId: unknown) => {
    const [, g] = gridOf(gridId);
    const why = deps.blocked?.(layersOf(g));
    if (why) throw new Error(why);
  };

  /** 놓을 수 있는 트리가 있을 때만 `dropTo` 를 싣는다. */
  const dropToOf = (g: ScreenGridHandle): { dropTo?: string[] } => {
    const list = g.dropRows ? (g.dropTo?.() ?? []) : [];
    return list.length > 0 ? { dropTo: list } : {};
  };

  /** 대화 상자 안 목록이면 그 창 제목을 `place` 로 싣는다. */
  const placeOf = (g: ScreenGridHandle): { place?: string } => {
    const place = g.place?.() ?? "";
    return place ? { place } : {};
  };

  /** 정렬·열 이동 — 화면을 만질 수 있는지 보고, 안 되는 까닭과 쓸 수 있는 열을 알린다. */
  const arrange = async (gridId: unknown, run: (g: ScreenGridHandle) => ScreenArrangeResult | undefined): Promise<ScreenArrangement> => {
    gridGuard(gridId);
    if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 목록을 바꿀 수 없습니다.");
    gridGuard(gridId);
    const [, g] = gridOf(gridId);
    const r = run(g) ?? { ok: false, reason: "이 목록은 정렬과 열 순서를 바꿀 수 없습니다." };
    const columns = g.columns();
    if (!r.ok) throw new Error(`${r.reason} 지금 열: ${columns.map((c) => `${c.key}(${c.label})`).join(", ")}`);
    return { columns: columns.map((c) => c.key), sort: columns.flatMap((c) => (c.sort ? [{ column: c.key, dir: c.sort }] : [])) };
  };

  const treeOf = (id: unknown): [string, ScreenTreeHandle] => {
    const trees = entry().trees ?? new Map<string, ScreenTreeHandle>();
    if (trees.size === 0) throw new Error("이 화면에는 지금 트리가 없습니다.");
    if (id === undefined || id === null || id === "") {
      if (trees.size === 1) return [...trees.entries()][0];
      throw new Error(`트리가 여러 개입니다. treeId 를 적으세요: ${[...trees.keys()].join(", ")}`);
    }
    const t = trees.get(String(id));
    if (!t) throw new Error(`없는 treeId 입니다: ${String(id)}. 쓸 수 있는 값: ${[...trees.keys()].join(", ")}`);
    return [String(id), t];
  };

  const nodeOf = (t: ScreenTreeHandle, id: unknown): ScreenTreeNode => {
    if (typeof id !== "string" && typeof id !== "number") throw new Error("노드 id 를 글자로 적으세요.");
    const node = t.nodes().find((n) => n.id === String(id));
    if (!node) throw new Error(`트리에 없는 노드입니다: ${String(id)}. tree(treeId) 로 노드 id 를 확인하세요.`);
    return node;
  };

  /** 조건 키 → 그 칸을 가진 조회 영역. 앞 영역이 이긴다. */
  const fieldMap = (): Map<string, { area: ScreenSearchHandle; field: ScreenField }> => {
    const out = new Map<string, { area: ScreenSearchHandle; field: ScreenField }>();
    for (const area of entry().searches) {
      for (const field of area.fields()) if (!out.has(field.key)) out.set(field.key, { area, field });
    }
    return out;
  };

  const anyLoading = () => [...(getEntry()?.grids.values() ?? [])].some((g) => g.loading());

  /** 조회할 수 있는 영역과 이름 — 보이는 영역만. 이름은 자리 이름, 없으면 「조회 영역 N」, 겹치면 「이름#2」. */
  const searchAreas = (e: ScreenEntry): { area: ScreenSearchHandle; name: string }[] => {
    const used = new Map<string, number>();
    const shown = e.searches.filter((s) => s.canSearch() && (s.shown?.() ?? true));
    const named = (s: ScreenSearchHandle) => (s.place?.() ?? "").replace(/\s+/g, " ").trim();
    // 이름표 없는 영역이 하나뿐일 때만 화면 제목을 이름으로 쓴다 — 둘 이상이면 같은 제목이 겹치므로 「조회 영역 N」 이다(13k).
    const single = shown.filter((s) => !named(s)).length === 1;
    return shown.map((area, i) => {
      const title = single ? (area.screenTitle?.() ?? "").replace(/\s+/g, " ").trim() : "";
      const base = named(area) || title || `조회 영역 ${i + 1}`;
      const n = (used.get(base) ?? 0) + 1;
      used.set(base, n);
      return { area, name: n > 1 ? `${base}#${n}` : base };
    });
  };

  /** search(이름) 의 영역. 하나면 이름 없이 그 영역. 여럿인데 이름이 없거나 없는 이름이면 영역 이름을 알리며 던진다(13j J1). */
  const pickSearchArea = (which: unknown): ScreenSearchHandle => {
    const e = entry();
    const list = searchAreas(e);
    if (list.length === 0) {
      // 조회 영역은 있는데 모두 숨은 탭 안이다 — 사람도 그 탭을 열어야 조회한다(13j 고침 1회 #3a).
      if (e.searches.some((s) => s.canSearch())) throw new Error("조회 영역이 보이지 않습니다 — 그 탭을 먼저 여세요");
      throw new Error("이 화면에는 조회가 없습니다. 사용자가 직접 조회해야 합니다.");
    }
    const raw = isRecord(which) ? which.place : which;
    if (raw !== undefined && raw !== null && typeof raw !== "string") throw new Error('조회 영역은 search("이름") 이나 search({ place: "이름" }) 으로 고르세요.');
    const wanted = (raw ?? "").replace(/\s+/g, " ").trim();
    const names = list.map((x) => x.name).join(", ");
    if (!wanted) {
      if (list.length === 1) return list[0].area;
      throw new Error(`조회 영역이 둘 이상입니다: ${names} — search("<이름>") 로 고르세요`);
    }
    const hit = list.find((x) => x.name === wanted);
    if (!hit) {
      // 영역이 하나뿐이면 틀린 이름을 그 영역으로 받지는 않되, 이름 없이 부르라고 알린다(13k K2).
      if (list.length === 1) throw new Error(`없는 조회 영역입니다: ${wanted}. 이 화면의 조회 영역은 「${names}」 하나뿐입니다 — 이름 없이 search() 로 부르세요.`);
      throw new Error(`없는 조회 영역입니다: ${wanted}. 있는 영역: ${names}`);
    }
    return hit.area;
  };

  /** setCond 의 값 검사 — 값을 넣지 않고 거절할 일만 던진다. */
  const validateCond = (values: unknown): { map: ReturnType<typeof fieldMap>; wanted: Map<string, string> } => {
    if (!isRecord(values) || Object.keys(values).length === 0) throw new Error("setCond({키: 값}) 모양으로 부르세요.");
    const map = fieldMap();
    const wanted = new Map<string, string>();
    for (const [key, raw] of Object.entries(values)) {
    const f = map.get(key)?.field;
    if (!f) throw new Error(`없는 조건입니다: ${key}. 쓸 수 있는 조건: ${[...map.values()].map((x) => `${x.field.key}(${x.field.label})`).join(", ")}`);
    if (!f.settable) throw new Error(`조건 ${key}(${f.label})는 사용자가 직접 골라야 하는 칸입니다. 사용자에게 안내하세요.`);
    if (raw !== null && raw !== undefined && typeof raw !== "string" && typeof raw !== "number") {
      throw new Error(`조건 ${key} 의 값은 글자여야 합니다.`);
    }
    const value = raw === null || raw === undefined ? "" : String(raw);
    if (f.valueType === "date" && value !== "" && !isRealDate(value)) {
      throw new Error(`조건 ${key}(${f.label})는 있는 날짜를 YYYY-MM-DD 로 적으세요: ${JSON.stringify(value)}`);
    }
    wanted.set(key, value);
    }
    return { map, wanted };
  };

  /** 조회 중인 목록이 끝날 때까지 기다린다. 한도를 넘으면 false. */
  const waitIdle = async (limitMs: number): Promise<boolean> => {
    const until = now() + limitMs;
    while (anyLoading()) {
      if (now() >= until) return false;
      await sleep(STEP_MS);
    }
    return true;
  };

  const setOne = async (key: string, value: string) => {
    const found = fieldMap().get(key);
    if (!found) throw new Error(`없는 조건입니다: ${key}`);
    const { area, field } = found;
    const { options } = field;
    const choice = field.valueType === "select" || field.valueType === "radio";
    if (choice && value !== "" && !options?.length) {
      throw new Error(`조건 ${key}(${field.label})의 선택지를 아직 읽지 못했습니다. 잠시 뒤 다시 하거나 사용자에게 직접 고르라고 안내하세요.`);
    }
    if (options && options.length > 0 && !options.some((o) => o.value === value)) {
      throw new Error(`조건 ${key}(${field.label})에 없는 값입니다: ${JSON.stringify(value)}. 쓸 수 있는 값: ${optionHint(field)}`);
    }
    if (area.getValue(key) !== value) area.setValue(key, value);
    const until = now() + COMMIT_WAIT_MS;
    while (area.getValue(key) !== value && now() < until) await sleep(STEP_MS);
    // 값 하나로 화면이 조회를 시작했으면 끝난 뒤에 다음 칸을 넣는다.
    await sleep(STEP_MS);
    await waitIdle(SEARCH_WAIT_MS);
    const after = area.getValue(key);
    if (after !== value) {
      throw new Error(`조건 ${key}(${field.label})에 ${JSON.stringify(value)} 를 넣었지만 화면 값이 ${JSON.stringify(after ?? "")} 입니다.`);
    }
  };

  /** 단추를 누를 수 있는가 — 단추를 감싼 대화 상자 말고 다른 대화 상자가 열려 있으면 던진다. */
  const pressGuard = (b: ScreenAction) => {
    const why = deps.blocked?.(dialogsAround(b.el()));
    if (why) throw new Error(why);
  };

  /** 사람이 지금 누를 수 있는 자리의 단추인가 — 그 단추를 감싸지 않은 대화 상자가 열려 있으면 가려진 것이다. */
  const reachable = (a: ScreenAction): boolean => !deps.blocked?.(dialogsAround(a.el()));

  /**
   * 목록에 보일 단추. 대화 상자가 열려 있으면 맨 위 창 안의 단추만 — 뒤에 가린 단추는 사람도 누를 수 없다.
   * 맨 위 창에 단추가 없으면(알림 창 등) 비운다 — describe 의 blockedBy 가 창을 닫아 달라고 안내한다.
   * 창 막힘이 아닌데 누를 단추가 없으면 그대로 두고, 누를 때 막힘을 알린다.
   */
  const shownOf = (all: readonly ScreenAction[]): ScreenAction[] => {
    const open = all.filter(reachable);
    if (open.length === 0 && openDialogs().length > 0 && deps.blocked?.(0)) return [];
    return open.length > 0 ? open : [...all];
  };
  const shownActions = (): ScreenAction[] => shownOf((entry().actions ?? []).filter((a) => a.kind !== "never"));

  /** 맨 위 창에 누를 단추가 없어 막혔으면 그 글(사용자에게 창을 닫아 달라는 안내). */
  const blockedByOf = (): { blockedBy?: string } => {
    const mine = topActions();
    const why = mine && mine.length === 0 ? deps.blocked?.(0) : null;
    return why ? { blockedBy: why } : {};
  };

  /** 지금 그 단추가 막혀 있는가. 사라졌으면 막힘이 아니다(대화 상자가 닫힘 등). */
  const disabledNow = (id: string): boolean => getEntry()?.actions?.find((a) => a.id === id)?.disabled ?? false;

  /** 단추를 누른다. 사라졌거나 막혔으면 누르지 않고 AI 가 읽을 글로 던진다. */
  const runButton = (b: ScreenAction): unknown => {
    try {
      return b.run();
    } catch (e) {
      throw new Error(`단추 「${fullName(b)}」를 누르지 못했습니다: ${errorText(e)}. buttons() 로 다시 보세요.`);
    }
  };

  /** 막힌 단추를 고르면 던지는 글. 권한 때문이면 그렇게 알린다(13g A5). AI 권한 때문이면 사람에게 직접 누르라고 알린다(D48). */
  const blockedError = (name: string, by?: ScreenAction["disabledBy"]) =>
    new Error(
      by === "권한"
        ? `단추 「${name}」는 권한이 없어 누를 수 없습니다(막힘: 권한). 사용자에게 권한 때문에 누를 수 없다고 알리세요.`
        : by === "AI 권한"
          ? aiDeniedText(name)
          : `단추 「${name}」는 지금 누를 수 없습니다(막힘).`,
    );
  /** 권한 막힘(사람·AI) — 예약한 값을 넣어도, 다시 그려지기를 기다려도 풀리지 않는다. */
  const permBlocked = (b: ScreenAction): boolean => b.disabled && (b.disabledBy === "권한" || b.disabledBy === "AI 권한");

  /** 고른 행에 일하는 단추의 안내 — 체크로는 고르지 못한다. */
  const pickRowText = "이 단추는 목록에서 고른(연) 행에 일합니다 — 먼저 openRow 로 그 행을 고르세요. 체크는 이 단추에 쓰이지 않습니다.";

  /**
   * 고른 행에 일하는 단추(target selected)가 지금 일할 행 — pressTarget. 다른 단추는 null.
   * 목록은 단추와 같은 GridPanel 안의 목록 하나다(addRow 와 같은 규칙). 사람이 본 행과 처리 함수의 행이 어긋날 수 있으면 던진다(안전 쪽).
   */
  const selectedTarget = (b: ScreenAction): ScreenPressTarget | null => {
    if (b.target !== "selected") return null;
    const key = b.selectedRow?.() ?? null;
    if (key === null) throw new Error(`[${b.label}] ${particle(b.label, "은는")} 목록에서 고른(연) 행에 일합니다. 먼저 openRow 로 그 행을 고르세요. 체크는 이 단추에 쓰이지 않습니다.`);
    const panel = b.el()?.closest(".grid-panel") ?? null;
    const lists = panel ? listsOf(entry().grids).filter(([, g]) => g.el?.()?.closest(".grid-panel") === panel) : [];
    if (lists.length !== 1) throw new Error(`[${b.label}] ${particle(b.label, "이가")} 일할 목록을 알 수 없어 누르지 않습니다. 사용자에게 직접 누르라고 안내하세요.`);
    const [gridId, g] = lists[0];
    const rows = g.rows().rows;
    const keyOf = (r: Record<string, unknown>) => String(r.__key ?? r[g.rowKey] ?? "");
    const row = rows.find((r) => keyOf(r) === key);
    // 걸러 숨은 행·그리드에 없는 행 — 카드에 이름을 보일 수 없는데 처리 함수는 그 행에 일한다.
    if (!row) throw new Error(`[${b.label}] ${particle(b.label, "이가")} 일할 고른 행이 목록에 보이지 않습니다(걸러 숨었거나 없는 행). 필터를 풀거나 openRow 로 그 행을 다시 고르세요.`);
    // 체크한 행이 있으면 고른 행이 그 가운데 있어야 한다. 걸러 숨은 체크가 있으면 어긋나 있을 수 있다.
    const checked = rows.filter((r) => r.__checked === true).map(keyOf);
    const hidden = g.checkedHidden?.() ?? 0;
    if ((checked.length > 0 || hidden > 0) && (hidden > 0 || !checked.includes(key))) throw new Error(`체크한 행과 고른 행이 다릅니다 — openRow 로 [${b.label}] ${particle(b.label, "이가")} 일할 행을 고르고, 다른 행 체크는 checkRows(…, false) 로 푸세요.`);
    return { gridId, title: g.title(), rowKey: key, row: { __key: key, ...row } };
  };

  /** 단추가 체크 칸이 있는 목록 자리에 놓였는가 — 자리 없는 머리 단추는 아니다. */
  const onCheckableList = (a: ScreenAction): boolean =>
    [...(getEntry()?.grids.values() ?? [])].some((g) => !!g.checkRows && a.place !== "" && (g.title() === a.place || g.place?.() === a.place));

  /** 이름·id·행으로 단추 하나를 고른다(findButton). 막힘은 disabledOk 가 아니면 던진다. */
  const pickButton = (name: unknown, opts?: { row?: unknown; disabledOk?: boolean }): ScreenAction => {
    const wanted = typeof name === "string" ? name.replace(/\s+/g, " ").trim() : "";
    if (!wanted) throw new Error("누를 단추 이름을 글자로 적으세요. buttons() 로 이름을 보세요.");
    const all = (entry().actions ?? []).filter((a) => a.kind !== "never");
    const byId = all.filter((a) => a.id === wanted);
    let found = byId.length > 0 ? byId : all.filter((a) => a.label === wanted || fullName(a) === wanted);
    // 대화 상자가 열려 있으면 그 안의 단추를 고른다 — 대화 상자를 연 단추와 이름이 같아도 안의 것이다.
    // shown 이 all 보다 작으면 대화 상자 안 단추뿐이다(같은 목록에서 골라 같은 객체다).
    const shown = shownOf(all);
    // 맨 위 창에 누를 단추가 없으면(알림 창 등) 사용자에게 그 창을 닫아 달라는 안내로 막는다(13f-C).
    const stuck = shown.length === 0 ? blockedByOf().blockedBy : undefined;
    if (stuck) throw new Error(stuck);
    if (found.length > 0 && !found.some((a) => shown.includes(a))) {
      const names = [...new Set(shown.map(fullName))].slice(0, 10).map((x) => `「${x}」`).join(", ");
      throw new Error(`단추 「${wanted}」는 열린 대화 상자 뒤에 있어 지금 누를 수 없습니다. 대화 상자의 단추: ${names}. 대화 상자 일을 마치거나 닫은 뒤 누르세요.`);
    }
    found = found.filter((a) => shown.includes(a));
    const row = opts?.row;
    if (row !== undefined && row !== null && row !== "") {
      if (typeof row !== "string" && typeof row !== "number") throw new Error("row 에는 행 키(글자나 숫자)를 주세요. rows() 의 행 키입니다.");
      const inRows = found.filter((a) => a.row !== undefined);
      // 머리·본문 단추에 행을 주면 행으로 거르지 않고 까닭을 알린다. 그런 단추는 체크하거나 고른 행에 일한다.
      if (found.length > 0 && inRows.length === 0) {
        const names = [...new Set(found.map(fullName))].map((x) => `「${x}」`).join(", ");
        // 고른 행에 일하는 단추([행삭제]·[행복사])는 체크로 고르지 못한다 — openRow 만 알린다(13i).
        // 행에 일하는 단추만 행 안내를 붙인다 — 체크 칸이 있는 목록 자리의 단추. 폼·창의 [검색] 같은 단추는 까닭만 알린다(13k K3).
        const how = found.every((a) => a.target === "selected") ? ` ${pickRowText}` : found.some(onCheckableList) ? " 이 단추는 목록에서 체크하거나 고른 행에 일합니다 — 먼저 checkRows·openRow 로 행을 고르세요." : "";
        throw new Error(`단추 ${names}는 행 안의 단추가 아닙니다. row 없이 press 하세요.${how}`);
      }
      found = inRows.filter((a) => a.row === String(row));
      if (found.length === 0 && inRows.length > 0) {
        const keys = [...new Set(inRows.map((a) => a.row))].slice(0, 20).join(", ");
        throw new Error(`단추 「${wanted}」가 행 ${String(row)} 에 없습니다. 이 단추가 있는 행: ${keys}`);
      }
    }
    if (found.length === 0) throw new Error(`단추 「${wanted}」가 없습니다. buttons() 로 이름을 보세요.`);
    if (found.length > 1) {
      const names = [...new Set(found.map(fullName))].map((x) => `「${x}」`).join(", ");
      const rowHint = found.some((a) => a.row !== undefined) ? " 행 안의 단추면 {row: 행 키} 를 주세요." : "";
      throw new Error(`단추 「${wanted}」가 ${found.length}개입니다: ${names} 중 하나로 부르세요.${rowHint}`);
    }
    const b = found[0];
    // 권한 막힘(사람 권한이 먼저, 그다음 AI 권한)은 예약한 값을 넣어도 풀리지 않는다 — disabledOk 여도 바로 알린다.
    if (permBlocked(b)) throw blockedError(wanted, b.disabledBy);
    // 고른 행에 일하는 단추는 고른 행이 없어 막힌 것도 openRow 로 고르라고 알린다. 체크와 어긋나면 고르지 않는다(13i).
    selectedTarget(b);
    if (b.disabled && !opts?.disabledOk) throw blockedError(wanted, b.disabledBy);
    pressGuard(b);
    return b;
  };

  /** 단추에 묶인 폼 — markClean·확인 카드가 같이 쓴다(13h 고침 1회 #2). */
  const boundForms = (el: HTMLElement | null, place: string): string[] => {
    const page = el !== null && el.isConnected && !inPlace(el);
    return [...(getEntry()?.grids.entries() ?? [])].flatMap(([id, g]) => {
      const f = g.form;
      if (!f) return [];
      const box = f.box?.() ?? null;
      const mine = (el !== null && box !== null && box.contains(el)) || (place !== "" && g.title() === place) || (page && !f.dialog());
      return mine ? [id] : [];
    });
  };

  const startPress = () => {
    if (pressing) throw new Error("다른 단추를 누르는 중입니다.");
    pressing = true;
  };

  return {
    describe() {
      const e = getEntry();
      if (!e) return null;
      return {
        conditions: [...fieldMap().values()].map((x) => x.field),
        // search() 와 같게 보이는 영역만 센다(13j 고침 1회 #3a).
        ...(() => {
          const areas = searchAreas(e);
          return { canSearch: areas.length > 0, ...(areas.length > 1 ? { searchAreas: areas.map((x) => x.name) } : {}) };
        })(),
        grids: listsOf(e.grids).map(([gridId, g]) => {
          // 창이 열린 동안 뒤 화면 목록은 읽기만 된다 — 값 넣기·체크·순서·설정 메뉴·놓기를 내세우지 않는다(막힘과 같게).
          const open = !deps.blocked?.(layersOf(g));
          return {
            gridId,
            title: g.title(),
            ...placeOf(g),
            rowKey: g.rowKey,
            rowCount: g.rowCount(),
            columns: g.columns(),
            canFill: open && g.acceptsValues(),
            canReorder: open && !!g.moveRows,
            checkable: open && g.checkRows ? true : undefined,
            canDoubleClick: open && g.doubleClickRow ? true : undefined,
            checkedHidden: g.checkedHidden?.() || undefined,
            ...deletedOf(g),
            menu: open && g.menu ? { items: g.menu.items(), filters: g.menu.filters(), ...g.menu.state() } : undefined,
            ...(open ? dropToOf(g) : {}),
          };
        }),
        forms: [...e.grids.entries()].flatMap(([gridId, g]) => {
          if (!g.form) return [];
          const key = g.form.recordKey();
          const { fieldType } = g.form;
          // 창이 열린 동안 뒤 폼(또는 알림 아래 창의 폼)은 목록처럼 읽기만 — 칸 editable false, required 없음, 새로 쓰기 없음.
          const open = !deps.blocked?.(layersOf(g));
          return [
            {
              gridId,
              title: g.title(),
              key,
              canNew: open && g.form.canNew(),
              ...(g.editedCount() > 0 || g.form.touched?.() ? { edited: true } : {}),
              ...(g.form.toolbar?.() ? { toolbar: true } : {}),
              fields: g.columns().map((c) => {
                const { required, ...rest } = c;
                const field = { ...rest, value: key === null ? "" : String(g.getCell(key, c.key) ?? ""), type: fieldType(c.key) };
                return open ? { ...field, ...(required === undefined ? {} : { required }) } : { ...field, editable: false };
              }),
            },
          ];
        }),
        searchMenu: e.searches.map((s) => s.menu?.()?.items() ?? []).find((x) => x.length > 0) ?? [],
        newButtons: shownActions().filter((a) => a.startsNew && !a.disabled).map((a) => a.label),
        buttons: shownActions().flatMap((a) => describeButton(a) ?? []),
        ...blockedByOf(),
        limited: e.limited,
        trees: [...(e.trees ?? new Map<string, ScreenTreeHandle>()).entries()].map(([treeId, t]) => {
          const shown = shownNodes(t.nodes());
          return { treeId, title: t.title(), nodes: shown.slice(0, TREE_NODES_MAX), more: Math.max(0, shown.length - TREE_NODES_MAX) };
        }),
      };
    },

    editedCount() {
      let n = 0;
      for (const g of getEntry()?.grids.values() ?? []) n += g.editedCount();
      return n;
    },

    gridChanges(gridId) {
      const [, g] = gridOf(gridId);
      return g.changes?.() ?? null;
    },

    async setCond(values) {
      guard();
      const { map, wanted } = validateCond(values);
      // 기준 칸을 먼저 넣는다(기준 칸이 바뀌면 의존 칸이 비워진다).
      const done = new Set<string>();
      const order: string[] = [];
      const visit = (key: string) => {
        if (done.has(key) || !wanted.has(key)) return;
        done.add(key);
        const base = map.get(key)?.field.dependsOn;
        if (base) visit(base);
        order.push(key);
      };
      for (const key of wanted.keys()) visit(key);
      for (const key of order) await setOne(key, wanted.get(key) as string);
      return Object.fromEntries([...fieldMap().values()].map((x) => [x.field.key, x.field.value]));
    },

    checkSearch(which?: unknown) {
      guard();
      pickSearchArea(which);
      if (anyLoading()) throw new Error("이미 조회 중입니다. 잠시 뒤 다시 하세요.");
    },

    checkCond(values?: unknown) {
      guard();
      validateCond(values);
    },

    async search(which?: unknown) {
      guard();
      const area = pickSearchArea(which);
      if (anyLoading()) throw new Error("이미 조회 중입니다. 잠시 뒤 다시 하세요.");
      const versions = () => [...(getEntry()?.grids.entries() ?? [])].map(([id, g]) => `${id}:${g.version()}`).join("|");
      const before = versions();
      const startedAt = now();
      const until = startedAt + SEARCH_WAIT_MS;
      let promised: "none" | "wait" | "done" = "none";
      let failure: unknown = null;
      const returned = area.search();
      if (isThenable(returned)) {
        promised = "wait";
        returned.then(
          () => {
            promised = "done";
          },
          (e: unknown) => {
            failure = e ?? new Error("조회 실패");
            promised = "done";
          },
        );
      }
      const result = (state: ScreenSearchState): ScreenSearchResult => {
        const e = entry();
        return { state, grids: listsOf(e.grids).map(([gridId, g]) => ({ gridId, count: g.rowCount() })), limited: e.limited };
      };
      let changed = false;
      let last = before;
      let quietSince = startedAt;
      for (;;) {
        await sleep(STEP_MS);
        entry();
        if (failure) throw failure instanceof Error ? failure : new Error(String(failure));
        const t = now();
        const v = versions();
        const busy = anyLoading() || (promised as string) === "wait";
        if (busy) {
          changed = true;
          quietSince = t;
        } else if (v !== last) {
          changed = true;
          quietSince = t;
        }
        last = v;
        if (!busy && changed && t - quietSince >= QUIET_MS) return result("완료");
        if (!changed && t - startedAt >= NO_CHANGE_MS) return result("변화 없음");
        if (t >= until) return result("시간 초과");
      }
    },

    async rows(gridId) {
      if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 행을 읽을 수 없습니다.");
      const [, g] = gridOf(gridId);
      const n = g.rowCount();
      if (n > SCREEN_ROWS_MAX) throw new Error(`행이 ${n}건이라 다룰 수 없습니다(최대 ${SCREEN_ROWS_MAX}건). 조건을 좁혀 조회하세요.`);
      const raw = g.rows();
      // 행마다 행 키(__key)를 단다 — openRow·checkRows·fillCell 이 받는 값이다. 그리드가 준 __key(새 행 등)는 그대로 둔다(13h H5).
      const got = { ...raw, rows: raw.rows.map((row) => (row.__key !== undefined || row[g.rowKey] == null ? row : { __key: String(row[g.rowKey]), ...row })) };
      // 예약한 값을 보인다 — 같은 코드 안에서 다시 읽어도 넣을 값이 보여 같은 값을 다시 넣지 않는다(13g A3, #22).
      const mine = reserved.filter((x) => x.grid === g);
      if (mine.length === 0) return { ...got, limited: entry().limited };
      const rows = got.rows.map((row) => {
        const key = String(row.__key ?? row[g.rowKey] ?? "");
        const hits = mine.filter((x) => x.rowKey === key);
        if (hits.length === 0) return row;
        const out: Record<string, unknown> = { ...row };
        for (const x of hits) out[x.column] = x.after;
        return { ...out, __pending: [...new Set(hits.map((x) => x.column))] };
      });
      return { ...got, rows, limited: entry().limited };
    },

    async sort(gridId, sort) {
      const list = isRecord(sort) ? [sort] : sort;
      if (!Array.isArray(list)) throw new Error('sort(gridId, [{column: 열, dir: "asc" 또는 "desc"}]) 모양으로 부르세요. 정렬을 없애려면 [] 를 주세요.');
      const wanted = list.map((s: unknown): ScreenSort => {
        const dir = isRecord(s) ? (s.dir ?? "asc") : null;
        if (!isRecord(s) || typeof s.column !== "string" || (dir !== "asc" && dir !== "desc")) throw new Error('정렬은 {column: 열, dir: "asc" 또는 "desc"} 로 적으세요.');
        return { column: s.column, dir };
      });
      if (new Set(wanted.map((s) => s.column)).size !== wanted.length) throw new Error("같은 열을 두 번 적었습니다.");
      return arrange(gridId, (g) => g.setSort?.(wanted));
    },

    async moveColumns(gridId, columns, place) {
      const list: unknown = typeof columns === "string" ? [columns] : columns;
      if (!Array.isArray(list) || list.length === 0 || !list.every((c): c is string => typeof c === "string")) throw new Error("옮길 열의 key 를 배열로 적으세요.");
      if (new Set(list).size !== list.length) throw new Error("같은 열을 두 번 적었습니다.");
      let to: ScreenColumnPlace;
      if (place === "first" || place === "last") to = place;
      else if (isRecord(place) && typeof place.before === "string") to = { before: place.before };
      else if (isRecord(place) && typeof place.after === "string") to = { after: place.after };
      else throw new Error('자리는 "first", "last", {before: 열}, {after: 열} 가운데 하나로 적으세요.');
      const base = typeof to === "object" ? ("before" in to ? to.before : to.after) : null;
      if (base !== null && list.includes(base)) throw new Error("옮기는 열을 기준으로 쓸 수 없습니다.");
      return arrange(gridId, (g) => g.moveColumns?.(list, to));
    },

    async moveRows(gridId, rowKeys, place) {
      const list: unknown = typeof rowKeys === "string" ? [rowKeys] : rowKeys;
      if (!Array.isArray(list) || list.length === 0 || !list.every((c): c is string => typeof c === "string")) throw new Error("옮길 행의 키를 글자 배열로 적으세요.");
      if (new Set(list).size !== list.length) throw new Error("같은 행을 두 번 적었습니다.");
      let to: ScreenRowPlace;
      if (place === "first" || place === "last") to = place;
      else if (isRecord(place) && typeof place.before === "string") to = { before: place.before };
      else if (isRecord(place) && typeof place.after === "string") to = { after: place.after };
      else throw new Error('자리는 "first", "last", {before: 행 키}, {after: 행 키} 가운데 하나로 적으세요.');
      gridGuard(gridId);
      if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 행 순서를 바꿀 수 없습니다.");
      gridGuard(gridId);
      const [, g] = gridOf(gridId);
      const r = g.moveRows?.(list, to) ?? { ok: false, reason: "이 목록은 행 순서를 바꿀 수 없습니다." };
      if (!r.ok) throw new Error(r.reason);
      // 순서가 화면에 반영될 때까지 잠깐 기다린 뒤 읽는다.
      await sleep(QUIET_MS);
      return { order: g.rows().rows.slice(0, MOVE_ROWS_ORDER_MAX).map((row) => String(row.__key ?? row[g.rowKey] ?? "")) };
    },

    touched: () => [...(getEntry()?.grids.values() ?? [])].some((g) => g.form?.touched?.()),

    markClean({ el, place }, opts) {
      const mine = new Set(boundForms(el, place));
      for (const [id, g] of getEntry()?.grids.entries() ?? []) {
        if (!mine.has(id) || !g.form) continue;
        if (opts?.aiOnly && (g.form.handTouched?.() ?? true)) continue;
        g.form.markClean?.();
      }
    },

    boundForms: ({ el, place }) => boundForms(el, place),

    formsAround(el) {
      if (el === null || !el.isConnected) return [];
      const hits = [...(getEntry()?.grids ?? new Map<string, ScreenGridHandle>()).entries()].flatMap(([id, g]) => {
        const box = g.form?.box?.() ?? null;
        return box !== null && box.contains(el) ? [{ id, box }] : [];
      });
      // 바깥 자리(내용 패널 안의 목록 패널 등)가 아니라 단추에 가장 가까운 자리만.
      return hits.filter((a) => !hits.some((b) => b.box !== a.box && a.box.contains(b.box))).map((a) => a.id);
    },

    async gridMenu(gridId, command, arg) {
      gridGuard(gridId);
      if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 목록을 바꿀 수 없습니다.");
      gridGuard(gridId);
      const [id, g] = gridOf(gridId);
      const r = g.menu ? await g.menu.run(String(command), arg) : ({ ok: false, reason: "설정 메뉴가 없는 목록입니다." } as const);
      if (!r.ok) throw new Error(r.reason);
      await sleep(QUIET_MS);
      const columns = g.columns();
      return {
        gridId: id,
        shown: columns.filter((c) => !c.hidden).map((c) => c.key),
        hidden: columns.filter((c) => c.hidden).map((c) => c.key),
        filters: g.menu?.filters() ?? [],
        rowCount: g.rowCount(),
        ...(entry().limited ? { limited: true } : {}),
        ...g.menu?.state(),
        ...(r.ok && r.work ? { work: r.work } : {}),
      };
    },

    async searchMenu(command) {
      guard();
      const menu = entry().searches.map((s) => s.menu?.()).find((m) => m);
      if (!menu) throw new Error("조회 영역 설정이 없는 화면입니다.");
      const r = menu.run(String(command));
      if (!r.ok) throw new Error(r.reason);
      await sleep(QUIET_MS);
      return { opened: true };
    },

    async newForm(gridId) {
      guard();
      const button = (entry().actions ?? []).filter((a) => a.startsNew && !a.disabled);
      if (reserved.length > 0) throw new Error("값을 예약한 뒤에는 새로 쓰기를 시작할 수 없습니다. newForm 을 먼저 부르세요.");
      const forms = [...entry().grids.entries()].filter(([, g]) => g.form);
      const starters = forms.filter(([, g]) => g.form?.canNew());
      const name = gridId === undefined || gridId === null ? "" : String(gridId);
      // 이름 없이 부르면 빈 새로 쓰기 단추만 고른다 — [행복사]는 고른 행을 본뜬다. 이름을 바꾼 복사 단추도 표시(target selected)로 뺀다(13i 고침 1회 #4).
      const blank = button.filter((a) => !isCopyButtonLabel(a.label) && a.target !== "selected");
      const pressed = name === "" ? (starters.length === 0 && blank.length === 1 ? blank[0] : undefined) : button.find((a) => a.label === name);
      if (pressed) {
        const confirmFirst = needsPress(pressed);
        if (confirmFirst) throw confirmFirst;
        // [행복사] 는 고른 행을 본뜬다 — 고른 행이 없거나 체크와 어긋나면 누르지 않는다(13i).
        selectedTarget(pressed);
        const before = stateOf();
        pressed.run();
        if (!(await settle(before))) throw new Error(`[${pressed.label}]를 눌렀지만 화면이 바뀌지 않았습니다. 화면에 안내가 떴는지 사용자에게 봐 달라고 하세요.`);
        const p = places();
        const open = p.forms.filter((f) => f.key !== null);
        return { key: open.length === 1 ? open[0].key : null, ...p };
      }
      const names = [...starters.map(([id]) => id), ...button.map((a) => a.label)];
      const found = name === "" ? (forms.length === 1 && starters.length === 1 ? forms[0] : undefined) : forms.find(([id]) => id === name);
      if (!found || !found[1].form?.canNew()) {
        // 고를 새로 쓰기 단추가 AI 권한이 없어 빠졌으면 그렇게 알린다 — 막힌 단추라 위 목록에 없다(D48).
        const aiBlocked = (entry().actions ?? []).filter(
          (a) => a.startsNew && a.disabledBy === "AI 권한" && (name === "" ? !isCopyButtonLabel(a.label) && a.target !== "selected" : a.label === name),
        );
        if (aiBlocked.length === 1) throw blockedError(fullName(aiBlocked[0]), aiBlocked[0].disabledBy);
        throw new Error(names.length > 0 ? `누를 단추나 폼 이름을 적으세요: ${names.join(", ")}` : "지금은 새로 쓸 수 없습니다(누를 수 있는 [신규]·[추가] 단추가 없거나 권한이 없음).");
      }
      // 폼 새로 쓰기는 [신규] 를 거치지 않는다 — 빈 새로 쓰기 단추가 AI 권한으로만 막혔고 누를 수 있는 것이 없으면 시작하지 않는다(D48).
      const aiNew = (entry().actions ?? []).filter((a) => a.startsNew && a.disabledBy === "AI 권한" && !isCopyButtonLabel(a.label) && a.target !== "selected");
      if (aiNew.length > 0 && blank.length === 0) throw blockedError(fullName(aiNew[0]), aiNew[0].disabledBy);
      const [id, g] = found;
      const form = g.form as ScreenFormOps;
      const before = g.version();
      form.startNew();
      const until = now() + (form.dialog() ? DIALOG_WAIT_MS : COMMIT_WAIT_MS);
      const opened = (): string | null => {
        const cur = getEntry()?.grids.get(id);
        return cur?.form && (cur !== g || cur.version() !== before) ? cur.form.recordKey() : null;
      };
      const asked = () => deps.blocked?.(0) ?? null;
      while (opened() === null && now() < until) {
        await sleep(STEP_MS);
        if (!form.dialog() && asked()) break;
      }
      const key = opened();
      if (key === null || (!form.dialog() && asked())) {
        throw new Error(
          asked()
            ? "화면에 확인 창이 떴습니다(저장하지 않은 변경 등). 사용자에게 확인 창에 답한 뒤 다시 말해 달라고 안내하세요."
            : "새로 쓰기가 시작되지 않았습니다. 사용자에게 화면의 단추를 직접 누르라고 안내하세요.",
        );
      }
      return { key, ...places() };
    },

    async openRow(gridId, rowKey) {
      gridGuard(gridId);
      if (reserved.length > 0) throw new Error("값을 예약한 뒤에는 행을 열 수 없습니다. 먼저 열고 값을 넣으세요.");
      if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 행을 열 수 없습니다.");
      gridGuard(gridId);
      const [id, g] = gridOf(gridId);
      const before = stateOf(id);
      const r = g.openRow?.(String(rowKey)) ?? { ok: false, reason: "행을 눌러 여는 목록이 아닙니다." };
      if (!r.ok) throw new Error(r.reason);
      await settle(before, id);
      return places();
    },

    async doubleClickRow(gridId, rowKey, opts) {
      gridGuard(gridId);
      if (reserved.length > 0) throw new Error("값을 예약한 뒤에는 행을 더블클릭할 수 없습니다. 코드를 나누어 실행하세요 — 이 코드는 값 넣기로 끝내고, 다음 코드에서 doubleClickRow 를 부르세요.");
      if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 행을 더블클릭할 수 없습니다.");
      gridGuard(gridId);
      const [id, g] = gridOf(gridId);
      if (!g.doubleClickRow) throw new Error("행을 더블클릭해 일하는 목록이 아닙니다.");
      const key = String(rowKey);
      const before = stateOf();
      // 처리 함수가 띄운 경고를 듣는다 — 듣는 동안 경고·안내는 창이 아니라 알림으로 떠 다음 단계를 막지 않는다. 확인 창에는 답하지 않는다.
      const listener = screenMessages.listen({ confirm: false, until: Date.now() + SEARCH_WAIT_MS, stillValid: opts?.stillValid ?? (() => true), tabId: opts?.tabId });
      const heard = () => listener.take().map((m) => ({ type: m.type, text: m.text }));
      try {
        // 사람은 더블클릭 전에 행을 누른다(커서·강조가 그 행으로 옮겨 간다). 누른 뒤 화면이 다시 그려진 처리 함수로 더블클릭한다.
        if (g.openRow) {
          const clicked = g.openRow(key);
          if (!clicked.ok) throw new Error(clicked.reason);
          await sleep(STEP_MS * 2);
          gridGuard(gridId);
        }
        const cur = getEntry()?.grids.get(id);
        if (!cur?.doubleClickRow) throw new Error("행을 더블클릭해 일하는 목록이 아닙니다.");
        const r = cur.doubleClickRow(key);
        if (!r.ok) throw new Error(r.reason);
        try {
          await settle(before);
        } catch (e) {
          const said = heard().map((m) => m.text).join(" / ");
          throw new Error(said ? `${errorText(e)} 화면 글: ${said}` : errorText(e));
        }
        const messages = heard();
        return { ...places(), ...(messages.length > 0 ? { messages } : {}) };
      } finally {
        listener.stop();
      }
    },

    async checkRows(gridId, rowKeys, on, only) {
      gridGuard(gridId);
      const list: unknown = typeof rowKeys === "string" || typeof rowKeys === "number" ? [rowKeys] : rowKeys;
      if (!Array.isArray(list) || list.length === 0 || !list.every((k) => typeof k === "string" || typeof k === "number")) throw new Error("체크할 행 키를 배열로 적으세요.");
      if (list.length > CHECK_ROWS_MAX) throw new Error(`한 번에 ${CHECK_ROWS_MAX}행까지 체크할 수 있습니다.`);
      if (typeof on !== "boolean") throw new Error("checkRows(gridId, [행 키], true 또는 false) 모양으로 부르세요.");
      if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 행을 체크할 수 없습니다.");
      gridGuard(gridId);
      const [, g] = gridOf(gridId);
      const r = g.checkRows?.(list.map(String), on, only === true) ?? { ok: false, reason: "체크 칸이 없는 목록입니다." };
      if (!r.ok) throw new Error(r.reason);
      await sleep(STEP_MS);
      const checked = g
        .rows()
        .rows.filter((row) => row.__checked === true)
        .map((row) => String(row.__key ?? row[g.rowKey]));
      const hiddenChecked = g.checkedHidden?.() ?? 0;
      return { checked: checked.slice(0, CHECK_ROWS_MAX), hiddenChecked, ...(checked.length > CHECK_ROWS_MAX ? { limited: true as const } : {}) };
    },

    tree: (treeId) => treeOf(treeId)[1].nodes(),

    async selectNode(treeId, id) {
      guard();
      if (reserved.length > 0) throw new Error("값을 예약한 뒤에는 트리 노드를 고를 수 없습니다. 먼저 고르고 값을 넣으세요.");
      if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 트리 노드를 고를 수 없습니다.");
      guard();
      const [, t] = treeOf(treeId);
      const node = nodeOf(t, id);
      if (!t.select) throw new Error("노드를 골라 여는 트리가 아닙니다.");
      const before = stateOf();
      t.select(node.id);
      await settle(before);
      return places();
    },

    expandNode(treeId, id, open) {
      guard();
      if (typeof open !== "boolean") throw new Error("expandNode(treeId, 노드 id, true 또는 false) 로 부르세요. true 는 펼침, false 는 접음입니다.");
      const [, t] = treeOf(treeId);
      const node = nodeOf(t, id);
      if (!node.hasChildren) throw new Error(`하위 노드가 없어 펼칠 수 없습니다: ${node.id}(${node.label})`);
      if (!t.expand) throw new Error("펼침을 바꿀 수 없는 트리입니다.");
      return { expanded: t.expand(node.id, open) };
    },

    async dropRows(gridId, rowKeys, nodeId, treeId) {
      const list: unknown = typeof rowKeys === "string" || typeof rowKeys === "number" ? [rowKeys] : rowKeys;
      if (!Array.isArray(list) || list.length === 0 || !list.every((k) => (typeof k === "string" && k !== "") || typeof k === "number")) {
        throw new Error("옮길 행 키 값을 배열로 적으세요.");
      }
      const keys = list.map(String);
      if (new Set(keys).size !== keys.length) throw new Error("같은 행을 두 번 적었습니다.");
      if ((typeof nodeId !== "string" || nodeId === "") && typeof nodeId !== "number") throw new Error("놓을 트리 노드 id 를 글자로 적으세요.");
      if (treeId !== undefined && treeId !== null && (typeof treeId !== "string" || treeId === "")) throw new Error("treeId 는 화면 설명 dropTo 의 이름(글자)으로 적으세요.");
      gridGuard(gridId);
      if (reserved.length > 0) throw new Error("값을 예약한 뒤에는 행을 옮길 수 없습니다. 코드를 나누어 실행하세요.");
      if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 행을 옮길 수 없습니다.");
      gridGuard(gridId);
      const [, g] = gridOf(gridId);
      if (!g.dropRows) throw new Error("트리 폴더로 옮길 수 없는 목록입니다(화면 설명에 dropTo 가 있는 목록만 됩니다).");
      const r = await g.dropRows(keys, String(nodeId), typeof treeId === "string" ? treeId : undefined);
      if (!r.ok) throw new Error(r.reason);
      await sleep(QUIET_MS);
      return { rowCount: r.rowCount ?? keys.length };
    },

    fillCell(gridId, rowKey, column, value) {
      const [id, grid] = gridOf(gridId);
      // 고칠 수 없는 목록이면 같은 화면의 입력 폼으로 안내한다 — 목록 칸에 거듭 넣으려 하지 않게. 던질 때만 만든다.
      const toForm = () => {
        const titles = grid.form ? [] : [...new Set([...entry().grids.values()].filter((g) => g.form).map((g) => g.title()))];
        return titles.length > 0 ? ` 값은 입력 폼 ${titles.map((t) => `「${t}」`).join("·")}에 넣으세요.` : "";
      };
      // 창이 열린 동안 뒤 화면 목록·폼에는 넣지 않는다(commit 도 다시 본다) — 사람도 창 밖을 만질 수 없다.
      const why = deps.blocked?.(layersOf(grid));
      if (why) throw new Error(why);
      if (!grid.acceptsValues()) {
        const hint = toForm();
        throw new Error(hint ? `이 목록은 고칠 수 없습니다.${hint}` : "이 목록에는 값을 넣을 수 없습니다.");
      }
      if (reserved.length >= SCREEN_FILL_MAX) throw new Error(`한 번에 ${SCREEN_FILL_MAX}칸까지 넣을 수 있습니다.`);
      if (value !== null && !["string", "number", "boolean"].includes(typeof value)) throw new Error("칸에 넣을 값은 글자·숫자·참거짓·null 이어야 합니다.");
      const check = grid.checkCell(String(rowKey), String(column), value);
      if (!check.ok) {
        const fixedColumn = !grid.columns().some((c) => c.key === String(column) && c.editable);
        throw new Error(`칸에 넣을 수 없습니다(${String(rowKey)}, ${String(column)}): ${check.reason}${fixedColumn ? toForm() : ""}`);
      }
      // 예약한 칸에 같은 값을 다시 넣는 것은 할 일이 없다 — 예약을 늘리지 않는다(13g A3).
      const last = reserved.filter((x) => x.grid === grid && x.rowKey === String(rowKey) && x.column === String(column)).at(-1);
      if (last && sameCellValue(last.after, check.after)) return { reserved: reserved.length };
      reserved.push({ gridId: id, grid, rowKey: String(rowKey), column: String(column), value, after: check.after });
      return { reserved: reserved.length };
    },

    pending: () => reserved.length,

    commit() {
      const out: ScreenCommitResult = { applied: [], skipped: [] };
      const items = reserved;
      reserved = [];
      for (const { gridId, grid, rowKey, column, value } of items) {
        const skip = (reason: string) => out.skipped.push({ gridId, rowKey, column, reason });
        const why = deps.blocked?.(layersOf(grid));
        if (why) {
          skip(why);
          continue;
        }
        if (getEntry()?.grids.get(gridId) !== grid) {
          skip("목록이 닫혔습니다.");
          continue;
        }
        const check = grid.checkCell(rowKey, column, value);
        if (!check.ok) {
          skip(check.reason);
          continue;
        }
        // 이미 같은 값이면 넣을 것이 없을 뿐이다 — 못 넣은 칸(skipped)이 아니다(13g A3, #22).
        if (sameCellValue(check.before, check.after)) {
          (out.unchanged ??= []).push({ gridId, rowKey, column });
          continue;
        }
        if (!grid.setCell(rowKey, column, check.after)) {
          skip("화면이 값을 받지 않았습니다.");
          continue;
        }
        out.applied.push({ gridId, rowKey, column, columnLabel: check.columnLabel, before: check.before, after: check.after });
      }
      return out;
    },

    discard() {
      reserved = [];
    },

    buttons: () => shownActions().flatMap((a) => describeButton(a) ?? []),

    findButton: pickButton,

    pressTarget: selectedTarget,

    async waitButton(name, opts) {
      const until = now() + BUTTON_ENABLE_WAIT_MS;
      for (;;) {
        // 단추 객체는 그릴 때의 모습이다 — 매번 등록소에서 다시 고른다.
        const b = pickButton(name, { row: opts?.row, disabledOk: true });
        if (!b.disabled) return b;
        if (now() >= until) throw blockedError(fullName(b), b.disabledBy);
        await sleep(STEP_MS);
      }
    },

    async pressButton(button, { confirmed, stillValid, waitMs, tabId }) {
      if (button.kind === "never") throw new Error(`단추 「${fullName(button)}」는 도우미가 누를 수 없습니다.`);
      if (button.kind === "confirm" && !confirmed) throw new Error(`단추 「${fullName(button)}」는 사용자 확인 뒤에만 누를 수 있습니다.`);
      if (permBlocked(button)) throw blockedError(fullName(button), button.disabledBy);
      startPress();
      // 누르는 동안 폼 칸이 바뀌면 이 단추가 넣은 값이다(바로 누르는 단추이고 건을 여는 단추가 아니면) — 자동 폼이 고친 것으로 본다(13g A1).
      // 확인받고 누르는 단추([삭제]·[확정] 등) 뒤에 바뀐 값은 화면이 다시 읽은 값이라 전처럼 건 열기로 본다.
      const unmark = markPress(button.label, button.startsNew || button.kind !== "direct", button.action);
      try {
        entry();
        pressGuard(button);
        // 찾은 뒤 체크·고른 행이 바뀌었을 수 있다 — 누르기 바로 앞에서 지금 단추로 다시 본다(13i).
        selectedTarget(button);
        const limit = typeof waitMs === "number" && waitMs >= 0 ? Math.min(waitMs, PRESS_WAIT_MS) : PRESS_WAIT_MS;
        const startedAt = now();
        // 단추가 놓인 자리와 그 자리에 이미 있던 알림 — 누른 뒤 새로 뜬 오류 글만 결과에 싣는다. 대화 상자가 닫혀도 자리는 먼저 잡아 둔다.
        const buttonEl = button.el();
        const box = buttonEl ? placeBox(buttonEl) : null;
        // 글로 견준다 — 같은 글이 다시 그려져도(요소가 바뀌어도) 누르기 전에 있던 글이다(13f 수정 2a).
        const alertsBefore = new Set(placeAlerts(box));
        const newAlerts = () => placeAlerts(box).filter((text) => !alertsBefore.has(text));
        // 버스는 실제 시계로 본다. 누르기 전에 들어야 처리 함수가 바로 띄운 확인 창도 잡는다.
        const listener = screenMessages.listen({ confirm: confirmed, until: Date.now() + PRESS_WAIT_MS, stillValid, tabId });
        try {
          const returned = runButton(button);
          let settled = !isThenable(returned);
          let failure: string | null = null;
          if (isThenable(returned)) {
            returned.then(
              () => {
                settled = true;
              },
              (e: unknown) => {
                failure = errorText(e ?? "처리 실패");
                settled = true;
              },
            );
          }
          // 끝: (a) 결과 글이 오고 단추가 풀림 (b) 잠깐 사이 막히지도 글이 뜨지도 않으면 조금 더 본 뒤
          // (b') 대신 답한 확인 창 뒤 조용하면(막힘도 새 글도 없으면) 조금 더 본 뒤 (c) 한도.
          let sawBusy = false;
          let quiet: boolean | null = null;
          let seen = 0;
          let answeredAt: number | null = null;
          let settledAt: number | null = null;
          for (;;) {
            await sleep(STEP_MS);
            const t = now() - startedAt;
            const msgs = listener.take();
            const busy = !settled || disabledNow(button.id);
            if (busy) sawBusy = true;
            if (msgs.length > seen && msgs.some((m) => m.answered === "yes")) answeredAt = t;
            if (answeredAt !== null && busy) answeredAt = t;
            seen = msgs.length;
            // Promise 가 끝난 뒤 뜬 확인 창은 이 누름이 띄운 것이 아니다. Promise 가 없으면 버스 규칙(처음 하나·10초)만 따른다.
            if (isThenable(returned) && settled && settledAt === null) settledAt = t;
            if (settledAt !== null && t - settledAt >= PRESS_ANSWER_AFTER_SETTLE_MS) listener.stopAnswering();
            // 대신 답한 확인 창(answered 「yes」) 뒤에는 처리가 이어진다. 답하지 않았거나 사람에게 남긴(「shown」) 확인 창은 사람이 답할 몫이라 결과로 본다.
            const final = failure !== null || msgs.some((m) => m.type !== "confirm" || m.answered !== "yes");
            if (final && !busy) break;
            // 같은 자리에 새 오류 글이 떴고 처리 함수가 끝났으면 결과다 — 오류 뒤 막힌 채 남는 단추도 10초를 기다리지 않는다(13f 수정 3).
            if (settled && newAlerts().length > 0) break;
            if (quiet === null && t >= PRESS_QUIET_MS) quiet = !sawBusy && msgs.length === 0;
            if (quiet && !busy && t >= PRESS_NO_RESULT_MS) break;
            if (answeredAt !== null && !busy && t - answeredAt >= PRESS_NO_RESULT_MS) break;
            if (t >= limit) break;
          }
          const messages: ScreenPressResult["messages"] = listener.take().map((m) => ({ type: m.type, text: m.text, ...(m.answered ? { answered: m.answered } : {}) }));
          if (failure !== null) messages.push({ type: "error", text: `화면 처리 중 오류: ${failure}` });
          // 같은 자리에 새로 뜬 오류 글(「적용 시작 일시를 입력하세요」) — 창·토스트로 이미 온 똑같은 글은 빼고 alerts 로 따로 준다(13f A3).
          // 오류로 칠지는 부른 쪽이 정한다 — 성공 글이 있으면 성공이 이긴다(13f 수정 2c).
          const told = new Set(messages.map((m) => m.text.replace(/\s+/g, " ").trim()));
          const alerts = newAlerts().filter((text) => !told.has(text)).slice(0, PLACE_ALERTS_MAX);
          const dialog = topDialogTitle();
          return { pressed: true, messages, waited: now() - startedAt, ...places(), ...(dialog === null ? {} : { dialog }), ...(alerts.length > 0 ? { alerts } : {}) };
        } finally {
          listener.stop();
        }
      } finally {
        unmark();
        pressing = false;
      }
    },

    async addRow(gridId) {
      startPress();
      try {
        if (!(await waitIdle(SEARCH_WAIT_MS))) throw new Error("조회가 끝나지 않아 행을 더할 수 없습니다.");
        const [id, g] = gridOf(gridId);
        if (g.form) throw new Error(`${id} 는 입력 폼입니다. 새로 쓰려면 newForm 을 쓰세요.`);
        const panel = g.el?.()?.closest(".grid-panel") ?? null;
        // 그리드가 놓인 패널의 머리 단추만 — 바깥 패널의 [행추가] 는 다른 목록의 것이다. 빈 행을 더하므로 [행복사]는 뺀다.
        // 고른 행에 일하는 단추(target selected)는 이름이 새로 쓰기 같아도 뺀다 — copyButtonLabel 을 바꾼 [행복사] 등(13i 고침 1회 #4).
        const starters = panel
          ? (entry().actions ?? []).filter((a) => a.startsNew && !isCopyButtonLabel(a.label) && a.target !== "selected" && a.el()?.closest(".grid-panel") === panel)
          : [];
        const usable = starters.filter((a) => !a.disabled);
        if (usable.length === 0) {
          const aiBlocked = starters.find((a) => a.disabledBy === "AI 권한");
          if (aiBlocked) throw blockedError(fullName(aiBlocked), aiBlocked.disabledBy);
          throw new Error(starters.length > 0 ? `목록 ${id} 의 [${starters[0].label}] 단추가 지금 막혀 있습니다.` : `목록 ${id} 에는 행을 더하는 단추가 없습니다. buttons() 로 단추를 보세요.`);
        }
        if (usable.length > 1) throw new Error(`목록 ${id} 에 행을 더하는 단추가 여럿입니다: ${usable.map((a) => `「${a.label}」`).join(", ")}. press 로 하나를 누르세요.`);
        const button = usable[0];
        const confirmFirst = needsPress(button);
        if (confirmFirst) throw confirmFirst;
        pressGuard(button);
        const before = g.rowCount();
        const startedAt = now();
        const returned = runButton(button);
        // 처리 함수의 실패는 늘지 않은 행 수로 알린다.
        if (isThenable(returned)) returned.then(undefined, () => undefined);
        const count = () => (getEntry()?.grids.get(id) ?? g).rowCount();
        while (count() === before && now() - startedAt < ADD_ROW_WAIT_MS) await sleep(STEP_MS);
        const rowCount = count();
        return { added: rowCount > before, rowCount };
      } finally {
        pressing = false;
      }
    },

    undo(changes) {
      let undone = 0;
      const left: ScreenCellChange[] = [];
      for (const c of [...changes].reverse()) {
        const grid = getEntry()?.grids.get(c.gridId);
        // 그 사이 사람이 다시 고친 칸은 둔다.
        const stop = !!deps.blocked?.(layersOf(grid));
        if (!stop && grid && sameCellValue(grid.getCell(c.rowKey, c.column), c.after) && grid.setCell(c.rowKey, c.column, c.before)) undone += 1;
        else left.unshift(c);
      }
      return { undone, left };
    },
  };
}
