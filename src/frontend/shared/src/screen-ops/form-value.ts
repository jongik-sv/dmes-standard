import { isRealDate } from "./values";
import type { ScreenOption } from "./types";

export type FormFieldType = "text" | "number" | "select" | "multi" | "date" | "datetime";

export interface FormValueRule {
  type?: FormFieldType;
  /** 고를 수 있는 값(select·multi). 이름으로 적은 값도 받는다. */
  options?: readonly ScreenOption[];
  maxLength?: number;
  min?: string;
  max?: string;
}

export type FormValueCheck = { ok: true; text: string } | { ok: false; reason: string };

const DATETIME = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/;

/** 입력 폼 칸에 넣을 글을 확인하고 화면이 받는 모양으로 바꾼다. 안 되면 쓸 수 있는 값을 함께 알린다. */
export function checkFormValue(rule: FormValueRule, raw: unknown): FormValueCheck {
  const no = (reason: string): FormValueCheck => ({ ok: false, reason });
  let text = raw === null || raw === undefined ? "" : String(raw);
  const { options, type } = rule;
  if (options) {
    // 선택지가 많아 값을 다 싣지 못했을 수 있다 — 이름이 하나로 맞으면 받는다.
    const pick = (t: string): string | null => {
      if (options.some((o) => o.value === t)) return t;
      const named = options.filter((o) => o.label === t);
      return named.length === 1 ? named[0].value : null;
    };
    const parts = type === "multi" ? text.split(",").map((t) => t.trim()).filter(Boolean) : [text];
    const picked = parts.map(pick);
    const bad = parts.filter((_, i) => picked[i] === null);
    if (bad.length > 0) {
      const near = options.filter((o) => bad.some((b) => b !== "" && o.label.includes(b)));
      const show = (near.length > 0 ? near : options).slice(0, 30).map((o) => `${JSON.stringify(o.value)}(${o.label})`);
      return no(`없는 값입니다: ${bad.join(", ") || '""'}. 쓸 수 있는 값: ${show.join(", ") || "없음"}${options.length > show.length ? " 등" : ""}`);
    }
    text = picked.join(",");
  }
  if (type === "number" && text !== "" && !Number.isFinite(Number(text))) return no("숫자로 적으세요.");
  if (type === "date" && text !== "" && !isRealDate(text)) return no("있는 날짜를 YYYY-MM-DD 로 적으세요.");
  if (type === "datetime" && text !== "") {
    const m = DATETIME.exec(isRealDate(text) ? `${text} 00:00` : text);
    if (!m || !isRealDate(m[1]) || Number(m[2]) > 23 || Number(m[3]) > 59 || Number(m[4] ?? 0) > 59) return no("있는 일시를 YYYY-MM-DD HH:mm:ss 로 적으세요.");
    text = `${m[1]} ${m[2]}:${m[3]}:${m[4] ?? "00"}`;
  }
  if ((type === "date" || type === "datetime") && text !== "") {
    const day = text.slice(0, 10);
    if (rule.min && day < rule.min.slice(0, 10)) return no(`${rule.min.slice(0, 10)} 이후로 적으세요.`);
    if (rule.max && day > rule.max.slice(0, 10)) return no(`${rule.max.slice(0, 10)} 이전으로 적으세요.`);
  }
  if (rule.maxLength && text.length > rule.maxLength) return no(`${rule.maxLength}자 이하로 적으세요.`);
  return { ok: true, text };
}
