/**
 * 화면 녹화 시험용 가짜 브라우저 기능 — getDisplayMedia·MediaRecorder·CropTarget·녹화 장면(video·canvas).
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
    options?: { mimeType?: string }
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
    },
  };
}

export type FakeVideoFrames = {
  drawImage: ReturnType<typeof vi.fn>;
  canvasSizes: Array<{ width: number; height: number }>;
  /** 장면이 준비됐는지(false 면 첫 장면을 기다린다). */
  setReady(ready: boolean): void;
  restore(): void;
};

/**
 * 녹화 장면 흉내 — video 는 1600×900 장면을 가진 것처럼, canvas 는 그린 것을 PNG 로 내는 것처럼 한다.
 * happy-dom 에는 video 크기·canvas 그리기가 없다.
 */
export function installFakeVideoFrames(png: Blob, size = { width: 1600, height: 900 }): FakeVideoFrames {
  let ready = true;
  const drawImage = vi.fn();
  const canvasSizes: Array<{ width: number; height: number }> = [];
  vi.spyOn(HTMLMediaElement.prototype, "readyState", "get").mockImplementation(() => (ready ? 4 : 0));
  Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", { configurable: true, get: () => (ready ? size.width : 0) });
  Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", { configurable: true, get: () => (ready ? size.height : 0) });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    canvasSizes.push({ width: this.width, height: this.height });
    return { drawImage } as unknown as CanvasRenderingContext2D;
  } as HTMLCanvasElement["getContext"]);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback: BlobCallback) => callback(png));
  return {
    drawImage,
    canvasSizes,
    setReady: (value) => {
      ready = value;
    },
    restore: () => {
      delete (HTMLVideoElement.prototype as { videoWidth?: number }).videoWidth;
      delete (HTMLVideoElement.prototype as { videoHeight?: number }).videoHeight;
    },
  };
}
