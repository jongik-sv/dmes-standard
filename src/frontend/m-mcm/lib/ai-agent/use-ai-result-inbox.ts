"use client";

/**
 * AI 예약 결과를 포털 머리의 종 목록에 넘긴다(설계 2026-12-23-ai-scheduled-tasks §8.2). 그리기·안 읽은 건수·토스트는 종 단추가 맡는다.
 * - 읽지 않은 결과는 읽을 때까지, 읽은 결과는 읽은 뒤 1시간 동안 서버가 준다. 서버가 주지 않으면 목록에서 빠진다.
 * - 「모두 지우기」 를 누르면 읽은 결과만 이 브라우저 탭에서 보이지 않는다. 받은 결과 화면에는 그대로 있다.
 * - 창이 가려져 있으면 확인하지 않고, 다시 보이면 바로 확인한다(화면 성능 가이드 R14).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { canDoButton, useUserButtonRbac } from "@dk-oasis/shared/layout";
import type { PortalInboxItem, PortalShellInbox } from "@dk-oasis/shared/portal-shell";
import { openPortalPage } from "@dk-oasis/shared/widget";

import { listResults } from "@/page-components/cmq/aiAgentJob/api";
import { newsText, requestRun, RESULT_READ_EVENT, RESULTS_ARRIVED_EVENT } from "@/page-components/cmq/aiAgentJob/model";
import { PAGE_ID, SCREEN_ID, type ResultRow } from "@/page-components/cmq/aiAgentJob/types";

export const POLL_MS = 30_000;
const LIMIT = 100;
const NO_ROWS: ResultRow[] = [];

const sameRows = (a: readonly ResultRow[], b: readonly ResultRow[]) => a.length === b.length && a.every((r, i) => r.runId === b[i].runId && r.read === b[i].read);

export function inboxItem(r: ResultRow): PortalInboxItem {
  const made = r.status === "DONE" || r.status === "DONE_NOAI";
  return { id: r.runId, at: new Date(r.endedAt || r.schedAt).getTime(), kind: made ? "success" : "error", title: r.title, message: newsText(r), source: "AI 예약", read: r.read };
}

/** 결과를 볼 권한이 없으면 서버를 부르지 않고 undefined 다. */
export function useAiResultInbox(): PortalShellInbox | undefined {
  const rbac = useUserButtonRbac();
  const userId = rbac.userId && canDoButton(rbac, SCREEN_ID, "resultList") ? rbac.userId : "";
  const [state, setState] = useState<{ userId: string; rows: ResultRow[] }>({ userId: "", rows: NO_ROWS });
  const [cleared, setCleared] = useState<ReadonlySet<string>>(new Set());
  const seq = useRef(0);

  useEffect(() => {
    if (!userId) return;
    /** 지금까지 받은 결과. 처음 조회하기 전에는 null. */
    let known: Set<string> | null = null;
    const check = async () => {
      if (document.visibilityState === "hidden") return;
      const mine = ++seq.current;
      let rows: ResultRow[];
      try {
        rows = (await listResults({ recent: true, limit: LIMIT })).rows;
      } catch {
        return; // 다음 차례에 다시 확인한다.
      }
      if (mine !== seq.current) return;
      setState((prev) => (prev.userId === userId && sameRows(prev.rows, rows) ? prev : { userId, rows }));
      const before = known;
      known = new Set([...(before ?? []), ...rows.map((r) => r.runId)]);
      // 포털을 막 연 때는 위젯과 화면이 스스로 조회하므로 다시 시키지 않는다.
      if (before && rows.some((r) => !r.read && !before.has(r.runId))) window.dispatchEvent(new Event(RESULTS_ARRIVED_EVENT));
    };
    const now = () => void check();
    const onRead = (e: Event) => {
      const runId = (e as CustomEvent<string>).detail;
      seq.current += 1; // 이미 보낸 조회가 방금 읽은 결과를 읽지 않음으로 되돌리지 않게 한다.
      setState((prev) => (prev.rows.some((r) => r.runId === runId && !r.read) ? { ...prev, rows: prev.rows.map((r) => (r.runId === runId ? { ...r, read: true } : r)) } : prev));
    };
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
  }, [userId]);

  const onOpen = useCallback((runId: string) => {
    requestRun(runId);
    openPortalPage(PAGE_ID);
  }, []);
  const onClear = useCallback((ids: string[]) => setCleared((prev) => new Set([...prev, ...ids])), []);
  const rows = state.userId === userId ? state.rows : NO_ROWS;
  const items = useMemo(() => rows.filter((r) => !(r.read && cleared.has(r.runId))).map(inboxItem), [rows, cleared]);
  return useMemo(() => (userId ? { items, onOpen, onClear } : undefined), [userId, items, onOpen, onClear]);
}
