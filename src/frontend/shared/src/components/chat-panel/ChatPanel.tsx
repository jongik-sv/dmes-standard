"use client";

import { memo, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { IconX } from "@tabler/icons-react";
import { Button } from "../form/Button";
import { Textarea } from "../form/Textarea";
import { ChatText } from "./ChatText";
import { ChatPanelStyle } from "./styles";

/** 채팅창 폭 범위(px). */
export const CHAT_PANEL_MIN_WIDTH = 320;
export const CHAT_PANEL_MAX_WIDTH = 640;
export const CHAT_PANEL_DEFAULT_WIDTH = 380;
/** 바꾼 값 카드에 처음 보이는 줄 수. */
const CHANGES_SHOWN = 5;
const KEY_STEP = 16;

/** 폭을 허용 범위로 맞춘다. 숫자가 아니면 기본 폭. */
export function clampChatPanelWidth(width: unknown): number {
  if (typeof width !== "number" || !Number.isFinite(width)) return CHAT_PANEL_DEFAULT_WIDTH;
  return Math.round(Math.min(CHAT_PANEL_MAX_WIDTH, Math.max(CHAT_PANEL_MIN_WIDTH, width)));
}

export interface ChatPanelChange {
  label: string;
  before: string;
  after: string;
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
}

export interface ChatPanelConfirm {
  text: string;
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
  maxLength?: number;
}

function ChangesCard({ item, onUndo }: { item: ChatPanelItem; onUndo: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const changes = item.changes ?? [];
  const shown = all ? changes : changes.slice(0, CHANGES_SHOWN);
  return (
    <div className="cm-chat__card" data-testid="chat-changes">
      <div>{`칸 ${changes.length}개를 바꿨습니다`}</div>
      <ul>
        {shown.map((c, i) => (
          <li key={i}>{`${c.label} ${c.before || "(빈값)"} → ${c.after || "(빈값)"}`}</li>
        ))}
      </ul>
      <div className="cm-chat__row">
        {changes.length > shown.length && (
          <Button size="mini" onClick={() => setAll(true)}>
            {`${changes.length - shown.length}개 더`}
          </Button>
        )}
        {item.undone ? (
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

const ItemView = memo(function ItemView({ item, onUndo, onRetry }: { item: ChatPanelItem; onUndo: (id: string) => void; onRetry?: () => void }) {
  switch (item.kind) {
    case "user":
      return <div className="cm-chat__user">{item.text}</div>;
    case "assistant":
      return (
        <div className="cm-chat__assistant">
          <ChatText text={item.text ?? ""} />
        </div>
      );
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
  onClose,
  onUndo,
  onRetry,
  maxLength = 2000,
}: ChatPanelProps) {
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; width: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const busy = busyText != null;

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items, busyText, confirm]);

  const trySend = () => {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    onSend(text);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // 한글 조합 중 Enter 는 글자 확정이다(사파리는 keyCode 229 로만 안다).
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    e.preventDefault();
    trySend();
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
  return (
    <section className="cm-chat" style={{ width }} aria-label={title} data-testid="chat-panel">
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
          <ItemView key={item.id} item={item} onUndo={onUndo} onRetry={item.id === lastId && !busy ? onRetry : undefined} />
        ))}
        {confirm && (
          <div className="cm-chat__card cm-chat__card--ask" role="alertdialog" aria-label="확인" data-testid="chat-confirm">
            {confirm.text}
            <div className="cm-chat__row cm-chat__row--end">
              <Button size="mini" onClick={confirm.onNo}>
                아니요
              </Button>
              <Button size="mini" variant="primary" onClick={confirm.onYes}>
                계속
              </Button>
            </div>
          </div>
        )}
      </div>
      {busy && (
        <div className="cm-chat__busy">
          <span role="status">{busyText}</span>
          <Button size="mini" onClick={onStop} data-testid="chat-stop">
            멈춤
          </Button>
        </div>
      )}
      <div className="cm-chat__composer">
        <Textarea
          value={draft}
          rows={3}
          maxLength={maxLength}
          placeholder="질문을 입력하세요 (Enter 보내기, Shift+Enter 줄바꿈)"
          aria-label="질문 입력"
          onChange={setDraft}
          onKeyDown={onKeyDown}
          data-testid="chat-input"
        />
        <div className="cm-chat__bar">
          <span className="cm-chat__muted">{draft.length > maxLength * 0.9 ? `${maxLength - draft.length}자 남음` : ""}</span>
          <Button variant="primary" onClick={trySend} disabled={busy || !draft.trim()} data-testid="chat-send">
            보내기
          </Button>
        </div>
      </div>
    </section>
  );
}
