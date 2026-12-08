/** aiPanel/info·step·feedback 호출. */
import { createJsonApiClient } from "@/lib/http/json-api-client";
import type { AiMessage, AiPanelInfo, AiStepReply, AiToolCall } from "./types";

const api = createJsonApiClient();
const MENU_ID = "PORTAL_SHELL";
const PAGE_ID = /^[A-Za-z0-9_:/.-]{1,100}$/;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** 응답 봉투를 푼다. 서버가 거절했으면 서버 문구로 던진다. */
export function unwrapAiPanel(res: unknown): Record<string, unknown> {
  const env = isRecord(res) ? res : {};
  const meta = isRecord(env.meta) ? env.meta : {};
  if (meta.success === false) throw new Error(typeof meta.message === "string" && meta.message.trim() ? meta.message : "요청이 거부되었습니다.");
  const data = isRecord(env.data) ? env.data : {};
  return isRecord(data.result) ? { ...data, ...data.result } : data;
}

export function parseStepReply(out: Record<string, unknown>): AiStepReply {
  const calls: AiToolCall[] = (Array.isArray(out.toolCalls) ? out.toolCalls : []).filter(isRecord).map((c) => ({
    id: typeof c.id === "string" ? c.id : "",
    name: typeof c.name === "string" ? c.name : "unknown",
    input: isRecord(c.input) ? c.input : {},
    invalid: c.invalid === true,
  }));
  return {
    text: typeof out.text === "string" ? out.text : "",
    toolCalls: calls,
    finish: typeof out.finish === "string" ? out.finish : "stop",
    thinking: out.thinking === true,
    remainingToday: typeof out.remainingToday === "number" ? out.remainingToday : 0,
  };
}

async function call(action: "info" | "step" | "feedback", params: Record<string, unknown>, signal?: AbortSignal): Promise<Record<string, unknown>> {
  return unwrapAiPanel(await api.request<unknown>(`/api/mcm/oasis/aiPanel/${action}`, { method: "POST", body: { meta: { menuId: MENU_ID }, params }, signal }));
}

/** 이 사용자가 쓸 수 있는가. 확인하지 못하면 쓸 수 없는 것으로 본다. */
export async function fetchAiPanelInfo(): Promise<AiPanelInfo> {
  const out = await call("info", {});
  return {
    enabled: out.enabled === true,
    modelLabel: typeof out.modelLabel === "string" ? out.modelLabel : "",
    remainingToday: typeof out.remainingToday === "number" ? out.remainingToday : 0,
    thinkingSelectable: out.thinkingSelectable === true,
    imageInput: out.imageInput === true,
    feedbackRate: typeof out.feedbackRate === "number" && Number.isFinite(out.feedbackRate) ? Math.min(1, Math.max(0, out.feedbackRate)) : 0,
  };
}

export async function requestStep(req: { turnId: string; stepNo: number; pageId: string | null; messages: AiMessage[]; thinking?: boolean }, signal: AbortSignal): Promise<AiStepReply> {
  const params: Record<string, unknown> = { turnId: req.turnId, stepNo: req.stepNo, messagesJson: JSON.stringify(req.messages) };
  if (req.pageId && PAGE_ID.test(req.pageId)) params.pageId = req.pageId;
  if (req.thinking) params.thinking = true;
  return parseStepReply(await call("step", params, signal));
}

/** 만족도 한 건을 보낸다 — params 는 feedback.ts 의 buildFeedbackParams. 대화를 함께 남겼는지 돌려준다. */
export async function sendFeedback(params: Record<string, unknown>): Promise<{ conversationSaved: boolean }> {
  const out = await call("feedback", params);
  return { conversationSaved: out.conversationSaved === true };
}
