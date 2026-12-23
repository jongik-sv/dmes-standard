"use client";

/** AI 예약 결과 — 읽지 않은 결과와, 읽은 지 1시간이 안 된 결과를 최신순으로 보인다. 모양은 홈 공지 위젯의 클래스(home-styles.ts 의 .mcm-home-*)를 같이 쓴다. */
import { useCallback, useEffect, useRef, useState } from "react";

import { Badge, Button } from "@dk-oasis/shared/form";
import { openPortalPage, WidgetTitleExtra, type WidgetProps } from "@dk-oasis/shared/widget";

import { listResults } from "@/page-components/cmq/aiAgentJob/api";
import { errorText, requestRun, RESULT_READ_EVENT, resultDay, RESULTS_ARRIVED_EVENT, statusOf } from "@/page-components/cmq/aiAgentJob/model";
import { PAGE_ID, type ResultRow } from "@/page-components/cmq/aiAgentJob/types";

const LIMIT = 100;

type State = { status: "loading" } | { status: "error"; message: string } | { status: "ok"; rows: ResultRow[]; unreadCnt: number };

export default function AiResultsWidget({ refreshKey }: WidgetProps) {
  const [state, setState] = useState<State>({ status: "loading" });
  const seq = useRef(0);

  const load = useCallback(() => {
    const mine = ++seq.current;
    listResults({ recent: true, limit: LIMIT }).then(
      (r) => {
        if (mine === seq.current) setState({ status: "ok", ...r });
      },
      (e: unknown) => {
        if (mine === seq.current) setState({ status: "error", message: errorText(e) });
      },
    );
  }, []);

  useEffect(load, [load, refreshKey]);
  // 갱신 주기를 기다리지 않는다 — 새 결과가 나오거나 화면에서 읽으면 바로 맞춘다.
  useEffect(() => {
    window.addEventListener(RESULTS_ARRIVED_EVENT, load);
    window.addEventListener(RESULT_READ_EVENT, load);
    return () => {
      window.removeEventListener(RESULTS_ARRIVED_EVENT, load);
      window.removeEventListener(RESULT_READ_EVENT, load);
    };
  }, [load]);

  const open = (runId: string) => {
    requestRun(runId);
    openPortalPage(PAGE_ID);
    // 여는 순간 서버가 읽음으로 바꾸므로 목록에도 바로 표시한다.
    setState((s) => {
      if (s.status !== "ok" || !s.rows.some((r) => r.runId === runId && !r.read)) return s;
      return { ...s, rows: s.rows.map((r) => (r.runId === runId ? { ...r, read: true } : r)), unreadCnt: Math.max(0, s.unreadCnt - 1) };
    });
  };

  if (state.status === "loading") return <div className="mcm-home-state mcm-home-scroll">불러오는 중입니다.</div>;
  if (state.status === "error") {
    return (
      <div className="mcm-home-state mcm-home-state--error mcm-home-scroll" role="alert" data-testid="home-ai-results-error">
        <span>{state.message}</span>
        <Button size="sm" onClick={load}>
          다시 시도
        </Button>
      </div>
    );
  }
  return (
    <>
      <WidgetTitleExtra>{state.unreadCnt > 0 ? `읽지 않음 ${state.unreadCnt}건` : null}</WidgetTitleExtra>
      {state.rows.length === 0 ? (
        <div className="mcm-home-state mcm-home-scroll" data-testid="home-ai-results-empty">
          새 결과가 없습니다.
        </div>
      ) : (
        <div className="mcm-home-scroll">
          <ul className="mcm-home-nlist" data-testid="home-ai-results-list">
            {state.rows.map((r) => {
              const status = statusOf(r.status);
              return (
                <li
                  key={r.runId}
                  className="mcm-home-nlist__item mcm-home-mlist__item"
                  role="button"
                  tabIndex={0}
                  onClick={() => open(r.runId)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    open(r.runId);
                  }}
                >
                  <span className="mcm-home-nlist__title" title={r.title} style={r.read ? { fontWeight: 400, color: "var(--color-text-muted)" } : undefined}>
                    {r.title}
                  </span>
                  {status && r.status !== "DONE" ? <Badge label={status.label} tone={status.tone} /> : null}
                  <span className="mcm-home-nlist__meta">
                    <span>
                      {r.read ? "읽음 · " : ""}대상일 {resultDay(r)}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
