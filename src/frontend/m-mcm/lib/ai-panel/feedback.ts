/**
 * AI 도우미 만족도(설계 2026-12-08-ai-feedback) — 언제 물을지와 보낼 값을 만드는 순수 함수.
 * - 가끔 묻기: 일을 한 답(화면 열기·코드 실행·단추 누르기)에서만, 설정 비율(feedbackRate)로, 한 대화 한 번까지.
 * - 「의견」: 사용자는 아무 답에서나 점수를 줄 수 있다(source=USER). 이것은 가끔 묻기 횟수에 들지 않는다.
 * - 1~3 점이면 대화 전체(보인 대화 + AI 가 부른 도구·코드·결과)를 함께 보낸다. 4~5 점이면 점수만.
 */
import type { ChatPanelItem } from "@dk-oasis/shared/chat-panel";
import { QUESTION_MAX, type TurnRecord } from "./types";

/** 대화를 함께 남기는 가장 높은 점수. 서버 AiPanelService.FEEDBACK_KEEP_CONV_MAX_SCORE 와 같아야 한다. */
export const FEEDBACK_KEEP_CONV_MAX_SCORE = 3;
/** 대화 JSON 상한(글자). 서버 AiPanelService.FEEDBACK_CONV_MAX 와 같아야 한다. */
export const FEEDBACK_CONV_MAX = 1024 * 1024;
/** 아쉬운 점 상한(글자). 서버와 같다. */
export const FEEDBACK_COMMENT_MAX = 500;

export type FeedbackSource = "ASKED" | "USER";

/** 이번 질문이 일을 했는가 — 화면을 열었거나(menu open) 코드를 실행했다(조회·값 넣기·단추 누르기는 모두 run_code). AI 예약 등록도 일이다. 도움말·메뉴 찾기만 한 답은 아니다. */
export function didWork(record: Pick<TurnRecord, "messages">): boolean {
  return record.messages.some(
    (m) =>
      m.role === "assistant" &&
      (m.toolCalls ?? []).some((c) => c.name === "run_code" || c.name === "make_schedule" || (c.name === "menu_cli" && /^\s*menu\s+open\b/.test(String(c.input.command ?? "")))),
  );
}

/** 이 답에서 「이 답 어땠나요?」 를 펼칠지. random 은 [0,1) 값(Math.random). */
export function shouldAskFeedback(o: { didWork: boolean; askedThisConversation: boolean; rate: number; random: number; alreadyRated?: boolean }): boolean {
  if (!o.didWork || o.askedThisConversation || o.alreadyRated) return false;
  const rate = Number.isFinite(o.rate) ? Math.min(1, Math.max(0, o.rate)) : 0;
  return rate > 0 && o.random < rate;
}

/** 대화에 남기는 보인 항목 — 그림 자료는 이름만 둔다. */
function visibleItem(item: ChatPanelItem): Record<string, unknown> {
  const out: Record<string, unknown> = { id: item.id, kind: item.kind };
  if (item.text) out.text = item.text;
  if (item.images?.length) out.images = item.images.map((i) => i.name);
  if (item.changes?.length) out.changes = item.changes.map((c) => (c.fixed ? { label: c.label, fixed: true } : { label: c.label, before: c.before, after: c.after }));
  if (item.undone) out.undone = true;
  if (item.ui) out.ui = item.ui;
  if (item.uiNote) out.uiNote = item.uiNote;
  if (item.suggestions?.length) out.suggestions = item.suggestions;
  if (item.links?.length) out.links = item.links.map((l) => l.label);
  return out;
}

/**
 * 대화 JSON — `{ v, ratedItemId, truncated, items, transcript }`. max 를 넘으면 오래된 기록(transcript)부터, 그다음 오래된 항목부터 뺀다.
 * 그래도 넘으면(한 항목이 너무 큼) 뒤쪽 글만 남긴다. 뺐으면 truncated=true.
 */
export function buildConversationJson(o: { ratedItemId: string; items: readonly ChatPanelItem[]; history: readonly TurnRecord[]; max?: number }): string {
  const max = o.max ?? FEEDBACK_CONV_MAX;
  let items = o.items.map(visibleItem);
  let transcript = [...o.history];
  let truncated = false;
  const json = () => JSON.stringify({ v: 1, ratedItemId: o.ratedItemId, truncated, items, transcript });
  let s = json();
  while (s.length > max && transcript.length > 0) {
    transcript = transcript.slice(1);
    truncated = true;
    s = json();
  }
  while (s.length > max && items.length > 1) {
    items = items.slice(1);
    truncated = true;
    s = json();
  }
  if (s.length <= max) return s;
  const head = JSON.stringify({ v: 1, ratedItemId: o.ratedItemId, truncated: true, tail: "" });
  const tail = s.slice(-(max - head.length - 64));
  let out = JSON.stringify({ v: 1, ratedItemId: o.ratedItemId, truncated: true, tail });
  // 따옴표·역빗금이 이스케이프되며 늘어난 만큼 더 자른다.
  for (let cut = tail.length; out.length > max && cut > 0; ) {
    cut = Math.floor(cut * 0.9);
    out = JSON.stringify({ v: 1, ratedItemId: o.ratedItemId, truncated: true, tail: tail.slice(-cut) });
  }
  return out;
}

/** aiPanel/feedback 의 params. 사용자 ID 는 보내지 않는다(서버가 로그인 정보로 정한다). */
export function buildFeedbackParams(o: {
  turnId: string;
  pageId: string | null;
  score: number;
  source: FeedbackSource;
  question: string;
  comment?: string;
  ratedItemId: string;
  items: readonly ChatPanelItem[];
  history: readonly TurnRecord[];
  max?: number;
}): Record<string, unknown> {
  const params: Record<string, unknown> = { turnId: o.turnId, score: o.score, source: o.source, question: o.question.slice(0, QUESTION_MAX) };
  if (o.pageId && /^[A-Za-z0-9_:/.-]{1,100}$/.test(o.pageId)) params.pageId = o.pageId;
  if (o.score <= FEEDBACK_KEEP_CONV_MAX_SCORE) {
    const comment = (o.comment ?? "").trim().slice(0, FEEDBACK_COMMENT_MAX);
    if (comment) params.commentTxt = comment;
    params.convJson = buildConversationJson({ ratedItemId: o.ratedItemId, items: o.items, history: o.history, max: o.max });
  }
  return params;
}
