/** @vitest-environment happy-dom */
/**
 * 포털 화면 녹화(./record) — 고정 크기 캔버스로 옮겨 녹화하기.
 *
 * <p>배경(2026-12-18 실측): 크롬 H.264(MP4) 녹화는 장면 크기가 바뀌면 인코더를 새로 시작하는데,
 * MP4 에는 첫 크기의 설정(SPS)만 남는다. 그래서 바뀐 뒤 장면을 QuickTime(AVFoundation)이 풀지 못해
 * 영상이 멈춘 것처럼 보였다. 녹화를 시작하면 크롬이 「이 탭을 공유 중」 막대를 띄워 화면 영역 높이가
 * 줄어드는 것만으로도 생긴다. 장면을 크기가 고정된 캔버스에 옮겨 그리고 그 캔버스를 녹화해 막는다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fitFrameSize,
  fixedVideoSize,
  RECORD_MAX_EDGE,
  RECORD_VIDEO_BPS,
  startScreenRecording,
  type RecordTiming,
} from "../../src/portal-shell/record";
import {
  installFakeFrameRelay,
  installFakeScreenRecording,
  installFakeVideoFrames,
  type FakeFrameRelay,
  type FakeScreenRecording,
  type FakeVideoFrames,
} from "./fake-screen-recording";

const PNG = new Blob(["frame-png"], { type: "image/png" });
/** 시험은 자리 잡기를 기다리지 않는다. */
const FAST: Partial<RecordTiming> = { settleStableMs: 0, settleMaxMs: 0, firstFrameMs: 50 };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("fixedVideoSize", () => {
  it("가로·세로를 16 배수로 내린다(H.264 매크로블록)", () => {
    expect(fixedVideoSize(1617, 911)).toEqual({ width: 1616, height: 896, scale: 1 });
    expect(fixedVideoSize(1600, 896)).toEqual({ width: 1600, height: 896, scale: 1 });
  });

  it(`긴 변이 ${RECORD_MAX_EDGE} 을 넘으면 비율대로 줄인다 — 사용자 영상 크기(배율 2 원본)`, () => {
    expect(RECORD_MAX_EDGE).toBe(1920);
    expect(fixedVideoSize(3840, 2160)).toEqual({ width: 1920, height: 1072, scale: 0.5 });
    expect(fixedVideoSize(2160, 3840)).toEqual({ width: 1072, height: 1920, scale: 0.5 });
    expect(fixedVideoSize(2866, 2160)).toMatchObject({ width: 1920, height: 1440 });
    expect(fixedVideoSize(2694, 2030)).toMatchObject({ width: 1920, height: 1440 });
    expect(fixedVideoSize(1796, 1402)).toEqual({ width: 1792, height: 1392, scale: 1 });
  });

  it("0 이하 크기는 16×16 으로 막는다", () => {
    expect(fixedVideoSize(0, 0)).toEqual({ width: 16, height: 16, scale: 1 });
  });
});

describe("fitFrameSize", () => {
  const box = { width: 1600, height: 896, scale: 1 };

  it("장면이 줄면 같은 배율로 그린다(키우지 않는다 — 남는 곳은 흰색)", () => {
    expect(fitFrameSize(1600, 700, box)).toEqual({ width: 1600, height: 700 });
  });

  it("장면이 커지면 비율을 지켜 캔버스에 맞춰 줄인다", () => {
    expect(fitFrameSize(3200, 896, box)).toEqual({ width: 1600, height: 448 });
  });

  it("캔버스를 줄여 만들었으면(긴 변 상한) 그 배율을 그대로 쓴다", () => {
    const capped = fixedVideoSize(3840, 2144);
    expect(capped).toEqual({ width: 1920, height: 1072, scale: 0.5 });
    expect(fitFrameSize(3840, 2144, capped)).toEqual({ width: 1920, height: 1072 });
    expect(fitFrameSize(1920, 1072, capped)).toEqual({ width: 960, height: 536 });
  });
});

describe("startScreenRecording — 고정 크기 캔버스로 옮겨 녹화", () => {
  let fake: FakeScreenRecording;
  let frames: FakeVideoFrames;
  let relay: FakeFrameRelay;
  let area: HTMLElement;

  beforeEach(() => {
    fake = installFakeScreenRecording();
    frames = installFakeVideoFrames(PNG, { width: 1600, height: 896 });
    area = document.createElement("div");
    area.className = "portal-shell__content-area";
    document.body.appendChild(area);
  });
  afterEach(() => {
    area.remove();
    relay?.restore();
    frames.restore();
    fake.restore();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("녹화기는 화면 공유 스트림이 아니라 캔버스 스트림을 2.5Mbps 로 받고, 캔버스는 첫 장면 크기(16 배수)다", async () => {
    frames.setSize(1617, 911);
    relay = installFakeFrameRelay();
    const recording = (await startScreenRecording(area, FAST))!;
    const recorder = fake.lastRecorder();
    expect(recorder.stream).toBe(relay.lastStream());
    expect(recorder.stream.track).not.toBe(fake.lastTrack());
    expect(recorder.options).toEqual({ mimeType: "video/mp4;codecs=avc1.42E01E", videoBitsPerSecond: RECORD_VIDEO_BPS });
    expect(RECORD_VIDEO_BPS).toBe(2_500_000);
    expect(relay.canvases).toHaveLength(1);
    expect({ width: relay.canvases[0].width, height: relay.canvases[0].height }).toEqual({ width: 1616, height: 896 });
    recording.stop();
    await recording.done;
  });

  it("장면 크기가 바뀌어도 캔버스 크기는 그대로다 — 줄면 같은 배율로, 커지면 줄여서 그린다", async () => {
    relay = installFakeFrameRelay();
    const recording = (await startScreenRecording(area, FAST))!;
    const canvas = relay.canvases[0];
    const video = frames.drawImage.mock.calls[0]?.[0] as HTMLVideoElement | undefined;
    expect(video).toBeInstanceOf(HTMLVideoElement);
    expect(frames.drawImage).toHaveBeenLastCalledWith(video, 0, 0, 1600, 896);

    frames.setSize(1600, 700);
    await sleep(150);
    expect(frames.drawImage).toHaveBeenLastCalledWith(video, 0, 0, 1600, 700);
    // 남는 곳을 흰색으로 지운 뒤 그린다.
    expect(frames.fillRect).toHaveBeenLastCalledWith(0, 0, 1600, 896);

    frames.setSize(3200, 896);
    await sleep(150);
    expect(frames.drawImage).toHaveBeenLastCalledWith(video, 0, 0, 1600, 448);
    expect({ width: canvas.width, height: canvas.height }).toEqual({ width: 1600, height: 896 });
    // 그릴 때마다 녹화기에 한 장을 보낸다.
    expect(relay.lastStream().track.requestFrame).toHaveBeenCalled();
    recording.stop();
    await recording.done;
  });

  it("멈추면 캔버스 트랙과 그리기를 끝낸다", async () => {
    relay = installFakeFrameRelay();
    const recording = (await startScreenRecording(area, FAST))!;
    recording.stop();
    await recording.done;
    expect(relay.lastStream().track.stop).toHaveBeenCalled();
    expect(fake.lastTrack().stop).toHaveBeenCalled();
    const drawn = frames.drawImage.mock.calls.length;
    await sleep(250);
    expect(frames.drawImage.mock.calls.length).toBe(drawn);
  });

  it("브라우저 「공유 중지」(화면 공유 트랙 ended) 로도 녹화기를 멈추고 영상을 낸다", async () => {
    relay = installFakeFrameRelay();
    const recording = (await startScreenRecording(area, FAST))!;
    fake.lastTrack().endByBrowser();
    const blob = await recording.done;
    expect(await blob.text()).toBe("frames");
    expect(fake.lastRecorder().stopCalls).toHaveBeenCalledTimes(1);
    expect(relay.lastStream().track.stop).toHaveBeenCalled();
  });

  it("시작 직후 크기가 바뀌는 동안(공유 막대) 기다렸다가 자리 잡은 크기로 캔버스를 만든다", async () => {
    relay = installFakeFrameRelay();
    frames.setSize(1600, 940);
    setTimeout(() => frames.setSize(1600, 896), 30);
    const recording = (await startScreenRecording(area, { settleStableMs: 80, settleMaxMs: 1000, settlePollMs: 10 }))!;
    expect({ width: relay.canvases[0].width, height: relay.canvases[0].height }).toEqual({ width: 1600, height: 896 });
    recording.stop();
    await recording.done;
  });

  it("첫 장면이 제때 안 나오면 원본 스트림을 그대로 녹화한다(예전 방식)", async () => {
    relay = installFakeFrameRelay();
    frames.setReady(false);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const recording = (await startScreenRecording(area, FAST))!;
    expect(fake.lastRecorder().stream.track).toBe(fake.lastTrack());
    expect(relay.canvases).toHaveLength(0);
    expect(warn).toHaveBeenCalled();
    recording.stop();
    await recording.done;
  });

  it("캔버스 녹화(captureStream)가 없는 브라우저는 기다리지 않고 원본 스트림을 녹화한다", async () => {
    const recording = (await startScreenRecording(area, { ...FAST, firstFrameMs: 5000 }))!;
    expect(fake.lastRecorder().stream.track).toBe(fake.lastTrack());
    recording.stop();
    await recording.done;
  });

  describe("장면 수 세기(requestVideoFrameCallback)", () => {
    it("받은 장면 수와 크기 변화를 콘솔에 남긴다 — 끝날 때 「[PortalShell] 녹화 프레임 N」", async () => {
      relay = installFakeFrameRelay(true);
      const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
      const recording = (await startScreenRecording(area, FAST))!;
      relay.emitFrame(2152, 1218);
      relay.emitFrame(2152, 1218);
      relay.emitFrame(2152, 992);
      expect(info).toHaveBeenCalledWith("[PortalShell] 녹화 장면 크기 2152x1218 → 2152x992");
      recording.stop();
      await recording.done;
      expect(info).toHaveBeenCalledWith("[PortalShell] 녹화 프레임 3 (끝)");
      expect(relay.pendingFrameCallbacks()).toBe(0);
    });

    it("새 장면이 없으면 다시 그리지 않는다(멈춘 화면에서 일을 줄인다) — 새 장면이 오면 그린다", async () => {
      relay = installFakeFrameRelay(true);
      vi.spyOn(console, "info").mockImplementation(() => undefined);
      const recording = (await startScreenRecording(area, FAST))!;
      await sleep(50);
      const drawn = frames.drawImage.mock.calls.length;
      await sleep(250);
      expect(frames.drawImage.mock.calls.length).toBe(drawn);
      relay.emitFrame(2152, 1218);
      await sleep(150);
      expect(frames.drawImage.mock.calls.length).toBe(drawn + 1);
      recording.stop();
      await recording.done;
    });
  });
});
