/** AI 채팅창 — 서버(aiPanel/step)와 주고받는 모양과 반복의 결과. 순수 타입만 둔다. */

export interface AiToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
  /** 서버가 인자를 읽지 못했거나 필수 인자가 비었다 — 실행하지 않는다. */
  invalid?: boolean;
}

export interface AiToolResult {
  toolCallId: string;
  content: string;
  error: boolean;
}

export type AiMessage =
  | { role: "user"; text: string }
  | { role: "assistant"; text: string; toolCalls?: { id: string; name: string; input: Record<string, unknown> }[] }
  | { role: "tool"; toolResults: AiToolResult[] };

export interface AiStepReply {
  text: string;
  toolCalls: AiToolCall[];
  finish: string;
  thinking: boolean;
  remainingToday: number;
}

export interface AiPanelInfo {
  enabled: boolean;
  modelLabel: string;
  remainingToday: number;
}

/** 도구 하나를 실행한 결과 — `content` 는 AI 에 돌려줄 글. */
export interface ToolOutcome {
  content: string;
  error: boolean;
  /** 뒤에 붙일 새 화면 설명(JSON). 대상 화면이 바뀌었을 때만. */
  screen?: string | null;
}

/** 질문 하나의 기록 — 다음 질문에 함께 보낸다. */
export interface TurnRecord {
  question: string;
  /** 도구 호출과 결과(짝이 맞는 것만). */
  messages: AiMessage[];
  answer: string;
}

/** 서버 AiPanelPrompt.SCREEN_MARKER 와 같아야 한다 — 글자 수 검사가 이 표시 앞까지만 센다. */
export const SCREEN_MARKER = "\n\n[화면 설명]\n";
/** 질문 하나의 AI 호출 상한(서버도 같은 값을 본다). */
export const MAX_STEPS = 8;
/** AI 에 돌려주는 도구 결과 글자 수. */
export const RESULT_MAX = 4_000;
