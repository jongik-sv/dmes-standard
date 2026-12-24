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

/** user 의 images 는 data URL 이고 이번 질문에만 있다. */
export type AiMessage =
  | { role: "user"; text: string; images?: string[] }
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
  /** 「생각」 을 켜고 끌 수 있는가. */
  thinkingSelectable: boolean;
  /** 질문에 그림을 붙일 수 있는가. */
  imageInput: boolean;
  /** 일을 한 답에서 만족도를 물을 비율(0~1, 0 이면 묻지 않음). 「의견」 단추는 늘 있다. */
  feedbackRate: number;
}

/** 도구 하나를 실행한 결과 — `content` 는 AI 에 돌려줄 글. */
export interface ToolOutcome {
  content: string;
  error: boolean;
  /** 뒤에 붙일 새 화면 설명(JSON). 대상 화면이 바뀌었거나 폼·행을 열고 단추를 누르는 등 화면 모양을 바꿨을 때만. */
  screen?: string | null;
  /** 화면에 한 일 한 줄(「[저장] 누름 · 조회 3건」). 상한에 걸렸을 때 사용자에게 알린다. 한 일이 없으면 없다. */
  done?: string;
}

/** 질문 하나의 기록 — 다음 질문에 함께 보낸다. */
export interface TurnRecord {
  question: string;
  /** 붙인 그림 수 — 그림 자료는 다음 질문에 보내지 않는다. */
  imageCount?: number;
  /** 붙인 그림의 이름 — 다음 질문에서도 화면의 파일 칸에 이 이름으로 넣을 수 있다. */
  imageNames?: readonly string[];
  /** 도구 호출과 결과(짝이 맞는 것만). */
  messages: AiMessage[];
  answer: string;
}

/** 서버 AiPanelPrompt.SCREEN_MARKER 와 같아야 한다 — 글자 수 검사가 이 표시 앞까지만 센다. */
export const SCREEN_MARKER = "\n\n[화면 설명]\n";
/** 질문 하나의 AI 호출 상한(서버 AiPanelService.MAX_CALLS_PER_TURN 과 같아야 한다). */
export const MAX_STEPS = 16;
/** 질문 글자 수(서버도 같은 값을 본다). */
export const QUESTION_MAX = 2_000;
/** AI 에 돌려주는 도구 결과 글자 수. */
export const RESULT_MAX = 4_000;
