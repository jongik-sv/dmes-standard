import type { RunInSandboxOptions, SandboxResult } from "@dk-oasis/shared/code-sandbox";
import type { A2uiSurface } from "@dk-oasis/shared/chat-panel";
import { aiDeniedText, isLoadButton, type ScreenAction, type ScreenCellChange, type ScreenEntry, type ScreenGridDescription, type ScreenPressTarget, type ScreenSession } from "@dk-oasis/shared/screen-ops";
import { clipText } from "./agent-loop";
import { cardValue, isAutoFormKey, pressCardModel, pressCardModelText, pressCardSurface, type PressCardChecked, type PressCardGridEdit, type PressCardModel } from "./press-card";
import { RESULT_MAX, type ToolOutcome } from "./types";

/** 이보다 많이 바꾸면 먼저 묻는다. */
export const FILL_CONFIRM_OVER = 20;
/** 코드 글자 수 상한. */
const CODE_MAX = 20_000;

/** 이름별 호출 상한(격리 실행). */
const CALL_LIMITS = { search: 5, open: 2, sort: 10, moveColumns: 20, moveRows: 20, gridMenu: 20, searchMenu: 1, newForm: 3, openRow: 5, doubleClickRow: 20, checkRows: 20, fillCell: 500, tree: 10, selectNode: 10, expandNode: 30, dropRows: 20, buttons: 10, press: 20, addRow: 20 };

const FUNCTIONS = ["open", "setCond", "search", "rows", "sort", "moveColumns", "moveRows", "gridMenu", "searchMenu", "newForm", "openRow", "doubleClickRow", "checkRows", "fillCell", "tree", "selectNode", "expandNode", "dropRows", "buttons", "press", "addRow"] as const;

/** 확인한 카드와 누르는 순간의 카드가 다를 때 AI 와 사람에게 알리는 글. */
export const CARD_STALE_TEXT = "확인 뒤 화면이 바뀌어 누르지 않았습니다. 다시 확인을 받으세요";
/** [계속] 뒤 누르기 바로 앞에서 고른 행이 카드의 행과 다를 때(13i 고침 1회 #1). */
export const TARGET_MOVED_TEXT = "확인 뒤 고른 행이 바뀌어 누르지 않았습니다";
/** 고른 행 줄에 붙이는 행 상태 — 원본과 [행복사] 사본처럼 같은 이름의 행을 가른다. */
const TARGET_STATUS_TEXT: Record<string, string> = { inserted: "신규", updated: "바뀜", deleted: "지움 표시" };
/** 확인 뒤 탭이 바뀌었거나 가려졌거나 단추가 바뀌어 누르지 않았다. 코드 오류가 아니다 — 사람에게 알리고 다시 시킬지 묻게 한다. */
const SCREEN_MOVED_TEXT = "화면이 바뀌어 멈췄습니다. 누르지 않았습니다";
const SCREEN_MOVED_ASK = "이 사실을 사용자에게 알리고 다시 시킬지 물으세요. 같은 단추를 곧바로 다시 누르지 마세요.";
const SCREEN_MOVED_STATUS = "화면이 바뀌어 누르지 않았습니다";

/** 이 실행에서 [아니요] 를 누른 뒤의 조회·건 열기 — 다시 묻지 않고 이 글로 거절한다(13h H1). */
export const REFUSED_LOAD_TEXT = "사용자가 거절해 이 실행에서는 조회·건 열기를 하지 않았습니다. 다시 시도하지 말고 그대로 알리세요.";

/**
 * 저장한 단추를 바뀐 것 없이 다시 누를 때 — 카드는 늘 띄우고 맨 위에 경고를 붙인다(13h H2 고침 1회).
 * 바뀜 신호는 등록하지 않은 편집기·여러 칸을 한 번에 바꾼 손짓·등록하지 않은 창 칸을 놓칠 수 있어 건너뛰지 않는다.
 */
export const SAVE_AGAIN_CARD_TEXT = "바뀐 칸이 보이지 않습니다. 이미 저장했을 수 있습니다 — 다시 저장할 것이 없으면 [아니요]를 누르세요.";
/** 같은 때 AI 에게 알리는 글 — 결과 끝에 붙는다. */
export const SAVE_AGAIN_AI_TEXT = "바뀐 칸이 보이지 않아 카드에 경고를 붙였습니다. 사람이 직접 고친 것이 없으면 다시 누르지 마세요.";
/**
 * 단추의 본래 자리 — 화면 제목을 자리로 빌린 머리 단추(이름이 겹침)는 "" 다(13j 고침 1회 #2).
 * 어느 건에 일하는지·저장 기억은 이 자리로 본다. 같은 이름 단추가 생기고 없어져도 바뀌지 않는다.
 */
const ownPlace = (b: { place: string; ownPlace?: string }): string => b.ownPlace ?? b.place;
/** 저장한 단추를 알아보는 이름 — 이름과 본래 자리. */
const savedKey = (b: { label: string; place: string; ownPlace?: string }) => `${b.label}\n${ownPlace(b)}`;

/** 이 실행에서 [아니요] 를 누른 뒤의 불러오기·되돌리기 단추 — 단추 이름으로 알린다(action cancel 인 [주문 취소] 등, 13h 고침 1회 #4). */
const REFUSED_PRESS_TEXT = (label: string) => `사용자가 거절해 [${label}]을 누르지 않았습니다. 다시 시도하지 말고 그대로 알리세요.`;

/**
 * 값을 넣은 뒤 확인 카드를 만들기 전에 화면이 다시 그려지기를 기다리는 한 걸음과 최대 걸음 수.
 * 넣은 값은 화면이 다시 그린 뒤에야 목록 변경(고친 칸·●)으로 읽힌다. 카드가 두 번 같게 읽히면 멈춘다(최종 검토 2 G8).
 */
const CARD_SETTLE_MS = 100;
const CARD_SETTLE_STEPS = 10;

/** 확인 카드에 싣는 까닭 글자 수. */
const WHY_MAX = 200;

/** 저장 단추가 쓸 폼에 빈 필수 칸이 있을 때 — 카드를 띄우지 않고 AI 에게 돌려준다(13j J2). */
const EMPTY_REQUIRED_TEXT = (labels: readonly string[]) => `필수 칸이 비었습니다: ${labels.join(", ")} — 먼저 채우거나 사용자에게 물으세요`;

/** 그리드 설정 메뉴로 한 일을 보이는 글. */
const MENU_STATUS: Record<string, string> = { excel: "엑셀 출력", openSettings: "컬럼 설정 열기", reset: "설정 초기화" };
/** 엑셀 작업 지시서로 내려받은 결과 줄 — 「엑셀 출력(피벗 1·필터 1·수식 1)」. */
function excelWorkStatus(w: { pivots: unknown[]; filters: number; formulas: number; sorted: boolean; totalRow: boolean }): string {
  const parts = [w.pivots.length ? `피벗 ${w.pivots.length}` : "", w.filters ? `필터 ${w.filters}` : "", w.formulas ? `수식 ${w.formulas}` : "", w.sorted ? "정렬" : "", w.totalRow ? "합계 행" : ""].filter(Boolean);
  return parts.length ? `엑셀 출력(${parts.join("·")})` : "엑셀 출력";
}

/** 화면에만 넣는 단추([추가] 등)를 누른 뒤 결과에 붙이는 말. */
const ONLY_SCREEN_NOTE = (label: string) => `[${label}] 는 화면에만 넣는 단추입니다. 아직 저장하지 않았습니다. 저장까지 부탁받았으면 저장 단추를 누르세요.`;
/** 확인받고 누른 단추([행삭제] 등)가 그 자리 목록에 저장 전 변경만 늘렸을 때 붙이는 말(최종 검토 2 G2). */
const SCREEN_CHANGED_NOTE = (label: string) => `[${label}] 은 화면에서만 바꿨습니다. 아직 저장하지 않았습니다. 저장까지 부탁받았으면 저장 단추를 누르세요.`;
/** 확인 뒤 누른 단추에 완료 글을 알아보지 못했을 때 붙이는 말. 지시문(AiPanelPrompt)이 「완료 글을 알아보지 못했습니다」 를 가리킨다. */
const UNKNOWN_DONE_NOTE = (label: string) =>
  `[${label}] 을 눌렀지만 완료 글을 알아보지 못했습니다(됐을 수도 있음). 같은 단추를 다시 누르지 마세요. 목록을 다시 읽어 확인하거나 "눌렀고 완료 글은 없었다" 고 말하세요.`;
/** 다른 화면으로 옮기기만 하는 단추(「용어 관리에서 보기」) — 완료 글이 없는 것이 맞다. 「일괄 이동」·「위로 이동」 은 일을 해서 넣지 않는다. */
const NAV_LABEL = /\S에서 보기$/;

/** 일을 마쳤다는 말 — 「…되었습니다」·「…했습니다」·「3건 저장」. */
const DONE_VERB = /(되었|됐|했|하였)습니다|\d+\s*건\s*(저장|삭제|처리|등록|수정)/;
/** 저장이 끝났다는 글 — info 는 입력 안내일 수도 있어 이 말이 있어야 성공으로 본다. */
const SAVED_TEXT = new RegExp(`${DONE_VERB.source}|완료`);
/** 이 말이 있으면 성공 글처럼 보여도 성공이 아니다(「저장하지 못했습니다」). */
const NOT_SAVED_TEXT = /못|않|실패|미완료/;
/** 시키는 글(「완료하세요」) — 일을 마쳤다는 말이 함께 없으면 성공이 아니다. */
const ASK_TEXT = /하세요/;

/** 누른 결과가 저장 성공인가 — 오류·경고가 없고 success 글이나 「…되었습니다」 같은 info 글이 있다. 부정하는 글은 성공으로 보지 않는다. */
export function pressSaved(messages: readonly { type: string; text: string }[]): boolean {
  if (messages.some((m) => m.type === "error" || m.type === "warning")) return false;
  const told = messages.filter((m) => m.type === "info" || m.type === "success");
  if (told.some((m) => NOT_SAVED_TEXT.test(m.text) || (ASK_TEXT.test(m.text) && !DONE_VERB.test(m.text)))) return false;
  return told.some((m) => m.type === "success" || SAVED_TEXT.test(m.text));
}

/** 누른 단추를 한 일로 적는다. 같은 단추를 거듭 눌렀으면 「[행복사] 누름 ×2」. 처음 누른 차례대로. */
function pressedList(pressed: readonly string[]): string[] {
  const count = new Map<string, number>();
  for (const b of pressed) count.set(b, (count.get(b) ?? 0) + 1);
  return [...count].map(([b, n]) => (n > 1 ? `${b} 누름 ×${n}` : `${b} 누름`));
}

/** rows() 의 __status — 칸은 그대로인데 행만 바뀐 행을 카드에 적는 말. */
const ROW_STATUS_TEXT: Record<string, string> = { inserted: "추가", deleted: "삭제", updated: "바뀜" };

/** 목록 행의 키 — 아직 키가 없는 새 행은 그리드가 준 이름(__key). ● 표시와 값 넣기에 쓴다. */
const rowKeyOf = (g: ScreenGridDescription, r: Record<string, unknown>) => String(r.__key ?? r[g.rowKey] ?? "");

/** 숫자뿐인 값 — 순서·번호 칸이라 행 이름으로 쓰지 않는다(「00000010」, 13g A4). */
const NUMBER_ONLY = /^[\d\s.,-]+$/;
/** 이름 열 — 키가 「_NM」·「NAME」 으로 끝나거나 제목이 「…명」·「…이름」 인 열. 「설명」 은 이름이 아니다. */
const isNameColumn = (c: { key: string; label: string }) => {
  const label = c.label.replace(/\s*\*$/, "").trim();
  return /(^|_)(NM|NAME)$/i.test(c.key) || (/(명|이름)$/.test(label) && !/설명$/.test(label));
};
/** ID 같은 열 — 키가 「_ID」·「_CD」·「CODE」·「_NO」 로 끝나거나 제목에 「ID」·「코드」·「번호」 가 든 열. */
const isIdColumn = (c: { key: string; label: string }) => /(^|_)(ID|CD|CODE|NO)$/i.test(c.key) || /ID|코드|번호/.test(c.label);
/** 다시 불러오거나 되돌리기만 하는 단추 이름 — 확인 카드에 고치지 않은 열린 건을 싣지 않는다(13h H3b). */
const RELOAD_LABEL = /^(조회|검색|새로고침|취소|초기화)$/;
/** 단추 이름이 틀렸거나 여럿이라 못 고른 오류(findButton) — 이름을 고쳐 다시 누를 수 있다. */
const WRONG_NAME = /가 없습니다\. buttons\(\)|개입니다: |에 없습니다\. 이 단추가 있는 행|행 안의 단추가 아닙니다/;

/**
 * 확인 카드에 보일 행 이름. 화면이 만든 키(`__rowId` 등 「__」 로 시작하는 열)나 아직 키가 없는 새 행이면
 * 사람이 읽을 수 없으므로 첫 보이는 글 열의 값을 쓴다(숫자뿐인 순서 값은 건너뛴다). 이름 열이 있으면 「이름 · ID」.
 * 그 밖에는 행 키 그대로.
 */
export function rowName(g: ScreenGridDescription, r: Record<string, unknown>): string {
  const key = rowKeyOf(g, r);
  // 모든 행에 __key 가 붙는다(13h H5) — 그리드 키 칸과 같으면 사람이 읽을 수 있는 키다. 다르면 새 행 등의 숨은 이름이다.
  if (!g.rowKey.startsWith("__") && (r.__key === undefined || String(r.__key) === String(r[g.rowKey] ?? ""))) return key;
  // 숫자뿐인 값(순서 등)은 글 값이 없을 때만 쓴다 — 숨은 키(r-25-a)보다는 읽을 수 있다(13g fix 3).
  let numeric = "";
  let first = "";
  let named = "";
  let id = "";
  for (const c of g.columns) {
    if (c.hidden || c.type === "number" || c.type === "boolean" || c.key.startsWith("__")) continue;
    const v = cardValue(r[c.key], c.options);
    if (!v) continue;
    if (NUMBER_ONLY.test(v)) {
      numeric ||= v;
      continue;
    }
    first ||= v;
    if (!named && isNameColumn(c)) named = v;
    else if (!id && (c.key === g.rowKey || isIdColumn(c))) id = v;
  }
  // 이름 열(MENU_NM·「메뉴명」)이 있으면 「이름 · ID」 — 이름만으로는 겹칠 수 있다. ID 는 키 열·ID 같은 열, 없으면 첫 글 값(13h H3a, 고침 1회 #6).
  const tag = id || (first !== named ? first : "");
  if (named) return tag ? `${named} · ${tag}` : named;
  return first || numeric || key;
}

/**
 * 확인 카드를 건너뛰는 규칙 — 대화(채팅창) 하나 동안 이어진다.
 * 같은 작업 = 같은 화면(screenId)에서 같은 이름·본래 자리의 확인 단추 누르기, 또는 같은 화면에서 20칸 넘게 값 넣기.
 * 단추가 일할 행·건·값은 보지 않는다 — 같은 단추로 여러 건을 차례로 처리하는 반복을 한 번만 묻는다.
 * 저장하지 않은 변경이 사라지는 조회 확인은 기억하지 않는다(자동 처리만 건너뛴다). 다시 저장 경고가 붙는 카드는 건너뛰지 않는다.
 */
export interface ConfirmPolicy {
  /** [계속] 한 작업 열쇠. [아니요] 는 넣지 않는다. 새 대화에서 비운다. */
  approved: Set<string>;
  /** 자동 처리 — 확인 카드를 띄우지 않고 [계속] 한 것으로 한다. 기억에는 넣지 않는다. */
  auto: () => boolean;
  /** 묻지 않고 진행했다 — head 는 카드 첫 줄. */
  onSkipped?: (head: string, by: SkipReason) => void;
}

/** 확인 없이 진행한 까닭 — AI 에게 알리는 글. */
const SKIPPED_TEXT = { auto: "자동 처리", again: "이 대화에서 사용자가 확인한 같은 작업", picked: "사용자가 작은 화면에서 고른 값" } as const;
/** 확인 카드 없이 진행한 까닭. */
export type SkipReason = keyof typeof SKIPPED_TEXT;
/** 확인 카드에 넘기는 것 — remember 면 [계속] 한 작업을 다시 묻지 않는다는 안내를, surface 면 글 대신 그 작은 화면을 보인다. */
export interface ConfirmOptions {
  remember?: true;
  surface?: A2uiSurface;
}

/**
 * 작은 화면 답으로 확인을 갈음할 수 있는 카드인가 — AI 가 넣은 칸이 하나 이상이고 모두 사용자가 고른 값이며,
 * 고른 행·목록 변경·체크·경고가 없을 때만 참이다(사람이 보지 못한 것이 함께 저장되지 않게).
 */
export function pickCoversCard(m: PressCardModel, picked: ReadonlySet<string>): boolean {
  if (m.warning || m.target || m.grids.length > 0 || m.checked.length > 0) return false;
  const ai = m.forms.flatMap((f) => f.rows.filter((r) => r.ai));
  return ai.length > 0 && ai.every((r) => picked.has(r.value));
}
/** 자동 처리에서 다시 저장 경고가 붙을 [저장] — 묻지도 누르지도 않는다. */
const AUTO_SAVE_AGAIN_TEXT = (label: string) => `바뀐 칸이 보이지 않아 자동 처리라 누르지 않았습니다([${label}]). 이미 저장했을 수 있습니다 — 다시 누르지 말고 사용자에게 알리세요.`;

/** 질문 하나 동안 이어지는 것. */
export interface TurnState {
  /** 「고친 값」 확인을 받은 탭 — 탭마다 한 번만 묻는다. */
  editedConfirmed: Set<string>;
  /** 아직 묻지 않고 바꾼 칸 수 — 나누어 실행해도 합쳐서 센다. */
  filled: number;
  /** 앞 실행에서 「저장 안 됨」 으로 알린 칸 수(탭마다) — 폼 칸과 목록마다의 칸. 뒤 실행의 [저장] 이 저장하면 그렇게 알린다(13e W5). */
  unsaved: Map<string, UnsavedCells>;
}

/** 「저장 안 됨」 으로 알린 칸 — 폼(gridId)마다와 목록(gridId)마다의 칸 수. 저장됐는지는 묶음마다 따로 본다(13h H3c). */
export interface UnsavedCells {
  forms: Map<string, number>;
  grids: Map<string, number>;
}

export function newTurnState(): TurnState {
  return { editedConfirmed: new Set(), filled: 0, unsaved: new Map() };
}

export interface CodeRunnerDeps {
  runInSandbox: (code: string, opts: RunInSandboxOptions) => Promise<SandboxResult>;
  createSession: (getEntry: () => ScreenEntry | null) => ScreenSession;
  /** 지금 대상 화면에 등록된 것. */
  getEntry: () => ScreenEntry | null;
  /** 지금 대상 탭 id. */
  targetId: () => string;
  /** 대상 탭이 지금 보이는 탭인가 — 사람이 볼 수 없는 탭의 단추는 누르지 않는다. */
  isTargetActive: () => boolean;
  /** 대상 화면 이름(확인 카드 머리). */
  screenTitle?: () => string;
  /**
   * 이번 대화에서 AI 가 넣은 칸 — 탭 id → `${gridId}|${행 키}|${column}`. 폼의 행 키는 그 건의 키(recordKey)다.
   * 넣을 때 더하고 확인 카드에서 ● 로 보인다. 사람이 다른 건을 열면 키가 달라 ● 가 붙지 않는다. AI 가 다른 건을 열면 그 탭 것을 지운다.
   */
  aiFilled?: Map<string, Set<string>>;
  /**
   * 이번 대화에서 확인받고 누른 [저장] — 탭 id → 단추 이름·자리. 저장에 성공했거나 결과를 모를 때 기억한다.
   * 같은 단추를 바뀐 것 없이 다시 누르면 카드는 그대로 띄우고 맨 위에 경고를 붙인다. AI 에게도 알린다(13h H2 고침 1회, 최종 검토 2 G1).
   * 없으면 경고 없이 카드를 띄운다.
   */
  saved?: Map<string, Set<string>>;
  /** 사용자가 확인 카드에서 [계속] 한 단추를 눌렀다. at 은 확인한 시각. skipped 면 묻지 않고 누른 까닭이다. */
  onPressed?: (label: string, at: Date, skipped?: SkipReason) => void;
  /** 단추를 눌렀다(확인 여부와 상관없이 모두) — 도움말 따라 하기가 AI 가 누른 단추를 셀 때 쓴다. */
  onAnyPress?: (label: string) => void;
  /**
   * 지금 대상 화면의 설명(JSON) — 질문 첫머리에 붙는 것과 같은 글. 폼·행을 열거나 단추를 누른 코드의 결과에 다시 붙인다(13f A2).
   * 없으면 붙이지 않는다.
   */
  describe?: () => string | null;
  /** 기다린다 — 시험에서 바꾼다. 없으면 setTimeout. */
  sleep?: (ms: number) => Promise<void>;
  /** 화면을 열고 대상을 바꾼 뒤 화면 설명(JSON)을 준다. 실행이 끝나면 signal 로 멈춘다. */
  open: (pageId: string, signal: AbortSignal) => Promise<string | null>;
  /**
   * 사용자에게 묻는다. [멈춤]·실행 종료 때는 false 로 끝난다.
   * opts.remember 면 [계속] 한 작업을 이 대화에서 다시 묻지 않는다 — 카드에 그 안내를 붙인다.
   */
  confirm: (text: string, signal: AbortSignal, opts?: ConfirmOptions) => Promise<boolean>;
  /**
   * 이 질문이 작은 화면(A2UI) 답이면 사용자가 고르거나 넣은 값(보인 글과 원래 값). 그 값만 AI 가 넣은 확인 단추는 한 번 묻지 않고 누른다.
   * used 는 한 번 쓰면 참이 된다. 일반 질문이면 없다.
   */
  picked?: { values: ReadonlySet<string>; used: boolean };
  /** 확인을 건너뛰는 규칙(같은 작업 한 번만·자동 처리). 없으면 늘 묻는다. */
  confirmPolicy?: ConfirmPolicy;
  /** 같은 작업을 알아보는 화면 이름 — 탭을 닫고 다시 열어도 같게 pageId 를 준다. 없으면 탭 id. */
  screenId?: () => string;
  signal: AbortSignal;
  turn: TurnState;
  onPhase?: (phase: "code" | "search" | "confirm") => void;
  onStatus?: (text: string) => void;
  /** 칸을 바꿨다 — 되돌리기 목록에 올린다. */
  onChanges?: (changes: ScreenCellChange[]) => void;
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** `screen.open` 의 인자. 그 밖의 모양은 거절한다. */
function pageIdOf(v: unknown): string {
  if (typeof v !== "string" || !v.trim() || v.length > 100) throw new Error("open(pageId) 는 글자 pageId 하나를 받습니다.");
  return v.trim();
}

/**
 * AI 가 쓴 코드를 격리해 실행하고 화면 함수를 이어 준다. 값 넣기는 모아 두었다가 코드가 끝까지 성공했을 때만 넣는다.
 * 실행이 끝나면(시간 초과·멈춤 포함) 남은 화면 함수는 더 진행하지 않는다.
 */
export async function runScreenCode(code: string, deps: CodeRunnerDeps): Promise<ToolOutcome> {
  if (code.length > CODE_MAX) return { content: `코드가 너무 깁니다(최대 ${CODE_MAX}자).`, error: true };
  const ended = new AbortController();
  const stop = () => ended.abort();
  deps.signal.addEventListener("abort", stop, { once: true });
  const session = deps.createSession(() => (ended.signal.aborted ? null : deps.getEntry()));
  // 코드가 끝난 뒤에는 남은 화면 함수를 하나도 하지 않는다 — 확인받은 칸 수와 실제로 넣는 칸이 같다.
  let running = true;
  let screen: string | null | undefined;
  /** 화면 모양을 바꿨을 수 있는 일(폼·행 열기, 노드 고르기, 행 추가, 단추)을 했다 — 결과에 새 화면 설명을 붙인다. */
  let reshaped = false;
  let condCount = 0;
  let searched: string | null = null;
  let sorted = false;
  let moved = false;
  let rowsMoved = false;
  let checked = false;
  /** 이번 코드로 더블클릭한 행 수. */
  let doubleClicked = 0;
  let started = false;
  let dropped = false;
  const menus: string[] = [];
  const pressed: string[] = [];
  let rowsAdded = 0;
  let refused = false;
  /** 확인 뒤 화면이 바뀌어 누르지 않았다. */
  let screenChanged = false;
  const screenMoved = (detail?: string) => {
    screenChanged = true;
    return new Error(`${SCREEN_MOVED_TEXT}${detail ? `(${detail})` : ""}. ${SCREEN_MOVED_ASK}`);
  };
  /** 확인한 카드가 누르는 순간과 달라 누르지 않았다 — 상태 줄은 이미 알렸다. */
  let stale = false;

  /** [아니요] 뒤의 조회·열기 — 묻지 않고 거절한다(13h H1). */
  const refusedLoad = () => {
    if (refused) throw new Error(REFUSED_LOAD_TEXT);
  };

  /**
   * 조회·다른 건 열기 앞에서 묻는다. edited 는 목록·폼에 저장 전 변경이 있는지(조회가 지운다), touched 는 입력 폼에 고친 값이 남았는지(다른 건을 열면 사라진다).
   * 둘 다 걸리면 카드 하나에 둘 다 적는다(13h 고침 1회 #3). 탭마다 한 번만 묻고, 이 실행에서 [아니요] 를 눌렀으면 더 묻지 않고 거절한다.
   */
  const askLoad = async (what: { edited: boolean; touched: boolean }) => {
    refusedLoad();
    const tab = deps.targetId();
    const formTab = `${tab}:form`;
    const n = what.edited && !deps.turn.editedConfirmed.has(tab) ? session.editedCount() : 0;
    const touched = what.touched && !deps.turn.editedConfirmed.has(formTab) && session.touched();
    if (n === 0 && !touched) return;
    const text =
      n > 0 && touched
        ? `저장하지 않은 변경이 ${n}개 있고 입력 폼에도 저장하지 않은 값이 있습니다. 조회하거나 다른 건을 열면 사라질 수 있습니다. 계속할까요?`
        : n > 0
          ? `저장하지 않은 변경이 ${n}개 있습니다. 조회하면 고친 값이 사라질 수 있습니다. 계속할까요?`
          : "입력 폼에 저장하지 않은 값이 있으면 사라질 수 있습니다. 계속할까요?";
    // 저장하지 않은 값이 사라지는 일이라 같은 작업으로 기억하지 않는다 — 자동 처리만 건너뛴다.
    const yes = await askUser(text, null);
    deps.onPhase?.("code");
    if (!yes) {
      refused = true;
      throw new Error(
        n > 0
          ? "사용자가 확인 카드에서 [아니요]를 눌러 조회하지 않았습니다(저장하지 않은 값이 있음). 다시 시도하지 말고 그대로 알리세요."
          : "사용자가 확인 카드에서 [아니요]를 눌렀습니다(저장하지 않은 값이 있을 수 있음). 다시 시도하지 말고 그대로 알리세요.",
      );
    }
    if (n > 0) deps.turn.editedConfirmed.add(tab);
    if (touched) deps.turn.editedConfirmed.add(formTab);
  };
  /** 조회처럼 목록을 다시 읽는 일(setCond·search·selectNode). */
  const askEdited = () => askLoad({ edited: true, touched: true });
  /** 다른 건을 열기 전에(newForm·openRow) — 폼에 고친 것이 남아 있으면 한 번 묻는다. */
  const askTouched = () => askLoad({ edited: false, touched: true });

  /** 결과 끝에 붙이는 알림 — 실패한 코드에도 붙는다(누르기 앞에서 넣은 값). */
  const note: string[] = [];

  const screenKey = () => deps.screenId?.() ?? deps.targetId();
  /** 마지막 askUser 가 묻지 않고 넘긴 까닭 — 물었으면 null. */
  let lastSkipped: SkipReason | null = null;
  /**
   * 확인 카드로 묻는다. 자동 처리이거나 이 대화에서 [계속] 한 같은 작업(key)이면 묻지 않고 진행한 것으로 하고 채팅·AI 에 알린다.
   * key 가 null 이면 기억하지 않는 확인이다(자동 처리만 건너뛴다). [계속] 한 key 는 기억한다 — [아니요]·멈춤은 기억하지 않는다.
   */
  const askUser = async (text: string, key: string | null, surface?: A2uiSurface): Promise<boolean> => {
    const policy = deps.confirmPolicy;
    const by = policy?.auto() ? "auto" : key !== null && policy?.approved.has(key) ? "again" : null;
    lastSkipped = policy ? by : null;
    if (policy && by) {
      const head = text.split("\n")[0];
      policy.onSkipped?.(head, by);
      const told = `확인 카드 없이 진행했습니다(${SKIPPED_TEXT[by]}): ${head}`;
      if (!note.includes(told)) note.push(told);
      return true;
    }
    deps.onPhase?.("confirm");
    if (!policy || key === null) return surface ? deps.confirm(text, ended.signal, { surface }) : deps.confirm(text, ended.signal);
    const yes = await deps.confirm(text, ended.signal, { remember: true, ...(surface ? { surface } : {}) });
    if (yes && !ended.signal.aborted) policy.approved.add(key);
    return yes;
  };
  /**
   * 작은 화면 답을 이 카드의 확인으로 쓸 수 있으면 한 번 쓰고 참. 자동 처리면 쓰지 않는다(askUser 가 자동으로 넘긴다).
   * 확인 정책이 없는 실행(시험 등)에서도 같다.
   */
  const takePicked = (m: PressCardModel): boolean => {
    const picked = deps.picked;
    if (!picked || picked.used || deps.confirmPolicy?.auto() || !pickCoversCard(m, picked.values)) return false;
    picked.used = true;
    return true;
  };
  /** 작은 화면 답으로 묻지 않고 진행한다 — 채팅·AI 에 알린다. */
  const skipByPick = (text: string): true => {
    lastSkipped = "picked";
    const head = text.split("\n")[0];
    deps.confirmPolicy?.onSkipped?.(head, "picked");
    const told = `확인 카드 없이 진행했습니다(${SKIPPED_TEXT.picked}): ${head}`;
    if (!note.includes(told)) note.push(told);
    return true;
  };
  /** 「칸 N개를 바꿨습니다(저장 안 됨)」 줄 — 뒤이은 확인 단추가 저장하면 고쳐 쓴다. cells 는 폼·목록으로 나눈 칸 수. */
  const unsavedFills: { at: number; n: number; cells: UnsavedCells }[] = [];
  /** 넣은 칸 가운데 뒤이은 저장이 저장한 칸 수·저장 단추를 눌렀지만 완료 글이 없던 칸 수 — 한 일에 적는다. */
  let savedFills = 0;
  let pressedFills = 0;
  /** 이 실행의 탭 — 「저장 안 됨」 칸 수를 질문 상태에 남길 때 쓴다. */
  const runTab = deps.targetId();

  /**
   * 예약한 값을 넣는다. 합쳐서 20칸을 넘으면 먼저 묻는다.
   * 거절하거나 멈추면 하나도 넣지 않고 ok false. skipped 는 넣지 못한 칸 수, applied 는 넣은 칸 수(도구 칸 뺌), tools 는 넣은 도구 칸 수.
   */
  const flushPending = async (): Promise<{ ok: boolean; skipped: number; applied: number; tools?: number }> => {
    const n = session.pending();
    if (n === 0) return { ok: true, skipped: 0, applied: 0 };
    const total = deps.turn.filled + n;
    const ask = total > FILL_CONFIRM_OVER;
    let allowed = true;
    if (ask) {
      allowed = await askUser(`칸 ${n}개의 값을 바꿉니다${total > n ? `(묻지 않고 바꾼 ${total - n}개에 더해)` : ""}. 계속할까요?`, `fill\n${screenKey()}`);
      if (running) deps.onPhase?.("code");
    }
    if (deps.signal.aborted || ended.signal.aborted || !allowed) {
      session.discard();
      return { ok: false, skipped: 0, applied: 0 };
    }
    const { applied: all, skipped, unchanged = [] } = session.commit();
    deps.turn.filled = ask ? 0 : deps.turn.filled + all.length;
    if (all.length > 0) deps.onChanges?.(all);
    // 이미 같은 값인 칸은 넣을 것이 없었을 뿐이다 — 넣지 못한 칸이 아니라 누르기를 막지 않는다(13g A3).
    if (unchanged.length > 0) note.push(`칸 ${unchanged.length}개는 이미 같은 값이라 그대로 두었습니다.`);
    if (all.length === 0 && skipped.length === 0) return { ok: true, skipped: 0, applied: 0 };
    // 도구 폼(찾기 창 검색 줄 등) 칸은 저장할 값이 아니다 — 「저장 안 됨」·● 표시·조회 확인 되살리기에 넣지 않는다.
    const described = session.describe()?.forms ?? [];
    const toolIds = new Set(described.filter((f) => f.toolbar).map((f) => f.gridId));
    const applied = all.filter((c) => !toolIds.has(c.gridId));
    if (applied.length > 0) {
      const tab = deps.targetId();
      // 방금 넣은 값도 저장 전 값이다 — 다시 조회하려면 다시 묻는다.
      deps.turn.editedConfirmed.delete(tab);
      if (deps.aiFilled) {
        // 폼도 행 키(그 건의 키)를 붙인다 — 넣은 값은 그 건의 칸이 받았다(넣을 때 키가 같은지 본다).
        const marks = deps.aiFilled.get(tab) ?? new Set<string>();
        for (const c of applied) marks.add(`${c.gridId}|${c.rowKey}|${c.column}`);
        deps.aiFilled.set(tab, marks);
      }
    }
    if (all.length > applied.length) note.push(`도구 칸 ${all.length - applied.length}개를 채웠습니다(검색 등, 저장할 값 아님).`);
    // 넣은 칸이 없으면 「칸 0개를 바꿨습니다」 를 적지 않는다.
    if (applied.length === 0) {
      if (skipped.length > 0) {
        const list = skipped.slice(0, 5).map((s) => `${s.rowKey} ${s.column}: ${s.reason}`);
        note.push(`넣지 못한 칸 ${skipped.length}개 — ${list.join("; ")}`);
      }
      return { ok: true, skipped: skipped.length, applied: 0, tools: all.length };
    }
    // 뒤이은 확인 단추가 저장하면 이 줄을 고쳐 쓴다. 폼 칸과 목록 칸은 나눠 센다 — 저장됐는지 보는 길이 다르다.
    const formIds = new Set(described.map((f) => f.gridId));
    const cells: UnsavedCells = { forms: new Map(), grids: new Map() };
    for (const c of applied) {
      const group = formIds.has(c.gridId) ? cells.forms : cells.grids;
      group.set(c.gridId, (group.get(c.gridId) ?? 0) + 1);
    }
    unsavedFills.push({ at: note.length, n: applied.length, cells });
    note.push(`칸 ${applied.length}개를 바꿨습니다(저장 안 됨).`);
    if (skipped.length > 0) {
      const list = skipped.slice(0, 5).map((s) => `${s.rowKey} ${s.column}: ${s.reason}`);
      note.push(`넣지 못한 칸 ${skipped.length}개 — ${list.join("; ")}`);
    }
    return { ok: true, skipped: skipped.length, applied: applied.length };
  };

  /**
   * 확인 카드 글. 카드는 단추가 일하는 것만 싣는다. 폼은 단추와 같은 자리의 폼 — 단추를 품은 패널·대화 상자의 폼(제목이 없어도)과 제목이 같은 폼.
   * 자리 없는 머리 단추면 건이 열린 폼 전부(고치지 않았어도 — 삭제는 열린 건에 일한다)를 폼 이름·건 키와 함께 싣는다.
   * 다만 이름에 「저장」 이 든 단추는 고친 폼·AI 가 넣은 폼·단추를 품은 자리의 폼만 싣는다(13g A4).
   * 이때 값이 하나도 없는 자동 폼은 건이 아니라 뺀다(#35). 목록 머리의 도구 칸(목록 거르기·보기)은 고쳤어도 다른 자리 단추의 카드에 싣지 않는다(#17).
   * 같은 자리의 폼이 없는 본문 단추(셔틀 ◀▶ 등)와 자리가 있는데 같은 자리의 폼이 없는 단추는 고친 폼(AI 가 넣은 칸 포함)만(#34).
   * 목록은 같은 자리의 목록(없으면 전부) 가운데 저장 전 변경이 있는 것 — 저장이 쓰는 것보다 적게 보이지 않게 걸러 숨은 행도 센다.
   * 체크된 행도 싣는다 — 체크한 행에 일하는 단추가 사람이 잊은 체크까지 처리하지 않게.
   * 고른 행에 일하는 단추([행삭제]·[행복사])는 체크 대신 그 단추가 일할 고른 행을 싣는다. 고른 행이 없거나 체크와 어긋나면 세션이 던진다 — 카드를 띄우지 않는다(13i).
   * 확인 뒤에도 이 카드를 다시 만들어 견주므로, 카드를 보는 사이 고른 행이 바뀌면 누르지 않는다.
   */
  const pressCard = async (b: ScreenAction, why: string, warning?: string): Promise<{ text: string; same: string; model: PressCardModel; targetKey: string | null }> => {
    // 고른 행은 맨 먼저 한 번 읽는다 — 아래 await 사이에 바뀌면 카드 글이 아니라 누르기 앞 키 견주기(TARGET_MOVED_TEXT)가 잡는다.
    const picked = session.pressTarget(b);
    const place = ownPlace(b);
    const d = session.describe();
    const aiFilled = deps.aiFilled?.get(deps.targetId()) ?? new Set<string>();
    // 창 안 목록은 창 제목(place)이 단추 자리와 같아도 같은 자리다 — 창 안 [저장] 은 그 창 목록만 싣는다(13f-C).
    const samePlace = <T extends { title: string; place?: string }>(list: readonly T[]) => (place ? list.filter((x) => x.title === place || x.place === place) : []);
    const allForms = d?.forms ?? [];
    // 같은 자리 = 단추를 품은 패널·대화 상자의 폼(제목이 없어도), 그리고 제목이 같은 폼.
    const around = new Set(session.formsAround(b.el()));
    const placeForms = allForms.filter((f) => around.has(f.gridId) || (place !== "" && f.title === place));
    const touchedForm = (f: (typeof allForms)[number]) => f.edited || f.fields.some((c) => aiFilled.has(`${f.gridId}|${f.key}|${c.key}`));
    // 자리 없는 머리 단추는 어느 건에 일하는지 모른다 — 품은 자리(화면 바탕 폼 등)가 있어도 열린 건 전부에 더해 싣는다(빼지 않는다).
    const formHeads = !place && b.source !== "body";
    const openRecord = (f: (typeof allForms)[number]) => f.key !== null && (!isAutoFormKey(f.key) || f.fields.some((c) => cardValue(c.value, c.options) !== ""));
    const placeGrids = samePlace(d?.grids ?? []);
    const gridEdits: PressCardGridEdit[] = [];
    for (const g of placeGrids.length > 0 ? placeGrids : (d?.grids ?? [])) {
      let changes: ReturnType<ScreenSession["gridChanges"]>;
      let rows: Record<string, unknown>[];
      try {
        changes = session.gridChanges(g.gridId);
        if (changes && changes.inserted + changes.updated + changes.deleted === 0) continue;
        rows = (await session.rows(g.gridId)).rows;
      } catch {
        // 읽지 못한 목록도 빼지 않는다 — 사람이 모르는 변경을 저장하지 않게.
        gridEdits.push({ title: g.title, unreadable: true });
        continue;
      }
      const edited = rows.filter((r) => Array.isArray(r.__edited) && r.__edited.length > 0);
      const counts = changes ?? { inserted: 0, updated: edited.length, deleted: 0, hidden: 0 };
      if (counts.inserted + counts.updated + counts.deleted === 0) continue;
      const column = (key: string) => g.columns.find((c) => c.key === key);
      // 고친 칸이 있는 행은 칸마다 한 줄, 칸은 그대로인데 행 상태만 바뀐 행(셔틀로 넣은 행·지움 표시)은 행 이름 한 줄.
      const cells = rows.flatMap((r) => {
        const name = rowName(g, r);
        if (!Array.isArray(r.__edited) || r.__edited.length === 0) {
          const status = ROW_STATUS_TEXT[String(r.__status)];
          return status ? [`${name} (${status})`] : [];
        }
        const rowKey = rowKeyOf(g, r);
        // 처음 값을 알면 「이전 → 새」 로 싣는다(13h H3a) — 폴더 옮기기·순서 바꾸기에서 무엇이 무엇으로 바뀌는지 보인다.
        const was = isRecord(r.__was) ? r.__was : null;
        return (r.__edited as unknown[]).map((col) => {
          const key = String(col);
          const c = column(key);
          const mark = aiFilled.has(`${g.gridId}|${rowKey}|${key}`) ? " ●" : "";
          const now = cardValue(r[key], c?.options) || "(빈 값)";
          const value = was && Object.hasOwn(was, key) ? `${cardValue(was[key], c?.options) || "(빈 값)"} → ${now}` : now;
          return `${name} ${c?.label ?? key}: ${value}${mark}`;
        });
      });
      gridEdits.push({ title: g.title, inserted: counts.inserted, updated: counts.updated, deleted: counts.deleted, hidden: counts.hidden, cells });
    }
    // 다른 자리의 목록 도구 칸은 고쳤어도 이 단추가 쓰지 않는다 — 같은 자리의 폼일 때만 싣는다.
    // 목록 변경을 싣는 [저장] 은 그 변경을 저장한다 — 고치지도 AI 가 넣지도 않은 열린 건은 싣지 않는다(13g A4, #14).
    // 목록 변경이 없는 [저장] 과 [삭제] 등은 열린 건에 일할 수 있어 싣는다 — 표시 없이 채워진 폼을 카드에서 빠뜨리지 않게.
    const dropUntouched = b.label.includes("저장") && gridEdits.length > 0;
    // 이름이 불러오기·되돌리기인 단추([초기화]·[조회])는 열린 건에 일하지 않는다 — 사라질 수 있는 고친 건만 싣는다(13h H3b, b3).
    // 이름이 꼭 맞을 때만이다. action 만 cancel 인 단추([주문 취소])와 화면이 확인으로 정한 「… 등록」 단추는 건에 일할 수 있어 넓힌다.
    const loadsOnly = RELOAD_LABEL.test(b.label.replace(/\s+/g, " ").trim());
    const widened = (f: (typeof allForms)[number]) => !f.toolbar && ((!dropUntouched && !loadsOnly && openRecord(f)) || touchedForm(f));
    const forms = formHeads
      ? allForms.filter((f) => around.has(f.gridId) || widened(f))
      : placeForms.length > 0
        ? placeForms
        : allForms.filter((f) => !f.toolbar && touchedForm(f));
    // 고른 행에 일하는 단추 — 그 행의 이름. 목록 설명이 없으면 행 키 그대로.
    const pickedGrid = picked ? d?.grids.find((g) => g.gridId === picked.gridId) : undefined;
    let target: { title: string; name: string } | undefined;
    if (picked) {
      const name = pickedGrid ? rowName(pickedGrid, picked.row) : picked.rowKey;
      const status = TARGET_STATUS_TEXT[String(picked.row.__status ?? "")];
      // 이름이 같은 다른 행(원본과 [행복사] 사본 등)이 있으면 키를 붙인다. 행을 읽지 못하면 늘 붙인다.
      let twin = true;
      if (pickedGrid) {
        try {
          twin = (await session.rows(picked.gridId)).rows.some((r) => String(r.__key ?? "") !== picked.rowKey && rowName(pickedGrid, r) === name);
        } catch {
          twin = true;
        }
      }
      target = { title: picked.title, name: `${name}${status ? ` (${status})` : ""}${twin && pickedGrid ? ` [키 ${picked.rowKey}]` : ""}` };
    }
    // 체크가 남은 목록 — 같은 자리의 목록(없으면 체크 칸이 있는 목록 전부). 단추가 체크한 행에 일할 수 있어 싣는다. 고른 행에 일하는 단추는 읽지 않는다.
    const checkable = picked ? [] : (d?.grids ?? []).filter((g) => g.checkable);
    const placeChecks = samePlace(checkable);
    const checked: PressCardChecked[] = [];
    for (const g of placeChecks.length > 0 ? placeChecks : checkable) {
      try {
        const keys = (await session.rows(g.gridId)).rows.filter((r) => r.__checked === true).map((r) => rowName(g, r));
        const hidden = g.checkedHidden ?? 0;
        if (keys.length + hidden > 0) checked.push({ title: g.title, keys, hidden });
      } catch {
        // 읽지 못한 목록도 빼지 않는다 — 사람이 모르는 체크에 단추가 일하지 않게.
        checked.push({ title: g.title, unreadable: true });
      }
    }
    // 자리 이름이 없는 단추는 폼 이름·건 줄로 어느 건에 일하는지 보인다.
    const heads = formHeads || (!place && placeForms.length > 0);
    const model = pressCardModel({ screen: deps.screenTitle?.() ?? "", button: { ...b, place }, forms, formHeads: heads, aiFilled, gridEdits, checked, target, why, warning });
    // same 은 사람이 본 카드와 누르기 앞 카드를 견주는 열쇠 — 카드 화면은 글보다 많이 보이므로 모델 전체로 견준다.
    return { text: pressCardModelText(model), same: JSON.stringify(model), model, targetKey: picked?.rowKey ?? null };
  };

  /**
   * 저장한 [저장] 을 바뀐 것 없이 다시 누르려 하는가 — 그렇게 보일 때만 참이다(13h H2). 참이면 카드에 경고를 붙인다(건너뛰지 않는다).
   * 이번 대화에서 같은 탭의 같은 단추를 확인받고 눌러 오류 없이 끝났어야 한다(저장 성공이거나 결과를 모름, 최종 검토 2 G1·R-1)
   * — 등록되지 않은 화면 상태(직접 그린 편집기)를 놓치지 않게.
   * 폼은 자동 폼만 믿는다(화면이 준 폼은 dirty 를 늘 false 로 주기도 한다). 창이 열려 있으면 뒤 화면 폼이 설명에 오르지 않아 믿지 않는다.
   * 목록은 셀 수 있고 변경·체크가 없어야 한다.
   */
  const nothingToSave = async (b: ScreenAction): Promise<boolean> => {
    const tab = deps.targetId();
    if (!b.label.includes("저장") || !deps.saved?.get(tab)?.has(savedKey(b))) return false;
    const d = session.describe();
    if (!d || session.editedCount() > 0) return false;
    if (d.grids.some((g) => g.place) || d.forms.some((f) => f.gridId.startsWith("dialog"))) return false;
    const aiFilled = deps.aiFilled?.get(tab) ?? new Set<string>();
    const forms = d.forms.filter((f) => !f.toolbar && f.key !== null);
    if (forms.length === 0 && d.grids.length === 0) return false;
    for (const f of forms) {
      if (!isAutoFormKey(f.key) || f.edited || f.fields.some((c) => aiFilled.has(`${f.gridId}|${f.key}|${c.key}`))) return false;
    }
    for (const g of d.grids) {
      if (g.checkedHidden || [...aiFilled].some((m) => m.startsWith(`${g.gridId}|`))) return false;
      try {
        const ch = session.gridChanges(g.gridId);
        if (!ch || ch.inserted + ch.updated + ch.deleted > 0) return false;
        if (g.checkable && (await session.rows(g.gridId)).rows.some((r) => r.__checked === true)) return false;
      } catch {
        return false;
      }
    }
    return true;
  };

  /**
   * 확인받고 누른 [저장] 이 오류 없이 끝났다(성공이거나 결과를 모름, 최종 검토 2 G1) — 그 단추를 기억하고, 깨끗하게 읽히는 폼·목록의 ● 표시를 지운다.
   * 지우는 기준은 nothingToSave 와 같다. 고친 채로 읽히는 폼의 ● 는 둔다 — 그때는 다시 저장 경고도 걸리지 않는다.
   * 결과를 모르면(unknown) 자동 폼의 ● 만 지운다 — 화면이 준 폼은 고친 것을 늘 false 로 주기도 해 깨끗하다고 믿을 수 없다(재검토 3).
   */
  const rememberSaved = (b: { label: string; place: string }, unknown = false) => {
    const tab = deps.targetId();
    if (deps.saved) deps.saved.set(tab, (deps.saved.get(tab) ?? new Set<string>()).add(savedKey(b)));
    const marks = deps.aiFilled?.get(tab);
    if (!marks || marks.size === 0) return;
    const d = session.describe();
    for (const m of [...marks]) {
      const gridId = m.slice(0, m.indexOf("|"));
      const f = d?.forms.find((x) => x.gridId === gridId);
      if (f) {
        // 지금 열린 건의 표시만 — 다른 건의 표시는 그 건이 저장된 것이 아니다.
        if (!f.edited && f.key !== null && (!unknown || isAutoFormKey(f.key)) && m.startsWith(`${gridId}|${f.key}|`)) marks.delete(m);
        continue;
      }
      if (!d?.grids.some((g) => g.gridId === gridId)) continue;
      try {
        const ch = session.gridChanges(gridId);
        if (ch && ch.inserted + ch.updated + ch.deleted === 0) marks.delete(m);
      } catch {
        // 읽지 못하면 표시를 둔다 — 다음 카드에서 사람이 본다.
      }
    }
  };

  /**
   * 저장 단추가 쓸 폼(확인 카드와 같은 boundForms 짝)에서 비어 있는 필수 칸의 이름.
   * 넣을 수 있고(editable) 보이는 필수 칸만 센다. 도구 폼·열린 건이 없는 폼은 보지 않는다(13j J2).
   */
  const emptyRequired = (b: ScreenAction): string[] => {
    const bound = new Set(session.boundForms({ el: b.el(), place: ownPlace(b) }));
    if (bound.size === 0) return [];
    const out = new Set<string>();
    for (const f of session.describe()?.forms ?? []) {
      if (!bound.has(f.gridId) || f.key === null || f.toolbar) continue;
      for (const c of f.fields) if (c.required && c.editable !== false && !c.hidden && c.value.trim() === "") out.add(c.label || c.key);
    }
    return [...out];
  };

  /**
   * 단추 자리 목록(없으면 전부)의 저장 전 변경 수 — 목록마다. 읽지 못한 목록은 null 이다.
   * 확인받은 단추가 화면에서만 바꿨는지 누르기 전후로 견준다(최종 검토 2 G2).
   */
  const placeChanges = (place: string): Map<string, number | null> => {
    const grids = session.describe()?.grids ?? [];
    const same = place ? grids.filter((g) => g.title === place || g.place === place) : [];
    const out = new Map<string, number | null>();
    for (const g of same.length > 0 ? same : grids) {
      try {
        const ch = session.gridChanges(g.gridId);
        out.set(g.gridId, ch ? ch.inserted + ch.updated + ch.deleted : null);
      } catch {
        out.set(g.gridId, null);
      }
    }
    return out;
  };
  /** 누른 뒤 어느 자리 목록의 저장 전 변경이 늘었는가 — 앞뒤 모두 읽힌 목록만 본다. */
  const changesGrew = (before: Map<string, number | null>, place: string): boolean => {
    for (const [gridId, n] of placeChanges(place)) {
      const was = before.get(gridId);
      if (n !== null && was !== undefined && was !== null && n > was) return true;
    }
    return false;
  };

  /**
   * 고른 행에 일하는 단추([행삭제]·[행복사])를 누른 뒤 그 행이 어떻게 됐는지 — 지움 표시가 붙었거나 목록에서 빠졌으면 알린다(13i I2).
   * 지움 표시 행은 저장 전이라 목록에 남아 행 수로는 알 수 없다. 바뀌지 않았거나 읽지 못하면 null.
   */
  const targetNote = async (label: string, picked: ScreenPressTarget): Promise<string | null> => {
    let rows: Record<string, unknown>[];
    try {
      rows = (await session.rows(picked.gridId)).rows;
    } catch {
      return null;
    }
    const g = session.describe()?.grids.find((x) => x.gridId === picked.gridId);
    const name = g ? rowName(g, picked.row) : picked.rowKey;
    const now = rows.find((r) => String(r.__key ?? "") === picked.rowKey);
    if (!now) return `[${label}] 뒤 고른 행 「${name}」 이 목록에서 빠졌습니다(저장 전).`;
    if (now.__deleted === true && picked.row.__deleted !== true) return `[${label}] 뒤 고른 행 「${name}」 에 지움 표시가 붙었습니다(rows() 의 __deleted). 저장 전이라 목록에 남아 있습니다.`;
    return null;
  };

  /** 다른 건을 열면 그 탭의 ● 표시를 지운다 — 같은 칸 이름이라도 다른 건의 값이다. */
  const forgetFilled = () => deps.aiFilled?.delete(deps.targetId());

  /** 건이 열린 폼(도구 폼 뺌)의 지금 값 — 폼마다 제목·건 키와 칸 값. */
  const formValues = () =>
    new Map((session.describe()?.forms ?? []).filter((f) => !f.toolbar && f.key !== null).map((f) => [f.gridId, { title: f.title, key: f.key, values: new Map(f.fields.map((c) => [c.key, c.value])) }]));
  /**
   * AI 가 바로 누른 단추([상세에 적용]·찾기 창 [확인])가 같은 건의 폼 칸을 채웠으면 AI 가 넣은 칸으로 ● 를 붙인다(13g A1).
   * 건 키가 바뀐 폼(다른 건이 열림)·제목이 바뀐 폼(앞에 패널이 생겨 번호가 밀림)·전에 없던 칸·비운 칸은 붙이지 않는다.
   */
  const markApplied = (before: ReturnType<typeof formValues>) => {
    if (!deps.aiFilled) return;
    const tab = deps.targetId();
    const marks = deps.aiFilled.get(tab) ?? new Set<string>();
    for (const [gridId, now] of formValues()) {
      const was = before.get(gridId);
      if (!was || was.key !== now.key || was.title !== now.title) continue;
      for (const [column, value] of now.values) if (value !== "" && was.values.has(column) && was.values.get(column) !== value) marks.add(`${gridId}|${now.key}|${column}`);
    }
    if (marks.size > 0) deps.aiFilled.set(tab, marks);
  };

  const call = async (name: string, args: unknown[]): Promise<unknown> => {
    if (!running || ended.signal.aborted) throw new Error("멈췄습니다.");
    switch (name) {
      case "open": {
        const pageId = pageIdOf(args[0]);
        // 앞 화면에 예약한 값은 그 화면에만 넣을 수 있다.
        if (session.pending() > 0) throw new Error("값을 예약한 뒤에는 다른 화면을 열 수 없습니다. 코드를 나누어 실행하세요.");
        screen = await deps.open(pageId, ended.signal);
        return screen ? JSON.parse(screen) : "조회 조건이나 목록이 없는 화면입니다.";
      }
      case "setCond": {
        // 거절할 값(창에 막힘·없는 조건)은 카드를 띄우기 전에 거절한다(13k 고침 1회 #4).
        session.checkCond(args[0]);
        // 조건을 바꾸면 상세를 다시 불러오는 화면이 있다(코드 편집의 마루 코드·버전) — 조회처럼 묻는다.
        await askEdited();
        const out = await session.setCond(args[0]);
        condCount += Object.keys(args[0] as object).length;
        return out;
      }
      case "search": {
        // 거절할 조회(없는 영역·창에 막힘)는 카드를 띄우기 전에 거절한다(13k K1).
        session.checkSearch(args[0]);
        await askEdited();
        deps.onPhase?.("search");
        try {
          // 조회 영역이 여럿이면 영역 이름(글자나 {place})으로 고른다 — 고르는 규칙은 세션이 맡는다(13j J1).
          const r = await session.search(args[0]);
          searched = `조회 ${r.grids.map((g) => `${g.count}건`).join("·") || "완료"}${r.state === "완료" ? "" : `(${r.state})`}`;
          return r;
        } finally {
          deps.onPhase?.("code");
        }
      }
      case "rows":
        return session.rows(args[0]);
      case "sort": {
        const out = await session.sort(args[0], args[1]);
        sorted = true;
        return out;
      }
      case "moveColumns": {
        const out = await session.moveColumns(args[0], args[1], args[2]);
        moved = true;
        return out;
      }
      case "moveRows": {
        const out = await session.moveRows(args[0], args[1], args[2]);
        rowsMoved = true;
        return out;
      }
      case "gridMenu": {
        const out = await session.gridMenu(args[0], args[1], args[2]);
        menus.push(out.work ? excelWorkStatus(out.work) : (MENU_STATUS[String(args[1])] ?? "그리드 설정 변경"));
        return out;
      }
      case "searchMenu": {
        const out = await session.searchMenu(args[0]);
        menus.push("조회 설정 열기");
        return out;
      }
      case "newForm": {
        await askTouched();
        const out = await session.newForm(args[0]);
        forgetFilled();
        started = true;
        reshaped = true;
        return out;
      }
      case "openRow": {
        // 찾기 창 목록의 행 누르기는 그 창에서 고를 뿐 다른 건을 열지 않는다 — 묻지 않고 ● 표시도 둔다(13f-C).
        // 같은 창에 고친 상세 폼(도구 폼 말고)이 있으면(목록+상세 창) 화면 목록처럼 묻는다.
        const d = args[0] !== undefined && args[0] !== null && args[0] !== "" ? session.describe() : null;
        const place = d?.grids.find((g) => g.gridId === String(args[0]))?.place;
        const picking = !!place && !d!.forms.some((f) => !f.toolbar && f.edited && f.title === place);
        if (!picking) await askTouched();
        const out = await session.openRow(args[0], args[1]);
        if (!picking) forgetFilled();
        reshaped = true;
        return out;
      }
      case "doubleClickRow": {
        // 사람이 행을 더블클릭한 것과 같다 — 확인 카드 없이 한다(화면이 aiDoubleClick "never" 로 막은 목록은 세션이 거절한다).
        // 보이지 않는 탭의 처리 함수는 부르지 않는다. 처리 함수가 띄운 글은 그 탭이 보이는 동안만 듣는다.
        if (!deps.isTargetActive()) throw new Error("대상 탭이 보이지 않아 더블클릭하지 않았습니다. 사용자에게 그 화면 탭을 열어 달라고 하세요.");
        // 다른 건을 여는 더블클릭일 수 있다 — openRow 처럼 고친 입력 폼이 있으면 한 번 묻는다(찾기 창 목록은 그 창에서 고를 뿐이라 묻지 않는다).
        const d = args[0] !== undefined && args[0] !== null && args[0] !== "" ? session.describe() : null;
        const place = d?.grids.find((g) => g.gridId === String(args[0]))?.place;
        const picking = !!place && !d!.forms.some((f) => !f.toolbar && f.edited && f.title === place);
        if (!picking) await askTouched();
        const tab = deps.targetId();
        const out = await session.doubleClickRow(args[0], args[1], { tabId: tab, stillValid: () => running && !ended.signal.aborted && deps.isTargetActive() && deps.targetId() === tab });
        doubleClicked += 1;
        reshaped = true;
        return out;
      }
      case "checkRows": {
        const out = await session.checkRows(args[0], args[1], args[2], args[3]);
        checked = true;
        return out;
      }
      case "dropRows": {
        // 화면 값만 바꾼다(저장은 화면의 [저장]) — 묻지 않는다.
        const out = await session.dropRows(args[0], args[1], args[2], args[3]);
        dropped = true;
        // 옮긴 것도 저장 전 변경이다 — 다시 조회하려면 다시 묻는다.
        deps.turn.editedConfirmed.delete(deps.targetId());
        return out;
      }
      case "fillCell":
        return session.fillCell(args[0], args[1], args[2], args[3]);
      case "tree":
        return session.tree(args[0]);
      case "selectNode": {
        // 노드를 고르면 목록을 다시 읽는 화면이 있다 — 조회와 같이 묻는다.
        await askEdited();
        const out = await session.selectNode(args[0], args[1]);
        forgetFilled();
        reshaped = true;
        return out;
      }
      case "expandNode":
        return session.expandNode(args[0], args[1], args[2]);
      case "buttons":
        return session.buttons();
      case "press": {
        // 화면이 바뀌어 멈춘 뒤에는 코드가 그 오류를 삼켰어도 이 실행에서 더 누르지 않는다 — 사람에게 먼저 알린다.
        if (screenChanged) throw new Error(`${SCREEN_MOVED_TEXT}(이 실행의 앞 단추에서). ${SCREEN_MOVED_ASK}`);
        const opts = isRecord(args[1]) ? args[1] : {};
        const tab = deps.targetId();
        // 막힘은 값을 넣은 뒤에 본다 — 예약한 값이 그 단추를 켤 수 있다(논리명 → [분해], 13f A1).
        const filling = session.pending() > 0;
        let found: ScreenAction;
        try {
          found = session.findButton(args[0], { row: opts.row, ...(filling ? { disabledOk: true } : {}) });
          // AI 권한이 없는 단추는 확인 카드를 띄우기 전에 거절한다(D48) — 세션도 막지만 여기서 한 번 더 본다.
          if (found.disabledBy === "AI 권한") throw new Error(aiDeniedText(found.place ? `${found.label} (${found.place})` : found.label));
        } catch (e) {
          if (!filling) throw e;
          // 이름이 틀렸거나 고를 수 없는 단추여도 예약한 값은 버리지 않고 넣는다 — 넣은 칸은 「저장 안 됨」 으로 알린다(13g A2, #31).
          const why = e instanceof Error ? e.message : String(e);
          const flushed = await flushPending();
          if (!flushed.ok) {
            if (!ended.signal.aborted) refused = true;
            throw new Error(`${why} 사용자가 확인 카드에서 [아니요]를 눌러 값을 하나도 넣지 않았습니다. 다시 시도하지 말고 그대로 알리세요.`);
          }
          reshaped = true;
          // 넣은 만큼만 넣었다고 한다. 다시 누르라는 말은 이름이 틀렸거나 여럿일 때만 — 권한·대화 상자 막힘은 다시 눌러도 안 된다.
          const filled =
            flushed.applied > 0
              ? flushed.skipped > 0
                ? `단추는 누르지 않았고 예약한 칸 가운데 ${flushed.applied}개는 넣었으며 ${flushed.skipped}개는 넣지 못했습니다(저장 안 됨).`
                : "단추는 누르지 않았지만 예약한 칸은 넣었습니다(저장 안 됨)."
              : flushed.skipped > 0
                ? "단추는 누르지 않았고 예약한 칸도 넣지 못했습니다."
                : (flushed.tools ?? 0) > 0
                  ? "단추는 누르지 않았습니다. 예약한 칸은 도구 칸(검색 등)에 넣었습니다."
                  : "단추는 누르지 않았습니다. 예약한 칸은 이미 같은 값이었습니다.";
          const retry = WRONG_NAME.test(why) ? (flushed.applied > 0 ? " 단추 이름을 buttons() 로 확인하고 press 만 다시 하세요 — 같은 값을 다시 넣지 않아도 됩니다." : " 단추 이름을 buttons() 로 확인하세요.") : "";
          throw new Error(`${why} ${filled}${retry}`);
        }
        if (found.kind === "never") throw new Error(`단추 「${found.label}」는 도우미가 누를 수 없습니다. 사용자에게 직접 누르라고 안내하세요.`);
        // [아니요] 뒤에는 화면을 다시 불러오거나 되돌리는 단추([조회]·[초기화])도 누르지 않는다 — 묻지도 않는다(13h H1).
        if (refused && isLoadButton(found.label, found.startsNew, found.action)) throw new Error(REFUSED_PRESS_TEXT(found.label));
        if (filling) {
          // 예약한 값을 먼저 넣는다 — 「논리명 입력 → [분해]」 를 코드 하나로 한다. 값 없이 저장되지 않는다.
          const flushed = await flushPending();
          if (!flushed.ok) {
            if (!ended.signal.aborted) refused = true;
            throw new Error(`사용자가 확인 카드에서 [아니요]를 눌러 값을 하나도 넣지 않았고 [${found.label}] 단추도 누르지 않았습니다. 다시 시도하지 말고 그대로 알리세요.`);
          }
          if (flushed.skipped > 0) throw new Error(`넣지 못한 칸이 있어 [${found.label}] 단추를 누르지 않았습니다. 넣지 못한 까닭을 사용자에게 알리세요.`);
          // 값을 넣으면 화면이 다시 그려진다 — 다시 그려지기를 기다려 지금 단추로 다시 찾는다. 그래도 막혀 있으면 누르지 않는다.
          try {
            found = await session.waitButton(found.id, { row: opts.row });
          } catch (e) {
            // 값은 들어가 화면이 바뀌었다 — 다음 걸음이 새 화면 설명을 본다(13f 수정 4).
            reshaped = true;
            throw new Error(`값은 넣었지만 단추를 누르지 않았습니다(${e instanceof Error ? e.message : String(e)}).`);
          }
        }
        const confirmed = found.kind === "confirm";
        // 저장 단추는 묶인 폼의 필수 칸이 비었으면 카드를 띄우지 않는다 — 사람이 확인해도 화면 검사가 막는다(13j J2).
        // 예약한 값을 넣은 뒤에 본다. [삭제]·[실행] 같은 다른 확인 단추는 막지 않는다.
        if (confirmed && found.label.includes("저장")) {
          const empty = emptyRequired(found);
          if (empty.length > 0) {
            // 예약한 값은 이미 들어갔다 — 다음 걸음이 새 화면 설명을 본다.
            if (filling) reshaped = true;
            throw new Error(EMPTY_REQUIRED_TEXT(empty));
          }
        }
        const why = typeof opts.why === "string" ? oneLine(opts.why).slice(0, WHY_MAX) : "";
        let button = found;
        let confirmedAt: Date | null = null;
        /** 묻지 않고 누른 까닭 — 누른 단추 줄에 적는다. */
        let skipped: SkipReason | null = null;
        /** [계속] 뒤 다시 만든 카드의 고른 행 키 — 누르기 바로 앞의 고른 행과 같아야 한다(13i 고침 1회 #1). */
        let confirmedTarget: string | null = null;
        if (confirmed) {
          // 바뀐 칸이 보이지 않으면 카드에 경고를 붙이고 AI 에게도 누르기 전에 알린다(13h H2 고침 1회).
          const warning = (await nothingToSave(found)) ? SAVE_AGAIN_CARD_TEXT : undefined;
          if (warning) note.push(SAVE_AGAIN_AI_TEXT);
          // 자동 처리는 묻지 않으니 이미 저장한 것으로 보이는 [저장] 은 누르지 않는다.
          if (warning && deps.confirmPolicy?.auto()) throw new Error(AUTO_SAVE_AGAIN_TEXT(found.label));
          let shown = await pressCard(found, why, warning);
          let card = shown.same;
          // 이 press 가 방금 값을 넣었으면 화면이 다시 그려져 카드가 같게 읽힐 때까지 기다린다 — 사람이 본 카드와 누르기 앞 카드가 어긋나지 않게(최종 검토 2 G8).
          if (filling) {
            const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
            for (let i = 0; i < CARD_SETTLE_STEPS && running && !ended.signal.aborted; i += 1) {
              await sleep(CARD_SETTLE_MS);
              const again = await pressCard(found, why, warning);
              if (again.same === card) break;
              shown = again;
              card = again.same;
            }
          }
          // 다시 저장 경고가 붙은 카드는 확인한 작업이어도 다시 묻고, 그 [계속] 은 기억하지 않는다.
          // 작은 화면에서 사용자가 막 고른 값만 넣은 단추면 다시 묻지 않는다(그 고르기가 확인이다).
          const yes = !warning && takePicked(shown.model) ? skipByPick(shown.text) : await askUser(shown.text, warning ? null : `press\n${screenKey()}\n${savedKey(found)}`, pressCardSurface(shown.model));
          skipped = lastSkipped;
          deps.onPhase?.("code");
          if (!yes) {
            refused = true;
            throw new Error("사용자가 확인 카드에서 [아니요]를 눌렀습니다. 다시 시도하지 말고 그대로 알리세요.");
          }
          confirmedAt = new Date();
          // 카드를 보는 사이 탭이 바뀌었거나 가려졌거나 단추가 막혔으면 누르지 않는다.
          if (!running || ended.signal.aborted || deps.targetId() !== tab || !deps.isTargetActive()) throw screenMoved();
          try {
            button = session.findButton(found.id, { row: opts.row });
          } catch (e) {
            throw screenMoved(e instanceof Error ? e.message : String(e));
          }
          // 사용자가 확인한 단추와 같은 단추여야 한다.
          if (button.label !== found.label || ownPlace(button) !== ownPlace(found) || button.row !== found.row || button.kind !== found.kind) {
            throw screenMoved();
          }
          // 사람이 본 카드가 지금도 맞아야 한다 — 카드를 보는 사이 체크·열린 건·값이 바뀌었으면 누르지 않는다.
          const recheck = await pressCard(button, why, warning);
          if (recheck.same !== card || recheck.targetKey !== shown.targetKey) {
            stale = true;
            deps.onStatus?.(CARD_STALE_TEXT);
            throw new Error(`${CARD_STALE_TEXT}. 같은 단추를 다시 press 하면 바뀐 내용으로 확인 카드가 다시 뜹니다.`);
          }
          // 카드를 다시 만드는 동안(행 읽기는 조회가 끝나기를 기다린다) 탭이 바뀌었을 수 있다 — 누르기 바로 앞에서 다시 본다.
          if (!running || ended.signal.aborted || deps.targetId() !== tab || !deps.isTargetActive()) throw screenMoved();
          confirmedTarget = recheck.targetKey;
        }
        // 누른 뒤 단추가 사라질 수 있어(대화 상자 닫힘) 요소는 먼저 잡아 둔다.
        // 본래 자리로 잡는다 — 머리 단추는 화면 제목을 빌렸어도 "" (묶인 폼·자리 목록·저장 기억이 같은 규칙, 13j 고침 1회 #2).
        const at = { el: button.el(), place: ownPlace(button), label: button.label };
        // 단추에 묶인 폼 — markClean 과 같은 세션 규칙(머리 단추는 대화 상자가 아닌 폼 전부). 저장 뒤 사라진 폼은 이 폼일 때만 저장됐다고 한다(13h H3c).
        const bound = new Set(confirmed ? session.boundForms(at) : []);
        // 바로 누르는 단추(건을 여는 단추가 아님)가 채운 칸은 AI 가 넣은 칸이다 — 누르기 전 값과 견준다.
        const applyBefore = button.kind === "direct" && !confirmed && !isLoadButton(button.label, button.startsNew, button.action) ? formValues() : null;
        // 확인받은 단추가 화면에서만 바꾸는지 보려고 그 자리 목록의 변경 수를 잡아 둔다(값을 넣은 뒤다, 최종 검토 2 G2).
        const changesBefore = confirmed && !button.label.includes("저장") ? placeChanges(at.place) : null;
        // 고른 행에 일하는 단추가 일할 행 — 누른 뒤 그 행이 지워졌는지 알린다(13i I2). 어긋나면 여기서 던진다(누르지 않음).
        const picked = session.pressTarget(button);
        // 카드 글은 원본과 [행복사] 사본을 가르지 못할 수 있고, 다시 만든 카드의 await 사이에 고른 행이 바뀔 수 있다 — 키로 견준다.
        if (confirmed && (picked?.rowKey ?? null) !== confirmedTarget) {
          stale = true;
          deps.onStatus?.(TARGET_MOVED_TEXT);
          throw new Error(`${TARGET_MOVED_TEXT}. 같은 단추를 다시 press 하면 지금 고른 행으로 확인 카드가 다시 뜹니다.`);
        }
        // 확인 창에 대신 답하는 것은 코드가 도는 동안, 같은 탭이 보일 때, 그 탭이 띄운 창만이다.
        const pressedOut = await session.pressButton(button, { confirmed, tabId: tab, stillValid: () => running && !ended.signal.aborted && deps.isTargetActive() && deps.targetId() === tab });
        pressed.push(`[${button.label}]`);
        deps.onAnyPress?.(button.label);
        if (applyBefore) markApplied(applyBefore);
        // 창이 열리거나 칸이 켜지고 꺼질 수 있다.
        reshaped = true;
        if (confirmedAt) {
          if (skipped) deps.onPressed?.(button.label, confirmedAt, skipped);
          else deps.onPressed?.(button.label, confirmedAt);
        }
        if (picked) {
          const told = await targetNote(button.label, picked);
          if (told) note.push(told);
        }
        // 저장 결과를 사실대로 적는다 — 「추가했습니다」 거짓 답(#4)도, 저장했는데 「저장 안 됨」(Haiku #10)도 막는다.
        const { alerts = [], ...pressResult } = pressedOut;
        const saved = pressSaved(pressResult.messages);
        // 같은 자리에 새로 뜬 오류 글 — 성공 글이 있으면 성공이 이겨 알림 줄로만 적고, 없으면 AI 에게 보인다(13f 수정 2c).
        // 「저장」 단추에서 이 글만 실패 신호이면 error 가 아니라 alert 로 보인다 — 저장됐는지 모른다(최종 검토 2 G1).
        const alertType = button.label.includes("저장") && !pressResult.messages.some((m) => m.type === "error" || m.type === "warning") ? ("alert" as const) : ("error" as const);
        const out = saved || alerts.length === 0 ? pressResult : { ...pressResult, messages: [...pressResult.messages, ...alerts.map((text) => ({ type: alertType, text }))] };
        if (saved && alerts.length > 0) note.push(`[${button.label}] 뒤 같은 자리에 알림 글이 있었지만 성공 글이 있어 오류로 보지 않았습니다: ${alerts.join(" / ")}`);
        // 「저장」 단추는 자리 오류 글만으로는 실패로 단정하지 않는다 — 저장됐는지 모른다고 보고 다시 누르지 않게 한다(13f 수정 2d, 13d).
        const failed = pressResult.messages.some((m) => m.type === "error" || m.type === "warning") || (alerts.length > 0 && !saved && !button.label.includes("저장"));
        // 확인받은 단추가 성공 글로 끝났으면 그 단추에 묶인 폼의 값은 그 단추가 쓴 값이다 — 다음에 다른 건을 열 때 다시 묻지 않는다.
        // 이름에 「저장」 이 없는 [역할그룹등록] 은 AI 만 고친 폼만이다(aiOnly) — 사람이 손으로 고친 값은 그 단추가 저장하지 않았을 수 있다(최종 검토 2 G9 좁힘).
        // 결과를 모르면 부르지 않는다.
        if (confirmed && saved) session.markClean(at, button.label.includes("저장") ? undefined : { aiOnly: true });
        if (confirmed && saved && button.label.includes("저장")) rememberSaved(at);
        if (saved && confirmed) {
          // 이 실행에서 넣은 칸 — 확인된 것만 저장됐다고 고쳐 쓴다. 나머지는 「저장 안 됨」 그대로(fix2).
          const claim = savedClaim(button.label, bound);
          for (let i = unsavedFills.length - 1; i >= 0; i -= 1) {
            const f = unsavedFills[i];
            const got = claim(f.cells);
            if (got === 0) continue;
            savedFills += got;
            const left = f.n - got;
            if (left === 0) {
              note[f.at] = `칸 ${f.n}개를 넣었습니다. 그 뒤 [${button.label}] 이 저장했습니다.`;
              unsavedFills.splice(i, 1);
            } else {
              note[f.at] = `칸 ${f.n}개를 넣었습니다. 그 뒤 [${button.label}] 이 그 가운데 ${got}개를 저장했습니다. 나머지 ${left}개는 저장 안 됨.`;
              f.n = left;
            }
          }
        } else if (!saved && !failed && button.startsNew) note.push(ONLY_SCREEN_NOTE(button.label));
        // 완료 글 없이 그 자리 목록에 저장 전 변경만 늘었다([행삭제] 등) — 화면에서만 바꾼 것이다. 다시 조회하면 사라진다.
        else if (!saved && !failed && changesBefore && changesGrew(changesBefore, at.place)) note.push(SCREEN_CHANGED_NOTE(button.label));
        else if (!saved && !failed && confirmed && !NAV_LABEL.test(button.label.trim())) {
          // 저장 단추면 저장됐는지 모른다 — 「저장 안 됨」 도 「저장했습니다」 도 아니다(Haiku-2 #10).
          // 이름에 「저장」 이 없는 단추([역할그룹등록]·행 [삭제] 등)는 넣은 칸을 저장하지 않는다 — 줄을 그대로 둔다(savedClaim 과 같은 규칙).
          if (button.label.includes("저장")) {
            // 됐을 수도 있다 — 바뀐 것 없이 다시 누르면 카드에 경고를 붙이게 단추를 기억한다. 깨끗하게 읽히는 폼의 ● 도 지운다(최종 검토 2 G1, Haiku-6 R-1).
            rememberSaved(at, true);
            for (const f of unsavedFills) note[f.at] = `칸 ${f.n}개를 넣은 뒤 [${button.label}] 을 눌렀습니다(완료 글 없음).`;
            pressedFills += unsavedFills.reduce((sum, f) => sum + f.n, 0);
            unsavedFills.length = 0;
          }
          note.push(UNKNOWN_DONE_NOTE(button.label));
        }
        if (confirmed && saved) {
          // 앞 실행에서 「저장 안 됨」 으로 알린 칸(Haiku-2 #1) — 이 실행의 칸과 같은 규칙으로 확인된 것만 말한다.
          const before = deps.turn.unsaved.get(tab);
          if (before) {
            const got = savedClaim(button.label, bound)(before);
            if (got > 0) note.push(`앞서 「저장 안 됨」 으로 알린 칸 ${got}개도 [${button.label}] 이 저장했습니다.`);
            if (before.forms.size === 0 && before.grids.size === 0) deps.turn.unsaved.delete(tab);
          }
        }
        return out;
      }
      case "addRow": {
        const out = await session.addRow(args[0]);
        if (out.added) rowsAdded += 1;
        reshaped = true;
        return out;
      }
      default:
        throw new Error("쓸 수 없는 함수입니다.");
    }
  };

  // 코드가 여러 함수를 한꺼번에 불러도 화면은 한 번에 하나씩 만진다.
  let queue: Promise<unknown> = Promise.resolve();
  const inOrder = (name: string, args: unknown[]) => {
    const next = queue.then(() => call(name, args));
    queue = next.catch(() => undefined);
    return next;
  };

  /**
   * 확인받은 단추가 성공한 뒤 「저장됐다」 고 말해도 되는 칸을 떼어 내고 그 수를 돌려준다(남은 칸은 cells 에 남는다).
   * 이름에 「저장」 이 든 단추만(성공한 [역할그룹등록] 은 폼을 깨끗하게 하지만 넣은 칸을 저장했다고 하지는 않는다). 폼 칸은 그 폼이 누른 뒤 고친 것이 없을 때(사라졌으면 단추에 묶인 폼일 때),
   * 목록 칸은 그 목록에 저장 전 변경이 없다고 읽혔을 때만이다(읽지 못하면 말하지 않는다).
   */
  const savedClaim = (label: string, bound: ReadonlySet<string>) => {
    if (!label.includes("저장")) return () => 0;
    // 폼은 묶음마다 본다 — 다른 폼이 고친 채라고 이 폼 칸을 「저장 안 됨」 이라 하지 않는다(13h H3c, #35b).
    // 누른 단추에 묶인 폼만 — 남은 폼은 고친 것이 없을 때, 사라진 폼(닫힌 창)은 그대로 저장됐다고 한다.
    // 묶이지 않은 폼은 다시 불러와 깨끗해 보여도 이 단추가 저장한 것이 아니다(최종 검토 2 G5).
    const forms = session.describe()?.forms ?? [];
    const formClean = (gridId: string) => {
      const f = forms.find((x) => x.gridId === gridId);
      return bound.has(gridId) && (!f || !f.edited);
    };
    const gridClean = (gridId: string) => {
      try {
        const ch = session.gridChanges(gridId);
        return !!ch && ch.inserted + ch.updated + ch.deleted === 0;
      } catch {
        return false;
      }
    };
    return (cells: UnsavedCells): number => {
      let got = 0;
      for (const [gridId, n] of [...cells.forms]) {
        if (!formClean(gridId)) continue;
        got += n;
        cells.forms.delete(gridId);
      }
      for (const [gridId, n] of [...cells.grids]) {
        if (!gridClean(gridId)) continue;
        got += n;
        cells.grids.delete(gridId);
      }
      return got;
    };
  };

  /** 이번 코드로 넣은 칸 — 저장됐는지 함께. 상한에 걸린 답의 「한 일」 에도 쓴다(fix1 Z3). */
  const fillsDone = () => {
    const unsaved = unsavedFills.reduce((sum, f) => sum + f.n, 0);
    return [
      savedFills > 0 ? `칸 ${savedFills}개 넣음(저장됨)` : null,
      pressedFills > 0 ? `칸 ${pressedFills}개 넣음(누른 뒤 완료 글 없음)` : null,
      unsaved > 0 ? `칸 ${unsaved}개 넣음(저장 안 됨)` : null,
    ];
  };

  /** 이번 코드로 화면에 한 일. */
  const didList = () =>
    [...fillsDone(), condCount > 0 ? `조건 ${condCount}개` : null, searched, sorted ? "정렬" : null, moved ? "열 이동" : null, rowsMoved ? "행 순서" : null, checked ? "행 체크" : null, doubleClicked > 0 ? `행 더블클릭 ${doubleClicked}` : null, ...new Set(menus), started ? "신규 작성" : null, dropped ? "폴더 이동" : null, rowsAdded > 0 ? `행 추가 ${rowsAdded}` : null, ...pressedList(pressed)].filter(
      (x): x is string => !!x,
    );
  const doneOf = (did: string[]) => (did.length > 0 ? { done: did.join(" · ") } : {});
  /**
   * 결과 끝에 붙일 화면 설명. 화면 모양을 바꾼 코드면 지금 화면 설명을 다시 만든다 — 새 폼의 필수 칸은 연 뒤에야 보인다(13f A2).
   * 같은 실행에서 연 화면의 설명보다 나중 것이다. 만들지 못하면 연 화면의 설명을 그대로 둔다.
   */
  const screenNow = (): string | null | undefined => {
    if (!reshaped || !deps.describe) return screen;
    try {
      return deps.describe() ?? screen;
    } catch {
      return screen;
    }
  };

  const startedAt = Date.now();
  try {
    const r = await deps.runInSandbox(code, { functions: FUNCTIONS, call: inOrder, signal: deps.signal, limits: { maxCallsByName: CALL_LIMITS } });
    running = false;
    if (!r.ok) {
      session.discard();
      ended.abort();
      // 멈춤은 질문이 끝날 때 한 번만 보인다.
      if (r.kind !== "aborted" && !stale) deps.onStatus?.(refused ? "[아니요]를 눌러 하지 않았습니다" : screenChanged ? SCREEN_MOVED_STATUS : "코드 오류 — 다시 시도");
      // 누르기 앞에서 넣은 값은 남았다 — 함께 알린다.
      // 사용자가 멈췄으면 머리는 「실행 중단」 그대로다.
      const head = `${refused ? "사용자 거절" : r.kind === "aborted" ? "실행 중단" : stale || screenChanged ? "누르지 않음" : r.kind === "error" ? "코드 오류" : "실행 중단"}: ${oneLine(r.error)}`;
      // 멈춤을 코드가 삼키고 다른 오류로 끝났어도 알린다. 사용자가 멈췄으면 머리만 둔다.
      if (screenChanged && r.kind !== "aborted" && !r.error.includes(SCREEN_MOVED_TEXT)) note.push(`${SCREEN_MOVED_TEXT}. ${SCREEN_MOVED_ASK}`);
      return { content: clipText([head, ...note.map(oneLine)].join("\n"), RESULT_MAX), error: true, screen: screenNow(), ...doneOf(didList()) };
    }
    const flushed = await flushPending();
    if (!flushed.ok) note.push("사용자가 확인 카드에서 [아니요]를 눌러 하나도 넣지 않았습니다. 다시 시도하지 말고 그대로 알리세요.");
    const did = didList();
    if (did.length > 0) deps.onStatus?.(`✓ ${did.join(" · ")} (${Math.max(1, Math.round((Date.now() - startedAt) / 1000))}초)`);
    // 코드가 멈춤 오류를 삼키고 끝까지 갔어도 사람과 AI 에게 알린다.
    if (screenChanged) {
      deps.onStatus?.(SCREEN_MOVED_STATUS);
      note.push(`${SCREEN_MOVED_TEXT}. ${SCREEN_MOVED_ASK}`);
    }
    // JSON 글자로 넘긴다 — 데이터에 든 줄바꿈이 화면 설명 표시로 보이지 않는다.
    const value = r.value === undefined ? "(return 없음)" : JSON.stringify(r.value);
    const extra = note.map(oneLine).join("\n");
    const body = clipText(value, RESULT_MAX - (extra ? Math.min(extra.length, 1_000) + 100 : 100));
    return { content: extra ? `${body}\n${clipText(extra, 1_000)}` : body, error: false, screen: screenNow(), ...doneOf(did) };
  } finally {
    running = false;
    ended.abort();
    deps.signal.removeEventListener("abort", stop);
    // 이번 실행에서 「저장 안 됨」 으로 남은 칸 — 같은 질문의 뒤 실행이 저장하면 알린다.
    if (unsavedFills.length > 0) {
      const left = deps.turn.unsaved.get(runTab) ?? { forms: new Map<string, number>(), grids: new Map<string, number>() };
      for (const f of unsavedFills) {
        for (const [g, n] of f.cells.forms) left.forms.set(g, (left.forms.get(g) ?? 0) + n);
        for (const [g, n] of f.cells.grids) left.grids.set(g, (left.grids.get(g) ?? 0) + n);
      }
      if (left.forms.size > 0 || left.grids.size > 0) deps.turn.unsaved.set(runTab, left);
    }
  }
}
