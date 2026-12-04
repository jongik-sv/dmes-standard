"use client";

/**
 * 도움말 문서 여러 개를 서버(helpDoc)에서 받는다 — 도움말 모달들이 함께 쓴다.
 * 권한을 먼저 보고, 없으면 서버를 부르지 않는다(403 을 정상 흐름으로 쓰지 않는다). 실패는 다시 열 때 다시 부른다.
 */
import { useEffect, useMemo, useState } from "react";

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

/** enabled(모달이 열림)일 때만 부른다. 돌려주는 stateOf 로 문서별 상태를 읽는다. */
export function useHelpDocs(list: readonly HelpDocKey[], enabled: boolean): { access: HelpAccess; stateOf: (d: HelpDocKey) => HelpDocState } {
  const access = useHelpAccess();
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
        return done.get(keyOf(userId, d)) ?? { status: "loading", message: HELP_LOADING };
      },
    [done, ready, read, readIt, userId]
  );
  return { access, stateOf };
}
