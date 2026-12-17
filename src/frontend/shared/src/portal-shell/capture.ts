/**
 * 포털 화면 캡처 — 탭 화면 영역을 PNG 로 만들어 내려받고 클립보드에 넣는다.
 *
 * <p>그림은 snapdom(@zumer/snapdom)으로 만든다. 화면 DOM 을 복사해 SVG 로 그린 뒤 PNG 로 바꾼다.
 * html-to-image 보다 빠르고(위젯 관리 화면: 1.9초 → 0.1-0.2초) 그리드 스크롤 위치·배지 글자도
 * 실제 화면에 더 가깝게 찍힌다(2026-12-17 실측).
 *
 * <p>snapdom 은 바뀌지 않은 화면을 다시 찍으면 기억해 둔 결과를 쓴다. 그래서 단추에 마우스를 올리면
 * {@link warmCapture} 로 미리 한 번 찍어 두고, 누르는 순간에는 그 결과를 PNG 로만 바꾼다.
 * 이 기억은 옵션이 함수 없이 값만 있을 때만 동작하므로 숨은 탭도 선택자 글자로 뺀다.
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
 * 미리 찍기 — 단추에 마우스를 올리거나 포커스가 갔을 때 같은 설정으로 한 번 찍어 둔다.
 * 화면이 그대로면 이어서 누른 캡처가 기억해 둔 결과를 쓴다. 실패해도 조용히 넘긴다(누를 때 다시 찍는다).
 */
export function warmCapture(target: HTMLElement | null): void {
  if (!target) return;
  void loadSnapdom()
    .then((snapdom) => snapdom(target, captureOptions()))
    .catch(() => undefined);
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

/** 내려받을 파일 이름: {탭 제목}-{ISO 시각}.png. 파일 이름에 못 쓰는 글자는 _ 로 바꾼다. */
export function captureFileName(title: string | undefined, now: Date = new Date()): string {
  const tabTitle = title?.replace(/[\\/:*?"<>|]/g, "_") || "screen";
  const ts = now.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return `${tabTitle}-${ts}.png`;
}
