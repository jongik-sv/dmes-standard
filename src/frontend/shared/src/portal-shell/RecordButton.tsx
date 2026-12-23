"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { notifications } from "@mantine/notifications";
import { IconVideo } from "@tabler/icons-react";
import { downloadBlob } from "./capture";
import { recordingEventsFileName, startRecordOverlay } from "./record-overlay";
import {
  formatElapsed,
  RECORD_MAX_MS,
  recordingFileName,
  recordingUnsupportedReason,
  startScreenRecording,
  type ScreenRecording,
} from "./record";

export type RecordButtonProps = {
  /** 녹화할 탭이 있는지. 없으면 시작을 막는다(녹화 중에는 늘 멈출 수 있다). */
  canStart: boolean;
  /** 잘라 낼 화면 영역(.portal-shell__content-area). */
  getTarget: () => Element | null;
  /** 파일 이름에 쓸 탭 제목 — 녹화를 시작한 순간의 탭. */
  getTitle: () => string | undefined;
  /** 녹화가 시작·끝날 때 셸에 알린다. 녹화 중 「캡처」 가 영상 한 장을 쓰게 한다. */
  onRecordingChange?: (recording: ScreenRecording | null) => void;
};

/**
 * 동작 기록 파일을 내려받는다. 콘솔에도 같은 내용을 남긴다 — 브라우저가 연속 내려받기를 막아
 * 두 번째 파일이 안 받아져도(영상만 받음) 기록을 잃지 않게.
 *
 * @returns 내려받기를 시작했으면 true.
 */
function downloadEventsText(text: string, videoFileName: string): boolean {
  console.info(`[PortalShell] 녹화 동작 기록\n${text}`);
  try {
    // BOM — 윈도 메모장 등이 UTF-8 한글을 바로 읽게.
    downloadBlob(new Blob(["\ufeff", text], { type: "text/plain;charset=utf-8" }), recordingEventsFileName(videoFileName));
    return true;
  } catch (err) {
    console.warn("[PortalShell] 동작 기록을 내려받지 못했습니다", err);
    return false;
  }
}

/**
 * 포털 머리 「녹화」 단추(시험판). 누르면 화면 공유 창이 뜨고, 고르면 녹화를 시작한다.
 * 녹화 중에는 빨간 점과 「중지 0:12 / 0:30」 처럼 지난 시간과 최대 길이를 보이고, 다시 누르면 멈추고 영상을 내려받는다.
 * 최대 길이(30초)가 되면 녹화가 스스로 멈추고 같은 내려받기를 한다(2026-12-18).
 *
 * <p>녹화하는 동안 표시 층(./record-overlay)이 클릭·드래그·특수 키·오류를 화면에 그려 영상에 함께 찍히게 하고,
 * 멈추면 영상 옆에 같은 이름의 동작 기록(-events.txt)도 내려받는다.
 *
 * <p>지난 시간은 1초마다 이 단추만 다시 그린다(셸 전체를 다시 그리지 않으려고 상태를 여기 둔다).
 */
export function RecordButton({ canStart, getTarget, getTitle, onRecordingChange }: RecordButtonProps) {
  // undefined = 아직 모름(서버 그리기·첫 그리기). 마운트 뒤에 브라우저 기능을 확인한다.
  const [unsupported, setUnsupported] = useState<string | null | undefined>(undefined);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
  const [now, setNow] = useState(0);
  const [maxMs, setMaxMs] = useState(RECORD_MAX_MS);
  const recordingRef = useRef<ScreenRecording | null>(null);
  const startingRef = useRef(false);

  useEffect(() => {
    setUnsupported(recordingUnsupportedReason());
  }, []);

  // 지난 시간 — 시작 시각과의 차이로 센다(뒤쪽 탭에서 타이머가 늦어져도 맞다).
  useEffect(() => {
    if (startedAt === null) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);

  // 셸이 내려가면(로그아웃 등) 녹화를 멈춘다. 멈춘 영상은 그대로 내려받는다.
  useEffect(() => () => recordingRef.current?.stop(), []);

  const toggle = useCallback(() => {
    const current = recordingRef.current;
    if (current) {
      current.stop();
      return;
    }
    if (startingRef.current) return;
    const title = getTitle();
    // 누른 그 순간에 부른다(공유 창은 사용자가 누른 직후에만 열린다).
    const pending = startScreenRecording(getTarget());
    startingRef.current = true;
    setStarting(true);
    void pending
      .then(
        (recording) => {
          // 공유 창에서 취소했으면 조용히 원래대로 둔다.
          if (!recording) return;
          recordingRef.current = recording;
          setStartedAt(recording.startedAt);
          setNow(recording.startedAt);
          setMaxMs(recording.maxMs);
          onRecordingChange?.(recording);
          const overlay = startRecordOverlay({ startedAt: recording.startedAt, getArea: getTarget });
          void recording.done
            .then(
              (blob) => {
                overlay.stop();
                if (blob.size === 0) {
                  notifications.show({ message: "녹화된 내용이 없습니다.", color: "gray", autoClose: 2000 });
                  return;
                }
                const videoFileName = recordingFileName(title, blob.type || recording.mimeType, new Date(recording.startedAt));
                // 영상을 먼저 받는다. 연속 내려받기가 막히면 동작 기록만 빠진다.
                downloadBlob(blob, videoFileName);
                const eventsSaved = downloadEventsText(overlay.toText(title), videoFileName);
                // 최대 길이로 멈췄으면 그 사실을 앞에 붙인다(사용자가 누르지 않았는데 멈췄으므로).
                const limitNote = recording.endedByLimit ? `${Math.round(recording.maxMs / 1000)}초가 되어 녹화를 마쳤습니다. ` : "";
                // 두 번째 파일은 브라우저가 「여러 파일 다운로드」 를 물을 수 있다(막아도 오류가 나지 않아 알 수 없다).
                notifications.show({
                  message:
                    limitNote +
                    (eventsSaved
                      ? "녹화 영상과 동작 기록을 내려받았습니다. 동작 기록이 안 보이면 브라우저의 「여러 파일 다운로드」 를 허용하세요."
                      : "녹화 영상을 내려받았습니다."),
                  color: "teal",
                  autoClose: eventsSaved || limitNote ? 4000 : 2000,
                });
              },
              (err: unknown) => {
                overlay.stop();
                console.error("[PortalShell] recording failed", err);
                notifications.show({ message: "녹화하지 못했습니다.", color: "red", autoClose: 3000 });
              }
            )
            .finally(() => {
              overlay.stop();
              recordingRef.current = null;
              setStartedAt(null);
              onRecordingChange?.(null);
            });
        },
        (err: unknown) => {
          console.error("[PortalShell] recording start failed", err);
          notifications.show({ message: "녹화를 시작하지 못했습니다.", color: "red", autoClose: 3000 });
        }
      )
      .finally(() => {
        startingRef.current = false;
        setStarting(false);
      });
  }, [getTarget, getTitle, onRecordingChange]);

  const recording = startedAt !== null;
  const disabled = !recording && (unsupported !== null || !canStart || starting);
  const title = recording
    ? "녹화를 멈추고 영상을 내려받습니다"
    : unsupported
      ? `녹화할 수 없습니다 — ${unsupported}`
      : `지금 화면을 동영상(초당 10장)으로 최대 ${Math.round(RECORD_MAX_MS / 1000)}초 녹화합니다. 클릭·드래그·특수 키·오류를 화면에 표시하고, 다시 누르거나 ${Math.round(RECORD_MAX_MS / 1000)}초가 되면 영상과 동작 기록을 내려받습니다`;

  return (
    <button
      type="button"
      className="portal-shell__record"
      data-recording={recording ? "true" : undefined}
      disabled={disabled}
      onClick={toggle}
      aria-label={recording ? "녹화 중지" : "화면 녹화"}
      title={title}
      data-testid="portal-record"
    >
      {recording ? (
        <>
          <span className="portal-shell__record-dot" aria-hidden="true" />
          <span>
            중지 {formatElapsed(Math.min(now - startedAt, maxMs))} / {formatElapsed(maxMs)}
          </span>
        </>
      ) : (
        <>
          <IconVideo size={16} stroke={2} />
          <span>녹화</span>
        </>
      )}
    </button>
  );
}
