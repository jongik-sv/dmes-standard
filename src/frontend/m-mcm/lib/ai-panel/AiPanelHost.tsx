"use client";

/**
 * 포털 「AI 도우미」 — 채팅창(ChatPanel)과 반복(agent-loop)·격리 실행(code-runner)·업무 화면(screen-ops)을 잇는다.
 * 대화는 이 컴포넌트에만 있다(새로 고침하면 사라진다). 대상 화면은 질문을 보낼 때의 탭으로 고정되고, AI 가 화면을 열면 그 탭으로 바뀐다.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ChatPanel, clampChatPanelWidth, type ChatPanelConfirm, type ChatPanelFeedback, type ChatPanelItem, type ChatPanelRating, type ChatPanelThinking } from "@dk-oasis/shared/chat-panel";
import { runInSandbox } from "@dk-oasis/shared/code-sandbox";
import type { PortalShellSidePanelTab } from "@dk-oasis/shared/portal-shell";
import { attachedFiles, createScreenSession, screenOpsStore, type ScreenCellChange, type ScreenOption } from "@dk-oasis/shared/screen-ops";
import { openPortalPage } from "@dk-oasis/shared/widget";
import { HelpRefModal } from "@/lib/help/HelpRefModal";
import { fetchHelpCard, fetchHelpIndex, fetchHelpSection, findHelp, useHelpAccess, type HelpIndexItem } from "@/lib/help/help-doc";
import { requestHelpGuide, takeHelpGuide, usePendingHelpGuide } from "@/lib/help-guide/guide-bus";
import { rememberGuideTasks } from "@/lib/help-guide/guide-steps";
import { loadHelpDoc } from "@/lib/help/help-doc";
import { findScreenHelp, screenHelpMap } from "@/lib/help/screen-help";
import { usePortalMenuItems, usePortalMenuPageIds } from "@/lib/portal-menu-store";
import { runTurn, type TurnOutcome } from "./agent-loop";
import { requestStep, sendFeedback } from "./api";
import { downloadChat, pressedLine, type ChatItemMeta } from "./chat-export";
import { uiActionLine, uiActionQuestion } from "./ui-action";
import { blockedReason } from "./dialog-block";
import { buildFeedbackParams, didWork, shouldAskFeedback } from "./feedback";
import { newTurnState, runScreenCode, type ConfirmOptions } from "./code-runner";
import { citedSources, displayAnswer, type HelpSource } from "./help-cli";
import { IMAGES_MAX, prepareImages, type PreparedImage } from "./image-input";
import { makeSchedule } from "./make-schedule";
import { runMenuCommand } from "./menu-cli";
import { cardValue } from "./press-card";
import { screenText } from "./screen-text";
import {
  guideTaskOf,
  helpTasksSurface,
  pickedValuesFor,
  SCREEN_TASKS_FROM_HELP,
  SCREEN_TASKS_WITH_GUIDE,
  SCREEN_TASKS_LABEL,
  SCREEN_TASKS_NO_SCREEN,
  SCREEN_TASKS_SURFACE,
  SCREEN_TASKS_TITLE,
  screenTasksQuestion,
  screenTasksShown,
} from "./screen-tasks";
import type { TurnRecord } from "./types";
import { useHelpGuide } from "./use-help-guide";

const OPEN_WAIT_MS = 10_000;
/** 화면이 조회 조건·목록을 올릴 때까지 기다리는 시간. */
const REGISTER_WAIT_MS = 2_000;
const POLL_MS = 50;
const SETTLE_MS = 800;
/** 질문 하나에 여는 화면 수. */
const OPENS_MAX = 2;
/** 근거 표시에 쓰려고 기억하는 도움말 수. */
const SOURCES_MAX = 100;
/** 화면에 남기는 대화 항목 수. */
const ITEMS_MAX = 200;
const EMPTY_TEXT = "메뉴를 찾거나, 지금 화면을 조회하고 설명하고, 칸에 값을 넣어 드립니다.\n저장·삭제는 여기서 확인을 받고 누릅니다.\n\n예: 11월 폐기소모만 조회해줘";
/** 기억하는 확인 카드에 붙는 안내 줄. */
const ONCE_NOTE = "[계속] 하면 이 대화에서 같은 작업은 다시 묻지 않습니다.";
/** 할 일 목록에서 고른 따라 하기를 시작하지 못했을 때(도움말을 다시 읽어야 할 때). */
const GUIDE_START_FAILED = "따라 하기를 시작하지 못했습니다. 화면 도움말의 [AI와 따라 하기]를 눌러 주세요.";
/** 음성 입력 — 말을 멈추고 5초 조용하면 보낸다(사용자 요청 2026-12-23, 처음 3초). */
const VOICE_AUTO_SEND_MS = 5000;
/** 음성 입력 단축키(use-ai-panel 이 듣는다). */
export const VOICE_SHORTCUT_LABEL = "Ctrl+Shift+Space";
const PHASE_TEXT = { ai: "답을 기다리는 중", think: "생각하는 중", menu: "메뉴 찾는 중", help: "도움말 찾는 중", code: "코드 실행 중", search: "조회 기다리는 중", schedule: "예약 내용 확인하는 중", draft: "보고서를 구성하는 중(1분쯤 걸립니다)", confirm: "확인을 기다리는 중" } as const;

export interface AiPanelHostProps {
  activeTabId: string | null;
  tabs: readonly PortalShellSidePanelTab[];
  modelLabel: string;
  /** 질문에 그림을 붙일 수 있는가. */
  imageInput?: boolean;
  /** 일을 한 답에서 만족도를 물을 비율(0~1, 설계 2026-12-08-ai-feedback). 없으면 묻지 않는다. 「의견」 은 늘 있다. */
  feedbackRate?: number;
  /** 「생각」 켜고 끄기. 고를 수 없으면 주지 않는다. */
  thinking?: ChatPanelThinking;
  /** 「자동」 켜고 끄기 — 켜면 확인 카드 없이 처리한다. 없으면 늘 묻는다(같은 작업은 한 번만). */
  autoRun?: ChatPanelThinking;
  width: number;
  onWidthChange: (width: number) => void;
  onClose: () => void;
  /** 음성 입력 단축키를 누른 횟수 — 바뀔 때마다 마이크를 켜고 끈다. */
  voiceToggleSignal?: number;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function todayText(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** 바뀐 값 한 칸 — 고르는 칸이면 코드 대신 화면에 보이는 이름. */
const cellText = (v: unknown, options?: readonly ScreenOption[]) => cardValue(v, options).slice(0, 60);

export function AiPanelHost({ activeTabId, tabs, modelLabel, imageInput = false, feedbackRate = 0, thinking, autoRun, width, onWidthChange, onClose, voiceToggleSignal = 0 }: AiPanelHostProps) {
  const menuItems = usePortalMenuItems();
  const menuPageIds = usePortalMenuPageIds();
  const [items, setItems] = useState<ChatPanelItem[]>([]);
  const [busyText, setBusyText] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ChatPanelConfirm | null>(null);
  const [target, setTarget] = useState<{ id: string; title: string } | null>(null);

  const helpAccess = useHelpAccess();
  /** 다음 질문에 붙일 그림. */
  const [draftImages, setDraftImages] = useState<PreparedImage[]>([]);
  const [imageError, setImageError] = useState<string | null>(null);
  const [opened, setOpened] = useState<HelpSource | null>(null);

  // 진행 중인 질문이 늘 최신 탭·메뉴·권한을 보게 ref 로 읽는다.
  const latest = useRef({ activeTabId, tabs, menuItems, menuPageIds, helpAccess, thinking: thinking?.value === true, autoRun: autoRun?.value === true });
  latest.current = { activeTabId, tabs, menuItems, menuPageIds, helpAccess, thinking: thinking?.value === true, autoRun: autoRun?.value === true };
  const targetRef = useRef<{ id: string; title: string } | null>(null);
  const runRef = useRef<AbortController | null>(null);
  const historyRef = useRef<TurnRecord[]>([]);
  const undoRef = useRef(new Map<string, { tabId: string; changes: ScreenCellChange[] }>());
  /** 이 대화에서 AI 가 넣은 칸 — 탭 id → `${gridId}|${행 키}|${column}`(폼은 그 건의 키). 확인 카드에 ● 로 보인다. */
  const aiFilledRef = useRef(new Map<string, Set<string>>());
  /** 이 대화에서 확인받고 누른 [저장](성공했거나 결과를 모름) — 탭 id → 단추 이름·자리. 바뀐 것 없이 다시 누르면 카드에 경고를 붙인다(13h H2 고침 1회). */
  const savedRef = useRef(new Map<string, Set<string>>());
  /** 이 대화에서 [계속] 한 작업(화면·단추) — 같은 작업은 다시 묻지 않는다. [새 대화]·새로 고침에서 사라진다. */
  const approvedRef = useRef(new Set<string>());
  const lastRef = useRef<{ question: string; tabId: string | null; images: readonly PreparedImage[]; shown?: string }>({ question: "", tabId: null, images: [] });
  const seqRef = useRef(0);
  /** 이 대화에서 실제로 읽은 도움말(최근 것이 앞). 지난 질문에서 읽은 것도 AI 에 함께 보내므로 대화 동안 둔다. */
  const readRef = useRef<HelpSource[]>([]);
  /** 메뉴 설명용 도움말 목록 — 창을 새로 고칠 때까지 사용자·독자별로 한 번만 받는다. 실패는 기억하지 않는다. */
  const indexRef = useRef(new Map<string, Promise<HelpIndexItem[]>>());

  /** 답(항목)마다 근거로 든 도움말. */
  const sourcesRef = useRef(new Map<string, HelpSource[]>());
  /** 질문(항목)마다 시각과 화면 — 내려받을 때 쓴다. */
  const metaRef = useRef(new Map<string, ChatItemMeta>());
  const draftRef = useRef<PreparedImage[]>([]);
  /** 그림 줄이기 줄 — 하나씩 해야 장수를 맞게 센다. */
  const preparingRef = useRef<{ queue: Promise<void>; count: number; gen: number }>({ queue: Promise.resolve(), count: 0, gen: 0 });

  /** 답(항목)마다 만족도에 쓸 질문 정보. */
  const rateRef = useRef(new Map<string, { turnId: string; pageId: string | null; question: string }>());
  /** 이 대화에서 만족도를 물었는가 — 가끔 묻기는 한 대화 한 번까지. 사용자가 「의견」 으로 준 점수는 세지 않는다. */
  const askedRef = useRef(false);

  /** 그림을 기다리는 질문 — [멈춤] 으로 거둔다. */
  const waitRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      runRef.current?.abort();
      waitRef.current?.abort();
      attachedFiles.clear();
    },
    [],
  );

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
    // 코드 실행과 같은 막힘 규칙 — 모달이 떠 있으면 뒤 화면 목록은 canFill false, 단추는 맨 위 창의 것만 싣는다(13f-C).
    const session = createScreenSession(() => screenOpsStore.get(t.id), { blocked: blockedReason });
    const d = session.describe();
    return d ? screenText(d, t, todayText(), session.editedCount()) : null;
  };

  const ask = (text: string, signal: AbortSignal, opts?: ConfirmOptions) =>
    new Promise<boolean>((resolve) => {
      if (signal.aborted) return resolve(false);
      const done = (v: boolean) => {
        signal.removeEventListener("abort", onAbort);
        setConfirm(null);
        resolve(v);
      };
      const onAbort = () => done(false);
      signal.addEventListener("abort", onAbort, { once: true });
      setConfirm({ text, ...(opts?.surface ? { surface: opts.surface } : {}), ...(opts?.remember ? { note: ONCE_NOTE } : {}), onYes: () => done(true), onNo: () => done(false) });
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

  const setDraft = (images: PreparedImage[]) => {
    draftRef.current = images;
    setDraftImages(images);
  };
  const addImages = (files: File[]) => {
    const p = preparingRef.current;
    const gen = p.gen;
    p.count += 1;
    p.queue = p.queue.then(async () => {
      const r = await prepareImages(files, { existing: draftRef.current.length }).catch(() => ({ images: [], errors: ["그림을 읽지 못했습니다."] }));
      p.count -= 1;
      // [새 대화] 로 비운 뒤 늦게 끝난 것은 버린다.
      if (gen !== p.gen) return;
      setDraft([...draftRef.current, ...r.images]);
      setImageError(r.errors.join("\n") || null);
    });
  };
  /** 입력 칸에서 보낸 질문 — 붙인 그림을 함께 보낸다. 줄이는 중이면 끝나기를 기다린다. */
  const sendDraft = async (question: string) => {
    if (runRef.current) return;
    const p = preparingRef.current;
    if (p.count > 0) {
      const wait = new AbortController();
      waitRef.current = wait;
      setBusyText("그림을 준비하는 중");
      await p.queue;
      waitRef.current = null;
      setBusyText(null);
      // 기다리는 동안 [멈춤] 을 눌렀으면 보내지 않는다. 붙인 그림은 그대로 둔다.
      if (wait.signal.aborted) {
        push({ kind: "user", text: question });
        push({ kind: "status", text: "멈췄습니다" });
        return;
      }
    } else {
      setImageError(null); // 기다린 그림의 오류는 남겨 빠진 것을 알린다
    }
    const images = draftRef.current;
    setDraft([]);
    await send(question, { images });
  };

  /** shown = 채팅에 보일 질문(작은 화면 단추). 없으면 question 그대로. guide = 따라 하기가 보낸 질문(끝나도 단계 카드를 다시 붙이지 않는다). 끝난 결과를 준다. */
  const send = async (
    question: string,
    { retryTabId, images = [], shown, picked, guide = false }: { retryTabId?: string | null; images?: readonly PreparedImage[]; shown?: string; picked?: readonly string[]; guide?: boolean } = {},
  ): Promise<TurnOutcome | null> => {
    if (runRef.current) return null;
    // 작은 화면 답이면 고른 값을 이 실행 동안 둔다 — 그 값만 넣은 확인 단추는 한 번 묻지 않는다.
    const pickedNow = picked && picked.length > 0 ? { values: new Set(picked), used: false } : undefined;
    // 새 질문이 시작되면 지난 작은 화면은 모두 잠근다 — 나중에 눌러 맥락 없는 값이 가지 않게 한다.
    setItems((p) => (p.some((x) => x.ui && !x.uiLocked) ? p.map((x) => (x.ui && !x.uiLocked ? { ...x, uiLocked: true } : x)) : p));
    helpGuide.cardLocked();
    // [다시] 는 처음 물은 화면에서 한다.
    if (retryTabId != null && !tabOf(retryTabId)) {
      push({ kind: "status", text: "질문했던 화면이 닫혔습니다. 다시 입력해 주세요." });
      if (!guide) helpGuide.afterTurn();
      return null;
    }
    const run = new AbortController();
    runRef.current = run;
    const active = tabOf(retryTabId === undefined ? latest.current.activeTabId : retryTabId);
    lastRef.current = { question, tabId: active?.id ?? null, images, shown };
    const think = latest.current.thinking;
    setTargetTab(active ? { id: active.id, title: active.title } : null);
    // 원본은 [새 대화] 까지 둔다 — AI 가 코일 번호 등을 되물으면 다음 답에서 그림을 넣는다.
    const imageNames = attachedFiles.add(images.map((i) => i.file));
    const questionId = push({ kind: "user", text: shown ?? question, ...(images.length > 0 ? { images: images.map((i, n) => ({ id: i.id, url: i.dataUrl, name: imageNames[n] })) } : {}) });
    metaRef.current.set(questionId, { at: new Date(), screen: active?.title ?? null });
    const turnId = `t${Date.now().toString(36)}${(seqRef.current += 1)}`;
    const turn = newTurnState();
    const opens = { n: 0 };
    const phase = (p: keyof typeof PHASE_TEXT) => {
      if (runRef.current === run) setBusyText(PHASE_TEXT[p === "ai" && think ? "think" : p]);
    };
    const note = (item: Omit<ChatPanelItem, "id">) => (runRef.current === run ? push(item) : null);
    phase("ai");
    const outcome: TurnOutcome = await runTurn(question, {
      signal: run.signal,
      history: historyRef.current,
      images: images.map((i) => i.dataUrl),
      imageNames,
      describe,
      onPhase: phase,
      step: (messages, stepNo) => requestStep({ turnId, stepNo, pageId: tabOf(targetRef.current?.id)?.pageId ?? null, messages, thinking: think }, run.signal),
      runMenu: (command) => {
        if (/^\s*help\b/.test(command)) phase("help");
        return runMenuCommand(command, {
          items: latest.current.menuItems ?? [],
          allowed: latest.current.menuPageIds ?? new Set(),
          help: {
            access: latest.current.helpAccess,
            index: helpIndex,
            find: (q, audience) => findHelp(q, audience, run.signal),
            card: (ref, audience) => fetchHelpCard(ref, audience, run.signal),
            section: (ref, audience) => fetchHelpSection(ref, audience, run.signal),
            onRead: (s) => {
              if (runRef.current !== run) return;
              readRef.current = [s, ...readRef.current.filter((x) => x.ref !== s.ref || x.audience !== s.audience)].slice(0, SOURCES_MAX);
            },
          },
          open: (pageId) => openPage(pageId, run.signal, opens),
        });
      },
      makeSchedule: (input) =>
        makeSchedule(input, {
          question: shown ?? question,
          signal: run.signal,
          pageId: tabOf(targetRef.current?.id)?.pageId ?? null,
          onDraft: () => phase("draft"),
          confirm: (text) => {
            phase("confirm");
            return ask(text, run.signal);
          },
        }),
      runCode: (code) => {
        note({ kind: "code", text: code });
        return runScreenCode(code, {
          runInSandbox,
          createSession: (getEntry) => createScreenSession(getEntry, { blocked: blockedReason }),
          getEntry: entry,
          targetId: () => targetRef.current?.id ?? "",
          // 사람이 보고 있는 탭이어야 단추를 누른다.
          isTargetActive: () => !!targetRef.current && targetRef.current.id === latest.current.activeTabId,
          screenTitle: () => targetRef.current?.title ?? "",
          // 폼을 열거나 단추를 누른 코드의 결과에 질문 첫머리와 같은 화면 설명을 다시 붙인다(13f A2).
          describe,
          aiFilled: aiFilledRef.current,
          saved: savedRef.current,
          // 누른 단추는 「바꾼 내용」 에 되돌릴 수 없는 줄로 남긴다(내려받기에도 들어간다).
          onPressed: (label, at, skipped) => void note({ kind: "changes", changes: [{ label: pressedLine(label, at, skipped), before: "", after: "", fixed: true }] }),
          onAnyPress: (label) => helpGuide.notePressed(label),
          open: (pageId, signal) => openPage(pageId, signal, opens),
          confirm: ask,
          ...(pickedNow ? { picked: pickedNow } : {}),
          // 같은 작업은 한 번만 묻고, 「자동」 이면 묻지 않는다. 권한·탭 확인·열기 상한은 그대로다.
          confirmPolicy: {
            approved: approvedRef.current,
            auto: () => latest.current.autoRun,
            onSkipped: (head, by) =>
              void note({ kind: "status", text: by === "auto" ? `자동 처리: ${head}` : by === "picked" ? `작은 화면에서 고른 값이라 묻지 않고 진행: ${head}` : `확인한 작업이라 묻지 않고 진행: ${head}` }),
          },
          screenId: () => tabOf(targetRef.current?.id)?.pageId ?? targetRef.current?.id ?? "",
          signal: run.signal,
          turn,
          onPhase: phase,
          onStatus: (text) => void note({ kind: "status", text }),
          onChanges: (changes) => {
            const tabId = targetRef.current?.id;
            if (!tabId) return;
            const optionsOf = (c: ScreenCellChange) => entry()?.grids.get(c.gridId)?.columns().find((x) => x.key === c.column)?.options;
            const id = note({
              kind: "changes",
              changes: changes.map((c) => ({ label: `${c.rowKey} ${c.columnLabel}`, before: cellText(c.before, optionsOf(c)), after: cellText(c.after, optionsOf(c)) })),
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
    if (runRef.current !== run) return null;
    runRef.current = null;
    setBusyText(null);
    setConfirm(null);
    historyRef.current = [...historyRef.current, outcome.record].slice(-10);
    if (outcome.kind === "answer") {
      const sources = citedSources(outcome.text, readRef.current);
      // 일을 한 답이면 가끔(설정 비율, 한 대화 한 번) 「이 답 어땠나요?」 를 펼쳐 둔다. 모든 답에 「의견」 은 있다.
      const asked = shouldAskFeedback({ didWork: didWork(outcome.record), askedThisConversation: askedRef.current, rate: feedbackRate, random: Math.random() });
      if (asked) askedRef.current = true;
      const id = push({
        kind: "assistant",
        // 근거 표시만 온 답은 비지 않게 원문을 둔다.
        text: displayAnswer(outcome.text) || outcome.text,
        suggestions: outcome.suggestions,
        ...(outcome.ui ? { ui: outcome.ui } : {}),
        links: sources.map((s, i) => ({ id: String(i), label: s.title ? `${s.name} > ${s.title}` : s.name })),
        feedback: asked ? { asked: true } : {},
      });
      rateRef.current.set(id, { turnId, pageId: tabOf(targetRef.current?.id)?.pageId ?? null, question });
      if (sources.length > 0) sourcesRef.current.set(id, sources);
    } else if (outcome.kind === "error") push({ kind: "error", text: outcome.text });
    else push({ kind: "status", text: "멈췄습니다" });
    // 따라 하는 중 사용자가 따로 물었으면 답 뒤에 지금 단계 카드를 다시 보인다.
    if (!guide) helpGuide.afterTurn();
    return outcome;
  };

  const helpIndex = (audience: HelpSource["audience"]): Promise<HelpIndexItem[]> => {
    const key = `${latest.current.helpAccess.userId}\n${audience}`;
    const hit = indexRef.current.get(key);
    if (hit) return hit;
    const p = fetchHelpIndex(audience);
    indexRef.current.set(key, p);
    p.catch(() => indexRef.current.delete(key));
    return p;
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

  const setFeedback = (id: string, f: ChatPanelFeedback) => setItems((p) => p.map((x) => (x.id === id ? { ...x, feedback: f } : x)));
  /** 만족도 — 닫으면(null) 접기만 하고 아무것도 보내지 않는다. 1~3 점은 대화 전체를 함께 보낸다. */
  const rate = (id: string, rating: ChatPanelRating | null) => {
    const item = items.find((x) => x.id === id);
    const info = rateRef.current.get(id);
    if (!item?.feedback || !info || item.feedback.status === "sending" || item.feedback.status === "sent") return;
    if (!rating) {
      setFeedback(id, {});
      return;
    }
    const params = buildFeedbackParams({
      ...info,
      score: rating.score,
      source: item.feedback.asked ? "ASKED" : "USER",
      comment: rating.comment,
      ratedItemId: id,
      items,
      history: historyRef.current,
    });
    const asked = item.feedback.asked;
    setFeedback(id, { asked, status: "sending" });
    sendFeedback(params).then(
      (r) => setFeedback(id, { asked, status: "sent", conversationSaved: r.conversationSaved }),
      (e: unknown) => setFeedback(id, { asked, status: "failed", error: e instanceof Error && e.message ? e.message : "보내지 못했습니다. 다시 골라 주세요." }),
    );
  };

  const reset = () => {
    helpGuide.stop(null);
    runRef.current?.abort();
    runRef.current = null;
    historyRef.current = [];
    undoRef.current.clear();
    aiFilledRef.current.clear();
    savedRef.current.clear();
    approvedRef.current.clear();
    readRef.current = [];
    sourcesRef.current.clear();
    metaRef.current.clear();
    rateRef.current.clear();
    askedRef.current = false;
    attachedFiles.clear();
    preparingRef.current.gen += 1;
    lastRef.current = { question: "", tabId: null, images: [] };
    setDraft([]);
    setImageError(null);
    setItems([]);
    setBusyText(null);
    setConfirm(null);
  };

  /**
   * 화면 도움말의 「작업 순서」 작업 — 도움말이 없거나 읽을 수 없으면 null. 도움말 목록·문서는 한 번 받으면 다시 받지 않는다.
   * 따라 하기 저장소에도 올린다(목록에서 고르면 링크 없이 따라 하기를 시작한다).
   */
  const helpTasksOf = async (pageId: string) => {
    const access = latest.current.helpAccess;
    if (!access.ready || !access.read) return null;
    const help = findScreenHelp(screenHelpMap(await helpIndex("user"), []), pageId);
    const doc = help?.user ? await loadHelpDoc(help.user.ref, "user", access.userId) : null;
    if (!doc) return null;
    return { ref: doc.ref, tasks: rememberGuideTasks(doc.text, { ref: doc.ref, pageId: doc.pageId ?? pageId, name: doc.name }) };
  };

  /**
   * 「이 화면 할 일」 — 도움말에 「작업 순서」 가 있으면 AI 없이 바로 보인다. 없거나 못 읽으면 AI 에 묻는다.
   * 지금 탭이 AI 에 알릴 것도 없고 도움말 작업도 없으면 AI 를 부르지 않고 안내만 한다.
   */
  const tasksBusyRef = useRef(false);
  const askScreenTasks = async () => {
    if (runRef.current || tasksBusyRef.current) return;
    const t = tabOf(latest.current.activeTabId);
    if (!t) return;
    const shown = screenTasksShown(t.title);
    tasksBusyRef.current = true;
    let list = null;
    try {
      const help = await helpTasksOf(t.pageId);
      list = help ? helpTasksSurface(help.ref, help.tasks, screenOpsStore.get(t.id) ?? null) : null;
    } catch {
      list = null;
    } finally {
      tasksBusyRef.current = false;
    }
    if (runRef.current) return;
    if (list) {
      push({ kind: "user", text: shown });
      push({ kind: "assistant", text: list.guided > 0 ? SCREEN_TASKS_WITH_GUIDE : SCREEN_TASKS_FROM_HELP, ui: list.ui });
      return;
    }
    if (!createScreenSession(() => screenOpsStore.get(t.id), { blocked: blockedReason }).describe()) {
      push({ kind: "user", text: shown });
      push({ kind: "status", text: SCREEN_TASKS_NO_SCREEN });
      return;
    }
    void send(screenTasksQuestion(), { shown });
  };

  /** 따라 하기가 화면을 연다 — 지금 탭이 그 화면이면 그대로, 아니면 메뉴에 있을 때만 연다. */
  const openForGuide = async (pageId: string): Promise<string> => {
    const tail = (id: string) => id.slice(id.indexOf(":") + 1);
    const active = tabOf(latest.current.activeTabId);
    if (active && !active.failed && (active.pageId === pageId || tail(active.pageId) === tail(pageId))) return active.id;
    await openPage(pageId, new AbortController().signal, { n: 0 });
    const t = targetRef.current;
    if (!t) throw new Error("화면을 열지 못했습니다.");
    return t.id;
  };

  const helpGuide = useHelpGuide(
    {
      push,
      setItems,
      ask: (question, shownLine) => send(question, { shown: shownLine, guide: true }),
      busy: () => runRef.current != null,
      stopRun: () => runRef.current?.abort(),
      activeTabId: () => latest.current.activeTabId,
      openScreen: openForGuide,
    },
    activeTabId,
    tabs,
  );

  // 도움말 [AI와 따라 하기] — 요청을 한 번만 받아 시작한다.
  const guideRequest = usePendingHelpGuide();
  useEffect(() => {
    if (!guideRequest) return;
    takeHelpGuide(guideRequest);
    void helpGuide.start(guideRequest);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guideRequest]);

  const shown = busyText != null ? target : tabs.find((t) => t.id === activeTabId);
  return (
    <>
      <ChatPanel
        title="AI 도우미"
        subtitle={shown ? `화면: ${shown.title}` : `모델: ${modelLabel}`}
        items={items}
        emptyText={EMPTY_TEXT}
        busyText={busyText}
        voiceAutoSendMs={VOICE_AUTO_SEND_MS}
        voiceToggleSignal={voiceToggleSignal}
        voiceShortcutLabel={VOICE_SHORTCUT_LABEL}
        confirm={confirm}
        width={clampChatPanelWidth(width)}
        onWidthChange={onWidthChange}
        onSend={(text) => void sendDraft(text)}
        onStop={() => (runRef.current ?? waitRef.current)?.abort()}
        onNew={reset}
        onDownload={() => downloadChat(items, metaRef.current, items.length >= ITEMS_MAX)}
        onClose={onClose}
        onUndo={undo}
        onRetry={() => void send(lastRef.current.question, { retryTabId: lastRef.current.tabId, images: lastRef.current.images, shown: lastRef.current.shown })}
        thinking={thinking}
        autoRun={autoRun}
        screenTasks={{ label: SCREEN_TASKS_LABEL, title: SCREEN_TASKS_TITLE, disabled: !tabs.some((t) => t.id === activeTabId), onClick: () => void askScreenTasks() }}
        images={
          imageInput
            ? {
                max: IMAGES_MAX,
                items: draftImages.map((i) => ({ id: i.id, url: i.dataUrl, name: i.name })),
                onAdd: addImages,
                onRemove: (id) => {
                  setDraft(draftRef.current.filter((i) => i.id !== id));
                  setImageError(null);
                },
                error: imageError,
              }
            : undefined
        }
        // 추천 질문은 붙여 둔 그림을 보내지 않는다.
        onSuggest={(text) => void send(text)}
        onLink={(itemId, linkId) => setOpened(sourcesRef.current.get(itemId)?.[Number(linkId)] ?? null)}
        onFeedback={rate}
        // 작은 화면 단추 — 값을 다음 질문으로 보낸다. 보낸 화면은 「보냄」 한 줄과 함께 잠긴다.
        onUiAction={(itemId, action) => {
          if (helpGuide.onAction(itemId, action)) return;
          if (runRef.current) return;
          const line = uiActionLine(action, items.find((x) => x.id === itemId)?.ui);
          // 할 일 목록의 「직접 따라 하기」 — AI 에 보내지 않고 도움말 따라 하기를 시작한다(AI 가 값을 넣지 않는 화면).
          const guideTask = action.surfaceId === SCREEN_TASKS_SURFACE ? guideTaskOf(action.context.value) : null;
          if (guideTask) {
            setItems((p) => p.map((x) => (x.id === itemId ? { ...x, uiLocked: true, uiNote: `따라 하기: ${line}` } : x)));
            if (!requestHelpGuide(guideTask.ref, guideTask.task)) push({ kind: "status", text: GUIDE_START_FAILED });
            return;
          }
          setItems((p) => p.map((x) => (x.id === itemId ? { ...x, uiLocked: true, uiNote: `보냄: ${line}` } : x)));
          // 할 일 목록에서 고른 것은 할 일 문장이라 「고른 값」 으로 넘기지 않는다 — 저장·삭제 확인 카드를 건너뛰지 않게 한다.
          void send(uiActionQuestion(action), { shown: line, picked: pickedValuesFor(action, items.find((x) => x.id === itemId)?.ui) });
        }}
        // 작은 화면 [취소] — AI 에 보내지 않고 화면만 잠근다(2026-12-15 사용자 요청).
        onUiCancel={(itemId) => {
          if (helpGuide.onCancel(itemId)) return;
          if (runRef.current) return;
          setItems((p) => p.map((x) => (x.id === itemId ? { ...x, uiLocked: true, uiNote: "취소함" } : x)));
          // 따라 하는 중 AI 가 값을 묻는 칸을 취소했으면 단계 카드를 다시 보인다.
          helpGuide.afterCancel();
        }}
      />
      {opened && <HelpRefModal open onClose={() => setOpened(null)} refId={opened.ref} audience={opened.audience} />}
      {helpGuide.spotlight}
    </>
  );
}
