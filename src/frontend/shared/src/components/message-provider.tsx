"use client";

import React, { createContext, useContext, useState, useCallback, useMemo, useRef, type ReactNode } from "react";
import { notifications } from "@mantine/notifications";
import { MessageModal, type AlertType } from "./modal";
import { screenMessages } from "../screen-ops/message-bus";
import { useTabPage } from "../portal-shell/tab-page-context";

export interface ShowMessageParams {
  title?: string;
  message: string;
  alertType?: AlertType;
  callback?: () => void;
  onConfirm?: () => void;
  onCancel?: () => void;
  /**
   * true 면 모달 대신 자동으로 사라지는 토스트로 표시.
   * As-Is `gfn_commonBottomStatus_msg`(하단 상태바) 등가 — 확인 클릭이 필요 없는
   * 정보성 메시지(조회 건수 등) 용. alertType "confirm" 은 사용자의 선택이 필요하므로
   * toast 지정이 무시되고 모달로 표시된다.
   */
  toast?: boolean;
  /** 토스트 자동 닫힘 시간(ms). 기본 3000. toast: true 일 때만 사용. */
  toastDuration?: number;
}

interface MessageContextValue {
  showMessage: (params: ShowMessageParams) => void;
}

/** Provider 안쪽 값 — 탭 안 화면의 useMessage 가 자기 탭 id 를 덧붙여 부른다. */
interface MessageProviderValue {
  showMessage: (params: ShowMessageParams, tabId?: string) => void;
}

/**
 * tsup splitting:false 로 entry 별(예: message-provider / portal-shell) 모듈이 inline 중복되면
 * createContext 인스턴스가 갈라져 Provider ↔ Consumer 가 서로 다른 Context 를 참조한다
 * (증상: portal-shell 내부 소비자에서 "useMessage must be used within a MessageProvider").
 * tab-page-context.ts 관례대로 globalThis 캐싱으로 단일 인스턴스를 보장한다.
 */
const MESSAGE_CTX_KEY = "__dkOasisMessageContext__";

interface MessageCtxCache {
  [MESSAGE_CTX_KEY]?: ReturnType<typeof createContext<MessageProviderValue | null>>;
}

const messageCtxCache = globalThis as unknown as MessageCtxCache;

const MessageContext =
  messageCtxCache[MESSAGE_CTX_KEY] ??
  (messageCtxCache[MESSAGE_CTX_KEY] = createContext<MessageProviderValue | null>(null));

/**
 * 탭 안 화면이면 그 탭 id 를 글에 붙인다. AI 도우미는 단추를 누른 탭이 띄운 확인 창에만 대신 답한다.
 * 탭 밖(포털 머리 등)이면 탭 없이 띄운다.
 */
export function useMessage(): MessageContextValue {
  const context = useContext(MessageContext);
  if (!context) {
    throw new Error("useMessage must be used within a MessageProvider");
  }
  const { tabId } = useTabPage();
  const { showMessage } = context;
  return useMemo(() => ({ showMessage: (params: ShowMessageParams) => showMessage(params, tabId) }), [showMessage, tabId]);
}

export interface ConfirmOptions {
  /** 창 제목. 기본 "확인". */
  title?: string;
}

/**
 * 확인 창을 띄우고 사람의 답을 기다린다 — [확인] 이면 true, [취소]·닫기면 false.
 * `window.confirm` 대신 쓴다(화면 리팩토링 2026-12 R4): 모습이 공통 확인 창과 같고, AI 도우미가 채팅에서 확인받은 누름이면 창 없이 true 다.
 *
 * 같은 훅으로 앞 질문에 답하기 전에 다시 물으면 앞 질문은 false 로 끝낸다(창은 하나만 뜨므로 답할 수 없는 Promise 를 남기지 않는다).
 *
 * ```ts
 * const confirm = useConfirm();
 * if (!(await confirm("저장하시겠습니까?"))) return;
 * ```
 */
export function useConfirm(): (message: string, options?: ConfirmOptions) => Promise<boolean> {
  const { showMessage } = useMessage();
  const pending = useRef<((answer: boolean) => void) | null>(null);
  return useCallback(
    (message: string, options?: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        pending.current?.(false);
        let done = false;
        const finish = (answer: boolean) => {
          if (done) return;
          done = true;
          if (pending.current === finish) pending.current = null;
          resolve(answer);
        };
        pending.current = finish;
        showMessage({
          title: options?.title ?? "확인",
          message,
          alertType: "confirm",
          onConfirm: () => finish(true),
          onCancel: () => finish(false),
        });
      }),
    [showMessage],
  );
}

export function useGfnMessage() {
  const { showMessage } = useMessage();

  const gfn_message = useCallback(
    (
      sMessageText: string,
      sParam: string = "",
      sDefault: string = "",
      sAlertType?: AlertType | "toast",
      sTitle?: string,
      fn_callback?: () => void,
      fn_cancel?: () => void,
    ) => {
      let message = sMessageText || sDefault;
      if (!message) return;

      if (sParam) message = message.replace("{0}", sParam);
      message = message.replaceAll("/n", "\n");

      const isToast = sAlertType === "toast";
      const alertType = isToast ? "info" : sAlertType || "info";
      const title = sTitle || (alertType === "confirm" ? "확인" : "알림");

      showMessage({
        title,
        message,
        alertType,
        toast: isToast,
        onConfirm: alertType === "confirm" ? fn_callback : undefined,
        onCancel: alertType === "confirm" ? fn_cancel : undefined,
        callback: alertType !== "confirm" ? fn_callback : undefined,
      });
    },
    [showMessage],
  );

  return gfn_message;
}

interface MsgState {
  open: boolean;
  title?: string;
  message?: string;
  alertType?: AlertType;
  callback?: () => void;
  onConfirm?: () => void;
  onCancel?: () => void;
}

/** AI 가 누르는 중 모달 대신 띄우는 토스트가 떠 있는 시간. 사람이 결과를 읽을 틈을 둔다. */
const PRESS_TOAST_MS = 6000;
/** AI 가 누르는 중 경고 알림이 떠 있는 시간. 오류 알림은 사람이 닫을 때까지 남는다. */
const PRESS_WARNING_MS = 8000;

/** toast 색상 — `MessageModal` 의 `COLOR_MAP` 과 같은 의미값을 Mantine 색 이름으로. */
const TOAST_COLOR_MAP: Record<Exclude<AlertType, "confirm">, string> = {
  info: "dmes",
  warning: "orange",
  error: "danger",
  success: "green",
};

export function MessageProvider({ children }: { children: ReactNode }) {
  const [msgState, setMsgState] = useState<MsgState>({ open: false });
  // 현재 msgState 스냅샷 — handleClose/handleConfirm 이 setState 업데이터 밖(이벤트 핸들러
  // 스코프)에서 콜백을 호출하도록 참조로 보관한다("렌더 중 다른 컴포넌트 setState" 경고 방지).
  const msgStateRef = useRef<MsgState>(msgState);
  msgStateRef.current = msgState;

  const showMessage = useCallback(
    ({ title, message, alertType = "info", callback, onConfirm, onCancel, toast, toastDuration }: ShowMessageParams, tabId?: string) => {
      // AI 채팅창이 단추를 누른 뒤 읽는다. 채팅에서 확인받은 누름이면 버스가 onConfirm 을 이미 불렀으니 창을 띄우지 않는다.
      if (screenMessages.note({ type: alertType, text: String(message), answer: alertType === "confirm" ? onConfirm : undefined, tabId })) return;
      // 포털 종 단추가 지난 알림에 화면 이름을 붙일 때 읽는다(portal-shell/notification-history).
      const tabAttr = tabId ? { "data-tab-id": tabId } : {};
      // AI 가 단추를 누르고 결과를 듣는 중이면 알림 모달이 화면을 덮어 다음 단계를 막는다.
      // 그때는 알림으로 띄운다. 글은 사람에게 그대로 보이고 AI 는 버스로 받는다. 모달을 닫은 것처럼 callback 은 다음 차례에 부른다.
      // 오류는 사람이 읽고 닫을 때까지 남기고, 경고는 8초 둔다. 확인 창(confirm)은 사람이 답할 몫이라 모달 그대로다.
      if (alertType !== "confirm" && !toast && screenMessages.pressing()) {
        const autoClose = alertType === "error" ? false : (toastDuration ?? (alertType === "warning" ? PRESS_WARNING_MS : PRESS_TOAST_MS));
        notifications.show({ title, message, color: TOAST_COLOR_MAP[alertType], autoClose, ...tabAttr });
        if (callback) setTimeout(callback, 0);
        return;
      }
      if (toast && alertType !== "confirm") {
        notifications.show({
          title,
          message,
          color: TOAST_COLOR_MAP[alertType],
          autoClose: toastDuration ?? 3000,
          ...tabAttr,
          onClose: () => callback?.(),
        });
        return;
      }
      setMsgState({ open: true, title, message, alertType, callback, onConfirm, onCancel });
    },
    [],
  );

  // [취소]/닫기(X·Esc·backdrop) — confirm 은 onCancel, 그 외는 callback 을 실행한다.
  // 콜백을 setState 업데이터 밖에서 호출해 "렌더 중 setState" 경고를 방지한다(구버전 버그).
  const handleClose = useCallback(() => {
    const cur = msgStateRef.current;
    setMsgState({ open: false });
    if (cur.alertType === "confirm") cur.onCancel?.();
    else cur.callback?.();
  }, []);

  // [확인] — confirm 의 onConfirm 만 실행한다(onCancel 은 실행하지 않는다). 모달 닫기도 여기서 담당.
  const handleConfirm = useCallback(() => {
    const cur = msgStateRef.current;
    setMsgState({ open: false });
    cur.onConfirm?.();
  }, []);

  // 렌더마다 새 객체를 넘기면 msgState 가 바뀔 때 useMessage 소비자 전체가 다시 그려진다.
  const contextValue = useMemo<MessageProviderValue>(() => ({ showMessage }), [showMessage]);

  return (
    <MessageContext.Provider value={contextValue}>
      {children}
      <MessageModal
        open={msgState.open}
        title={msgState.title}
        message={msgState.message}
        alertType={msgState.alertType}
        onClose={handleClose}
        onConfirm={handleConfirm}
      />
    </MessageContext.Provider>
  );
}
