/** 작은 화면(A2UI) 단추 → 다음 질문. 사용자에게 보일 한 줄과 AI 에 보낼 글을 나눈다. */
import type { A2uiAction } from "@dk-oasis/shared/chat-panel";
import { QUESTION_MAX } from "./types";

const VALUE_MAX = 60;

function valueText(v: unknown): string {
  if (v == null || v === "") return "(빈값)";
  if (Array.isArray(v)) return v.length === 0 ? "(고른 것 없음)" : v.map(valueText).join(", ");
  if (typeof v === "boolean") return v ? "예" : "아니오";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return s.length > VALUE_MAX ? `${s.slice(0, VALUE_MAX)}…` : s;
}

/** 채팅에 보일 한 줄 — 「이 사용자로 · HONG01」. */
export function uiActionLine(a: A2uiAction): string {
  const values = Object.values(a.context).map(valueText);
  return [a.userMessage, ...values].filter(Boolean).join(" · ").slice(0, QUESTION_MAX);
}

/** AI 에 보낼 질문 — 단추 이름과 값(JSON). 길면 값을 자른다. */
export function uiActionQuestion(a: A2uiAction): string {
  const head = `[작은 화면 답] 사용자가 작은 화면 ${a.surfaceId} 에서 「${a.userMessage}」(${a.name}) 단추를 눌렀다. 이 값으로 하던 일을 이어 한다.\n값: `;
  const json = JSON.stringify(a.context);
  const room = QUESTION_MAX - head.length;
  return head + (json.length <= room ? json : `${json.slice(0, room - 12)}…(잘림)`);
}
