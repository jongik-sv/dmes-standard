/**
 * 글 한 조각 강조 — 글 안의 자리 `[시작, 끝)` 또는 찾는 말이 처음 나온 자리(대소문자 무시)를 `<mark>` 로 감싼다.
 * 서버가 준 자리가 글과 맞지 않으면(범위 밖) 찾는 말로 다시 찾고, 둘 다 없으면 글을 그대로 보인다.
 * 색은 의미 토큰(`--color-warning-soft`)만 쓴다. 여러 곳 강조·검색 결과 목록 강조는 하지 않는다(한 곳만).
 */
import type { ReactNode } from "react";

export interface HighlightTextProps {
  /** 보일 글. 비면 `empty` 를 보인다. */
  text: string | null | undefined;
  /** 강조 자리 `[시작, 끝)`(UTF-16 글자 위치). 맞지 않으면 무시하고 `query` 로 찾는다. */
  range?: readonly number[] | null;
  /** 찾는 말 — `range` 가 없거나 맞지 않을 때 처음 나온 자리를 강조한다(대소문자 무시). */
  query?: string | null;
  /** 글이 비었을 때 보일 것. 기본 빈 글. */
  empty?: ReactNode;
  /** 뿌리 `<span>` 의 data-testid. 없으면 뿌리를 만들지 않는다. */
  testId?: string;
}

/** 강조 세 조각 — 앞·강조·뒤. */
export interface HighlightSlices {
  before: string;
  hit: string;
  after: string;
}

/** 강조 자리를 계산한다(순수). `range` 가 맞으면 그 자리, 아니면 `query` 가 처음 나온 자리. 못 찾으면 null. */
export function highlightSlices(
  text: string | null | undefined,
  range?: readonly number[] | null,
  query?: string | null,
): HighlightSlices | null {
  if (!text) return null;
  if (range && range.length === 2) {
    const [s, e] = range;
    if (Number.isInteger(s) && Number.isInteger(e) && s >= 0 && e > s && e <= text.length) {
      return { before: text.slice(0, s), hit: text.slice(s, e), after: text.slice(e) };
    }
  }
  const q = (query ?? "").trim();
  if (!q) return null;
  const i = text.toUpperCase().indexOf(q.toUpperCase());
  return i < 0 ? null : { before: text.slice(0, i), hit: text.slice(i, i + q.length), after: text.slice(i + q.length) };
}

/** 강조 모양 — 옅은 경고 바탕, 글자색은 그대로, 굵게. */
export const HIGHLIGHT_MARK_STYLE = {
  background: "var(--color-warning-soft)",
  color: "inherit",
  padding: 0,
  fontWeight: 600,
} as const;

export function HighlightText({ text, range, query, empty = "", testId }: HighlightTextProps) {
  const m = highlightSlices(text, range, query);
  const body = !text ? (
    empty
  ) : m ? (
    <>
      {m.before}
      <mark style={HIGHLIGHT_MARK_STYLE}>{m.hit}</mark>
      {m.after}
    </>
  ) : (
    text
  );
  return testId ? <span data-testid={testId}>{body}</span> : <>{body}</>;
}
