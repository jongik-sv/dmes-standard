"use client";

/**
 * 도움말 따라 하기 통로 — 도움말 링크(HelpLinkArea)가 요청을 올리고, AI 도우미(use-ai-panel·AiPanelHost)가 받는다.
 * 같은 포털 안의 두 부품이 서로를 몰라도 되게 모듈 저장소로 둔다(설계 2026-12-18-help-guided-tasks §4).
 * available 은 AI 도우미가 켜진 사용자일 때만 참이다 — 거짓이면 도움말에 링크를 넣지 않는다.
 */
import { useSyncExternalStore } from "react";

import { guideTasksOf, type GuideDoc, type GuideTask } from "./guide-steps";

export interface HelpGuideRequest extends GuideDoc {
  task: GuideTask;
  /** 요청마다 커진다. */
  seq: number;
}

let available = false;
let pending: HelpGuideRequest | null = null;
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function setHelpGuideAvailable(value: boolean): void {
  if (available === value) return;
  available = value;
  emit();
}

export function useHelpGuideAvailable(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => available,
    () => false,
  );
}

/** 링크를 눌렀을 때 — 받아 줄 AI 도우미가 없거나 작업을 못 찾으면 false. */
export function requestHelpGuide(ref: string, task: number): boolean {
  const doc = guideTasksOf(ref);
  const t = doc?.tasks[task];
  if (!available || !doc || !t) return false;
  pending = { ref: doc.ref, pageId: doc.pageId, name: doc.name, task: t, seq: (seq += 1) };
  emit();
  return true;
}

/** 새 요청이 올 때마다 부른다(AI 칸 열기). 끊는 함수를 준다. */
export function onHelpGuideRequest(listener: () => void): () => void {
  let last = pending?.seq ?? 0;
  return subscribe(() => {
    if (!pending || pending.seq === last) return;
    last = pending.seq;
    listener();
  });
}

export function usePendingHelpGuide(): HelpGuideRequest | null {
  return useSyncExternalStore(
    subscribe,
    () => pending,
    () => null,
  );
}

/** 받은 요청을 지운다(같은 요청을 두 번 시작하지 않게). */
export function takeHelpGuide(req: HelpGuideRequest): void {
  if (pending?.seq !== req.seq) return;
  pending = null;
  emit();
}
