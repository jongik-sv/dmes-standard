/**
 * 포털 화면 녹화 — 지금 탭의 화면 영역을 동영상(MP4 또는 WebM)으로 녹화해 내려받는다(시험판, 2026-12-18).
 *
 * <p>snapdom 은 그림 한 장을 만드는 도구라 동영상에 쓰지 않는다. 브라우저 기본 기능만 쓴다.
 * <ul>
 *   <li>getDisplayMedia — 화면 공유 창을 띄워 지금 탭을 기본으로 고르게 하고, 초당 10장으로 받는다.</li>
 *   <li>CropTarget + track.cropTo — 크롬·엣지에서 탭 화면 영역(.portal-shell__content-area)만 자른다.
 *       없거나 실패하면(다른 탭·창·모니터를 골랐을 때) 고른 화면 전체를 녹화한다.</li>
 *   <li>고정 크기 캔버스 — 받은 장면을 크기가 고정된 canvas 에 옮겨 그리고(초당 10번), 그 canvas 를 녹화한다.</li>
 *   <li>MediaRecorder — MP4 를 지원하면 MP4, 아니면 WebM(vp9 → vp8 → 기본) 으로 저장한다.</li>
 * </ul>
 *
 * <p>캔버스로 옮기는 이유(2026-12-18 실측): 크롬 H.264(MP4) 녹화는 장면 크기가 바뀌면 인코더를 새로 시작하는데,
 * MP4 에는 첫 크기의 설정(SPS)만 남는다. 바뀐 뒤 장면을 QuickTime(AVFoundation)이 풀지 못해 영상이 멈춘 것처럼
 * 보였다(ffmpeg 도 매크로블록 오류). 녹화를 시작하면 크롬이 「이 탭을 공유 중」 막대를 띄워 화면 영역 높이가 줄어드는
 * 것만으로도 생긴다(1252 → 1218). 창 크기·사이드바를 바꿔도 같다. 캔버스 크기는 그대로이므로 영상 크기도 그대로다.
 * 캔버스는 16 배수 크기·긴 변 1920 이하로 만들고, 2.5Mbps 로 녹화한다(큰 원본·16 배수 아닌 크기의 인코더 부담을 함께 피한다).
 * 캔버스 녹화를 못 하는 브라우저이거나 첫 장면이 늦으면 예전처럼 원본 스트림을 녹화한다.
 *
 * <p>멈추는 길은 셋이다. 「중지」 단추(stop), 브라우저의 「공유 중지」 표시줄(트랙 ended), 최대 길이(30초, 2026-12-18 사용자 지시).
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
 * 녹화 영상 긴 변 상한(px). 넘으면 비율대로 줄인다. 사용자 영상(배율 2 원본 1796×1402·2694×2030·2866×2160)처럼
 * 큰 크기는 H.264 인코더 부담이 크고, 아주 큰 장면(약 5400×4000)에서는 빈 파일이 나왔다(2026-12-18 실측).
 * 1920 이면 화면 영역 1433px(2866 원본) 도 CSS 1px 당 1.3px 로 글자가 읽힌다.
 */
export const RECORD_MAX_EDGE = 1920;

/** 녹화 영상 크기 단위(px). H.264 매크로블록 크기 — 가로·세로를 이 배수로 맞춰 인코더·디코더 가장자리 처리를 피한다. */
export const RECORD_SIZE_STEP = 16;

/** 녹화 비트레이트. 업무 화면(글자·표) 초당 10장이면 2.5Mbps 로 충분하다(1분 약 19MB). */
export const RECORD_VIDEO_BPS = 2_500_000;

/** 녹화 중 「[PortalShell] 녹화 프레임 N」 을 콘솔에 남기는 간격. */
const FRAME_LOG_MS = 5000;

/** 새 장면이 없어도 이 간격마다 한 번은 다시 그린다(영상 시간이 비지 않게). */
const RELAY_KEEPALIVE_MS = 1000;

/** 녹화 최대 길이 — 이 시간이 되면 스스로 멈추고 영상을 만든다(2026-12-18 사용자 지시: 최대 30초). */
export const RECORD_MAX_MS = 30_000;

/** 시작 시점 조절 — 시험에서 줄여 쓴다. */
export type RecordTiming = {
  /** 첫 장면을 기다리는 최대 시간. 넘으면 원본 스트림을 그대로 녹화한다. */
  firstFrameMs: number;
  /** 장면 크기가 이 시간 동안 안 바뀌면 자리 잡은 것으로 본다(공유 막대가 뜨며 높이가 줄어드는 시간). */
  settleStableMs: number;
  /** 자리 잡기를 기다리는 최대 시간. */
  settleMaxMs: number;
  /** 크기를 확인하는 간격. */
  settlePollMs: number;
  /** 녹화 최대 길이. 되면 스스로 멈춘다. */
  maxMs: number;
};

const DEFAULT_TIMING: RecordTiming = { firstFrameMs: 1000, settleStableMs: 300, settleMaxMs: 1500, settlePollMs: 50, maxMs: RECORD_MAX_MS };

/** 고정 캔버스 크기. scale 은 원본 대비 배율(긴 변 상한으로 줄였으면 1 보다 작다). */
export type VideoBox = { width: number; height: number; scale: number };

/**
 * lib.dom(TS 5.9) 에 아직 없는 화면 공유 옵션.
 * 전역 선언(declare global)으로 넣지 않는다 — shared 는 .d.ts 를 내보내므로 lib.dom 이 같은 이름을 넣으면 부딪친다.
 */
type DisplayMediaOptions = {
  video: MediaTrackConstraints & {
    displaySurface?: "browser" | "window" | "monitor";
    /** 커서를 영상에 넣을지. 창·화면 공유에 쓴다(탭 공유는 브라우저가 정한다 — 맥 크롬은 넣는다). */
    cursor?: "always" | "motion" | "never";
  };
  audio: boolean;
  preferCurrentTab?: boolean;
  selfBrowserSurface?: "include" | "exclude";
  surfaceSwitching?: "include" | "exclude";
};
type DisplayMediaDevices = { getDisplayMedia(options?: DisplayMediaOptions): Promise<MediaStream> };
type CropTargetApi = { fromElement(element: Element): Promise<unknown> };
type CroppableTrack = MediaStreamTrack & { cropTo?: (cropTarget: unknown) => Promise<void> };
type CanvasTrack = MediaStreamTrack & { requestFrame?: () => void };
type FrameMetadata = { width: number; height: number };
type FrameCallbackVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (callback: (now: number, metadata: FrameMetadata) => void) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

/** 화면 공유 창에 넘기는 옵션. 지금 탭을 맨 앞에 보이고, 녹화 중에 다른 화면으로 바꾸는 단추는 숨긴다. 커서는 늘 넣는다. */
export function displayMediaOptions(): DisplayMediaOptions {
  return {
    video: { frameRate: RECORD_FRAME_RATE, displaySurface: "browser", cursor: "always" },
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

/** 16 배수로 내린다. 16 보다 작으면 16. */
function alignedSize(value: number): number {
  return Math.max(RECORD_SIZE_STEP, Math.floor(value / RECORD_SIZE_STEP) * RECORD_SIZE_STEP);
}

/**
 * 녹화 영상(고정 캔버스) 크기 — 긴 변이 상한을 넘으면 비율대로 줄이고, 가로·세로를 16 배수로 내린다.
 */
export function fixedVideoSize(width: number, height: number, maxEdge = RECORD_MAX_EDGE): VideoBox {
  const longest = Math.max(width, height);
  const scale = longest > maxEdge ? maxEdge / longest : 1;
  return { width: alignedSize(width * scale), height: alignedSize(height * scale), scale };
}

/**
 * 장면을 고정 캔버스에 그릴 크기 — 비율을 지키고, 처음 배율보다 키우지 않는다. 왼쪽 위에 그리고 남는 곳은 흰색이다.
 * (장면이 줄면 같은 배율로, 커지면 캔버스에 맞춰 줄인다.)
 */
export function fitFrameSize(width: number, height: number, box: VideoBox): { width: number; height: number } {
  const k = Math.min(box.width / width, box.height / height, box.scale);
  return { width: Math.round(width * k), height: Math.round(height * k) };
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
  /** 최대 길이(ms). 이 시간이 되면 스스로 멈춘다. */
  readonly maxMs: number;
  /** 최대 길이가 되어 스스로 멈췄는지(done 이 풀린 뒤 확인한다). */
  readonly endedByLimit: boolean;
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

function waitForFrame(video: HTMLVideoElement, timeoutMs = FRAME_WAIT_MS): Promise<void> {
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
    }, timeoutMs);
    video.addEventListener("loadeddata", onData);
    video.addEventListener("resize", onData);
  });
}

function frameSizeOf(video: HTMLVideoElement): string {
  return `${video.videoWidth}x${video.videoHeight}`;
}

/** 장면 크기가 settleStableMs 동안 안 바뀔 때까지 기다린다(최대 settleMaxMs). 공유 막대가 뜨며 높이가 줄어드는 것을 넘긴다. */
async function waitForStableSize(video: HTMLVideoElement, timing: RecordTiming): Promise<void> {
  const started = Date.now();
  let last = frameSizeOf(video);
  let changedAt = started;
  while (Date.now() - started < timing.settleMaxMs) {
    await new Promise((resolve) => setTimeout(resolve, timing.settlePollMs));
    const size = frameSizeOf(video);
    if (size !== last) {
      last = size;
      changedAt = Date.now();
    } else if (Date.now() - changedAt >= timing.settleStableMs) {
      return;
    }
  }
}

type FrameWatch = {
  /** requestVideoFrameCallback 으로 장면 수를 셀 수 있는지. */
  readonly supported: boolean;
  /** 지금까지 받은 장면 수. */
  readonly count: number;
  stop(): void;
};

/**
 * 받은 장면 수 세기 — 탭 녹화는 화면이 바뀔 때만 장면을 준다. 녹화가 멈춘 것처럼 보일 때 장면이 실제로 들어오는지
 * 콘솔에서 확인하려고 둔다. 「[PortalShell] 녹화 프레임 N」(5초마다·끝날 때)과 장면 크기 변화를 남긴다.
 */
function watchFrames(video: FrameCallbackVideo): FrameWatch {
  if (typeof video.requestVideoFrameCallback !== "function") {
    return { supported: false, count: 0, stop: () => undefined };
  }
  let count = 0;
  let size = "";
  let stopped = false;
  let handle = 0;
  const onFrame = (_now: number, metadata: FrameMetadata) => {
    if (stopped) return;
    count += 1;
    const next = `${metadata.width}x${metadata.height}`;
    if (size && next !== size) console.info(`[PortalShell] 녹화 장면 크기 ${size} → ${next}`);
    size = next;
    handle = video.requestVideoFrameCallback!(onFrame);
  };
  handle = video.requestVideoFrameCallback(onFrame);
  const timer = setInterval(() => console.info(`[PortalShell] 녹화 프레임 ${count}`), FRAME_LOG_MS);
  return {
    supported: true,
    get count() {
      return count;
    },
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      video.cancelVideoFrameCallback?.(handle);
      console.info(`[PortalShell] 녹화 프레임 ${count} (끝)`);
    },
  };
}

type FrameRelay = {
  readonly stream: MediaStream;
  readonly box: VideoBox;
  /** 지금 장면을 캔버스에 그려 녹화기에 한 장 보낸다. */
  draw(): void;
  stop(): void;
};

/** 캔버스 녹화(captureStream)를 할 수 있는 브라우저인지. */
function canRelayFrames(): boolean {
  return (
    typeof HTMLCanvasElement !== "undefined" &&
    typeof (HTMLCanvasElement.prototype as { captureStream?: unknown }).captureStream === "function"
  );
}

/**
 * 고정 크기 캔버스로 옮겨 그리기 — 장면 크기가 바뀌어도 영상 크기가 그대로이게 한다.
 * 초당 10번 확인하고, 새 장면이 왔을 때만(장면 수를 못 세면 늘) 그린다. 그리기는 canvas 하나에 drawImage 한 번이다.
 *
 * @returns 만들지 못하면 null(원본 스트림을 그대로 녹화한다).
 */
function startFrameRelay(video: HTMLVideoElement, frames: FrameWatch): FrameRelay | null {
  const canvas = document.createElement("canvas");
  const box = fixedVideoSize(video.videoWidth, video.videoHeight);
  canvas.width = box.width;
  canvas.height = box.height;
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) return null;
  let stream: MediaStream;
  try {
    stream = canvas.captureStream(0);
  } catch {
    return null;
  }
  const track = stream.getVideoTracks()[0] as CanvasTrack | undefined;
  if (!track) return null;

  let drawnCount = -1;
  let drawnAt = 0;
  const draw = () => {
    if (!hasFrame(video)) return;
    const fit = fitFrameSize(video.videoWidth, video.videoHeight, box);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, box.width, box.height);
    context.drawImage(video, 0, 0, fit.width, fit.height);
    track.requestFrame?.();
    drawnCount = frames.count;
    drawnAt = Date.now();
  };
  const timer = setInterval(() => {
    if (frames.supported && frames.count === drawnCount && Date.now() - drawnAt < RELAY_KEEPALIVE_MS) return;
    draw();
  }, 1000 / RECORD_FRAME_RATE);
  return {
    stream,
    box,
    draw,
    stop() {
      clearInterval(timer);
      track.stop();
    },
  };
}

/**
 * 녹화할 스트림을 고른다 — 고정 크기 캔버스를 만들 수 있으면 그 스트림, 아니면 원본 스트림.
 * 첫 장면을 기다리고, 시작 직후 크기가 바뀌는 동안(공유 막대) 기다렸다가 자리 잡은 크기로 캔버스를 만든다.
 */
async function prepareFrameRelay(
  video: HTMLVideoElement,
  frames: FrameWatch,
  timing: RecordTiming
): Promise<FrameRelay | null> {
  if (!canRelayFrames()) return null;
  try {
    await waitForFrame(video, timing.firstFrameMs);
  } catch {
    console.warn("[PortalShell] 첫 녹화 장면이 늦어 원본 그대로 녹화합니다 — 크기가 바뀌면 QuickTime 에서 멈춰 보일 수 있습니다");
    return null;
  }
  await waitForStableSize(video, timing);
  try {
    return startFrameRelay(video, frames);
  } catch (err) {
    console.warn("[PortalShell] 고정 크기 캔버스를 만들지 못해 원본 그대로 녹화합니다", err);
    return null;
  }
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
 * @param timingOverride 시작 시점 조절(시험용). 보통은 넘기지 않는다.
 * @returns 녹화. 공유 창에서 취소하면 null.
 */
export async function startScreenRecording(
  target: Element | null,
  timingOverride: Partial<RecordTiming> = {}
): Promise<ScreenRecording | null> {
  const timing = { ...DEFAULT_TIMING, ...timingOverride };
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

  const frameSource = createFrameSource(stream);
  const frames = watchFrames(frameSource);
  const relay = await prepareFrameRelay(frameSource, frames, timing);
  const releaseFrames = () => {
    relay?.stop();
    frames.stop();
    frameSource.pause();
    frameSource.srcObject = null;
  };
  // 공유 창을 고른 뒤 자리 잡기를 기다리는 동안 「공유 중지」 를 눌렀으면 녹화하지 않는다.
  if (track.readyState === "ended") {
    releaseFrames();
    releaseTracks();
    return null;
  }

  const requestedMime = pickRecordingMime((type) => MediaRecorder.isTypeSupported(type));
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(relay?.stream ?? stream, {
      ...(requestedMime ? { mimeType: requestedMime } : {}),
      videoBitsPerSecond: RECORD_VIDEO_BPS,
    });
  } catch (err) {
    releaseFrames();
    releaseTracks();
    throw err;
  }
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
  // 최대 길이 — 다른 길로 멈추면 바로 거둔다(멈춘 뒤 영상이 만들어지기 전에 울려 「길이 초과」 로 잘못 남지 않게).
  let limitTimer: ReturnType<typeof setTimeout> | undefined;
  let endedByLimit = false;
  const clearLimit = () => {
    if (limitTimer !== undefined) clearTimeout(limitTimer);
    limitTimer = undefined;
  };
  const onTrackEnded = () => {
    clearLimit();
    stopRecorder();
  };
  const release = () => {
    clearLimit();
    track.removeEventListener("ended", onTrackEnded);
    releaseTracks();
    releaseFrames();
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
  limitTimer = setTimeout(() => {
    limitTimer = undefined;
    if (finished || recorder.state === "inactive") return;
    endedByLimit = true;
    console.info(`[PortalShell] 녹화 최대 길이 ${Math.round(timing.maxMs / 1000)}초가 되어 멈춥니다`);
    stopRecorder();
    releaseTracks();
  }, timing.maxMs);
  // 녹화기가 첫 장면을 바로 받게 한 번 그린다(멈춘 화면이면 다음 장면이 늦게 온다).
  relay?.draw();
  console.info(
    relay
      ? `[PortalShell] 녹화 시작 ${relay.box.width}x${relay.box.height} (고정 크기)`
      : `[PortalShell] 녹화 시작 ${frameSizeOf(frameSource)} (원본 그대로)`
  );

  return {
    mimeType: recorder.mimeType || requestedMime || "video/webm",
    cropped,
    startedAt: Date.now(),
    maxMs: timing.maxMs,
    get endedByLimit() {
      return endedByLimit;
    },
    done,
    stop() {
      clearLimit();
      stopRecorder();
      // 직접 끈 트랙은 ended 를 내지 않는다. 공유 표시를 바로 거두려고 여기서 끈다(영상은 stop 이벤트가 만든다).
      releaseTracks();
    },
    grabFramePng: () => grabFramePng(frameSource),
  };
}
