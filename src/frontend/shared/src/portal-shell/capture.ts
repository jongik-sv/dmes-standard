/**
 * 포털 화면 캡처 — 탭 화면 영역을 PNG 로 만들어 내려받고 클립보드에 넣는다.
 *
 * <p>그림은 snapdom(@zumer/snapdom)으로 만든다. 화면 DOM 을 복사해 SVG 로 그린 뒤 PNG 로 바꾼다.
 * html-to-image 보다 빠르고(위젯 관리 화면: 1.9초 → 0.1-0.2초) 그리드 스크롤 위치·배지 글자도
 * 실제 화면에 더 가깝게 찍힌다(2026-12-17 실측).
 *
 * <p>snapdom 은 바뀌지 않은 화면을 다시 찍으면 기억해 둔 결과를 쓴다(옵션이 같은 객체이고 함수가 없을 때).
 * 다만 말줄임(…) 글자를 그리려고 실제 화면 글자를 잠깐 바꿨다 되돌리고, 그 변화로 기억을 버린다.
 * 그래서 그리드 화면에서는 대개 매번 새로 찍는다. 마우스를 올릴 때 미리 찍어 두는 방법은 효과가 없어 쓰지 않는다
 * (2026-12-18 실측: 그리드 칸 글자 21개가 96ms 동안 바뀌었다 돌아옴).
 */
import type { snapdom as Snapdom } from "@zumer/snapdom";

/** 안 보이는 탭 페이지. 그림에 나오지 않으므로 복사하지 않는다(열린 탭이 많을수록 느려지는 원인). */
export const CAPTURE_HIDDEN_TAB_SELECTOR = '.portal-shell__tab-page[data-active="false"]';

let snapdomModule: Promise<typeof Snapdom> | null = null;

/** snapdom 은 처음 쓸 때 한 번만 받는다. */
export function loadSnapdom(): Promise<typeof Snapdom> {
  snapdomModule ??= import("@zumer/snapdom").then((m) => m.snapdom);
  snapdomModule.catch(() => {
    snapdomModule = null;
  });
  return snapdomModule;
}

type CaptureOptions = {
  backgroundColor: string;
  dpr: number;
  scale: number;
  exclude: string[];
  excludeMode: "remove";
};
let cachedOptions: CaptureOptions | null = null;

/**
 * 캡처 설정 — 같은 객체를 계속 넘긴다. snapdom 은 설정 객체(배열 포함)가 바뀌면 다른 캡처로 보고
 * 기억해 둔 결과를 쓰지 않는다(매번 새로 만들면 바뀌지 않은 화면도 0.2초씩 걸렸다). 화면 배율이 바뀔 때만 새로 만든다.
 */
export function captureOptions(): CaptureOptions {
  const dpr = window.devicePixelRatio || 1;
  if (!cachedOptions || cachedOptions.dpr !== dpr) {
    cachedOptions = {
      backgroundColor: "#ffffff",
      dpr,
      scale: 1,
      exclude: [CAPTURE_HIDDEN_TAB_SELECTOR],
      excludeMode: "remove",
    };
  }
  return cachedOptions;
}

/** 대상 요소를 PNG Blob 으로 찍는다. */
export async function capturePng(target: HTMLElement): Promise<Blob> {
  const snapdom = await loadSnapdom();
  const result = await snapdom(target, captureOptions());
  return result.toBlob({ type: "png" });
}

/**
 * 클립보드에 PNG 를 넣는다. 브라우저는 사용자가 누른 그 순간에 쓰기를 시작해야 허용하므로,
 * 누른 직후(그림을 만들기 전)에 부르고 그림은 Promise 로 나중에 채운다.
 *
 * @returns 넣었으면 true. 클립보드를 쓸 수 없는 브라우저·http 주소이거나 실패하면 false.
 */
export function startClipboardWrite(png: Promise<Blob>): Promise<boolean> {
  png.catch(() => undefined);
  const clipboard = typeof navigator === "undefined" ? undefined : navigator.clipboard;
  if (typeof ClipboardItem === "undefined" || typeof clipboard?.write !== "function") {
    return Promise.resolve(false);
  }
  try {
    return clipboard.write([new ClipboardItem({ "image/png": png })]).then(
      () => true,
      () => false
    );
  } catch {
    return Promise.resolve(false);
  }
}

/** Blob 을 파일로 내려받는다. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // 내려받기가 시작된 뒤 주소를 푼다.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * 내려받을 파일 이름: {탭 제목}-{ISO 시각}.{확장자}. 파일 이름에 못 쓰는 글자는 _ 로 바꾼다.
 * 확장자는 기본 png 이고, 녹화(./record)는 mp4·webm 을 넘긴다.
 */
export function captureFileName(title: string | undefined, now: Date = new Date(), extension = "png"): string {
  const tabTitle = title?.replace(/[\\/:*?"<>|]/g, "_") || "screen";
  const ts = now.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return `${tabTitle}-${ts}.${extension}`;
}
