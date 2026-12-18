/**
 * 포털 화면 녹화 — 지금 탭의 화면 영역을 동영상(MP4 또는 WebM)으로 녹화해 내려받는다(시험판, 2026-12-18).
 *
 * <p>snapdom 은 그림 한 장을 만드는 도구라 동영상에 쓰지 않는다. 브라우저 기본 기능만 쓴다.
 * <ul>
 *   <li>getDisplayMedia — 화면 공유 창을 띄워 지금 탭을 기본으로 고르게 하고, 초당 10장으로 받는다.</li>
 *   <li>CropTarget + track.cropTo — 크롬·엣지에서 탭 화면 영역(.portal-shell__content-area)만 자른다.
 *       없거나 실패하면(다른 탭·창·모니터를 골랐을 때) 고른 화면 전체를 녹화한다.</li>
 *   <li>MediaRecorder — MP4 를 지원하면 MP4, 아니면 WebM(vp9 → vp8 → 기본) 으로 저장한다.</li>
 * </ul>
 *
 * <p>멈추는 길은 둘이다. 「중지」 단추(stop)와 브라우저의 「공유 중지」 표시줄(트랙 ended).
 * 어느 쪽이든 녹화기의 stop 이벤트 한 곳에서 영상 Blob 을 만들어 done 을 푼다.
 *
 * <p>녹화하는 동안에는 화면에 붙이지 않은 video 요소가 같은 영상을 재생한다. 「캡처」 는 이 요소의
 * 지금 장면을 canvas 에 그려 PNG 로 만든다(snapdom 처럼 화면 DOM 을 복사하지 않는다).
 */
import { captureFileName } from "./capture";

/** 초당 장수. 업무 화면 녹화에는 10장이면 충분하고 파일도 작다. */
export const RECORD_FRAME_RATE = 10;

/** 녹화 형식 후보 — 앞에서부터 브라우저가 지원하는 첫 형식을 쓴다. */
export const RECORDING_MIME_CANDIDATES = [
  "video/mp4;codecs=avc1.42E01E",
  "video/mp4;codecs=avc1",
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
] as const;

/** 첫 장면을 기다리는 최대 시간. 넘으면 캡처는 snapdom 으로 돌아간다. */
const FRAME_WAIT_MS = 1000;

/**
 * lib.dom(TS 5.9) 에 아직 없는 화면 공유 옵션.
 * 전역 선언(declare global)으로 넣지 않는다 — shared 는 .d.ts 를 내보내므로 lib.dom 이 같은 이름을 넣으면 부딪친다.
 */
type DisplayMediaOptions = {
  video: MediaTrackConstraints & { displaySurface?: "browser" | "window" | "monitor" };
  audio: boolean;
  preferCurrentTab?: boolean;
  selfBrowserSurface?: "include" | "exclude";
  surfaceSwitching?: "include" | "exclude";
};
type DisplayMediaDevices = { getDisplayMedia(options?: DisplayMediaOptions): Promise<MediaStream> };
type CropTargetApi = { fromElement(element: Element): Promise<unknown> };
type CroppableTrack = MediaStreamTrack & { cropTo?: (cropTarget: unknown) => Promise<void> };

/** 화면 공유 창에 넘기는 옵션. 지금 탭을 맨 앞에 보이고, 녹화 중에 다른 화면으로 바꾸는 단추는 숨긴다. */
export function displayMediaOptions(): DisplayMediaOptions {
  return {
    video: { frameRate: RECORD_FRAME_RATE, displaySurface: "browser" },
    audio: false,
    preferCurrentTab: true,
    selfBrowserSurface: "include",
    surfaceSwitching: "exclude",
  };
}

/** 지원하는 첫 형식. 하나도 없으면 "" — 브라우저 기본 형식으로 녹화한다. */
export function pickRecordingMime(isTypeSupported: (type: string) => boolean): string {
  return (
    RECORDING_MIME_CANDIDATES.find((type) => {
      try {
        return isTypeSupported(type);
      } catch {
        return false;
      }
    }) ?? ""
  );
}

/** 형식에 맞는 확장자. MP4 가 아니면 webm 이다. */
export function recordingExtension(mimeType: string): "mp4" | "webm" {
  return mimeType.trim().toLowerCase().startsWith("video/mp4") ? "mp4" : "webm";
}

/** 녹화 파일 이름 — 캡처와 같은 규칙({탭 제목}-{ISO 시각})에 확장자만 mp4·webm. */
export function recordingFileName(title: string | undefined, mimeType: string, now: Date = new Date()): string {
  return captureFileName(title, now, recordingExtension(mimeType));
}

/** 지난 시간 표시: 0:12, 12:05, 1:02:03. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

/**
 * 녹화할 수 없는 이유. 할 수 있으면 null.
 * 화면 공유는 https 주소나 localhost(보안 연결)에서만 열린다. http 사내 주소에서는 navigator.mediaDevices 자체가 없다.
 */
export function recordingUnsupportedReason(): string | null {
  if (typeof window === "undefined" || typeof navigator === "undefined") return "브라우저에서만 녹화할 수 있습니다";
  if (!window.isSecureContext) return "https 주소나 localhost 에서만 녹화할 수 있습니다";
  const mediaDevices = navigator.mediaDevices as Partial<DisplayMediaDevices> | undefined;
  if (typeof mediaDevices?.getDisplayMedia !== "function") return "이 브라우저는 화면 녹화를 지원하지 않습니다";
  if (typeof MediaRecorder === "undefined") return "이 브라우저는 동영상 저장을 지원하지 않습니다";
  return null;
}

export type ScreenRecording = {
  /** 실제로 쓰는 형식(녹화기가 알려 준 값, 비어 있으면 고른 후보). */
  readonly mimeType: string;
  /** 탭 화면 영역만 잘랐는지. false 면 공유 창에서 고른 화면 전체(탭·창·모니터)를 녹화한다. */
  readonly cropped: boolean;
  /** 녹화를 시작한 시각(Date.now). */
  readonly startedAt: number;
  /** 녹화가 끝나면 영상 Blob 으로 풀린다(「중지」·브라우저 「공유 중지」 모두). 녹화기 오류면 거부된다. */
  readonly done: Promise<Blob>;
  /** 녹화를 멈추고 화면 공유를 끝낸다. 여러 번 불러도 된다. */
  stop(): void;
  /** 지금 녹화 장면 한 장을 PNG 로 만든다. */
  grabFramePng(): Promise<Blob>;
};

function isShareCancel(err: unknown): boolean {
  const name = (err as { name?: unknown } | null)?.name;
  return name === "NotAllowedError" || name === "AbortError";
}

/** 자를 대상 표시를 만든다. 크롬·엣지에만 있다. 실패해도 예외 없이 null. */
function startCropTarget(target: Element | null): Promise<unknown> {
  const api = (globalThis as { CropTarget?: CropTargetApi }).CropTarget;
  if (!target || typeof api?.fromElement !== "function") return Promise.resolve(null);
  try {
    return api.fromElement(target).catch(() => null);
  } catch {
    return Promise.resolve(null);
  }
}

/** 트랙을 대상 영역으로 자른다. 자르면 true. 다른 탭·창·모니터를 골랐으면 브라우저가 거절해 false. */
async function cropTrack(track: CroppableTrack, cropTarget: Promise<unknown>): Promise<boolean> {
  const target = await cropTarget;
  if (target == null || typeof track.cropTo !== "function") return false;
  try {
    await track.cropTo(target);
    return true;
  } catch {
    return false;
  }
}

/** 녹화 영상을 재생하는 video 요소(화면에 붙이지 않는다). 캡처할 때 지금 장면을 여기서 꺼낸다. */
function createFrameSource(stream: MediaStream): HTMLVideoElement {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try {
    const played = video.play() as Promise<void> | undefined;
    played?.catch?.(() => undefined);
  } catch {
    // 재생을 못 하면 캡처가 snapdom 으로 돌아간다.
  }
  return video;
}

function hasFrame(video: HTMLVideoElement): boolean {
  return video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0;
}

function waitForFrame(video: HTMLVideoElement): Promise<void> {
  if (hasFrame(video)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const done = () => {
      clearTimeout(timer);
      video.removeEventListener("loadeddata", onData);
      video.removeEventListener("resize", onData);
    };
    const onData = () => {
      if (!hasFrame(video)) return;
      done();
      resolve();
    };
    const timer = setTimeout(() => {
      done();
      reject(new Error("녹화 장면이 아직 없습니다."));
    }, FRAME_WAIT_MS);
    video.addEventListener("loadeddata", onData);
    video.addEventListener("resize", onData);
  });
}

async function grabFramePng(video: HTMLVideoElement): Promise<Blob> {
  await waitForFrame(video);
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("그림판(canvas)을 쓸 수 없습니다.");
  context.drawImage(video, 0, 0);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("녹화 장면을 PNG 로 만들지 못했습니다."))),
      "image/png"
    )
  );
}

/**
 * 녹화를 시작한다. 사용자가 누른 그 순간(클릭 처리기 안, 첫 await 전)에 불러야 브라우저가 공유 창을 띄운다.
 *
 * @param target 잘라 낼 화면 영역. null 이거나 자를 수 없으면 고른 화면 전체를 녹화한다.
 * @returns 녹화. 공유 창에서 취소하면 null.
 */
export async function startScreenRecording(target: Element | null): Promise<ScreenRecording | null> {
  const mediaDevices = navigator.mediaDevices as unknown as DisplayMediaDevices;
  // 이 앞에 await 를 두지 않는다 — 누른 순간이 지나면 브라우저가 공유 창을 막는다.
  const streamPromise = mediaDevices.getDisplayMedia(displayMediaOptions());
  // 자를 대상 표시는 공유 창이 떠 있는 동안 미리 만든다.
  const cropTarget = startCropTarget(target);

  let stream: MediaStream;
  try {
    stream = await streamPromise;
  } catch (err) {
    if (isShareCancel(err)) return null;
    throw err;
  }
  const releaseTracks = () => stream.getTracks().forEach((t) => t.stop());

  const track = stream.getVideoTracks()[0] as CroppableTrack | undefined;
  if (!track) {
    releaseTracks();
    throw new Error("녹화할 화면이 없습니다.");
  }
  const cropped = await cropTrack(track, cropTarget);

  const requestedMime = pickRecordingMime((type) => MediaRecorder.isTypeSupported(type));
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, requestedMime ? { mimeType: requestedMime } : undefined);
  } catch (err) {
    releaseTracks();
    throw err;
  }

  const frameSource = createFrameSource(stream);
  const chunks: Blob[] = [];
  let finished = false;
  let resolveDone: (blob: Blob) => void = () => {};
  let rejectDone: (reason: unknown) => void = () => {};
  const done = new Promise<Blob>((resolve, reject) => {
    resolveDone = resolve;
    rejectDone = reject;
  });

  const stopRecorder = () => {
    if (recorder.state === "inactive") return;
    try {
      recorder.stop();
    } catch {
      // 이미 멈췄다.
    }
  };
  const onTrackEnded = () => stopRecorder();
  const release = () => {
    track.removeEventListener("ended", onTrackEnded);
    releaseTracks();
    frameSource.pause();
    frameSource.srcObject = null;
  };

  recorder.addEventListener("dataavailable", (event) => {
    const data = (event as BlobEvent).data;
    if (data && data.size > 0) chunks.push(data);
  });
  // 영상은 여기 한 곳에서만 만든다 — 「중지」 단추로 멈췄든, 브라우저 「공유 중지」 로 트랙이 끝나 녹화기가 멈췄든 같다.
  recorder.addEventListener("stop", () => {
    if (finished) return;
    finished = true;
    release();
    resolveDone(new Blob(chunks, { type: recorder.mimeType || requestedMime || chunks[0]?.type || "video/webm" }));
  });
  recorder.addEventListener("error", (event) => {
    if (finished) return;
    finished = true;
    release();
    rejectDone((event as Event & { error?: unknown }).error ?? new Error("녹화 중 오류가 났습니다."));
  });
  // 「공유 중지」 표시줄로 멈추면 트랙이 끝난다. 브라우저도 녹화기를 멈추지만, 안 멈추는 브라우저를 위해 직접 멈춘다.
  track.addEventListener("ended", onTrackEnded);

  try {
    // 1초마다 조각을 받아 둔다 — 끝에 한 덩어리로 받지 않는다.
    recorder.start(1000);
  } catch (err) {
    release();
    throw err;
  }

  return {
    mimeType: recorder.mimeType || requestedMime || "video/webm",
    cropped,
    startedAt: Date.now(),
    done,
    stop() {
      stopRecorder();
      // 직접 끈 트랙은 ended 를 내지 않는다. 공유 표시를 바로 거두려고 여기서 끈다(영상은 stop 이벤트가 만든다).
      releaseTracks();
    },
    grabFramePng: () => grabFramePng(frameSource),
  };
}
