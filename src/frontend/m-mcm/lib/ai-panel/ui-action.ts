/** 작은 화면(A2UI) 단추 → 다음 질문. 사용자에게 보일 한 줄과 AI 에 보낼 글을 나눈다. */
import type { A2uiAction, A2uiSurface } from "@dk-oasis/shared/chat-panel";
import { QUESTION_MAX } from "./types";

const VALUE_MAX = 60;

/** 고르기 칸의 값 → 보일 글(그대로 글인 label 만). */
function optionLabels(surface: A2uiSurface | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const c of Object.values(surface?.components ?? {})) {
    if ((c.component !== "ChoicePicker" && c.component !== "PickList") || !Array.isArray(c.options)) continue;
    for (const o of c.options as { label?: unknown; title?: unknown; value?: unknown }[]) {
      const shown = c.component === "PickList" ? o?.title : o?.label;
      if (typeof o?.value === "string" && typeof shown === "string") map.set(o.value, shown);
    }
  }
  return map;
}

function valueText(v: unknown, labels: Map<string, string> = new Map()): string {
  if (v == null || v === "") return "(빈값)";
  if (Array.isArray(v)) return v.length === 0 ? "(고른 것 없음)" : v.map((x) => valueText(x, labels)).join(", ");
  if (typeof v === "string" && labels.has(v)) return labels.get(v) as string;
  if (typeof v === "boolean") return v ? "예" : "아니오";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return s.length > VALUE_MAX ? `${s.slice(0, VALUE_MAX)}…` : s;
}

/** 채팅에 보일 한 줄 — 「이 사람으로 · 홍길동 (HONG01)」. 고르기 칸의 값은 보이던 글로 바꾼다. */
export function uiActionLine(a: A2uiAction, surface?: A2uiSurface): string {
  const labels = optionLabels(surface);
  const values = Object.values(a.context).map((v) => valueText(v, labels));
  return [a.userMessage, ...values].filter(Boolean).join(" · ").slice(0, QUESTION_MAX);
}

/** AI 에 보낼 질문 — 단추 이름과 값(JSON). 길면 값을 자른다. */
export function uiActionQuestion(a: A2uiAction): string {
  const head = `[작은 화면 답] 사용자가 작은 화면 ${a.surfaceId} 에서 「${a.userMessage}」(${a.name}) 단추를 눌렀다. 이 값으로 하던 일을 이어 한다.\n값: `;
  const json = JSON.stringify(a.context);
  const room = QUESTION_MAX - head.length;
  return head + (json.length <= room ? json : `${json.slice(0, room - 12)}…(잘림)`);
}
