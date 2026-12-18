/**
 * 「이 화면 할 일」 — 채팅창 단추로 지금 화면에서 할 수 있는 일을 AI 에게 묻는다(설계 2026-12-18-ai-screen-tasks).
 * AI 는 지시문 [할 일 목록] 규칙대로 작은 화면 screen_tasks(PickList)로 답하고, 고른 일은 작은 화면 답으로 돌아온다.
 */
import type { A2uiAction, A2uiSurface } from "@dk-oasis/shared/chat-panel";
import { uiActionValues } from "./ui-action";

export const SCREEN_TASKS_LABEL = "이 화면 할 일";
export const SCREEN_TASKS_TITLE = "지금 화면에서 할 수 있는 일을 보여 주고, 고르면 그 일을 진행합니다";
/** 채팅에 보일 질문. */
export const SCREEN_TASKS_SHOWN = "이 화면에서 할 수 있는 일";
/** AI 가 쓰는 작은 화면 id — 지시문(AiPanelPrompt)과 같아야 한다. */
export const SCREEN_TASKS_SURFACE = "screen_tasks";
/** 열린 화면이 AI 에 아무것도 알리지 않을 때. */
export const SCREEN_TASKS_NO_SCREEN = "이 화면은 AI 가 읽을 수 있는 목록·입력·단추가 없습니다. 하고 싶은 일을 직접 입력해 주세요.";

/** AI 에 보낼 질문 — 머리표 [할 일 목록] 으로 지시문의 규칙을 고른다. */
export function screenTasksQuestion(): string {
  return `[할 일 목록] 사용자가 「${SCREEN_TASKS_LABEL}」 단추를 눌렀다. 지금 화면에서 할 수 있는 일을 작은 화면 ${SCREEN_TASKS_SURFACE} 로 보여 준다.`;
}

/**
 * 작은 화면 답에서 「사용자가 고른 값」 으로 넘길 값. 할 일 목록에서 고른 것은 할 일 문장이지 칸 값이 아니므로 넘기지 않는다
 * — 넘기면 그 문장과 같은 값을 넣은 저장·삭제 확인 카드를 건너뛸 수 있다.
 */
export function pickedValuesFor(a: A2uiAction, surface?: A2uiSurface): string[] | undefined {
  return a.surfaceId === SCREEN_TASKS_SURFACE ? undefined : uiActionValues(a, surface);
}
