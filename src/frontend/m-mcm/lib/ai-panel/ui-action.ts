/** 작은 화면(A2UI) 단추 → 다음 질문. 사용자에게 보일 한 줄과 AI 에 보낼 글을 나눈다. */
import type { A2uiAction, A2uiSurface } from "@dk-oasis/shared/chat-panel";
import { QUESTION_MAX } from "./types";

const VALUE_MAX = 60;

type Option = { label?: unknown; title?: unknown; value?: unknown };
type Field = { key?: unknown; label?: unknown; options?: unknown };

function addOptions(map: Map<string, string>, options: unknown, shownKey: "label" | "title"): void {
  if (!Array.isArray(options)) return;
  for (const o of options as Option[]) {
    if (typeof o === "string") continue;
    const shown = o?.[shownKey];
    if (typeof o?.value === "string" && typeof shown === "string") map.set(o.value, shown);
  }
}

/** 고르기 칸의 값 → 보일 글(그대로 글인 label 만). FormCard select 도 본다. */
function optionLabels(surface: A2uiSurface | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const c of Object.values(surface?.components ?? {})) {
    if (c.component === "ChoicePicker") addOptions(map, c.options, "label");
    else if (c.component === "PickList") addOptions(map, c.options, "title");
    else if (c.component === "FormCard" && Array.isArray(c.fields)) for (const f of c.fields as Field[]) addOptions(map, f?.options, "label");
  }
  return map;
}

/** FormCard 칸 key → 칸 이름. */
function fieldLabels(surface: A2uiSurface | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const c of Object.values(surface?.components ?? {}))
    if (c.component === "FormCard" && Array.isArray(c.fields))
      for (const f of c.fields as Field[]) if (typeof f?.key === "string" && typeof f.label === "string") map.set(f.key, f.label);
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

/** 채팅에 보일 한 줄 — 「이 사람으로 · 홍길동 (HONG01)」·「사유 넣기 · 사유 퇴사」. 고르기 칸의 값은 보이던 글로 바꾼다. */
export function uiActionLine(a: A2uiAction, surface?: A2uiSurface): string {
  const labels = optionLabels(surface);
  const fields = fieldLabels(surface);
  const values = Object.entries(a.context).flatMap(([k, v]) => {
    const name = fields.get(k);
    if (!name) return [valueText(v, labels)];
    // 입력 칸은 「칸 이름 값」, 빈 칸은 뺀다.
    return v == null || v === "" ? [] : [`${name} ${valueText(v, labels)}`];
  });
  return [a.userMessage, ...values].filter(Boolean).join(" · ").slice(0, QUESTION_MAX);
}

/**
 * 사용자가 고르거나 넣은 값 — 원래 값과 보인 글(고르기 칸 이름) 모두. 확인 카드의 AI 가 넣은 칸 값과 견주는 데 쓴다.
 * 빈 값과 참·거짓은 뺀다(카드 칸 값과 견줄 글이 아니다).
 */
export function uiActionValues(a: A2uiAction, surface?: A2uiSurface): string[] {
  const labels = optionLabels(surface);
  const out = new Set<string>();
  const addOne = (v: unknown) => {
    if (typeof v !== "string" && typeof v !== "number") return;
    const s = String(v).replace(/\s+/g, " ").trim();
    if (!s) return;
    out.add(s);
    const shown = labels.get(s);
    if (shown) out.add(shown.replace(/\s+/g, " ").trim());
  };
  for (const v of Object.values(a.context)) (Array.isArray(v) ? v : [v]).forEach(addOne);
  return [...out];
}

/** AI 에 보낼 질문 — 단추 이름과 값(JSON). 길면 값을 자른다. */
export function uiActionQuestion(a: A2uiAction): string {
  const head = `[작은 화면 답] 사용자가 작은 화면 ${a.surfaceId} 에서 「${a.userMessage}」(${a.name}) 단추를 눌렀다. 이 값으로 하던 일을 이어 한다.\n값: `;
  const json = JSON.stringify(a.context);
  const room = QUESTION_MAX - head.length;
  return head + (json.length <= room ? json : `${json.slice(0, room - 12)}…(잘림)`);
}
