"use client";

/**
 * 도움말 문서 여러 개를 서버(helpDoc)에서 받는다 — 도움말 모달들이 함께 쓴다.
 * 권한을 먼저 보고, 없으면 서버를 부르지 않는다(403 을 정상 흐름으로 쓰지 않는다). 실패는 다시 열 때 다시 부른다.
 */
import { useEffect, useMemo, useState } from "react";

import { addGuideLinks } from "@/lib/help-guide/guide-steps";
import { useHelpGuideAvailable } from "@/lib/help-guide/guide-bus";
import { HELP_NOT_FOUND, loadHelpDoc, useHelpAccess, type HelpAccess, type HelpAudience, type HelpDocument } from "./help-doc";
import { rewriteHelpLinks } from "./help-links";

export interface HelpDocKey {
  ref: string;
  audience: HelpAudience;
}

export type HelpDocState =
  | { status: "loading" | "denied" | "error"; message: string }
  | { status: "ready"; doc: HelpDocument; markdown: string };

export const HELP_LOADING = "도움말을 불러오는 중입니다.";
export const HELP_LOAD_FAILED = "도움말을 불러오지 못했습니다. 창을 닫고 다시 여세요.";

const keyOf = (userId: string, d: HelpDocKey): string => `${userId}\n${d.audience}\n${d.ref}`;

/** 그리기에 쓸 글 — 문서 안 상대 링크를 같은 모달에서 열리는 주소로 바꾼다. */
const toMarkdown = (doc: HelpDocument): string => rewriteHelpLinks(doc.text, doc.ref, window.location.origin);

/** 링크를 넣은 글 — 같은 글을 그릴 때마다 다시 만들지 않는다. */
const guided = new Map<string, string>();
/** 사용자 문서에 「작업 순서」 가 있으면 따라 하기 목록·링크를 넣는다(AI 도우미가 켜진 사용자만, 설계 2026-12-18-help-guided-tasks §4). */
function withGuide(state: HelpDocState, audience: HelpAudience): HelpDocState {
  if (state.status !== "ready" || audience !== "user") return state;
  const key = `${state.doc.ref}\n${state.markdown}`;
  let markdown = guided.get(key);
  if (markdown === undefined) {
    markdown = addGuideLinks(state.markdown, { ref: state.doc.ref, pageId: state.doc.pageId, name: state.doc.name }, window.location.origin);
    if (guided.size > 50) guided.clear();
    guided.set(key, markdown);
  }
  return markdown === state.markdown ? state : { ...state, markdown };
}

/** enabled(모달이 열림)일 때만 부른다. 돌려주는 stateOf 로 문서별 상태를 읽는다. */
export function useHelpDocs(list: readonly HelpDocKey[], enabled: boolean): { access: HelpAccess; stateOf: (d: HelpDocKey) => HelpDocState } {
  const access = useHelpAccess();
  const guide = useHelpGuideAvailable();
  const [done, setDone] = useState<ReadonlyMap<string, HelpDocState>>(new Map());
  const { ready, read, readIt, userId } = access;
  const wanted = list.map((d) => `${d.audience}\n${d.ref}`).join("\n\n");

  useEffect(() => {
    if (!enabled || !ready || !wanted) return;
    let cancelled = false;
    for (const item of wanted.split("\n\n")) {
      const [audience, ref] = item.split("\n") as [HelpAudience, string];
      if (!(audience === "it" ? readIt : read)) continue;
      const put = (state: HelpDocState) => {
        if (!cancelled) setDone((m) => new Map(m).set(keyOf(userId, { ref, audience }), state));
      };
      loadHelpDoc(ref, audience, userId).then(
        (doc) => put(doc ? { status: "ready", doc, markdown: toMarkdown(doc) } : { status: "denied", message: HELP_NOT_FOUND }),
        () => put({ status: "error", message: HELP_LOAD_FAILED })
      );
    }
    return () => {
      cancelled = true;
    };
  }, [enabled, ready, read, readIt, userId, wanted]);

  const stateOf = useMemo(
    () =>
      (d: HelpDocKey): HelpDocState => {
        if (!ready) return { status: "loading", message: HELP_LOADING };
        if (!(d.audience === "it" ? readIt : read)) return { status: "denied", message: HELP_NOT_FOUND };
        const state = done.get(keyOf(userId, d)) ?? { status: "loading", message: HELP_LOADING };
        return guide ? withGuide(state, d.audience) : state;
      },
    [done, ready, read, readIt, userId, guide]
  );
  return { access, stateOf };
}
