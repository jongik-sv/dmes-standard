/** 답 끝에 붙는 추천 질문 — 표식 줄 다음의 JSON 배열을 떼어 낸다. 모양이 깨지면 답 글만 남긴다. */

export const FOLLOWUPS_SENTINEL = "<<<FOLLOWUPS>>>";
const MAX = 3;
const LENGTH_MAX = 100;
/** 이 길이부터 잘린 표식으로 본다(`<<<`). */
const PARTIAL_MIN = 3;

/** 첫 `[` 부터 짝이 맞는 `]` 까지. 따옴표 안의 괄호는 세지 않는다. */
function firstArray(text: string): string | null {
  const start = text.indexOf("[");
  if (start < 0) return null;
  let depth = 0;
  let quoted = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "[") depth++;
    else if (c === "]" && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

function parseSuggestions(text: string): string[] {
  const json = firstArray(text);
  if (json == null) return [];
  let list: unknown;
  try {
    list = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const v of list) {
    if (typeof v !== "string") continue;
    const s = v.trim();
    // 길거나 여러 줄인 질문은 자르지 않고 뺀다 — 잘린 글을 그대로 보내면 뜻이 달라진다.
    if (s && s.length <= LENGTH_MAX && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(s)) out.add(s);
  }
  return [...out].slice(0, MAX);
}

/** 표식을 감싼 코드 울타리의 여는 줄이 끝에 홀로 남았으면 지운다. */
function dropOpenFence(text: string): string {
  const t = text.trimEnd();
  const fences = t.split("\n").filter((l) => /^[ \t]*```/.test(l)).length;
  return fences % 2 === 1 ? t.replace(/(^|\n)[ \t]*```[\w-]*$/, "").trimEnd() : t;
}

export function splitFollowups(raw: string): { text: string; suggestions: string[] } {
  // 모델이 괄호를 한둘 빠뜨리기도 한다. 배열이 바로 뒤따를 때만 표식으로 본다.
  const at = [...raw.matchAll(/^[ \t]*(?:<<<FOLLOWUPS>>>|<{2,3}FOLLOWUPS>{1,3}(?=[ \t]*\[))/gm)].at(-1);
  if (at) {
    return { text: dropOpenFence(raw.slice(0, at.index)), suggestions: parseSuggestions(raw.slice(at.index + at[0].length)) };
  }
  // 답이 길이 제한에 걸려 표식 중간에서 끊긴 때.
  const tail = /(?:^|\n)[ \t]*(<[<FOLLOWUPS>]*)\s*$/.exec(raw);
  if (tail && tail[1].length >= PARTIAL_MIN && FOLLOWUPS_SENTINEL.startsWith(tail[1])) {
    return { text: dropOpenFence(raw.slice(0, tail.index)), suggestions: [] };
  }
  return { text: raw, suggestions: [] };
}
