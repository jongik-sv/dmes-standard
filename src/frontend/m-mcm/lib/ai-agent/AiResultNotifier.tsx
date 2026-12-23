"use client";

/**
 * AI 예약 결과 알림 — 포털이 열려 있는 동안 새 결과를 확인해 화면 위쪽에 카드를 띄운다(설계 2026-12-23-ai-scheduled-tasks §8.2).
 * - 닫거나 [보기] 를 누를 때까지 남는다. 3초 뒤 사라지는 토스트는 자리를 비운 사이 지나간다.
 * - 닫거나 읽은 결과는 같은 브라우저 창에서 다시 알리지 않는다. 새 창(다음 날 로그인)에서는 아직 읽지 않은 결과를 다시 알린다.
 * - 창이 가려져 있으면 확인하지 않고, 다시 보이면 바로 확인한다(화면 성능 가이드 R14).
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@dk-oasis/shared/form";
import { canDoButton, useUserButtonRbac } from "@dk-oasis/shared/layout";
import { openPortalPage } from "@dk-oasis/shared/widget";

import { listResults } from "@/page-components/cmq/aiAgentJob/api";
import { newsText, OPEN_RUN_EVENT, requestRun, RESULT_READ_EVENT, RESULTS_ARRIVED_EVENT } from "@/page-components/cmq/aiAgentJob/model";
import { PAGE_ID, SCREEN_ID, type ResultRow } from "@/page-components/cmq/aiAgentJob/types";

export const POLL_MS = 30_000;
const LIMIT = 20;
const DISMISSED_MAX = 100;

const CSS = `
.mcm-ai-news { position: fixed; top: 84px; left: 50%; transform: translateX(-50%); z-index: 150; box-sizing: border-box; display: flex; align-items: center; gap: var(--spacing-sm); max-width: min(640px, calc(100vw - 32px)); padding: 8px 12px; border: 1px solid var(--color-primary); border-radius: var(--radius-md); background: var(--color-bg); color: var(--color-text); font-size: var(--font-size-sm); box-shadow: var(--shadow-dropdown); }
.mcm-ai-news__text { min-width: 0; overflow-wrap: anywhere; font-weight: 600; }
`;

const dismissedKey = (userId: string) => `dmes.aiAgentJob.dismissed.${userId}`;

function loadDismissed(userId: string): string[] {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(dismissedKey(userId)) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function saveDismissed(userId: string, runIds: string[]): void {
  try {
    const all = new Set([...loadDismissed(userId), ...runIds]);
    sessionStorage.setItem(dismissedKey(userId), JSON.stringify([...all].slice(-DISMISSED_MAX)));
  } catch {
    // 저장하지 못하면 한 번 더 알릴 뿐이다.
  }
}

/** 결과를 볼 권한이 있는 사용자에게만 붙는다. 권한이 없으면 서버를 부르지 않는다. */
export function AiResultNotifier() {
  const rbac = useUserButtonRbac();
  if (!rbac.userId || !canDoButton(rbac, SCREEN_ID, "resultList")) return null;
  return <Notifier key={rbac.userId} userId={rbac.userId} />;
}

function Notifier({ userId }: { userId: string }) {
  const [news, setNews] = useState<ResultRow[]>([]);
  const seq = useRef(0);
  /** 지금까지 받은 결과. 처음 조회하기 전에는 null. */
  const known = useRef<Set<string> | null>(null);

  const dismiss = useCallback(
    (runIds: string[]) => {
      seq.current += 1; // 이미 보낸 조회가 방금 뺀 결과를 되돌리지 않게 한다.
      saveDismissed(userId, runIds);
      setNews((prev) => prev.filter((r) => !runIds.includes(r.runId)));
    },
    [userId],
  );

  const check = useCallback(async () => {
    if (document.visibilityState === "hidden") return;
    const mine = ++seq.current;
    let rows: ResultRow[];
    try {
      rows = (await listResults({ unreadOnly: true, limit: LIMIT })).rows;
    } catch {
      return; // 다음 차례에 다시 확인한다.
    }
    if (mine !== seq.current) return;
    const dismissed = loadDismissed(userId);
    // 다른 곳에서 읽은 결과는 목록에 없으므로 저절로 빠진다.
    const next = rows.filter((r) => !dismissed.includes(r.runId));
    setNews((prev) => (prev.length === next.length && prev.every((p, i) => p.runId === next[i].runId) ? prev : next));
    // 포털을 막 연 때는 위젯과 화면이 스스로 조회하므로 다시 시키지 않는다.
    const before = known.current;
    known.current = new Set([...(before ?? []), ...rows.map((r) => r.runId)]);
    if (before && rows.some((r) => !before.has(r.runId))) window.dispatchEvent(new Event(RESULTS_ARRIVED_EVENT));
  }, [userId]);

  useEffect(() => {
    const now = () => void check();
    const onRead = (e: Event) => dismiss([(e as CustomEvent<string>).detail]);
    now();
    const timer = setInterval(now, POLL_MS);
    document.addEventListener("visibilitychange", now);
    window.addEventListener(RESULT_READ_EVENT, onRead);
    return () => {
      seq.current += 1;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", now);
      window.removeEventListener(RESULT_READ_EVENT, onRead);
    };
  }, [check, dismiss]);

  if (news.length === 0) return null;

  const close = () => dismiss(news.map((r) => r.runId));
  const open = () => {
    // 한 건이면 그 결과를 바로 열고, 여러 건이면 「받은 결과」 목록을 보인다.
    if (news.length === 1) requestRun(news[0].runId);
    else window.dispatchEvent(new Event(OPEN_RUN_EVENT));
    openPortalPage(PAGE_ID);
    close();
  };

  return (
    <>
      <style href="mcm-ai-news" precedence="default">
        {CSS}
      </style>
      <div className="mcm-ai-news" role="status" data-testid="ai-result-news">
        <span className="mcm-ai-news__text">{newsText(news)}</span>
        <Button size="sm" variant="primary" onClick={open}>
          보기
        </Button>
        <Button size="sm" onClick={close}>
          닫기
        </Button>
      </div>
    </>
  );
}
