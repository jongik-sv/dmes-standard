/**
 * 접는 칸 `<details>` 갈라내기 — MarkdownView·doc-sections 가 쓰는 순수 함수(독립 모듈).
 *
 * 마크다운은 HTML 을 받지 않는다(markdown.ts). 이 두 태그만 예외로, 줄 단위 모양일 때 접는 칸으로 읽는다(GitHub·VS Code 미리보기와 같은 글).
 *
 * ```
 * <details>              ← 여는 줄. `<details open>` 이면 처음부터 펼친다
 * <summary>제목</summary> ← 여는 줄 뒤 첫 글 줄(또는 여는 줄 같은 줄). 없으면 「자세히」
 * 본문(마크다운 — 표·mermaid·접는 칸 안 접는 칸 가능)
 * </details>             ← 닫는 줄
 * ```
 *
 * - 태그는 줄 첫머리(들여쓰기 3칸 이하)에 홀로 있어야 한다. 다른 속성·다른 태그는 받지 않고 글자 그대로 둔다.
 * - 코드 블록(``` · ~~~) 안의 태그는 보지 않는다. 짝이 없는(닫히지 않은) `<details>` 는 글자 그대로 둔다.
 * - 제목(summary)은 한 줄 인라인 마크다운이다(굵게·코드·링크). 그 밖의 HTML 은 글자 그대로다.
 */
export type DetailsPiece =
  | { kind: "md"; text: string }
  | { kind: "details"; summary: string; open: boolean; body: string };

/** 접는 칸 제목이 없을 때 쓰는 글. */
export const DETAILS_DEFAULT_SUMMARY = "자세히";

const OPEN = /^[ \t]{0,3}<details(?:[ \t]+(open))?[ \t]*>[ \t]*(.*)$/i;
const CLOSE = /^[ \t]{0,3}<\/details>[ \t]*$/i;
const SUMMARY = /^[ \t]{0,3}<summary>(.*?)<\/summary>[ \t]*$/i;
const FENCE_OPEN = /^[ \t]{0,3}(`{3,}|~{3,})/;
const FENCE_CLOSE = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*$/;

/** 줄마다 코드 블록 안(여닫는 줄 포함)인지 — 닫는 펜스는 같은 글자를 같거나 더 길게 쓴 줄이다. */
function fenceMask(lines: readonly string[]): boolean[] {
  const mask: boolean[] = [];
  let open: string | null = null;
  for (const line of lines) {
    if (open) {
      mask.push(true);
      const c = FENCE_CLOSE.exec(line);
      if (c && c[1][0] === open[0] && c[1].length >= open.length) open = null;
      continue;
    }
    const o = FENCE_OPEN.exec(line);
    if (o) open = o[1];
    mask.push(Boolean(o));
  }
  return mask;
}

/** 여는 줄의 뒷글이 비었거나 `<summary>…</summary>` 하나뿐인가(그 밖의 글이 붙으면 여는 줄로 보지 않는다). */
function openTail(tail: string): { ok: boolean; summary: string | null } {
  const t = tail.trim();
  if (!t) return { ok: true, summary: null };
  const s = SUMMARY.exec(t);
  return s ? { ok: true, summary: s[1].trim() } : { ok: false, summary: null };
}

/** i 번째 줄이 여는 줄이면 그 정보. */
function openAt(lines: readonly string[], mask: readonly boolean[], i: number) {
  if (mask[i]) return null;
  const m = OPEN.exec(lines[i]);
  if (!m) return null;
  const tail = openTail(m[2] ?? "");
  return tail.ok ? { open: Boolean(m[1]), summary: tail.summary } : null;
}

/** from 번째 줄(여는 줄 다음)부터 짝이 되는 닫는 줄. 안쪽 접는 칸은 건너뛴다. 없으면 -1. */
function findClose(lines: readonly string[], mask: readonly boolean[], from: number): number {
  let depth = 1;
  for (let j = from; j < lines.length; j++) {
    if (mask[j]) continue;
    if (openAt(lines, mask, j)) depth += 1;
    else if (CLOSE.test(lines[j])) {
      depth -= 1;
      if (depth === 0) return j;
    }
  }
  return -1;
}

/** 맨 바깥 접는 칸만 갈라낸다(안쪽 접는 칸은 body 에 남고 그릴 때 다시 갈라낸다). */
export function splitDetailsBlocks(markdown: string): DetailsPiece[] {
  const lines = (markdown ?? "").replace(/\r\n?/g, "\n").split("\n");
  const mask = fenceMask(lines);
  const pieces: DetailsPiece[] = [];
  let text: string[] = [];
  const flush = () => {
    const joined = text.join("\n");
    if (joined.trim().length > 0) pieces.push({ kind: "md", text: joined });
    text = [];
  };
  let i = 0;
  while (i < lines.length) {
    const o = openAt(lines, mask, i);
    const end = o ? findClose(lines, mask, i + 1) : -1;
    if (!o || end === -1) {
      text.push(lines[i]);
      i += 1;
      continue;
    }
    let bodyStart = i + 1;
    let summary = o.summary;
    if (summary === null) {
      // 여는 줄 뒤 첫 글 줄이 <summary> 면 제목으로 쓴다(빈 줄은 건너뛴다).
      let k = bodyStart;
      while (k < end && lines[k].trim() === "") k += 1;
      const s = k < end && !mask[k] ? SUMMARY.exec(lines[k]) : null;
      if (s) {
        summary = s[1].trim();
        bodyStart = k + 1;
      }
    }
    flush();
    pieces.push({
      kind: "details",
      summary: summary || DETAILS_DEFAULT_SUMMARY,
      open: o.open,
      body: lines.slice(bodyStart, end).join("\n"),
    });
    i = end + 1;
  }
  flush();
  return pieces;
}

/** 줄마다 짝이 맞는 접는 칸 안(여닫는 줄 포함)인지 — 목차 나누기가 안쪽 제목을 절로 보지 않게 쓴다. */
export function detailsLineMask(lines: readonly string[]): boolean[] {
  const mask = fenceMask(lines);
  const inside = lines.map(() => false);
  let i = 0;
  while (i < lines.length) {
    const end = openAt(lines, mask, i) ? findClose(lines, mask, i + 1) : -1;
    if (end === -1) {
      i += 1;
      continue;
    }
    for (let j = i; j <= end; j++) inside[j] = true;
    i = end + 1;
  }
  return inside;
}
