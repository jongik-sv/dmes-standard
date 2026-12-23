"use client";

/**
 * 「설명 고치기」의 [LLM 띄어쓰기 제안](`cleanSuggest`) — 붙여 쓴 설명(전주문칼라후처리코드)에 뜻 단위 빈칸을 넣은 글을 받는다.
 * 누르면 작업을 넣고(서버 전용 실행기, 연결을 쥐지 않음) 끝날 때까지 같은 글로 다시 부른다. 결과는 [칸에 넣기]로 입력 칸에 넣고,
 * 저장은 [고친 설명 저장](editClean)으로 한다. 모델은 서버 기본 모델이다. 입력 칸 글이 바뀌면 진행·결과를 지운다.
 */
import { memo, useEffect, useRef, useState } from "react";

import { Button } from "@dk-oasis/shared/form";
import { MutedText } from "@dk-oasis/shared/card";

import { cleanSuggest } from "./api";

/** 진행 확인 간격(ms)·최대 횟수(약 2분). */
export const CLEAN_SUGGEST_POLL_MS = 1500;
export const CLEAN_SUGGEST_MAX_POLLS = 80;

const ROW = { display: "flex", gap: "var(--spacing-xs)", alignItems: "center", flexWrap: "wrap" } as const;

export const LegacyCleanSuggest = memo(function LegacyCleanSuggest({
  text,
  disabled,
  onApply,
}: {
  /** 지금 입력 칸 글. */
  text: string;
  disabled: boolean;
  onApply: (suggestion: string) => void;
}) {
  const [state, setState] = useState<{ kind: "idle" } | { kind: "running" } | { kind: "done"; text: string; suggestion: string } | { kind: "failed"; error: string }>({
    kind: "idle",
  });
  const seq = useRef(0);
  useEffect(
    () => () => {
      seq.current += 1; // 떠나면 진행 확인을 멈춘다
    },
    [],
  );
  const trimmed = text.trim();
  // 글이 바뀌면(다른 컬럼을 고름·칸을 고침·제안을 넣음) 진행 확인을 멈추고 결과를 지운다 — 다른 글의 제안을 넣지 않게.
  useEffect(() => {
    seq.current += 1;
    setState({ kind: "idle" });
  }, [trimmed]);
  const run = async () => {
    const my = ++seq.current;
    setState({ kind: "running" });
    try {
      let r = await cleanSuggest(trimmed, true);
      for (let i = 0; r.status === "RUNNING" && i < CLEAN_SUGGEST_MAX_POLLS; i += 1) {
        await new Promise((res) => setTimeout(res, CLEAN_SUGGEST_POLL_MS));
        if (seq.current !== my) return;
        r = await cleanSuggest(trimmed);
      }
      if (seq.current !== my) return;
      if (r.status === "DONE" && r.suggestion) setState({ kind: "done", text: r.text, suggestion: r.suggestion });
      else setState({ kind: "failed", error: r.status === "RUNNING" ? "제안이 오래 걸립니다. 잠시 뒤 다시 누르세요." : (r.error ?? "제안을 받지 못했습니다.") });
    } catch (e) {
      if (seq.current === my) setState({ kind: "failed", error: e instanceof Error ? e.message : String(e) });
    }
  };
  return (
    <div style={ROW} data-testid="lgc-clean-suggest">
      <Button size="sm" aiPress="never" disabled={disabled || trimmed === "" || state.kind === "running"} onClick={() => void run()}>
        {state.kind === "running" ? "제안 받는 중…" : "LLM 띄어쓰기 제안"}
      </Button>
      {state.kind === "done" ? (
        <>
          <span data-testid="lgc-clean-suggest-text">{state.suggestion}</span>
          <Button size="sm" aiPress="never" onClick={() => onApply(state.suggestion)}>
            칸에 넣기
          </Button>
        </>
      ) : state.kind === "failed" ? (
        <MutedText>{state.error}</MutedText>
      ) : null}
    </div>
  );
});
