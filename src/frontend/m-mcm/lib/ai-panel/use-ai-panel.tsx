"use client";

/**
 * 포털 오른쪽 「AI 도우미」 칸(PortalShell sidePanel). 서버가 이 사용자에게 켜 두지 않았으면 undefined 라 단추도 칸도 없다.
 * 열림·폭·「생각」·「자동」 은 사용자별로 브라우저에 기억한다.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { getCurrentUser, type PortalShellSidePanel } from "@dk-oasis/shared/portal-shell";
import { CHAT_PANEL_DEFAULT_WIDTH, clampChatPanelWidth } from "@dk-oasis/shared/chat-panel";
import { onHelpGuideRequest, setHelpGuideAvailable } from "@/lib/help-guide/guide-bus";
import { AiPanelHost } from "./AiPanelHost";
import { fetchAiPanelInfo } from "./api";

interface Saved {
  open: boolean;
  width: number;
  /** 「생각」 을 켰는가. */
  thinking: boolean;
  /** 「자동」(확인 카드 없이 처리)을 켰는가. */
  autoRun: boolean;
}

const DEFAULT: Saved = { open: false, width: CHAT_PANEL_DEFAULT_WIDTH, thinking: false, autoRun: false };
const keyOf = (userId: string) => `dmes.aiPanel.${userId}`;

function load(userId: string): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(keyOf(userId)) ?? "null") as Partial<Saved> | null;
    return v ? { open: v.open === true, width: clampChatPanelWidth(v.width), thinking: v.thinking === true, autoRun: v.autoRun === true } : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

/** 음성 입력 단축키 — Ctrl+Shift+Space(맥도 Ctrl). Alt·⌘ 가 같이 눌리면 아니다. */
export function isVoiceShortcut(e: Pick<KeyboardEvent, "ctrlKey" | "shiftKey" | "altKey" | "metaKey" | "code">): boolean {
  return e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && e.code === "Space";
}

export function useAiPanel(): PortalShellSidePanel | undefined {
  const [ready, setReady] = useState<{ userId: string; modelLabel: string; thinkingSelectable: boolean; imageInput: boolean; feedbackRate: number } | null>(null);
  const [saved, setSaved] = useState<Saved>(DEFAULT);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [info, me] = await Promise.all([fetchAiPanelInfo(), getCurrentUser()]);
        if (!alive || !info.enabled || !me.ok) return;
        setSaved(load(me.user.id));
        setReady({ userId: me.user.id, modelLabel: info.modelLabel, thinkingSelectable: info.thinkingSelectable, imageInput: info.imageInput, feedbackRate: info.feedbackRate });
      } catch {
        // 확인하지 못하면 단추를 그리지 않는다.
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!ready) return undefined;
    // 폭을 끄는 동안 매번 쓰지 않는다.
    const t = setTimeout(() => {
      try {
        localStorage.setItem(keyOf(ready.userId), JSON.stringify(saved));
      } catch {
        // 저장하지 못해도 쓰는 데 지장이 없다.
      }
    }, 300);
    return () => clearTimeout(t);
  }, [ready, saved]);

  const toggle = useCallback(() => setSaved((p) => ({ ...p, open: !p.open })), []);

  // 도움말 따라 하기 — 켜진 사용자에게만 도움말에 링크가 생긴다. 링크를 누르면 칸을 연다(요청은 AiPanelHost 가 받는다).
  useEffect(() => {
    if (!ready) return undefined;
    const off = onHelpGuideRequest(() => setSaved((p) => (p.open ? p : { ...p, open: true })));
    setHelpGuideAvailable(true);
    return () => {
      off();
      setHelpGuideAvailable(false);
    };
  }, [ready]);

  // 음성 입력 단축키 — 어디서 눌러도 AI 칸을 열고 마이크를 켠다(다시 누르면 끈다). 2026-12-09 사용자 결정(호출어 대신 단축키).
  const [voiceSignal, setVoiceSignal] = useState(0);
  useEffect(() => {
    if (!ready) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (!isVoiceShortcut(e) || e.repeat) return;
      e.preventDefault();
      e.stopPropagation();
      setSaved((p) => (p.open ? p : { ...p, open: true }));
      setVoiceSignal((n) => n + 1);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [ready]);
  // 칸을 닫으면 신호를 0 으로 — 나중에 단추로 다시 열 때 마이크가 저절로 켜지지 않게 한다.
  useEffect(() => {
    if (!saved.open) setVoiceSignal(0);
  }, [saved.open]);
  const setWidth = useCallback((width: number) => setSaved((p) => ({ ...p, width })), []);
  const setThinking = useCallback((thinking: boolean) => setSaved((p) => ({ ...p, thinking })), []);
  const setAutoRun = useCallback((autoRun: boolean) => setSaved((p) => ({ ...p, autoRun })), []);

  return useMemo(() => {
    if (!ready) return undefined;
    return {
      label: "AI",
      open: saved.open,
      onToggle: toggle,
      render: ({ activeTabId, tabs }) => (
        <AiPanelHost
          activeTabId={activeTabId}
          tabs={tabs}
          modelLabel={ready.modelLabel}
          imageInput={ready.imageInput}
          feedbackRate={ready.feedbackRate}
          thinking={ready.thinkingSelectable ? { value: saved.thinking, onChange: setThinking } : undefined}
          autoRun={{ value: saved.autoRun, onChange: setAutoRun }}
          width={saved.width}
          onWidthChange={setWidth}
          onClose={toggle}
          voiceToggleSignal={voiceSignal}
        />
      ),
    };
  }, [ready, saved, toggle, setWidth, setThinking, setAutoRun, voiceSignal]);
}
