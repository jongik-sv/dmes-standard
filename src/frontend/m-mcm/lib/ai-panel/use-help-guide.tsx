"use client";

/**
 * AI 도우미 「도움말 따라 하기」 진행 — 단계 카드를 보이고, 화면의 칸·단추를 강조하고, 단계마다 확인해 다음 단계로 넘긴다
 * (설계 2026-12-18-help-guided-tasks §4). 대화(채팅 항목)와 AI 질문은 AiPanelHost 의 것을 deps 로 받는다.
 *
 * - 확인: 화면 규칙(꼭 채울 칸·꼭 누를 단추)을 먼저 보고, 단계 글에 「확인」 이 있으면 AI 에 `[따라 하기 확인]` 으로 묻는다.
 * - 꼭 누를 단추가 있는 단계는 사람이 그 단추를 누르고 조회가 끝나면 저절로 확인한다.
 * - [AI가 대신 하기] 는 `[따라 하기 대신]` 으로 그 단계만 시키고, 끝나면 칸만 다시 확인한다(단추는 AI 가 누른 것으로 본다).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { A2uiAction, ChatPanelItem } from "@dk-oasis/shared/chat-panel";
import { GuideSpotlight } from "@dk-oasis/shared/guide-spotlight";
import type { PortalShellSidePanelTab } from "@dk-oasis/shared/portal-shell";
import { screenOpsStore } from "@dk-oasis/shared/screen-ops";
import type { HelpGuideRequest } from "@/lib/help-guide/guide-bus";
import { checkQuestion, doQuestion, GUIDE_ACTION, GUIDE_SURFACE, guideCard, localCheck, verdictOf, type GuideNote } from "@/lib/help-guide/guide-flow";
import { disabledPresses, fieldValue, findField, guideKeep, guideRoots, isConfirmButton, pressedButton, stepPressOf, stepTargets } from "@/lib/help-guide/guide-targets";
import { aiCanDoTask } from "./screen-tasks";
import type { TurnOutcome } from "./agent-loop";

/** 단추를 누른 뒤 화면 조회가 시작되기를 기다리는 시간. */
const SETTLE_START_MS = 250;
/** 조회 중이 아닌 때가 이만큼 이어지면 끝난 것으로 본다. */
const SETTLE_QUIET_MS = 500;
const SETTLE_MAX_MS = 8000;
const POLL_MS = 100;

export const GUIDE_STOPPED = "따라 하기를 멈췄습니다.";
export const GUIDE_TAB_CLOSED = "따라 하던 화면 탭이 닫혀 따라 하기를 멈췄습니다.";
export const GUIDE_OTHER_TAB = "따라 하는 화면 탭을 연 뒤 다시 누르세요.";
export const GUIDE_EXIT_LABEL = "그만하기";

/** 단계에서 누를 단추가 흐릴 때 카드 글 — 사람이 직접 하는 일이라 까닭(권한·선택 순서)을 알린다. */
export function guideDisabledNote(labels: readonly string[]): string {
  return `${labels.map((l) => `[${l}]`).join(", ")} 단추가 지금 비활성화되어 있습니다. 권한이 없거나 먼저 선택할 것이 있습니다. 단추에 마우스를 올려 까닭을 확인하세요.`;
}
export const guideBarText = (title: string, index: number, total: number) => `「${title}」 따라 하기 · ${index + 1} / ${total}단계 · Esc 로 끝내기`;
export const guideConfirmWait = (labels: readonly string[]) => `${labels.map((l) => `[${l}]`).join(", ")} 처리를 마친 뒤 카드의 [확인]을 누르세요.`;

export interface HelpGuideDeps {
  push: (item: Omit<ChatPanelItem, "id">) => string;
  setItems: Dispatch<SetStateAction<ChatPanelItem[]>>;
  /** AI 에 묻는다(채팅에 shown 한 줄). 다른 답이 진행 중이면 null. */
  ask: (question: string, shown: string) => Promise<TurnOutcome | null>;
  busy: () => boolean;
  stopRun: () => void;
  activeTabId: () => string | null;
  /** 화면을 열고 그 탭 id. 열 수 없으면 까닭을 던진다. */
  openScreen: (pageId: string) => Promise<string>;
}

interface Run {
  req: HelpGuideRequest;
  index: number;
  tabId: string;
  /** 이 단계에서 사람이 누른 꼭 누를 단추. */
  pressed: Set<string>;
  cardId: string | null;
  /** 카드가 잠기지 않고 열려 있는가(열려 있으면 같은 카드를 고쳐 그린다). */
  cardOpen: boolean;
  /** 확인·대신 하기가 진행 중인가. */
  working: boolean;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface HelpGuide {
  start: (req: HelpGuideRequest) => Promise<void>;
  /** 단계 카드 단추면 처리하고 true. */
  onAction: (itemId: string, action: A2uiAction) => boolean;
  /** 지금 단계 카드의 [취소]면 멈추고 true. */
  onCancel: (itemId: string) => boolean;
  /** 질문이 시작돼 작은 화면이 모두 잠겼다. */
  cardLocked: () => void;
  /** 사용자가 따로 한 질문이 끝났다 — 지금 단계 카드를 다시 보인다. */
  afterTurn: () => void;
  /** AI 가 단추를 눌렀다 — 이 단계의 꼭 누를 단추면 누른 것으로 센다. */
  notePressed: (label: string) => void;
  /** 다른 작은 화면(AI 가 값을 묻는 칸 등)을 [취소] 했다 — 잠긴 단계 카드를 다시 보인다. */
  afterCancel: () => void;
  stop: (text: string | null) => void;
  spotlight: ReactNode;
}

export function useHelpGuide(deps: HelpGuideDeps, activeTabId: string | null, tabs: readonly PortalShellSidePanelTab[]): HelpGuide {
  const depsRef = useRef(deps);
  useLayoutEffect(() => {
    depsRef.current = deps;
  });
  const runRef = useRef<Run | null>(null);
  const [view, setView] = useState<{ tabId: string; index: number; seq: number; title: string; total: number } | null>(null);

  const syncView = () => {
    const g = runRef.current;
    setView(g ? { tabId: g.tabId, index: g.index, seq: g.req.seq, title: g.req.task.title, total: g.req.task.steps.length } : null);
  };

  /** 지금 단계 카드를 잠그고 아래 글을 바꾼다 — 지난 「다시 확인해 주세요」 글은 지운다. 질문으로 이미 잠긴 카드도 글을 바꾼다. */
  const lockCard = (note: string) => {
    const g = runRef.current;
    if (!g?.cardId) return;
    const id = g.cardId;
    const ui = guideCard(g.req.task, g.index, undefined, canAuto(g));
    g.cardOpen = false;
    depsRef.current.setItems((p) => p.map((x) => (x.id === id ? { ...x, ui, uiLocked: true, uiNote: note } : x)));
  };

  /** AI 가 이 일을 대신 할 수 있는가 — 아니면 카드에 [AI가 대신 하기] 를 넣지 않는다(권한 작업대·AI 권한 꺼짐). */
  const canAuto = (g: Run) => aiCanDoTask(g.req.task, screenOpsStore.get(g.tabId) ?? null);

  /** 지금 단계 카드 — 열린 카드는 고쳐 그리고, 잠겼으면 새로 붙인다. 안내 글이 없으면 흐린 단추를 알린다. */
  const showCard = (note?: GuideNote) => {
    const g = runRef.current;
    if (!g) return;
    const off = note ? [] : disabledPresses(g.req.task.steps[g.index], screenOpsStore.get(g.tabId) ?? null, guideRoots());
    const shown = note ?? (off.length > 0 ? { ok: false, plain: true, text: guideDisabledNote(off) } : undefined);
    const ui = guideCard(g.req.task, g.index, shown, canAuto(g));
    if (g.cardId && g.cardOpen) {
      const id = g.cardId;
      depsRef.current.setItems((p) => p.map((x) => (x.id === id ? { ...x, ui } : x)));
      return;
    }
    g.cardId = depsRef.current.push({ kind: "assistant", text: "", ui });
    g.cardOpen = true;
  };

  const stop = (text: string | null, cardNote = "멈춤") => {
    if (!runRef.current) return;
    // AI 가 확인·대신 하기 중이면 그 질문도 멈춘다.
    if (runRef.current.working && depsRef.current.busy()) depsRef.current.stopRun();
    lockCard(cardNote);
    runRef.current = null;
    syncView();
    if (text) depsRef.current.push({ kind: "status", text });
  };

  const advance = (cardNote: string) => {
    const g = runRef.current;
    if (!g) return;
    lockCard(cardNote);
    g.index += 1;
    g.pressed = new Set();
    if (g.index >= g.req.task.steps.length) {
      runRef.current = null;
      syncView();
      depsRef.current.push({ kind: "status", text: `「${g.req.task.title}」 따라 하기를 마쳤습니다.` });
      return;
    }
    showCard();
    syncView();
  };

  const onGuideTab = (g: Run) => depsRef.current.activeTabId() === g.tabId;

  /** 단추를 누른 뒤 화면의 조회가 끝날 때까지 기다린다. */
  const settle = async (g: Run) => {
    await sleep(SETTLE_START_MS);
    const until = Date.now() + SETTLE_MAX_MS;
    for (let quiet = Date.now(); Date.now() < until && runRef.current === g; ) {
      await sleep(POLL_MS);
      const loading = [...(screenOpsStore.get(g.tabId)?.grids.values() ?? [])].some((x) => x.loading());
      if (loading) quiet = Date.now();
      else if (Date.now() - quiet >= SETTLE_QUIET_MS) return;
    }
  };

  const check = async (by: "button" | "press" | "auto") => {
    const g = runRef.current;
    if (!g || g.working || depsRef.current.busy()) return;
    if (!onGuideTab(g)) {
      showCard({ ok: false, text: GUIDE_OTHER_TAB });
      return;
    }
    g.working = true;
    try {
      if (by === "press") await settle(g);
      if (runRef.current !== g) return;
      const index = g.index;
      const step = g.req.task.steps[index];
      const roots = guideRoots();
      const local = localCheck(step, {
        field: (name) => {
          const f = findField(name, roots);
          return f ? { found: true, value: fieldValue(f) } : { found: false, value: "" };
        },
        // AI 가 대신 한 단계는 AI 가 단추를 누른 것으로 본다(조회는 단추 없이 부르기도 한다).
        pressed: by === "auto" ? new Set(step.presses) : g.pressed,
      });
      if (!local.ok) {
        showCard({ ok: false, text: local.problems.join(" ") });
        return;
      }
      if (step.judge && by !== "auto") {
        lockCard("AI 확인 중");
        const outcome = await depsRef.current.ask(checkQuestion(g.req.name, g.req.task, index, local.passed), `${index + 1}단계 확인해 줘`);
        if (runRef.current !== g || g.index !== index) return;
        if (!outcome) {
          showCard({ ok: false, text: "진행 중인 답이 끝난 뒤 다시 [확인]을 누르세요." });
          return;
        }
        if (outcome.kind !== "answer") {
          showCard({ ok: false, text: outcome.kind === "error" ? "AI 확인을 마치지 못했습니다. 다시 [확인]을 누르거나 [건너뛰기]를 누르세요." : "확인을 멈췄습니다." });
          return;
        }
        if (verdictOf(outcome.text) === "retry") {
          showCard({ ok: false, text: "위 AI 답을 보고 다시 해 주세요." });
          return;
        }
      }
      advance(local.passed.length > 0 ? `확인됨: ${local.passed.join(", ")}` : "확인됨");
    } finally {
      g.working = false;
    }
  };

  const doStep = async () => {
    const g = runRef.current;
    if (!g || g.working || depsRef.current.busy()) return;
    if (!onGuideTab(g)) {
      showCard({ ok: false, text: GUIDE_OTHER_TAB });
      return;
    }
    const index = g.index;
    g.working = true;
    let outcome: TurnOutcome | null;
    try {
      lockCard("AI가 하는 중");
      outcome = await depsRef.current.ask(doQuestion(g.req.name, g.req.task, index), `${index + 1}단계 AI가 대신 해 줘`);
    } finally {
      g.working = false;
    }
    if (runRef.current !== g || g.index !== index) return;
    if (!outcome || outcome.kind !== "answer") {
      showCard({ ok: false, text: "AI가 이 단계를 마치지 못했습니다. 직접 하거나 [건너뛰기]를 누르세요." });
      return;
    }
    // AI 가 값을 묻는 작은 화면을 붙였으면 넘기지 않는다 — 답한 뒤(afterTurn) 이 단계 카드를 다시 보인다.
    if (outcome.ui) {
      lockCard("AI가 값을 물었습니다. 아래에 답하면 이 단계 카드를 다시 표시합니다.");
      return;
    }
    await check("auto");
  };

  const start = async (req: HelpGuideRequest) => {
    const d = depsRef.current;
    if (runRef.current) stop(null, "새 따라 하기로 바뀜");
    if (d.busy()) d.stopRun();
    d.push({ kind: "user", text: `${req.task.title} — AI와 따라 하기` });
    let tabId = d.activeTabId();
    try {
      if (req.pageId) tabId = await d.openScreen(req.pageId);
    } catch (e) {
      d.push({ kind: "error", text: `따라 하기를 시작하지 못했습니다. ${e instanceof Error ? e.message : ""}`.trim() });
      return;
    }
    if (!tabId) {
      d.push({ kind: "status", text: "따라 할 화면이 없습니다. 화면을 연 뒤 다시 누르세요." });
      return;
    }
    runRef.current = { req, index: 0, tabId, pressed: new Set(), cardId: null, cardOpen: false, working: false };
    d.push({
      kind: "assistant",
      text: `「${req.task.title}」 — ${req.task.steps.length}단계로 안내합니다. 화면에서 밝게 표시한 곳을 따라 하세요. 단계마다 확인한 뒤 다음 단계로 넘어갑니다.`,
    });
    showCard();
    syncView();
  };

  const onAction = (itemId: string, a: A2uiAction): boolean => {
    if (a.surfaceId !== GUIDE_SURFACE) return false;
    const g = runRef.current;
    if (!g || g.cardId !== itemId || g.working) return true;
    if (a.name === GUIDE_ACTION.check) void check("button");
    else if (a.name === GUIDE_ACTION.auto) void doStep();
    else if (a.name === GUIDE_ACTION.skip) advance("건너뜀");
    return true;
  };

  const onCancel = (itemId: string): boolean => {
    const g = runRef.current;
    if (!g || g.cardId !== itemId) return false;
    stop(GUIDE_STOPPED);
    return true;
  };

  const cardLocked = () => {
    if (runRef.current) runRef.current.cardOpen = false;
  };

  const afterTurn = () => {
    const g = runRef.current;
    if (g && !g.working && !g.cardOpen) showCard();
  };

  const notePressed = (label: string) => {
    const g = runRef.current;
    const hit = g ? stepPressOf(label, g.req.task.steps[g.index]) : null;
    if (g && hit) g.pressed.add(hit);
  };

  // 꼭 누를 단추를 사람이 누르면 — 다 눌렀으면 조회가 끝난 뒤 확인한다. 화면 처리보다 먼저 받으려고 capture 로 듣는다.
  useEffect(() => {
    if (!view) return undefined;
    const onClick = (e: MouseEvent) => {
      const g = runRef.current;
      if (!g || g.working || !onGuideTab(g)) return;
      const step = g.req.task.steps[g.index];
      const label = pressedButton(e.target, step, screenOpsStore.get(g.tabId) ?? null, guideRoots());
      if (!label) return;
      g.pressed.add(label);
      if (!step.presses.every((p) => g.pressed.has(p))) return;
      // 저장·삭제처럼 확인 창을 거치는 단추는 취소할 수 있어 저절로 넘기지 않는다 — 처리를 마친 뒤 [확인] 을 누르게 한다.
      const confirms = step.presses.filter((p) => isConfirmButton(p, screenOpsStore.get(g.tabId) ?? null));
      if (confirms.length > 0) showCard({ ok: true, plain: true, text: guideConfirmWait(confirms) });
      else void check("press");
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
    // check 는 ref 만 읽는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // Esc 로 끝낸다 — 대화 상자·목록이 열려 있거나 다른 곳이 이미 받은 Esc 는 그쪽 것이다.
  useEffect(() => {
    if (!view) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
      if (document.querySelector('[role="dialog"], [role="listbox"], [role="menu"]')) return;
      stop(GUIDE_STOPPED);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view !== null]);

  // 따라 하던 탭이 닫히면 멈춘다.
  useEffect(() => {
    const g = runRef.current;
    if (g && !tabs.some((t) => t.id === g.tabId)) stop(GUIDE_TAB_CLOSED);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs]);

  const getTargets = useCallback(() => {
    const g = runRef.current;
    if (!g) return [];
    return stepTargets(g.req.task.steps[g.index], screenOpsStore.get(g.tabId) ?? null, guideRoots());
  }, []);
  const getKeep = useCallback(() => guideKeep(), []);

  const spotlight = view ? (
    <GuideSpotlight
      key={`${view.seq}-${view.index}`}
      open={activeTabId === view.tabId}
      getTargets={getTargets}
      getKeep={getKeep}
      testId="help-guide-spotlight"
      bar={{ text: guideBarText(view.title, view.index, view.total), exitLabel: GUIDE_EXIT_LABEL, onExit: () => stop(GUIDE_STOPPED) }}
    />
  ) : null;

  return { start, onAction, onCancel, cardLocked, afterTurn, notePressed, afterCancel: afterTurn, stop: (text) => stop(text), spotlight };
}
