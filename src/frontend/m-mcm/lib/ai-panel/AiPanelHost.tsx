"use client";

/**
 * 포털 「AI 도우미」 — 채팅창(ChatPanel)과 반복(agent-loop)·격리 실행(code-runner)·업무 화면(screen-ops)을 잇는다.
 * 대화는 이 컴포넌트에만 있다(새로 고침하면 사라진다). 대상 화면은 질문을 보낼 때의 탭으로 고정되고, AI 가 화면을 열면 그 탭으로 바뀐다.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ChatPanel, clampChatPanelWidth, type ChatPanelConfirm, type ChatPanelItem } from "@dk-oasis/shared/chat-panel";
import { runInSandbox } from "@dk-oasis/shared/code-sandbox";
import type { PortalShellSidePanelTab } from "@dk-oasis/shared/portal-shell";
import { createScreenSession, screenOpsStore, type ScreenCellChange } from "@dk-oasis/shared/screen-ops";
import { openPortalPage } from "@dk-oasis/shared/widget";
import { usePortalMenuItems, usePortalMenuPageIds } from "@/lib/portal-menu-store";
import { runTurn, type TurnOutcome } from "./agent-loop";
import { requestStep } from "./api";
import { newTurnState, runScreenCode } from "./code-runner";
import { runMenuCommand } from "./menu-cli";
import { pageHelp } from "./page-help";
import { screenText } from "./screen-text";
import type { TurnRecord } from "./types";

const OPEN_WAIT_MS = 10_000;
/** 화면이 조회 조건·목록을 올릴 때까지 기다리는 시간. */
const REGISTER_WAIT_MS = 2_000;
const POLL_MS = 50;
const SETTLE_MS = 800;
/** 질문 하나에 여는 화면 수. */
const OPENS_MAX = 2;
/** 화면에 남기는 대화 항목 수. */
const ITEMS_MAX = 200;
const EMPTY_TEXT = "메뉴를 찾거나, 지금 화면을 조회하고 설명하고, 칸에 값을 넣어 드립니다.\n저장은 직접 눌러 주세요.\n\n예: 11월 폐기소모만 조회해줘";
const PHASE_TEXT = { ai: "답을 기다리는 중", menu: "메뉴 찾는 중", code: "코드 실행 중", search: "조회 기다리는 중", confirm: "확인을 기다리는 중" } as const;

export interface AiPanelHostProps {
  activeTabId: string | null;
  tabs: readonly PortalShellSidePanelTab[];
  modelLabel: string;
  width: number;
  onWidthChange: (width: number) => void;
  onClose: () => void;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function todayText(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** 업무 화면 위에 확인 창 같은 모달이 떠 있으면 만지지 않는다 — 사람도 그때는 화면을 만질 수 없다. */
function blockedReason(): string | null {
  const open = [...document.querySelectorAll('[aria-modal="true"]')].some((el) => el.getClientRects().length > 0);
  return open ? "화면에 대화 상자가 열려 있어 조작할 수 없습니다. 사용자에게 닫아 달라고 안내하세요." : null;
}

const cellText = (v: unknown) => (v == null ? "" : String(v)).slice(0, 60);

export function AiPanelHost({ activeTabId, tabs, modelLabel, width, onWidthChange, onClose }: AiPanelHostProps) {
  const menuItems = usePortalMenuItems();
  const menuPageIds = usePortalMenuPageIds();
  const [items, setItems] = useState<ChatPanelItem[]>([]);
  const [busyText, setBusyText] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ChatPanelConfirm | null>(null);
  const [target, setTarget] = useState<{ id: string; title: string } | null>(null);

  // 진행 중인 질문이 늘 최신 탭·메뉴를 보게 ref 로 읽는다.
  const latest = useRef({ activeTabId, tabs, menuItems, menuPageIds });
  latest.current = { activeTabId, tabs, menuItems, menuPageIds };
  const targetRef = useRef<{ id: string; title: string } | null>(null);
  const runRef = useRef<AbortController | null>(null);
  const historyRef = useRef<TurnRecord[]>([]);
  const undoRef = useRef(new Map<string, { tabId: string; changes: ScreenCellChange[] }>());
  const lastRef = useRef<{ question: string; tabId: string | null }>({ question: "", tabId: null });
  const seqRef = useRef(0);

  useEffect(() => () => runRef.current?.abort(), []);

  // 대상 탭이 닫히면 멈춘다.
  useEffect(() => {
    const t = targetRef.current;
    if (runRef.current && t && !tabs.some((x) => x.id === t.id)) runRef.current.abort();
  }, [tabs]);

  const push = useCallback((item: Omit<ChatPanelItem, "id">): string => {
    const id = `i${(seqRef.current += 1)}`;
    setItems((p) => [...p, { ...item, id }].slice(-ITEMS_MAX));
    return id;
  }, []);

  const setTargetTab = useCallback((t: { id: string; title: string } | null) => {
    targetRef.current = t;
    setTarget(t);
  }, []);

  const tabOf = (id: string | null | undefined) => latest.current.tabs.find((t) => t.id === id);
  /** 대상 탭이 닫혔으면 null. */
  const entry = () => {
    const t = tabOf(targetRef.current?.id);
    return t ? screenOpsStore.get(t.id) : null;
  };
  const describe = (): string | null => {
    const t = tabOf(targetRef.current?.id);
    if (!t) return null;
    const session = createScreenSession(() => screenOpsStore.get(t.id));
    const d = session.describe();
    return d ? screenText(d, t, todayText(), session.editedCount()) : null;
  };

  const ask = (text: string, signal: AbortSignal) =>
    new Promise<boolean>((resolve) => {
      if (signal.aborted) return resolve(false);
      const done = (v: boolean) => {
        signal.removeEventListener("abort", onAbort);
        setConfirm(null);
        resolve(v);
      };
      const onAbort = () => done(false);
      signal.addEventListener("abort", onAbort, { once: true });
      setConfirm({ text, onYes: () => done(true), onNo: () => done(false) });
    });

  const openPage = async (pageId: string, signal: AbortSignal, opens: { n: number }): Promise<string | null> => {
    // 내 메뉴에 있는 화면만 연다(메뉴는 서버가 권한으로 거른 것).
    if (!latest.current.menuPageIds?.has(pageId)) throw new Error(`없거나 볼 수 없는 화면입니다: ${pageId.slice(0, 100)}. menu find 로 pageId 를 찾으세요.`);
    // 이미 그 화면이 대상이면 다시 열지 않는다.
    const now = tabOf(targetRef.current?.id);
    if (now?.pageId === pageId && now.id === latest.current.activeTabId && !now.failed) return describe();
    if (opens.n >= OPENS_MAX) throw new Error(`질문 하나에 화면은 ${OPENS_MAX}개까지 엽니다. 더 열지 말고 지금까지 본 것으로 답하거나 사용자에게 되물으세요.`);
    opens.n += 1;
    openPortalPage(pageId);
    const until = Date.now() + OPEN_WAIT_MS;
    let tab: PortalShellSidePanelTab | undefined;
    for (;;) {
      await sleep(POLL_MS);
      if (signal.aborted) throw new Error("멈췄습니다.");
      const active = tabOf(latest.current.activeTabId);
      tab = active?.pageId === pageId ? active : latest.current.tabs.find((t) => t.pageId === pageId);
      if (tab && !tab.loading) break;
      if (Date.now() >= until) throw new Error("화면이 10초 안에 열리지 않았습니다.");
    }
    if (tab.failed) throw new Error("화면을 불러오지 못했습니다.");
    setTargetTab({ id: tab.id, title: tab.title });
    const tabId = tab.id;
    const ready = Date.now() + REGISTER_WAIT_MS;
    while (!screenOpsStore.get(tabId) && Date.now() < ready && !signal.aborted) await sleep(POLL_MS);
    // 열면서 스스로 조회하는 화면 — 앞 조회의 답으로 다음 조회를 시작하기도 하므로, 조회 중이 아닌 때가 이어져야 끝난 것으로 본다.
    const settleUntil = Date.now() + OPEN_WAIT_MS;
    const loading = () => [...(screenOpsStore.get(tabId)?.grids.values() ?? [])].some((g) => g.loading());
    for (let quietSince = Date.now(); Date.now() < settleUntil && !signal.aborted; ) {
      await sleep(POLL_MS);
      if (loading()) quietSince = Date.now();
      else if (Date.now() - quietSince >= SETTLE_MS) break;
    }
    return describe();
  };

  const send = async (question: string, retryTabId?: string | null) => {
    if (runRef.current) return;
    // [다시] 는 처음 물은 화면에서 한다.
    if (retryTabId != null && !tabOf(retryTabId)) {
      push({ kind: "status", text: "질문했던 화면이 닫혔습니다. 다시 입력해 주세요." });
      return;
    }
    const run = new AbortController();
    runRef.current = run;
    const active = tabOf(retryTabId === undefined ? latest.current.activeTabId : retryTabId);
    lastRef.current = { question, tabId: active?.id ?? null };
    setTargetTab(active ? { id: active.id, title: active.title } : null);
    push({ kind: "user", text: question });
    const turnId = `t${Date.now().toString(36)}${(seqRef.current += 1)}`;
    const turn = newTurnState();
    const opens = { n: 0 };
    const phase = (p: keyof typeof PHASE_TEXT) => {
      if (runRef.current === run) setBusyText(PHASE_TEXT[p]);
    };
    const note = (item: Omit<ChatPanelItem, "id">) => (runRef.current === run ? push(item) : null);
    phase("ai");
    const outcome: TurnOutcome = await runTurn(question, {
      signal: run.signal,
      history: historyRef.current,
      describe,
      onPhase: phase,
      step: (messages, stepNo) => requestStep({ turnId, stepNo, pageId: tabOf(targetRef.current?.id)?.pageId ?? null, messages }, run.signal),
      runMenu: (command) =>
        runMenuCommand(command, {
          items: latest.current.menuItems ?? [],
          allowed: latest.current.menuPageIds ?? new Set(),
          help: pageHelp,
          open: (pageId) => openPage(pageId, run.signal, opens),
        }),
      runCode: (code) => {
        note({ kind: "code", text: code });
        return runScreenCode(code, {
          runInSandbox,
          createSession: (getEntry) => createScreenSession(getEntry, { blocked: blockedReason }),
          getEntry: entry,
          targetId: () => targetRef.current?.id ?? "",
          open: (pageId, signal) => openPage(pageId, signal, opens),
          confirm: ask,
          signal: run.signal,
          turn,
          onPhase: phase,
          onStatus: (text) => void note({ kind: "status", text }),
          onChanges: (changes) => {
            const tabId = targetRef.current?.id;
            if (!tabId) return;
            const id = note({
              kind: "changes",
              changes: changes.map((c) => ({ label: `${c.rowKey} ${c.columnLabel}`, before: cellText(c.before), after: cellText(c.after) })),
            });
            if (id) undoRef.current.set(id, { tabId, changes });
          },
        });
      },
    }).catch((e: unknown): TurnOutcome => ({
      kind: "error",
      text: e instanceof Error && e.message ? e.message : "처리하지 못했습니다.",
      record: { question, messages: [], answer: "(답하지 못했습니다)" },
    }));
    // [새 대화] 나 화면 닫기로 버려진 질문이면 남기지 않는다.
    if (runRef.current !== run) return;
    runRef.current = null;
    setBusyText(null);
    setConfirm(null);
    historyRef.current = [...historyRef.current, outcome.record].slice(-10);
    if (outcome.kind === "answer") push({ kind: "assistant", text: outcome.text });
    else if (outcome.kind === "error") push({ kind: "error", text: outcome.text });
    else push({ kind: "status", text: "멈췄습니다" });
  };

  const undo = (id: string) => {
    const u = undoRef.current.get(id);
    if (!u) return;
    const r = createScreenSession(() => (tabOf(u.tabId) ? screenOpsStore.get(u.tabId) : null), { blocked: blockedReason }).undo(u.changes);
    const all = r.left.length === 0;
    if (all) undoRef.current.delete(id);
    else undoRef.current.set(id, { ...u, changes: r.left });
    const note = all ? "되돌렸습니다" : `${r.undone}칸을 되돌렸습니다. ${r.left.length}칸은 그 뒤 바뀌었거나 지금 화면에 보이지 않아 두었습니다`;
    setItems((p) => p.map((x) => (x.id === id ? { ...x, undone: all, note } : x)));
  };

  const reset = () => {
    runRef.current?.abort();
    runRef.current = null;
    historyRef.current = [];
    undoRef.current.clear();
    setItems([]);
    setBusyText(null);
    setConfirm(null);
  };

  const shown = busyText != null ? target : tabs.find((t) => t.id === activeTabId);
  return (
    <ChatPanel
      title="AI 도우미"
      subtitle={shown ? `화면: ${shown.title}` : `모델: ${modelLabel}`}
      items={items}
      emptyText={EMPTY_TEXT}
      busyText={busyText}
      confirm={confirm}
      width={clampChatPanelWidth(width)}
      onWidthChange={onWidthChange}
      onSend={(text) => void send(text)}
      onStop={() => runRef.current?.abort()}
      onNew={reset}
      onClose={onClose}
      onUndo={undo}
      onRetry={() => void send(lastRef.current.question, lastRef.current.tabId)}
    />
  );
}
