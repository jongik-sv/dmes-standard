/** @vitest-environment happy-dom */
/**
 * 포털 화면 녹화(./record) — 형식 고르기, 파일 이름, 지난 시간 표시, 지원 확인,
 * 시작(공유 창 옵션·자르기·취소)·중지·「공유 중지」·오류·녹화 중 장면 캡처.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  displayMediaOptions,
  formatElapsed,
  pickRecordingMime,
  recordingExtension,
  recordingFileName,
  recordingUnsupportedReason,
  startScreenRecording,
  type ScreenRecording,
} from "../../src/portal-shell/record";
import {
  FakeStream,
  FakeTrack,
  installFakeScreenRecording,
  installFakeVideoFrames,
  type FakeScreenRecording,
  type FakeVideoFrames,
} from "./fake-screen-recording";

const supportedOnly = (...types: string[]) => (type: string) => types.includes(type);

describe("pickRecordingMime", () => {
  it("MP4(avc1) 를 지원하면 MP4", () => {
    expect(pickRecordingMime(supportedOnly("video/webm;codecs=vp9", "video/mp4;codecs=avc1.42E01E"))).toBe(
      "video/mp4;codecs=avc1.42E01E"
    );
    expect(pickRecordingMime(supportedOnly("video/webm", "video/mp4;codecs=avc1"))).toBe("video/mp4;codecs=avc1");
    expect(pickRecordingMime(supportedOnly("video/webm", "video/mp4"))).toBe("video/mp4");
  });

  it("MP4 가 없으면 webm vp9 → vp8 → webm 순", () => {
    expect(pickRecordingMime(supportedOnly("video/webm", "video/webm;codecs=vp8", "video/webm;codecs=vp9"))).toBe(
      "video/webm;codecs=vp9"
    );
    expect(pickRecordingMime(supportedOnly("video/webm", "video/webm;codecs=vp8"))).toBe("video/webm;codecs=vp8");
    expect(pickRecordingMime(supportedOnly("video/webm"))).toBe("video/webm");
  });

  it("하나도 없거나 확인이 예외를 내면 빈 글자(브라우저 기본 형식)", () => {
    expect(pickRecordingMime(() => false)).toBe("");
    expect(
      pickRecordingMime((type) => {
        if (type.startsWith("video/mp4")) throw new Error("bad");
        return type === "video/webm;codecs=vp8";
      })
    ).toBe("video/webm;codecs=vp8");
  });
});

describe("녹화 파일 이름·지난 시간", () => {
  const at = new Date("2026-12-18T01:02:03.456Z");

  it("확장자는 MP4 면 mp4, 나머지는 webm", () => {
    expect(recordingExtension("video/mp4;codecs=avc1.42E01E")).toBe("mp4");
    expect(recordingExtension("VIDEO/MP4")).toBe("mp4");
    expect(recordingExtension("video/webm;codecs=vp9")).toBe("webm");
    expect(recordingExtension("")).toBe("webm");
  });

  it("캡처와 같은 「탭 제목-ISO 시각」 에 확장자만 다르다", () => {
    expect(recordingFileName("위젯 관리", "video/mp4", at)).toBe("위젯 관리-2026-12-18T01-02-03.mp4");
    expect(recordingFileName("a/b", "video/webm;codecs=vp8", at)).toBe("a_b-2026-12-18T01-02-03.webm");
    expect(recordingFileName(undefined, "video/webm", at)).toBe("screen-2026-12-18T01-02-03.webm");
  });

  it("지난 시간은 m:ss, 한 시간이 넘으면 h:mm:ss", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(999)).toBe("0:00");
    expect(formatElapsed(12_345)).toBe("0:12");
    expect(formatElapsed(65_000)).toBe("1:05");
    expect(formatElapsed(3_723_000)).toBe("1:02:03");
    expect(formatElapsed(-500)).toBe("0:00");
  });
});

describe("recordingUnsupportedReason", () => {
  let fake: FakeScreenRecording | null = null;
  afterEach(() => {
    fake?.restore();
    fake = null;
    vi.unstubAllGlobals();
  });

  it("https·localhost 가 아니면 그 이유", () => {
    fake = installFakeScreenRecording({ secure: false });
    expect(recordingUnsupportedReason()).toBe("https 주소나 localhost 에서만 녹화할 수 있습니다");
  });

  it("getDisplayMedia 가 없으면 화면 녹화 미지원", () => {
    fake = installFakeScreenRecording({ displayMedia: false });
    expect(recordingUnsupportedReason()).toBe("이 브라우저는 화면 녹화를 지원하지 않습니다");
  });

  it("MediaRecorder 가 없으면 동영상 저장 미지원", () => {
    fake = installFakeScreenRecording({ recorder: false });
    expect(recordingUnsupportedReason()).toBe("이 브라우저는 동영상 저장을 지원하지 않습니다");
  });

  it("모두 있으면 null", () => {
    fake = installFakeScreenRecording();
    expect(recordingUnsupportedReason()).toBeNull();
  });
});

describe("startScreenRecording", () => {
  let fake: FakeScreenRecording;
  let frames: FakeVideoFrames | null = null;
  let area: HTMLElement;

  beforeEach(() => {
    fake = installFakeScreenRecording();
    area = document.createElement("div");
    area.className = "portal-shell__content-area";
    document.body.appendChild(area);
  });
  afterEach(() => {
    area.remove();
    frames?.restore();
    frames = null;
    fake.restore();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("누른 그 순간(첫 await 전)에 공유 창을 연다 — 초당 10장, 지금 탭을 기본으로, 커서 넣고, 소리 없이", async () => {
    const pending = startScreenRecording(area);
    expect(fake.getDisplayMedia).toHaveBeenCalledTimes(1);
    expect(fake.getDisplayMedia).toHaveBeenCalledWith(displayMediaOptions());
    expect(displayMediaOptions()).toEqual({
      video: { frameRate: 10, displaySurface: "browser", cursor: "always" },
      audio: false,
      preferCurrentTab: true,
      selfBrowserSurface: "include",
      surfaceSwitching: "exclude",
    });
    const recording = await pending;
    recording?.stop();
    await recording?.done;
  });

  it("크롬·엣지면 화면 영역만 잘라(cropTo) 고른 형식으로 1초 조각씩 녹화한다", async () => {
    const recording = (await startScreenRecording(area))!;
    expect(fake.fromElement).toHaveBeenCalledWith(area);
    expect(fake.lastTrack().cropTo).toHaveBeenCalledWith({ cropTargetOf: area });
    expect(recording.cropped).toBe(true);
    expect(recording.mimeType).toBe("video/mp4;codecs=avc1.42E01E");
    const recorder = fake.lastRecorder();
    expect(recorder.mimeType).toBe("video/mp4;codecs=avc1.42E01E");
    expect(recorder.state).toBe("recording");
    expect(recorder.timeslice).toBe(1000);
    recording.stop();
    await recording.done;
  });

  it("CropTarget 이 없으면(파이어폭스·사파리) 자르지 않고 고른 화면 전체를 녹화한다", async () => {
    fake = installFakeScreenRecording({ crop: false, mimeTypes: ["video/webm;codecs=vp8", "video/webm"] });
    const recording = (await startScreenRecording(area))!;
    expect(recording.cropped).toBe(false);
    expect(recording.mimeType).toBe("video/webm;codecs=vp8");
    expect(fake.lastRecorder().state).toBe("recording");
    recording.stop();
    await recording.done;
  });

  it("다른 탭·창을 골라 cropTo 가 거절되면 전체를 녹화한다(오류로 끝내지 않는다)", async () => {
    fake.getDisplayMedia.mockImplementationOnce(async () => {
      const track = new FakeTrack();
      track.cropTo = vi.fn(async () => Promise.reject(new DOMException("not self", "NotSupportedError")));
      fake.tracks.push(track);
      return new FakeStream(track);
    });
    const recording = (await startScreenRecording(area))!;
    expect(recording.cropped).toBe(false);
    expect(fake.lastRecorder().state).toBe("recording");
    recording.stop();
    await recording.done;
  });

  it("공유 창에서 취소하면(NotAllowedError·AbortError) null — 녹화기를 만들지 않는다", async () => {
    fake.rejectNext(new DOMException("Permission denied by user", "NotAllowedError"));
    await expect(startScreenRecording(area)).resolves.toBeNull();
    fake.rejectNext(new DOMException("aborted", "AbortError"));
    await expect(startScreenRecording(area)).resolves.toBeNull();
    expect(fake.lastRecorder()).toBeUndefined();
  });

  it("그 밖의 공유 오류는 그대로 던진다", async () => {
    fake.rejectNext(new DOMException("no source", "NotFoundError"));
    await expect(startScreenRecording(area)).rejects.toThrow("no source");
  });

  it("stop 하면 녹화기를 멈추고 공유를 끝내며, done 이 영상 Blob 으로 풀린다", async () => {
    const recording = (await startScreenRecording(area))!;
    const track = fake.lastTrack();
    const recorder = fake.lastRecorder();
    recording.stop();
    expect(recorder.stopCalls).toHaveBeenCalledTimes(1);
    expect(track.stop).toHaveBeenCalled();
    const blob = await recording.done;
    // Blob 은 형식 글자를 소문자로 바꾼다.
    expect(blob.type).toBe("video/mp4;codecs=avc1.42e01e");
    expect(await blob.text()).toBe("frames");
    // 두 번 눌러도 녹화기를 다시 멈추지 않는다.
    recording.stop();
    expect(recorder.stopCalls).toHaveBeenCalledTimes(1);
  });

  it("최대 길이(기본 30초)가 되면 스스로 멈추고 영상을 만든다 — endedByLimit", async () => {
    const recording = (await startScreenRecording(area, { maxMs: 20 }))!;
    expect(recording.maxMs).toBe(20);
    const track = fake.lastTrack();
    const blob = await recording.done;
    expect(await blob.text()).toBe("frames");
    expect(recording.endedByLimit).toBe(true);
    expect(track.stop).toHaveBeenCalled();
  });

  it("최대 길이 전에 멈추면 endedByLimit 는 거짓이고, 기본 최대 길이는 30초", async () => {
    const recording = (await startScreenRecording(area))!;
    expect(recording.maxMs).toBe(30_000);
    recording.stop();
    await recording.done;
    expect(recording.endedByLimit).toBe(false);
  });

  it("브라우저 「공유 중지」(트랙 ended) 로 멈춰도 같은 영상이 나오고 공유를 정리한다", async () => {
    const recording = (await startScreenRecording(area))!;
    const track = fake.lastTrack();
    track.endByBrowser();
    const blob = await recording.done;
    expect(await blob.text()).toBe("frames");
    expect(fake.lastRecorder().stopCalls).toHaveBeenCalledTimes(1);
    expect(track.stop).toHaveBeenCalled();
    // 끝난 뒤 「중지」 를 눌러도 아무 일 없다.
    expect(() => recording.stop()).not.toThrow();
  });

  it("녹화기 오류면 done 이 거절되고 공유를 정리한다", async () => {
    const recording = (await startScreenRecording(area))!;
    fake.lastRecorder().fail(new Error("disk full"));
    await expect(recording.done).rejects.toThrow("disk full");
    expect(fake.lastTrack().stop).toHaveBeenCalled();
  });

  describe("녹화 중 장면 캡처(grabFramePng)", () => {
    const PNG = new Blob(["frame-png"], { type: "image/png" });
    let recording: ScreenRecording;

    afterEach(async () => {
      recording.stop();
      await recording.done;
    });

    it("녹화 영상의 지금 장면을 영상 크기 그대로 PNG 로 만든다", async () => {
      frames = installFakeVideoFrames(PNG);
      recording = (await startScreenRecording(area))!;
      await expect(recording.grabFramePng()).resolves.toBe(PNG);
      expect(frames.canvasSizes).toEqual([{ width: 1600, height: 900 }]);
      expect(frames.drawImage).toHaveBeenCalledTimes(1);
      expect(frames.drawImage.mock.calls[0][0]).toBeInstanceOf(HTMLVideoElement);
      expect((frames.drawImage.mock.calls[0][0] as HTMLVideoElement).srcObject).toBe(
        fake.lastRecorder().stream
      );
    });

    it("첫 장면이 아직 없으면 기다렸다가 찍는다", async () => {
      frames = installFakeVideoFrames(PNG);
      frames.setReady(false);
      recording = (await startScreenRecording(area))!;
      const grabbed = recording.grabFramePng();
      // 녹화 장면을 재생하는 video(화면에 붙이지 않는다) — 시작할 때 play 를 부른 그 요소다.
      const video = vi.mocked(HTMLMediaElement.prototype.play).mock.contexts[0] as HTMLVideoElement;
      frames.setReady(true);
      video.dispatchEvent(new Event("loadeddata"));
      await expect(grabbed).resolves.toBe(PNG);
    });

    it("1초 안에 장면이 안 나오면 거절한다(셸은 snapdom 으로 찍는다)", async () => {
      frames = installFakeVideoFrames(PNG);
      frames.setReady(false);
      recording = (await startScreenRecording(area))!;
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const grabbed = recording.grabFramePng();
      const settled = expect(grabbed).rejects.toThrow("녹화 장면이 아직 없습니다.");
      vi.advanceTimersByTime(1000);
      await settled;
      vi.useRealTimers();
    });
  });
});
