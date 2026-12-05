/**
 * 화면 메시지 버스. 화면이 띄운 글(모달·토스트·오류 창)을 AI 채팅창이 단추를 누른 뒤 읽는다.
 * 채팅에서 사람이 확인한 누름이면 첫 확인 창 하나에만 대신 답한다.
 * MessageProvider 는 앱에 하나다. 탭 안 화면의 useMessage 가 그 탭 id 를 함께 넘긴다.
 * 「같은 탭」은 글을 띄운 탭이 듣는 탭과 같고, 듣는 쪽이 준 stillValid 가 참인 것이다. 탭을 모르는 글(브라우저 기본 창 등)은 stillValid 만 본다.
 */
export type ScreenMessageType = "info" | "warning" | "error" | "success" | "confirm";

export interface ScreenMessage {
  type: ScreenMessageType;
  text: string;
  at: number;
  /** yes: 버스가 대신 [확인] 을 눌렀다. shown: 버리는 경고라 답하지 않고 사람에게 보였다. */
  answered?: "yes" | "shown";
}

export interface ScreenMessageListener {
  /** 지금까지 모은 글 전체의 사본. 비우지 않으므로 여러 번 불러도 된다. */
  take(): ScreenMessage[];
  /** 더는 확인 창에 답하지 않는다. 글은 계속 모은다. */
  stopAnswering(): void;
  /** 듣기를 끝낸다. 뒤에 온 글은 모으지 않는다. */
  stop(): void;
}

export interface ScreenMessageBus {
  /**
   * 화면이 띄운 글. confirm 이면 answer 를 준다. 자동 답했으면 true 를 돌려준다(그러면 창을 띄우지 않는다). answer 는 다음 차례(setTimeout 0)에 불린다.
   * tabId 는 글을 띄운 화면의 탭이다. 모르면 비운다.
   */
  note(msg: { type: ScreenMessageType; text: string; answer?: () => void; tabId?: string }): boolean;
  /**
   * press 하나가 듣는다. confirm: 확인받은 단추면 true — 그때만 첫 확인 창 하나에 답한다. stillValid 가 false 면 답하지 않는다.
   * tabId 는 누른 단추의 탭이다. 다른 탭이 띄운 확인 창에는 답하지 않는다.
   */
  listen(opts: { confirm: boolean; until: number; stillValid: () => boolean; tabId?: string }): ScreenMessageListener;
  /** 지금 AI 가 단추를 누르고 결과 글을 듣는 중인가 — 한도(until) 안이고 stillValid 가 참인 듣기가 있다. */
  pressing(): boolean;
}

interface Listening {
  canAnswer: boolean;
  until: number;
  stillValid: () => boolean;
  tabId?: string;
  messages: ScreenMessage[];
}

/** stillValid 가 던지면 답하지 않는다. 오류가 화면의 showMessage 밖으로 나가지 않게 한다. */
function isValid(l: Listening): boolean {
  try {
    return l.stillValid();
  } catch {
    return false;
  }
}

/**
 * 입력을 버리거나 잃게 하는 경고 문구. 이런 확인 창은 AI 가 대신 답하지 않는다.
 * 창을 그대로 띄워 사람이 정한다. 확인받은 press 의 답 기회(canAnswer)도 쓰지 않는다.
 */
const DISCARD_WARNING_PATTERN = /버리|버릴|사라집|잃|취소하고|무시하고/;

export function createScreenMessageBus(): ScreenMessageBus {
  const listening = new Set<Listening>();
  return {
    note({ type, text, answer, tabId }) {
      if (listening.size === 0) return false;
      const at = Date.now();
      // 답할 수 있는 듣기 하나를 고른다. 나중에 들은 쪽부터 본다. until·stillValid 는 지금 본다.
      let answerer: Listening | undefined;
      const discard = type === "confirm" && DISCARD_WARNING_PATTERN.test(text);
      if (type === "confirm" && answer && !discard) {
        // 탭을 둘 다 알면 같은 탭이어야 한다 — 대상 탭이 보이는 사이 다른 탭 화면이 띄운 창에 답하지 않는다.
        const sameTab = (l: Listening) => !tabId || !l.tabId || tabId === l.tabId;
        answerer = [...listening].reverse().find((l) => l.canAnswer && at <= l.until && sameTab(l) && isValid(l));
      }
      for (const l of listening) l.messages.push(l === answerer ? { type, text, at, answered: "yes" } : discard ? { type, text, at, answered: "shown" } : { type, text, at });
      if (!answerer || !answer) return false;
      // 답 안에서 다시 뜬 확인 창에는 답하지 않게 먼저 끈다.
      answerer.canAnswer = false;
      // 사람이 누를 때처럼 화면의 처리 함수가 끝난 다음 차례에 [확인] 을 누른다. 창은 지금 막는다.
      setTimeout(answer, 0);
      return true;
    },
    listen({ confirm, until, stillValid, tabId }) {
      const l: Listening = { canAnswer: confirm, until, stillValid, tabId, messages: [] };
      listening.add(l);
      return {
        take: () => [...l.messages],
        stopAnswering: () => {
          l.canAnswer = false;
        },
        stop: () => {
          listening.delete(l);
          l.canAnswer = false;
        },
      };
    },
    pressing() {
      const at = Date.now();
      return [...listening].some((l) => at <= l.until && isValid(l));
    },
  };
}

const GLOBAL_KEY = "__dkOasisScreenMessages__";

interface GlobalCache {
  [GLOBAL_KEY]?: ScreenMessageBus;
}

const cache = globalThis as unknown as GlobalCache;

/** 앱 전체에 하나. tsup entry 가 나뉘어도 하나가 되게 globalThis 에 둔다. */
export const screenMessages: ScreenMessageBus = cache[GLOBAL_KEY] ?? (cache[GLOBAL_KEY] = createScreenMessageBus());

const BRIDGE_KEY = "__dkOasisNativeDialogBridge__";

/**
 * 브라우저 기본 창(window.confirm·alert)도 버스에 잇는다. 화면 코드는 바꾸지 않는다.
 * confirm: 버스가 답했으면 창 없이 바로 true. 아니면 원래 confirm.
 * alert: 글을 버스에 남기고 원래 alert 도 늘 띄운다(사람이 보게).
 * 한 번만 설치된다. 돌려주는 함수로 되돌린다.
 */
export function installNativeDialogBridge(win: Window | undefined = typeof window === "undefined" ? undefined : window): () => void {
  if (!win) return () => {};
  const flagged = win as unknown as Record<string, unknown>;
  if (flagged[BRIDGE_KEY]) return () => {};
  const origConfirm = win.confirm;
  const origAlert = win.alert;
  win.confirm = function (message?: string) {
    const text = String(message ?? "");
    // 창은 지금 막아야 하므로 true 를 바로 돌려준다. 답 함수는 할 일이 없다.
    if (screenMessages.note({ type: "confirm", text, answer: () => {} })) return true;
    return origConfirm.call(win, message);
  };
  win.alert = function (message?: unknown) {
    screenMessages.note({ type: "info", text: String(message ?? "") });
    origAlert.call(win, message);
  };
  const mine = { confirm: win.confirm, alert: win.alert };
  flagged[BRIDGE_KEY] = true;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    const confirmBack = win.confirm === mine.confirm;
    const alertBack = win.alert === mine.alert;
    if (confirmBack) win.confirm = origConfirm;
    if (alertBack) win.alert = origAlert;
    if (confirmBack && alertBack) delete flagged[BRIDGE_KEY];
  };
}
