"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** 브라우저 음성 인식(Web Speech API)에서 쓰는 만큼만 적은 타입. lib.dom 에 없는 브라우저가 있어 따로 둔다. */
interface SpeechAlternative {
  transcript: string;
}
interface SpeechResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechAlternative;
}
interface SpeechResultEvent {
  readonly results: { readonly length: number; [index: number]: SpeechResult };
}
interface SpeechErrorEvent {
  readonly error: string;
}
export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onerror: ((e: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

/** 이 브라우저의 음성 인식 생성자. 없으면(파이어폭스·서버) null. 불러올 때가 아니라 부를 때 `window` 를 본다. */
export function getSpeechRecognition(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const ERROR_TEXT: Record<string, string> = {
  "not-allowed": "마이크 권한이 없습니다. 브라우저 주소창의 마이크 권한을 허용하세요",
  "no-speech": "말소리를 듣지 못했습니다",
  network: "음성 인식 서버에 연결하지 못했습니다",
  "audio-capture": "마이크를 찾지 못했습니다",
};

/** 음성 인식 오류 코드를 사용자에게 보일 한 줄로 바꾼다. */
export function speechErrorText(code: string): string {
  return ERROR_TEXT[code] ?? `음성 인식 오류: ${code}`;
}

export interface UseSpeechRecognitionOptions {
  /** 인식 언어. 기본 "ko-KR". */
  lang?: string;
  /** 듣기 시작. */
  onStart?: () => void;
  /** 말하는 중 — 이번 말 전체(확정 앞부분 + 아직 바뀌는 뒷부분). */
  onInterim?: (text: string) => void;
  /** 말이 끝남 — 확정 글. 확정 없이 끝나면 마지막 중간 글을 준다(no-speech 밖의 오류 뒤에는 주지 않는다). 글이 없으면 부르지 않는다. */
  onFinal?: (text: string) => void;
  /** 오류 한 줄(한국어). 사용자가 멈춘 것(aborted)은 알리지 않는다. */
  onError?: (message: string, code: string) => void;
  /** 듣기 끝(확정·오류·멈춤 모두). */
  onEnd?: () => void;
  /**
   * 말이 멈춘 뒤 이만큼(ms) 아무 말이 없으면 듣기를 끝낸다. 주면 쉬어도 끊지 않고 이어 듣는다(continuous).
   * 첫 말을 하기 전에는 세지 않는다. 없으면 브라우저가 한 번 말한 뒤 스스로 끝낸다.
   */
  silenceMs?: number;
  /** silenceMs 로 끝낼 때 — 끝 알림(onFinal·onEnd) 앞에 부른다. 사람이 멈춘 것과 가를 때 쓴다. */
  onSilence?: () => void;
}

export interface SpeechRecognitionState {
  /** 이 브라우저가 음성 인식을 하는가. 서버와 첫 그리기에서는 false(마운트 뒤에 정한다). */
  supported: boolean;
  listening: boolean;
  start: () => void;
  stop: () => void;
  toggle: () => void;
}

/**
 * 브라우저 음성 인식을 감싼 훅. 한 번 말하면 끝난다(continuous=false), 말하는 중 글도 준다(interimResults=true).
 * 콜백은 늘 마지막 것을 부른다. 언마운트하면 인식을 버리고 더는 부르지 않는다.
 */
export function useSpeechRecognition(options: UseSpeechRecognitionOptions = {}): SpeechRecognitionState {
  const { lang = "ko-KR", silenceMs } = options;
  const cbRef = useRef(options);
  cbRef.current = options;
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  /** 멈춤을 부탁했고 끝 알림을 기다리는 중 — 이때 누름·멈춤은 아무 일도 하지 않는다. */
  const stoppingRef = useRef(false);
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);

  useEffect(() => {
    setSupported(getSpeechRecognition() != null);
  }, []);

  /** 처리기를 떼고 끝낸다 — 뗀 뒤에는 늦게 온 결과·오류가 아무것도 부르지 않는다. */
  const detach = (rec: SpeechRecognitionLike, how: "stop" | "abort") => {
    rec.onstart = rec.onresult = rec.onerror = rec.onend = null;
    try {
      rec[how]();
    } catch {
      // 이미 끝난 인식 — 무시한다.
    }
  };

  const start = useCallback(() => {
    const Ctor = getSpeechRecognition();
    if (!Ctor || recRef.current) return;
    const rec = new Ctor();
    rec.lang = lang;
    rec.interimResults = true;
    const quietMs = silenceMs && silenceMs > 0 ? silenceMs : 0;
    rec.continuous = quietMs > 0;
    rec.maxAlternatives = 1;
    let pending = ""; // 아직 확정되지 않은 마지막 글
    let done = false; // 확정 글을 넘겼다
    let failed = false; // 인식이 깨졌다(네트워크·권한 등) — 남은 중간 글을 확정하지 않는다
    let quiet: ReturnType<typeof setTimeout> | null = null; // 말이 멈춘 뒤 끝내기
    const clearQuiet = () => {
      if (quiet) clearTimeout(quiet);
      quiet = null;
    };
    const armQuiet = () => {
      if (!quietMs) return;
      clearQuiet();
      quiet = setTimeout(() => {
        quiet = null;
        if (recRef.current !== rec || stoppingRef.current) return;
        cbRef.current.onSilence?.();
        stoppingRef.current = true;
        try {
          rec.stop();
        } catch {
          // 이미 끝난 인식 — onend 가 정리한다.
        }
      }, quietMs);
    };
    rec.onresult = (e) => {
      let fin = "";
      let mid = "";
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        const t = r[0]?.transcript ?? "";
        if (r.isFinal) fin += t;
        else mid += t;
      }
      const text = (fin + mid).trim();
      if (!text) return;
      armQuiet();
      if (quietMs) {
        // 이어 듣는 동안은 확정 글도 중간 글로 넘기고, 끝날 때 한 번 확정한다.
        pending = text;
        cbRef.current.onInterim?.(text);
        return;
      }
      if (mid) {
        pending = text;
        cbRef.current.onInterim?.(text);
      } else {
        pending = "";
        done = true;
        cbRef.current.onFinal?.(text);
      }
    };
    rec.onerror = (e) => {
      if (e.error === "aborted") return;
      if (e.error !== "no-speech") failed = true;
      cbRef.current.onError?.(speechErrorText(e.error), e.error);
    };
    rec.onend = () => {
      clearQuiet();
      if (recRef.current === rec) {
        recRef.current = null;
        stoppingRef.current = false;
      }
      rec.onstart = rec.onresult = rec.onerror = rec.onend = null;
      setListening(false);
      if (!done && !failed && pending) cbRef.current.onFinal?.(pending);
      cbRef.current.onEnd?.();
    };
    recRef.current = rec;
    try {
      rec.start();
    } catch (err) {
      recRef.current = null;
      rec.onstart = rec.onresult = rec.onerror = rec.onend = null;
      cbRef.current.onError?.(speechErrorText((err as { name?: string })?.name ?? "start"), "start");
      return;
    }
    setListening(true);
    cbRef.current.onStart?.();
  }, [lang, silenceMs]);

  /** 멈춘다. 브라우저가 들은 데까지 확정해 onFinal·onEnd 를 부른다. 멈추는 중이면 아무 일도 하지 않는다. */
  const stop = useCallback(() => {
    const rec = recRef.current;
    if (!rec || stoppingRef.current) return;
    stoppingRef.current = true;
    try {
      rec.stop();
    } catch {
      // 멈추지 못한 인식은 버린다. 끝 알림이 오지 않으니 여기서 끝을 알린다.
      detach(rec, "abort");
      recRef.current = null;
      stoppingRef.current = false;
      setListening(false);
      cbRef.current.onEnd?.();
    }
  }, []);

  /** 듣지 않으면 시작, 듣는 중이면 멈춤. 멈추는 중(끝 알림 전)이면 아무 일도 하지 않는다. */
  const toggle = useCallback(() => (recRef.current ? stop() : start()), [start, stop]);

  useEffect(
    () => () => {
      const rec = recRef.current;
      recRef.current = null;
      stoppingRef.current = false;
      if (rec) detach(rec, "abort");
    },
    [],
  );

  return { supported, listening, start, stop, toggle };
}
