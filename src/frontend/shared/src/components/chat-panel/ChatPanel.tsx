"use client";

import { memo, useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type PointerEvent, type Ref } from "react";
import { IconX } from "@tabler/icons-react";
import { Button } from "../form/Button";
import { Input } from "../form/Input";
import { Textarea } from "../form/Textarea";
import { VoiceInputButton, type VoiceInputButtonHandle } from "../voice-input";
import { ChatText } from "./ChatText";
import { A2uiSurfaceView, type A2uiSurfaceHandle } from "./a2ui/A2uiSurfaceView";
import { confirmAnswer } from "./a2ui/spoken";
import { CONFIRM_YES, confirmSurface } from "./a2ui/confirm-surface";
import type { A2uiAction, A2uiSurface } from "./a2ui/surface";
import { ChatPanelStyle } from "./styles";

/** 채팅창 폭 범위(px). */
export const CHAT_PANEL_MIN_WIDTH = 320;
export const CHAT_PANEL_MAX_WIDTH = 640;
export const CHAT_PANEL_DEFAULT_WIDTH = 380;
/** 바꾼 값 카드에 처음 보이는 줄 수. */
const CHANGES_SHOWN = 5;
const KEY_STEP = 16;
/** 답 아래 추천 질문 수. */
const SUGGESTIONS_MAX = 3;
const THINKING_TIP = "답하기 전에 더 생각합니다. 답이 늦어집니다";
/** 열린 작은 화면을 그만두는 말 — 「아니요」 는 화면 안 고르기 답일 수 있어 넣지 않는다. */
const UI_CANCEL_WORDS = new Set(["취소", "취소해", "취소해줘", "그만", "그만해", "그만둬", "닫기", "닫아", "닫아줘", "cancel"]);
const isUiCancelWord = (t: string) => UI_CANCEL_WORDS.has(t.toLowerCase().replace(/[\s.,!~]/g, ""));
const CONFIRM_HINT = "확인 카드는 「계속」 또는 「아니요」로 답합니다";
/** 만족도 점수(5 가 가장 좋음). 이 값 이하면 아쉬운 점을 묻는다. */
const FEEDBACK_SCORES = [1, 2, 3, 4, 5] as const;
const FEEDBACK_ASK_COMMENT_MAX_SCORE = 3;
const FEEDBACK_COMMENT_MAX = 500;
const AUTO_RUN_TIP = "켜면 저장·삭제·실행도 확인 카드 없이 바로 처리합니다. 권한·제한은 그대로입니다";

/** 음성 글을 듣기 전 글 뒤에 붙인다. 앞 글이 빈칸으로 끝나지 않으면 한 칸 띄운다. */
function appendSpokenText(base: string, spoken: string, maxLength: number): string {
  const text = base && !/\s$/.test(base) ? `${base} ${spoken}` : base + spoken;
  return text.slice(0, maxLength);
}

/** 폭을 허용 범위로 맞춘다. 숫자가 아니면 기본 폭. */
export function clampChatPanelWidth(width: unknown): number {
  if (typeof width !== "number" || !Number.isFinite(width)) return CHAT_PANEL_DEFAULT_WIDTH;
  return Math.round(Math.min(CHAT_PANEL_MAX_WIDTH, Math.max(CHAT_PANEL_MIN_WIDTH, width)));
}

export interface ChatPanelChange {
  label: string;
  before: string;
  after: string;
  /** 되돌릴 수 없는 일(AI 가 누른 단추 등). 「label · 되돌릴 수 없음」 한 줄로 보이고 칸 수·되돌리기에 들지 않는다. */
  fixed?: boolean;
}

/** 바꾼 값 카드의 한 줄. */
const changeLine = (c: ChatPanelChange) => (c.fixed ? `${c.label} · 되돌릴 수 없음` : `${c.label} ${c.before || "(빈값)"} → ${c.after || "(빈값)"}`);

/** 질문에 붙인 그림. `url` 은 `data:image/…` 나 `blob:` 만 그린다(바깥 주소를 부르지 않는다). */
export interface ChatPanelImage {
  id: string;
  url: string;
  name: string;
}

/** 답 아래 작은 링크 단추(근거 도움말 등). */
export interface ChatPanelLink {
  id: string;
  label: string;
}

/**
 * 답 하나의 만족도 상태(assistant). 있으면 답 아래 흐린 「의견」 단추가 생기고, 누르면 1~5 점 줄이 펼쳐진다.
 * 상태는 호출부가 갖는다 — 점수를 고르면 `onFeedback` 을 부르고, 호출부가 보내는 동안·보낸 뒤 status 를 바꾼다.
 */
export interface ChatPanelFeedback {
  /** 처음부터 「이 답 어땠나요?」 줄을 펼쳐 둔다(가끔 묻기). 사용자가 닫으면 접힌다. */
  asked?: boolean;
  /** sending=보내는 중, sent=보냄(다시 고를 수 없음), failed=보내지 못함(다시 고를 수 있다). 없으면 아직 안 보냄. */
  status?: "sending" | "sent" | "failed";
  /** sent 일 때 대화를 함께 남겼는가 — 「대화를 저장했습니다」 를 붙인다. */
  conversationSaved?: boolean;
  /** failed 일 때 한 줄. */
  error?: string;
}

/** 사용자가 고른 만족도. comment 는 1~3 점일 때만(비어 있을 수 있다). */
export interface ChatPanelRating {
  score: number;
  comment?: string;
}

/** 질문에 붙일 그림 — 목록은 호출부가 갖는다. 보낸 뒤 비우는 것도 호출부가 한다. */
export interface ChatPanelImages {
  /** 질문 하나에 붙이는 최대 수(안내용). 넘는 파일도 `onAdd` 로 넘긴다 — 거르고 `error` 로 알리는 것은 호출부다. */
  max: number;
  items: readonly ChatPanelImage[];
  /** 붙여넣은 그림 파일, 또는 입력 칸에 끌어 놓은 파일(종류를 거르지 않는다). */
  onAdd: (files: File[]) => void;
  onRemove: (id: string) => void;
  error?: string | null;
}

export interface ChatPanelThinking {
  value: boolean;
  onChange: (value: boolean) => void;
}

/** 입력 아래 줄의 「지금 화면에서 할 일」 단추. 무엇을 보낼지는 호출부가 정한다. */
export interface ChatPanelScreenTasks {
  label: string;
  /** 마우스를 올리면 보이는 설명. */
  title?: string;
  /** 누를 수 없을 때(열린 화면이 없음 등). 진행 중에는 늘 막힌다. */
  disabled?: boolean;
  onClick: () => void;
}

export interface ChatPanelItem {
  id: string;
  /** user=질문, assistant=답, status=한 일 한 줄, error=오류, changes=바꾼 값 목록(되돌리기), code=실행한 코드(접음). */
  kind: "user" | "assistant" | "status" | "error" | "changes" | "code";
  text?: string;
  changes?: readonly ChatPanelChange[];
  /** 되돌렸는가(changes). */
  undone?: boolean;
  /** 되돌린 결과 안내(changes). */
  note?: string;
  /** 질문에 붙인 그림(user). */
  images?: readonly ChatPanelImage[];
  /** 추천 질문(assistant) — 마지막 답에만, 진행 중이 아닐 때 3개까지 보인다. */
  suggestions?: readonly string[];
  /** 답 아래 링크 단추(assistant). `onLink` 가 있을 때 보인다. */
  links?: readonly ChatPanelLink[];
  /** 답 아래 AI 가 만든 작은 화면(assistant, A2UI). */
  ui?: A2uiSurface;
  /** 작은 화면을 잠갔는가 — 값을 보냈거나 다음 질문이 시작됐다. */
  uiLocked?: boolean;
  /** 잠긴 작은 화면 아래 한 줄(예: 보냄: HONG01). */
  uiNote?: string;
  /** 답의 만족도(assistant). `onFeedback` 이 있고 이 값이 있을 때만 「의견」 을 그린다. */
  feedback?: ChatPanelFeedback;
}

export interface ChatPanelConfirm {
  text: string;
  /** 글 대신 보일 작은 화면(보이기만 함). 단추는 카드의 [아니요]·[계속] 이다. 없으면 글을 보인다. */
  surface?: A2uiSurface;
  /** 글 아래 흐린 안내 한 줄(예: [계속] 하면 같은 작업은 다시 묻지 않음). 없으면 그리지 않는다. */
  note?: string;
  onYes: () => void;
  onNo: () => void;
}

export interface ChatPanelProps {
  title: string;
  /** 제목 아래 한 줄(대상 화면 등). */
  subtitle?: string;
  items: readonly ChatPanelItem[];
  /** 대화가 없을 때 보이는 안내. */
  emptyText?: string;
  /** 진행 중 한 줄. 있으면 보내기를 막고 [멈춤] 을 보인다. */
  busyText?: string | null;
  /** 진행 중 사용자에게 묻는 확인 카드. */
  confirm?: ChatPanelConfirm | null;
  width: number;
  onWidthChange: (width: number) => void;
  onSend: (text: string) => void;
  onStop: () => void;
  onNew: () => void;
  onClose: () => void;
  onUndo: (id: string) => void;
  /** 마지막 오류 뒤 [다시] — 없으면 단추를 그리지 않는다. */
  onRetry?: () => void;
  /** 그림 붙여넣기·끌어 놓기. 없으면 글만 받는다. */
  images?: ChatPanelImages;
  /** 「생각」 켜고 끄기. 없으면 단추를 그리지 않는다. */
  thinking?: ChatPanelThinking;
  /**
   * 「자동」 켜고 끄기 — 켜면 호출부가 확인 카드 없이 처리한다. 없으면 단추를 그리지 않는다.
   * 진행 중에도 바꿀 수 있다(떠 있는 카드는 그대로 둔다). 켜진 동안 경고 색으로 보인다.
   */
  autoRun?: ChatPanelThinking;
  /** 「지금 화면에서 할 일」 단추. 없으면 그리지 않는다. */
  screenTasks?: ChatPanelScreenTasks;
  /** 추천 질문을 눌렀을 때(바로 보낸다). 없으면 추천 질문을 그리지 않는다. */
  onSuggest?: (text: string) => void;
  /** 답 아래 링크 단추를 눌렀을 때. */
  onLink?: (itemId: string, linkId: string) => void;
  /** 작은 화면의 단추를 눌렀을 때 — 호출부가 값을 다음 질문으로 보낸다. 없으면 작은 화면은 잠긴 채 보인다. */
  onUiAction?: (itemId: string, action: A2uiAction) => void;
  /** 열린 작은 화면의 [취소](또는 입력 칸 「취소」·「그만」) — 호출부가 화면을 잠근다. AI 에는 보내지 않는다. 없으면 [취소] 를 그리지 않는다. */
  onUiCancel?: (itemId: string) => void;
  /** 답의 만족도를 골랐을 때(rating) 또는 펼친 줄을 닫았을 때(null). 없으면 만족도를 그리지 않는다. */
  onFeedback?: (itemId: string, rating: ChatPanelRating | null) => void;
  /** 대화 내려받기. 없으면 단추를 그리지 않는다. */
  onDownload?: () => void;
  /** 입력 칸 옆 음성 입력 단추(브라우저 음성 인식이 있을 때만 보인다). 들은 글은 입력 칸에 넣는다. */
  voiceInput?: boolean;
  /**
   * 음성 자동 보내기 — 말을 멈추고 이만큼(ms) 조용하면 듣기를 끝내고 들은 글을 보낸다(쉬는 동안은 이어 듣는다).
   * 없으면 보내지 않는다(사람이 [보내기]). 사람이 마이크를 눌러 멈추거나 입력 칸에 쓰면 보내지 않는다.
   */
  voiceAutoSendMs?: number;
  /** 음성 입력 켜고 끄기 신호 — 값이 바뀔 때마다(0 제외) 마이크 단추를 누른 것처럼 한다(단축키). */
  voiceToggleSignal?: number;
  /** 음성 입력 단축키 글 — 마이크 말풍선에 붙인다. */
  voiceShortcutLabel?: string;
  maxLength?: number;
}

const isLocalImage = (url: string) => /^(data:image\/|blob:)/i.test(url);
const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

/** 붙여넣은 그림. 글이 함께 있으면(엑셀·워드) 글을 붙이게 빈 배열을 준다. */
function pastedImages(data: DataTransfer): File[] {
  if (data.getData("text/plain")) return [];
  return Array.from(data.files).filter((f) => f.type.startsWith("image/"));
}

function Thumbs({ images, onRemove, disabled }: { images: readonly ChatPanelImage[]; onRemove?: (id: string) => void; disabled?: boolean }) {
  const shown = images.filter((i) => isLocalImage(i.url));
  if (shown.length === 0) return null;
  return (
    <ul className="cm-chat__thumbs" aria-label="붙인 그림" data-testid={onRemove ? "chat-images" : undefined}>
      {shown.map((i) => (
        <li key={i.id} className="cm-chat__thumb">
          <img src={i.url} alt={i.name} title={i.name} draggable={false} />
          {onRemove && (
            <button type="button" aria-label={`${i.name} 빼기`} disabled={disabled} onClick={() => onRemove(i.id)}>
              <IconX size={12} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** 답 아래 만족도 — 접힘(「의견」) → 1~5 점 → (1~3 점) 아쉬운 점 한 줄 → 보냄. */
function FeedbackRow({ itemId, feedback, onFeedback }: { itemId: string; feedback: ChatPanelFeedback; onFeedback: (itemId: string, rating: ChatPanelRating | null) => void }) {
  const [open, setOpen] = useState(feedback.asked === true);
  const [score, setScore] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const status = feedback.status;
  if (status === "sent") {
    return (
      <div className="cm-chat__feedback" data-testid="chat-feedback-sent">
        <span className="cm-chat__muted">{feedback.conversationSaved ? "의견 보냄 · 고맙습니다. 대화를 저장했습니다." : "의견 보냄 · 고맙습니다."}</span>
      </div>
    );
  }
  if (!open) {
    return (
      <div className="cm-chat__feedback">
        <button type="button" className="cm-chat__feedback-open" onClick={() => setOpen(true)} data-testid="chat-feedback-open">
          의견
        </button>
      </div>
    );
  }
  const sending = status === "sending";
  const pick = (s: number) => {
    setScore(s);
    if (s > FEEDBACK_ASK_COMMENT_MAX_SCORE) onFeedback(itemId, { score: s });
  };
  const close = () => {
    setOpen(false);
    setScore(null);
    setComment("");
    onFeedback(itemId, null);
  };
  const askComment = score != null && score <= FEEDBACK_ASK_COMMENT_MAX_SCORE;
  const send = () => {
    if (score != null) onFeedback(itemId, { score, comment });
  };
  return (
    <div className="cm-chat__feedback cm-chat__feedback--open" role="group" aria-label="이 답 어땠나요?" data-testid="chat-feedback">
      <div className="cm-chat__row">
        <span className="cm-chat__muted">이 답 어땠나요?</span>
        {FEEDBACK_SCORES.map((s) => (
          <button
            key={s}
            type="button"
            className="cm-chat__score"
            aria-pressed={score === s}
            aria-label={`${s}점${s === 5 ? "(가장 좋음)" : s === 1 ? "(가장 나쁨)" : ""}`}
            disabled={sending}
            onClick={() => pick(s)}
          >
            {s}
          </button>
        ))}
        <button type="button" className="cm-chat__feedback-close" aria-label="닫기" disabled={sending} onClick={close}>
          <IconX size={12} />
        </button>
      </div>
      {askComment && (
        <div className="cm-chat__row cm-chat__feedback-comment">
          <Input
            value={comment}
            onChange={setComment}
            placeholder="무엇이 아쉬웠나요? (선택)"
            aria-label="무엇이 아쉬웠나요?"
            maxLength={FEEDBACK_COMMENT_MAX}
            disabled={sending}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) send();
            }}
          />
          <Button size="mini" variant="primary" disabled={sending} onClick={send} data-testid="chat-feedback-send">
            보내기
          </Button>
        </div>
      )}
      {sending && <span className="cm-chat__muted">보내는 중</span>}
      {status === "failed" && <span className="cm-chat__muted" role="alert">{feedback.error || "보내지 못했습니다. 다시 골라 주세요."}</span>}
    </div>
  );
}

interface AssistantViewProps {
  item: ChatPanelItem;
  onSuggest?: (text: string) => void;
  onLink?: (itemId: string, linkId: string) => void;
  onUiAction?: (itemId: string, action: A2uiAction) => void;
  onUiCancel?: (itemId: string) => void;
  onFeedback?: (itemId: string, rating: ChatPanelRating | null) => void;
  busy?: boolean;
  /** 말·글 답을 받을 작은 화면 손잡이 — 마지막 열린 화면에만 단다. */
  surfaceRef?: Ref<A2uiSurfaceHandle>;
}

function AssistantView({ item, onSuggest, onLink, onUiAction, onUiCancel, onFeedback, busy, surfaceRef }: AssistantViewProps) {
  const links = onLink ? (item.links ?? []) : [];
  const suggestions = onSuggest ? (item.suggestions ?? []).slice(0, SUGGESTIONS_MAX) : [];
  return (
    <div className="cm-chat__assistant">
      <ChatText text={item.text ?? ""} />
      {item.ui && (
        <A2uiSurfaceView
          surface={item.ui}
          locked={item.uiLocked || !onUiAction}
          lockedNote={item.uiNote}
          answerText={item.text}
          busy={busy}
          ref={surfaceRef}
          onAction={onUiAction ? (a) => onUiAction(item.id, a) : undefined}
          onCancel={onUiAction && onUiCancel ? () => onUiCancel(item.id) : undefined}
        />
      )}
      {links.length > 0 && (
        <div className="cm-chat__links" role="group" aria-label="근거" data-testid="chat-links">
          <span className="cm-chat__muted">근거</span>
          {links.map((l) => (
            <button key={l.id} type="button" className="cm-chat__link" onClick={() => onLink?.(item.id, l.id)}>
              {l.label}
            </button>
          ))}
        </div>
      )}
      {suggestions.length > 0 && (
        <div className="cm-chat__chips" role="group" aria-label="추천 질문" data-testid="chat-suggestions">
          {suggestions.map((s, i) => (
            <button key={i} type="button" className="cm-chat__chip" onClick={() => onSuggest?.(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
      {onFeedback && item.feedback && <FeedbackRow itemId={item.id} feedback={item.feedback} onFeedback={onFeedback} />}
    </div>
  );
}

function ChangesCard({ item, onUndo }: { item: ChatPanelItem; onUndo: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const changes = item.changes ?? [];
  const shown = all ? changes : changes.slice(0, CHANGES_SHOWN);
  // 되돌릴 수 없는 줄(누른 단추)은 칸 수와 되돌리기에 넣지 않는다.
  const cells = changes.filter((c) => !c.fixed).length;
  return (
    <div className="cm-chat__card" data-testid="chat-changes">
      {cells > 0 && <div>{`칸 ${cells}개를 바꿨습니다`}</div>}
      <ul>
        {shown.map((c, i) => (
          <li key={i}>{changeLine(c)}</li>
        ))}
      </ul>
      <div className="cm-chat__row">
        {changes.length > shown.length && (
          <Button size="mini" onClick={() => setAll(true)}>
            {`${changes.length - shown.length}개 더`}
          </Button>
        )}
        {cells === 0 ? null : item.undone ? (
          <span className="cm-chat__muted">{item.note ?? "되돌렸습니다"}</span>
        ) : (
          <>
            <Button size="mini" onClick={() => onUndo(item.id)} data-testid="chat-undo">
              되돌리기
            </Button>
            {item.note && <span className="cm-chat__muted">{item.note}</span>}
          </>
        )}
      </div>
    </div>
  );
}

interface ItemViewProps {
  item: ChatPanelItem;
  onUndo: (id: string) => void;
  onRetry?: () => void;
  onSuggest?: (text: string) => void;
  onLink?: (itemId: string, linkId: string) => void;
  onUiAction?: (itemId: string, action: A2uiAction) => void;
  onUiCancel?: (itemId: string) => void;
  onFeedback?: (itemId: string, rating: ChatPanelRating | null) => void;
  busy?: boolean;
  surfaceRef?: Ref<A2uiSurfaceHandle>;
}

const ItemView = memo(function ItemView({ item, onUndo, onRetry, onSuggest, onLink, onUiAction, onUiCancel, onFeedback, busy, surfaceRef }: ItemViewProps) {
  switch (item.kind) {
    case "user":
      return (
        <div className="cm-chat__user">
          {item.images && <Thumbs images={item.images} />}
          {item.text}
        </div>
      );
    case "assistant":
      return <AssistantView item={item} onSuggest={onSuggest} onLink={onLink} onUiAction={onUiAction} onUiCancel={onUiCancel} onFeedback={onFeedback} busy={busy} surfaceRef={surfaceRef} />;
    case "status":
      return <div className="cm-chat__status">{item.text}</div>;
    case "error":
      return (
        <div className="cm-chat__error" role="alert">
          {item.text}
          {onRetry && (
            <div className="cm-chat__row">
              <Button size="mini" onClick={onRetry} data-testid="chat-retry">
                다시
              </Button>
            </div>
          )}
        </div>
      );
    case "code":
      return (
        <details className="cm-chat__code">
          <summary>실행한 코드 보기</summary>
          <pre>{item.text}</pre>
        </details>
      );
    case "changes":
      return <ChangesCard item={item} onUndo={onUndo} />;
  }
});

/**
 * 도우미 채팅창 — 대화 목록, 진행 한 줄과 [멈춤], 확인 카드, 바꾼 값 되돌리기, 입력 칸. 보이기만 하고 대화·실행 상태는 호출부가 갖는다.
 * 왼쪽 끝을 끌어 폭을 바꾼다(제어형). 답은 글자로만 그린다({@link ChatText}).
 */
/** busy 가 켜진 뒤 지난 초 — 꺼지면 0. 답을 만드는 동안 1초마다 바뀌어 멈춘 것이 아님을 보인다. */
function useBusySeconds(busy: boolean): number {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    if (!busy) {
      setSec(0);
      return undefined;
    }
    const start = Date.now();
    const t = setInterval(() => setSec(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(t);
  }, [busy]);
  return sec;
}

/** 지난 시간 글 — 3초 전에는 비운다(바로 끝나는 답에 깜빡이지 않게). */
const elapsedText = (sec: number) => (sec < 3 ? "" : sec < 60 ? `${sec}초` : `${Math.floor(sec / 60)}분 ${sec % 60}초`);

export function ChatPanel({
  title,
  subtitle,
  items,
  emptyText,
  busyText,
  confirm,
  width,
  onWidthChange,
  onSend,
  onStop,
  onNew,
  onDownload,
  onClose,
  onUndo,
  onRetry,
  images,
  thinking,
  autoRun,
  screenTasks,
  onSuggest,
  onLink,
  onUiAction,
  onUiCancel,
  onFeedback,
  voiceInput = true,
  voiceAutoSendMs,
  voiceToggleSignal = 0,
  voiceShortcutLabel,
  maxLength = 2000,
}: ChatPanelProps) {
  const [draft, setDraft] = useState("");
  const rootRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; width: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const composerRef = useRef<HTMLDivElement>(null);
  const [dropping, setDropping] = useState(false);
  /** 음성 입력 — 듣기 시작 때 입력 칸 글. null 이면 들은 글을 버린다(보낸 뒤 늦게 온 글). */
  const voiceBaseRef = useRef<string | null>(null);
  const voiceRef = useRef<VoiceInputButtonHandle>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  /** 들은 글을 넣은 입력 칸 글 — 끝 알림이 그리기보다 먼저 와도 보낼 글을 안다. */
  const spokenRef = useRef<string | null>(null);
  /** 조용해져 끝난 듣기 — 끝 알림에서 보낸다. */
  const silenceRef = useRef(false);
  const [listening, setListening] = useState(false);
  /** 확인 카드에 「계속」·「아니요」 가 아닌 글로 답했다. */
  const [confirmHint, setConfirmHint] = useState(false);
  // 확인 카드의 작은 화면 — 같은 카드면 다시 만들지 않는다.
  const confirmUi = useMemo(() => (confirm ? confirmSurface({ text: confirm.text, surface: confirm.surface, note: confirm.note }) : null), [confirm]);
  /** 마지막 열린 작은 화면 — 말·글 답을 먼저 여기에 맞춘다. */
  const surfaceRef = useRef<A2uiSurfaceHandle>(null);
  useEffect(() => {
    if (voiceToggleSignal > 0) voiceRef.current?.toggle();
  }, [voiceToggleSignal]);
  const busy = busyText != null;
  const busySec = useBusySeconds(busy);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items, busyText, confirm]);

  // 대화 상자가 열린 채로도 채팅창을 쓴다(AI 가 창을 연 채 사람에게 묻는다). 대화 상자의 Tab 가둠과 스크롤 잠금은 document 에서 듣는다.
  // 채팅창 안에서 난 Tab·휠은 여기서 멈춰 그쪽에 닿지 않게 한다. 채팅창 안에는 Tab·휠을 따로 다루는 곳이 없다.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const keep = (e: Event) => {
      if (e.type !== "keydown" || (e as globalThis.KeyboardEvent).key === "Tab") e.stopPropagation();
    };
    const types = ["keydown", "wheel", "touchmove"] as const;
    for (const t of types) root.addEventListener(t, keep);
    return () => {
      for (const t of types) root.removeEventListener(t, keep);
    };
  }, []);

  /**
   * 글 보내기 — 입력 칸 Enter·[보내기]·음성 자동 보내기가 같이 쓴다.
   * 1) 확인 카드가 떠 있으면 「계속」·「아니요」 로만 답한다(진행 중이어도). 다른 글은 칸에 두고 안내한다.
   * 2) 마지막 답의 작은 화면이 열려 있으면 그 화면에 먼저 맞춘다(단추·고르기·값). 맞으면 AI 에 보내지 않는다.
   * 2-1) 그 전에 「취소」·「그만」 이면 열린 화면을 그만둔다.
   * 3) 아니면 AI 에 보낸다.
   */
  const submit = (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    if (confirm) {
      cutVoice();
      const answer = confirmAnswer(text);
      if (!answer) {
        setConfirmHint(true);
        return;
      }
      setVoiceError(null);
      setConfirmHint(false);
      setDraft("");
      if (answer === "yes") confirm.onYes();
      else confirm.onNo();
      return;
    }
    if (busy) return;
    cutVoice();
    setVoiceError(null);
    setDraft("");
    // 작은 화면이 열려 있을 때 「취소」·「그만」 같은 말은 그 화면을 그만둔다(AI 에 보내지 않는다).
    // 입력 칸 하나짜리 화면은 글을 그 칸 값으로 넣으므로, 화면에 맞추기 전에 먼저 본다.
    if (liveUiId && onUiCancel && isUiCancelWord(text)) {
      onUiCancel(liveUiId);
      return;
    }
    if (surfaceRef.current?.applySpoken(text)) return;
    onSend(text);
  };
  const trySend = () => submit(draft);
  /** 사람이 직접 쓰거나 보내면 듣기를 멈추고, 그 뒤에 오는 글은 버린다 — 사람이 쓴 글을 덮지 않는다. */
  function cutVoice() {
    silenceRef.current = false;
    spokenRef.current = null;
    if (voiceBaseRef.current == null) return;
    voiceBaseRef.current = null;
    voiceRef.current?.stop();
  }
  /** 글을 넣는 키(글자·지우기·Enter·한글 조합). 방향·Shift 같은 키는 듣기를 멈추지 않는다. */
  const isTypingKey = (e: KeyboardEvent<HTMLTextAreaElement>) =>
    e.key.length === 1 || e.key === "Backspace" || e.key === "Delete" || e.key === "Enter" || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229;
  const onType = (value: string) => {
    cutVoice();
    setConfirmHint(false);
    setDraft(value);
  };
  const putSpoken = (spoken: string) => {
    const base = voiceBaseRef.current;
    if (base == null) return;
    const next = appendSpokenText(base, spoken, maxLength);
    spokenRef.current = next;
    setDraft(next);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (isTypingKey(e)) cutVoice();
    // 한글 조합 중 Enter 는 글자 확정이다(사파리는 keyCode 229 로만 안다).
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    e.preventDefault();
    trySend();
  };
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    if (!images || busy) return;
    const files = pastedImages(e.clipboardData);
    if (files.length === 0) return;
    e.preventDefault();
    images.onAdd(files);
  };
  // 파일을 끌어 놓으면 진행 중이라도 기본 동작을 막는다 — 브라우저가 그 파일을 열어 화면을 떠난다.
  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!images || !hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = busy ? "none" : "copy";
    setDropping(!busy);
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    setDropping(false);
    if (!images || !hasFiles(e)) return;
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files);
    if (!busy && files.length > 0) images.onAdd(files);
  };
  const suggest = (text: string) => {
    // 누른 칩은 곧 사라진다 — 초점을 입력 칸으로 옮긴다.
    composerRef.current?.querySelector("textarea")?.focus();
    onSuggest?.(text);
  };
  const onGripDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = { x: e.clientX, width };
    setDragging(true);
  };
  const onGripMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (d) onWidthChange(clampChatPanelWidth(d.width + d.x - e.clientX));
  };
  const endDrag = () => {
    dragRef.current = null;
    setDragging(false);
  };
  const onGripKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowLeft" ? KEY_STEP : e.key === "ArrowRight" ? -KEY_STEP : 0;
    if (!step) return;
    e.preventDefault();
    onWidthChange(clampChatPanelWidth(width + step));
  };

  const lastId = items[items.length - 1]?.id;
  // 추천 질문은 마지막 답에만 — 그 뒤에 새 질문이 있으면(답을 못 받은 질문) 낡은 추천이라 감춘다.
  const lastTalk = [...items].reverse().find((i) => i.kind === "assistant" || i.kind === "user");
  const suggestId = onSuggest && !busy && lastTalk?.kind === "assistant" ? lastTalk.id : null;
  const liveUiId = onUiAction && lastTalk?.kind === "assistant" && lastTalk.ui && !lastTalk.uiLocked ? lastTalk.id : null;
  if (!confirm && confirmHint) setConfirmHint(false);
  return (
    <section ref={rootRef} className="cm-chat" style={{ width }} aria-label={title} data-testid="chat-panel">
      <ChatPanelStyle />
      <div
        className="cm-chat__grip"
        role="separator"
        aria-orientation="vertical"
        aria-label="채팅창 폭"
        aria-valuemin={CHAT_PANEL_MIN_WIDTH}
        aria-valuemax={CHAT_PANEL_MAX_WIDTH}
        aria-valuenow={width}
        tabIndex={0}
        data-dragging={dragging || undefined}
        onPointerDown={onGripDown}
        onPointerMove={onGripMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onGripKey}
      />
      <header className="cm-chat__head">
        <div className="cm-chat__titles">
          <div className="cm-chat__title">{title}</div>
          {subtitle && (
            <div className="cm-chat__subtitle" title={subtitle}>
              {subtitle}
            </div>
          )}
        </div>
        {onDownload && (
          <Button size="mini" onClick={onDownload} disabled={busy || items.length === 0} data-testid="chat-download">
            내려받기
          </Button>
        )}
        <Button size="mini" onClick={onNew} disabled={busy || items.length === 0} data-testid="chat-new">
          새 대화
        </Button>
        <button type="button" className="cm-chat__close" aria-label="닫기" onClick={onClose}>
          <IconX size={16} />
        </button>
      </header>
      <div ref={listRef} className="cm-chat__list" role="log" aria-live="polite" aria-label="대화 내용">
        {items.length === 0 && emptyText && <div className="cm-chat__empty">{emptyText}</div>}
        {items.map((item) => (
          <ItemView
            key={item.id}
            item={item}
            onUndo={onUndo}
            onRetry={item.id === lastId && !busy ? onRetry : undefined}
            onSuggest={item.id === suggestId ? suggest : undefined}
            onLink={onLink}
            onUiAction={item.ui ? onUiAction : undefined}
            onUiCancel={item.ui && item.id === liveUiId ? onUiCancel : undefined}
            onFeedback={item.feedback ? onFeedback : undefined}
            busy={item.ui ? busy : undefined}
            surfaceRef={item.id === liveUiId ? surfaceRef : undefined}
          />
        ))}
        {busy && !confirm && (
          <div className="cm-chat__pending" aria-hidden="true" data-testid="chat-pending">
            <span className="cm-chat__dots">
              <i />
              <i />
              <i />
            </span>
            <span>{busyText}</span>
            {elapsedText(busySec) && <span className="cm-chat__elapsed">{elapsedText(busySec)}</span>}
          </div>
        )}
        {confirm && confirmUi && (
          // 확인 카드도 작은 화면(A2UI)으로 그린다 — 단추는 [아니요]·[계속](2026-12-09 사용자 요청).
          <div className="cm-chat__ask" role="alertdialog" aria-label="확인" data-testid="chat-confirm">
            <A2uiSurfaceView key={confirm.text} surface={confirmUi} tone="ask" onAction={(a) => (a.name === CONFIRM_YES ? confirm.onYes() : confirm.onNo())} />
          </div>
        )}
      </div>
      {busy && (
        <div className="cm-chat__busy">
          <span className="cm-chat__busy-text">
            <span className="cm-chat__spinner" aria-hidden="true" />
            <span role="status">{busyText}</span>
            {elapsedText(busySec) && <span className="cm-chat__elapsed">{elapsedText(busySec)}</span>}
          </span>
          <Button size="mini" onClick={onStop} data-testid="chat-stop">
            멈춤
          </Button>
        </div>
      )}
      <div
        ref={composerRef}
        className="cm-chat__composer"
        data-dropping={dropping || undefined}
        onDragOver={onDragOver}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
        }}
        onDrop={onDrop}
      >
        {images && <Thumbs images={images.items} onRemove={images.onRemove} disabled={busy} />}
        {images?.error && (
          <div className="cm-chat__image-error" role="alert" data-testid="chat-image-error">
            {images.error}
          </div>
        )}
        {voiceError && (
          <div className="cm-chat__image-error" role="alert" data-testid="chat-voice-error">
            {voiceError}
          </div>
        )}
        {confirm && confirmHint && (
          <div className="cm-chat__image-error" role="alert" data-testid="chat-confirm-hint">
            {CONFIRM_HINT}
          </div>
        )}
        <Textarea
          value={draft}
          rows={3}
          maxLength={maxLength}
          placeholder={`질문을 입력하세요 (Enter 보내기, Shift+Enter 줄바꿈)${images ? `\n그림은 붙여넣거나 끌어 놓으세요 (${images.max}장까지)` : ""}`}
          aria-label="질문 입력"
          onChange={onType}
          onKeyDown={onKeyDown}
          onCompositionStart={cutVoice}
          onPaste={onPaste}
          data-testid="chat-input"
        />
        <div className="cm-chat__bar">
          {screenTasks && (
            <button
              type="button"
              className="cm-chat__toggle"
              title={screenTasks.title}
              disabled={busy || screenTasks.disabled === true}
              onClick={screenTasks.onClick}
              data-testid="chat-screen-tasks"
            >
              {screenTasks.label}
            </button>
          )}
          {thinking && (
            <button
              type="button"
              className="cm-chat__toggle"
              aria-pressed={thinking.value}
              title={THINKING_TIP}
              disabled={busy}
              onClick={() => thinking.onChange(!thinking.value)}
              data-testid="chat-thinking"
            >
              생각
            </button>
          )}
          {autoRun && (
            <button
              type="button"
              className={`cm-chat__toggle${autoRun.value ? " cm-chat__toggle--warn" : ""}`}
              aria-pressed={autoRun.value}
              title={AUTO_RUN_TIP}
              onClick={() => autoRun.onChange(!autoRun.value)}
              data-testid="chat-auto-run"
            >
              자동
            </button>
          )}
          <span className="cm-chat__muted" data-testid="chat-composer-note">
            {draft.length > maxLength * 0.9
              ? `${maxLength - draft.length}자 남음`
              : listening && voiceAutoSendMs
                ? `듣는 중 · ${Math.round(voiceAutoSendMs / 1000)}초 쉬면 보냅니다`
                : ""}
          </span>
          {voiceInput && (
            <VoiceInputButton
              ref={voiceRef}
              size="sm"
              testId="chat-voice"
              silenceMs={voiceAutoSendMs}
              shortcutLabel={voiceShortcutLabel}
              onSilence={() => {
                silenceRef.current = true;
              }}
              onStart={() => {
                voiceBaseRef.current = draft;
                spokenRef.current = null;
                silenceRef.current = false;
                setListening(true);
                setVoiceError(null);
              }}
              onInterim={putSpoken}
              onFinal={(text) => {
                putSpoken(text);
                voiceBaseRef.current = null;
              }}
              onEnd={() => {
                voiceBaseRef.current = null;
                setListening(false);
                const send = silenceRef.current ? spokenRef.current : null;
                silenceRef.current = false;
                spokenRef.current = null;
                if (send) submit(send);
              }}
              onError={setVoiceError}
            />
          )}
          <Button variant="primary" onClick={trySend} disabled={(busy && !confirm) || !draft.trim()} data-testid="chat-send">
            보내기
          </Button>
        </div>
      </div>
    </section>
  );
}
