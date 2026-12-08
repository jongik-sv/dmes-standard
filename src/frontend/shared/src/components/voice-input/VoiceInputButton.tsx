"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type CSSProperties } from "react";
import { ActionIcon, Tooltip, type MantineSize } from "@mantine/core";
import { IconMicrophone } from "@tabler/icons-react";
import { useSpeechRecognition } from "./useSpeechRecognition";

/** 화면 읽기 이름은 늘 같다. 듣는 중은 aria-pressed 로 알리고, 말풍선(title)만 바꾼다. */
const LABEL = "음성으로 입력";
const TIP_LISTENING = "음성 입력 멈추기";
/** 오류 말풍선이 떠 있는 시간(ms) — `onError` 가 없을 때만 쓴다. */
const ERROR_SHOWN_MS = 5000;
const ICON_SIZE: Record<MantineSize, number> = { xs: 12, sm: 14, md: 16, lg: 18, xl: 20 };

/** 듣는 중 표시 — 위험 색 + 잔잔한 맥박(움직임 줄이기 설정이면 맥박 없음). */
const VOICE_INPUT_CSS = `
.cm-voice-input[data-listening="true"] { box-shadow: 0 0 0 0 var(--color-danger-soft); }
@media (prefers-reduced-motion: no-preference) {
  .cm-voice-input[data-listening="true"] { animation: cm-voice-pulse 1.4s ease-out infinite; }
}
@keyframes cm-voice-pulse {
  0% { box-shadow: 0 0 0 0 var(--color-danger); }
  70% { box-shadow: 0 0 0 6px transparent; }
  100% { box-shadow: 0 0 0 0 transparent; }
}
`;

/** 밖에서 듣기를 멈추는 손잡이(ref). 사람이 입력 칸에 직접 쓰기 시작할 때 등. */
export interface VoiceInputButtonHandle {
  /** 듣는 중이면 멈춘다. 들은 데까지 onFinal·onEnd 가 온다. 아니면 아무 일도 하지 않는다. */
  stop: () => void;
  /** 듣지 않으면 시작, 듣는 중이면 멈춘다(단추를 누른 것과 같다). 단축키에서 쓴다. 막혔으면 아무 일도 하지 않는다. */
  toggle: () => void;
}

export interface VoiceInputButtonProps {
  /** 말하는 중 — 이번 말 전체. 받은 글로 입력 칸의 앞 글 뒤를 바꿔 쓴다. */
  onInterim?: (text: string) => void;
  /** 말이 끝남 — 확정 글. 확정 없이 끝나면 마지막 중간 글. 보내지는 않는다(호출부가 정한다). */
  onFinal: (text: string) => void;
  /** 듣기 시작 — 입력 칸의 지금 글을 잡아 둘 때. */
  onStart?: () => void;
  /** 듣기 끝(확정·오류·멈춤). */
  onEnd?: () => void;
  /** 오류 한 줄(한국어). 주면 호출부가 보이고, 없으면 단추 옆 말풍선으로 잠깐 보인다. */
  onError?: (message: string) => void;
  /** 인식 언어. */
  lang?: string;
  /** 말이 멈춘 뒤 이만큼(ms) 조용하면 듣기를 끝낸다(그동안은 쉬어도 이어 듣는다). 없으면 한 번 말하면 끝난다. */
  silenceMs?: number;
  /** silenceMs 로 끝날 때 — onFinal·onEnd 앞에 온다. */
  onSilence?: () => void;
  /** 단축키 글(예: "Ctrl+Shift+Space"). 주면 말풍선에 붙인다. 키는 호출부가 듣는다. */
  shortcutLabel?: string;
  /** 막기. 듣는 중에 막히면 멈춘다. */
  disabled?: boolean;
  size?: MantineSize;
  className?: string;
  style?: CSSProperties;
  testId?: string;
}

/**
 * 음성 입력 단추 — 누르면 듣고, 다시 누르면 멈춘다. 브라우저 음성 인식(Web Speech API)을 쓴다.
 * 음성 인식이 없는 브라우저(파이어폭스 등)와 서버 그리기에서는 아무것도 그리지 않는다.
 * AI 도우미 단추 목록에 오르지 않는다(공통 `Button` 이 아니다) — 마이크는 사람만 켠다.
 */
export const VoiceInputButton = forwardRef<VoiceInputButtonHandle, VoiceInputButtonProps>(function VoiceInputButton({
  onInterim,
  onFinal,
  onStart,
  onEnd,
  onError,
  lang = "ko-KR",
  silenceMs,
  onSilence,
  shortcutLabel,
  disabled = false,
  size = "md",
  className = "",
  style,
  testId = "voice-input-button",
}, ref) {
  const [tip, setTip] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showTip = (message: string | null) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setTip(message);
    if (message) timer.current = setTimeout(() => setTip(null), ERROR_SHOWN_MS);
  };
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const voice = useSpeechRecognition({
    lang,
    silenceMs,
    onSilence,
    onInterim,
    onFinal,
    onStart: () => {
      showTip(null);
      onStart?.();
    },
    onEnd,
    onError: (message) => (onError ? onError(message) : showTip(message)),
  });

  const { listening, stop, toggle } = voice;
  useImperativeHandle(ref, () => ({ stop, toggle: () => !disabled && toggle() }), [stop, toggle, disabled]);
  useEffect(() => {
    if (disabled && listening) stop();
  }, [disabled, listening, stop]);

  if (!voice.supported) return null;
  const button = (
    <ActionIcon
      type="button"
      variant={listening ? "filled" : "subtle"}
      color={listening ? "danger" : "gray"}
      size={size}
      disabled={disabled}
      aria-label={LABEL}
      aria-pressed={listening}
      title={tip ? undefined : `${listening ? TIP_LISTENING : LABEL}${shortcutLabel ? ` (${shortcutLabel})` : ""}`}
      className={`cm-voice-input ${className}`.trim()}
      style={style}
      data-listening={listening || undefined}
      data-testid={testId}
      onClick={voice.toggle}
    >
      <IconMicrophone size={ICON_SIZE[size]} aria-hidden="true" focusable="false" />
    </ActionIcon>
  );
  return (
    <>
      <style href="cm-voice-input" precedence="default">
        {VOICE_INPUT_CSS}
      </style>
      <Tooltip label={<span role="alert">{tip}</span>} opened={tip != null} withArrow color="danger" multiline maw={260} transitionProps={{ duration: 0 }}>
        {button}
      </Tooltip>
    </>
  );
});
