/**
 * 조회 칸 자동 넓히기(2026-12-18) — 조회 영역 격자 칸 폭(기본 236px)보다 내용(라벨 + 입력)이 넓은 칸은
 * 다음 칸과 겹치지 않게 2칸·3칸을 차지하게 한다. 칸 폭을 내용에 맞춰 줄이면서(사용자 지적: 칸 사이가 너무 넓다)
 * 긴 라벨(「권한 부여 source 사용자 ID/사번」 등) 칸이 옆 칸을 덮지 않게 하는 장치다.
 * 화면은 할 일이 없다. 화면이 직접 준 `span-2` 와 기간 짝(`.search-field-pair`)은 2칸에서 시작한다.
 */

/** 격자 칸 표시 속성 — CSS 가 `grid-column: span N` 으로 읽는다. React 가 관리하지 않는 속성이라 다시 그려도 지워지지 않는다. */
export const SEARCH_SPAN_ATTR = "data-search-span";

/** 내용 폭(need)을 담으려면 몇 칸이 필요한가 — base(화면이 준 칸 수)보다 작게 줄이지 않고 cols(줄의 칸 수)를 넘지 않는다. */
export function searchSpanFor(need: number, track: number, gap: number, base: number, cols: number): number {
  if (!(track > 0) || cols < 2) return base;
  const n = Math.ceil((need + gap - 0.5) / (track + gap));
  return Math.min(cols, Math.max(base, n));
}

/** 줄의 칸 정보 — 격자가 아니거나 칸이 하나면 null. */
function gridInfo(box: HTMLElement): { track: number; gap: number; cols: number } | null {
  const cs = getComputedStyle(box);
  if (cs.display !== "grid") return null;
  const tracks = cs.gridTemplateColumns.split(/\s+/).filter((t) => t.endsWith("px"));
  if (tracks.length < 2) return null;
  return { track: parseFloat(tracks[0]), gap: parseFloat(cs.columnGap) || 0, cols: tracks.length };
}

const baseSpan = (el: HTMLElement) => (el.classList.contains("span-2") || el.classList.contains("search-field-pair") ? 2 : 1);

/** 조회 칸들을 재서 넓힐 칸에 표시를 단다. 쓰기 → 읽기 → 쓰기 한 번씩이라 레이아웃 계산은 두 번이다. */
export function applySearchSpans(box: HTMLElement): void {
  const info = gridInfo(box);
  const items = Array.from(box.children).filter((c): c is HTMLElement => c instanceof HTMLElement);
  if (!info) {
    for (const el of items) el.removeAttribute(SEARCH_SPAN_ATTR);
    return;
  }
  const saved = items.map((el) => el.style.width);
  for (const el of items) {
    el.removeAttribute(SEARCH_SPAN_ATTR);
    el.style.width = "max-content";
  }
  const needs = items.map((el) => el.getBoundingClientRect().width);
  items.forEach((el, i) => {
    el.style.width = saved[i];
    const base = baseSpan(el);
    const span = searchSpanFor(needs[i], info.track, info.gap, base, info.cols);
    if (span > base) el.setAttribute(SEARCH_SPAN_ATTR, String(span));
  });
}

/**
 * 조회 칸 줄을 지켜보며 칸 표시를 맞춘다 — 칸·라벨 글이 바뀌거나(MDM 캡션이 늦게 옴) 줄 폭·글꼴이 바뀔 때 다시 잰다.
 * 반환 함수로 멈춘다. 브라우저 밖(시험)에서는 지켜보지 않는다.
 */
export function watchSearchSpans(box: HTMLElement): () => void {
  let frame = 0;
  const run = () => {
    frame = 0;
    applySearchSpans(box);
  };
  const later = () => {
    if (!frame) frame = requestAnimationFrame(run);
  };
  run();
  const mo = new MutationObserver(later);
  mo.observe(box, { childList: true, subtree: true, characterData: true });
  let lastWidth = box.clientWidth;
  const ro =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => {
          if (box.clientWidth === lastWidth) return;
          lastWidth = box.clientWidth;
          later();
        });
  ro?.observe(box);
  let live = true;
  void document.fonts?.ready.then(() => live && later());
  return () => {
    live = false;
    mo.disconnect();
    ro?.disconnect();
    if (frame) cancelAnimationFrame(frame);
  };
}
