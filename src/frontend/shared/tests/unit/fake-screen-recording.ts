/**
 * 화면 녹화 시험용 가짜 브라우저 기능 — getDisplayMedia·MediaRecorder·CropTarget·녹화 장면(video·canvas)·
 * 고정 크기 캔버스 옮겨 그리기(captureStream·requestVideoFrameCallback).
 *
 * <p>실제 브라우저와 같게 흉내 낸다.
 * <ul>
 *   <li>트랙을 직접 끄면(stop) ended 를 내지 않는다. 브라우저 「공유 중지」 표시줄만 ended 를 낸다(endByBrowser).</li>
 *   <li>녹화기는 트랙이 끝나면 스스로 멈춘다. 멈출 때 dataavailable → stop 순서로, 비동기로 낸다.</li>
 * </ul>
 */
import { vi } from "vitest";

export class FakeTrack extends EventTarget {
  readonly kind = "video";
  readyState: "live" | "ended" = "live";
  cropTo?: ReturnType<typeof vi.fn>;
  /** 캔버스 트랙(captureStream(0))에만 있다 — 그린 장면을 녹화기에 한 장 보낸다. */
  requestFrame?: ReturnType<typeof vi.fn>;
  /** 직접 끄면 ended 를 내지 않는다(브라우저와 같다). */
  readonly stop = vi.fn(() => {
    this.readyState = "ended";
  });
  /** 브라우저 「공유 중지」 표시줄을 누른 것과 같다. */
  endByBrowser(): void {
    this.readyState = "ended";
    this.dispatchEvent(new Event("ended"));
  }
}

/** happy-dom 의 video.srcObject 는 MediaStream 만 받으므로 그 위에 만든다(happy-dom MediaStream 은 빈 껍데기). */
const BaseMediaStream = (globalThis as unknown as { MediaStream: new () => object }).MediaStream;
export class FakeStream extends BaseMediaStream {
  constructor(readonly track: FakeTrack) {
    super();
  }
  getTracks(): FakeTrack[] {
    return [this.track];
  }
  getVideoTracks(): FakeTrack[] {
    return [this.track];
  }
}

export class FakeMediaRecorder extends EventTarget {
  static supported = new Set<string>();
  static instances: FakeMediaRecorder[] = [];
  static isTypeSupported = vi.fn((type: string) => FakeMediaRecorder.supported.has(type));

  state: "inactive" | "recording" = "inactive";
  readonly mimeType: string;
  timeslice: number | undefined;
  readonly stopCalls = vi.fn();
  /** 멈출 때 dataavailable 로 내는 조각. */
  chunks: Blob[];

  constructor(
    readonly stream: FakeStream,
    readonly options?: { mimeType?: string; videoBitsPerSecond?: number }
  ) {
    super();
    this.mimeType = options?.mimeType ?? "";
    this.chunks = [new Blob(["frames"], { type: this.mimeType || "video/webm" })];
    FakeMediaRecorder.instances.push(this);
    // 브라우저처럼 트랙이 끝나면 스스로 멈춘다(녹화 모듈의 ended 처리기보다 먼저 단다).
    stream.track.addEventListener("ended", () => {
      if (this.state !== "inactive") this.stop();
    });
  }

  start(timeslice?: number): void {
    if (this.state !== "inactive") throw new DOMException("already recording", "InvalidStateError");
    this.state = "recording";
    this.timeslice = timeslice;
  }

  stop(): void {
    if (this.state === "inactive") throw new DOMException("not recording", "InvalidStateError");
    this.stopCalls();
    this.state = "inactive";
    setTimeout(() => {
      for (const data of this.chunks) this.dispatchEvent(Object.assign(new Event("dataavailable"), { data }));
      this.dispatchEvent(new Event("stop"));
    }, 0);
  }

  /** 녹화기 오류(디스크 부족 등). */
  fail(error: Error): void {
    this.state = "inactive";
    this.dispatchEvent(Object.assign(new Event("error"), { error }));
  }
}

export type FakeScreenRecordingOptions = {
  /** https·localhost 인지. 기본 true. */
  secure?: boolean;
  /** getDisplayMedia 가 있는지. 기본 true. */
  displayMedia?: boolean;
  /** MediaRecorder 가 있는지. 기본 true. */
  recorder?: boolean;
  /** CropTarget·cropTo 가 있는지(크롬·엣지). 기본 true. */
  crop?: boolean;
  /** isTypeSupported 가 true 를 돌려줄 형식. 기본 MP4(avc1.42E01E). */
  mimeTypes?: string[];
};

export type FakeScreenRecording = {
  getDisplayMedia: ReturnType<typeof vi.fn>;
  fromElement: ReturnType<typeof vi.fn>;
  tracks: FakeTrack[];
  lastTrack(): FakeTrack;
  lastRecorder(): FakeMediaRecorder;
  /** 다음 getDisplayMedia 를 이 오류로 거절한다(공유 창 취소 등). */
  rejectNext(error: unknown): void;
  restore(): void;
};

export function installFakeScreenRecording(options: FakeScreenRecordingOptions = {}): FakeScreenRecording {
  const { secure = true, displayMedia = true, recorder = true, crop = true } = options;
  const tracks: FakeTrack[] = [];
  let nextError: unknown = null;
  const getDisplayMedia = vi.fn(async () => {
    if (nextError) {
      const error = nextError;
      nextError = null;
      throw error;
    }
    const track = new FakeTrack();
    if (crop) track.cropTo = vi.fn(async () => undefined);
    tracks.push(track);
    return new FakeStream(track);
  });
  const fromElement = vi.fn(async (element: Element) => ({ cropTargetOf: element }));

  Object.defineProperty(window, "isSecureContext", { configurable: true, value: secure });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: displayMedia ? { getDisplayMedia } : {},
  });
  FakeMediaRecorder.supported = new Set(options.mimeTypes ?? ["video/mp4;codecs=avc1.42E01E"]);
  FakeMediaRecorder.instances = [];
  FakeMediaRecorder.isTypeSupported.mockClear();
  if (recorder) vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
  else vi.stubGlobal("MediaRecorder", undefined);
  if (crop) vi.stubGlobal("CropTarget", { fromElement });
  else vi.stubGlobal("CropTarget", undefined);
  // 캔버스 옮겨 그리기는 installFakeFrameRelay 를 부른 시험에서만 켠다(기본은 원본 스트림을 그대로 녹화하는 길).
  const canvasProto = HTMLCanvasElement.prototype as { captureStream?: unknown };
  const originalCaptureStream = Object.getOwnPropertyDescriptor(canvasProto, "captureStream");
  Object.defineProperty(canvasProto, "captureStream", { configurable: true, writable: true, value: undefined });

  return {
    getDisplayMedia,
    fromElement,
    tracks,
    lastTrack: () => tracks[tracks.length - 1],
    lastRecorder: () => FakeMediaRecorder.instances[FakeMediaRecorder.instances.length - 1],
    rejectNext: (error) => {
      nextError = error;
    },
    restore: () => {
      delete (window as { isSecureContext?: boolean }).isSecureContext;
      delete (navigator as { mediaDevices?: unknown }).mediaDevices;
      if (originalCaptureStream) Object.defineProperty(canvasProto, "captureStream", originalCaptureStream);
      else delete canvasProto.captureStream;
    },
  };
}

export type FakeVideoFrames = {
  drawImage: ReturnType<typeof vi.fn>;
  fillRect: ReturnType<typeof vi.fn>;
  canvasSizes: Array<{ width: number; height: number }>;
  /** 장면이 준비됐는지(false 면 첫 장면을 기다린다). */
  setReady(ready: boolean): void;
  /** 장면 크기를 바꾼다(공유 막대가 뜨거나 창 크기를 바꾼 것과 같다). */
  setSize(width: number, height: number): void;
  restore(): void;
};

/**
 * 녹화 장면 흉내 — video 는 1600×900 장면을 가진 것처럼, canvas 는 그린 것을 PNG 로 내는 것처럼 한다.
 * happy-dom 에는 video 크기·canvas 그리기가 없다.
 */
export function installFakeVideoFrames(png: Blob, initialSize = { width: 1600, height: 900 }): FakeVideoFrames {
  let ready = true;
  const size = { ...initialSize };
  const drawImage = vi.fn();
  const fillRect = vi.fn();
  const canvasSizes: Array<{ width: number; height: number }> = [];
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockImplementation(() => (ready ? 4 : 0));
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => (ready ? size.width : 0) });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => (ready ? size.height : 0) });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    canvasSizes.push({ width: this.width, height: this.height });
    return { drawImage, fillRect, fillStyle: "" } as unknown as CanvasRenderingContext2D;
  } as HTMLCanvasElement["getContext"]);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback: BlobCallback) => callback(png));
  return {
    drawImage,
    fillRect,
    canvasSizes,
    setReady: (value) => {
      ready = value;
    },
    setSize: (width, height) => {
      size.width = width;
      size.height = height;
    },
    restore: () => {
      delete (HTMLVideoElement.prototype as { videoWidth?: number }).videoWidth;
      delete (HTMLVideoElement.prototype as { videoHeight?: number }).videoHeight;
    },
  };
}

export type FakeFrameRelay = {
  /** captureStream 을 부른 캔버스(고정 크기 옮겨 그리기). */
  canvases: HTMLCanvasElement[];
  /** 캔버스 스트림 — 녹화기가 이것을 받아야 한다. */
  streams: FakeStream[];
  lastStream(): FakeStream;
  /** requestVideoFrameCallback 으로 새 장면 한 장이 온 것처럼 알린다. rVFC 를 켠 경우만. */
  emitFrame(width: number, height: number): void;
  /** 기다리는 rVFC 콜백 수. */
  pendingFrameCallbacks(): number;
  restore(): void;
};

/**
 * 고정 크기 캔버스 옮겨 그리기 흉내 — installFakeScreenRecording 뒤에 부른다.
 * canvas.captureStream 은 requestFrame 이 있는 가짜 트랙 스트림을 돌려준다.
 *
 * @param frameCallback true 면 video.requestVideoFrameCallback 도 흉내 낸다(장면 수 세기·크기 변화 기록).
 */
export function installFakeFrameRelay(frameCallback = false): FakeFrameRelay {
  const canvases: HTMLCanvasElement[] = [];
  const streams: FakeStream[] = [];
  const canvasProto = HTMLCanvasElement.prototype as { captureStream?: unknown };
  Object.defineProperty(canvasProto, "captureStream", {
    configurable: true,
    writable: true,
    value: vi.fn(function (this: HTMLCanvasElement) {
      const track = new FakeTrack();
      track.requestFrame = vi.fn();
      const stream = new FakeStream(track);
      canvases.push(this);
      streams.push(stream);
      return stream;
    }),
  });
  type FrameCallback = (now: number, meta: { width: number; height: number }) => void;
  let callbacks = new Map<number, FrameCallback>();
  let nextId = 1;
  const videoProto = HTMLVideoElement.prototype as {
    requestVideoFrameCallback?: unknown;
    cancelVideoFrameCallback?: unknown;
  };
  if (frameCallback) {
    videoProto.requestVideoFrameCallback = vi.fn((callback: FrameCallback) => {
      const id = nextId++;
      callbacks.set(id, callback);
      return id;
    });
    videoProto.cancelVideoFrameCallback = vi.fn((id: number) => {
      callbacks.delete(id);
    });
  }
  return {
    canvases,
    streams,
    lastStream: () => streams[streams.length - 1],
    emitFrame: (width, height) => {
      const pending = callbacks;
      callbacks = new Map();
      for (const callback of pending.values()) callback(performance.now(), { width, height });
    },
    pendingFrameCallbacks: () => callbacks.size,
    restore: () => {
      delete videoProto.requestVideoFrameCallback;
      delete videoProto.cancelVideoFrameCallback;
    },
  };
}
