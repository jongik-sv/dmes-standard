/**
 * 따라 하기 강조 층(GuideSpotlight) 순수 함수 — 요소 자리를 구멍 자리로 바꾼다. DOM 을 읽지 않는다(브라우저 없이 시험한다).
 */

export interface SpotlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface SpotlightViewport {
  width: number;
  height: number;
}

/** 요소 자리 → 구멍 자리. 여백만큼 넓히고 화면 밖은 자른다. 크기가 없거나 화면 밖인 것은 뺀다. */
export function spotlightHoles(rects: readonly SpotlightRect[], padding: number, viewport: SpotlightViewport): SpotlightRect[] {
  const out: SpotlightRect[] = [];
  for (const r of rects) {
    if (r.width <= 0 && r.height <= 0) continue;
    const left = Math.max(0, r.left - padding);
    const top = Math.max(0, r.top - padding);
    const right = Math.min(viewport.width, r.left + r.width + padding);
    const bottom = Math.min(viewport.height, r.top + r.height + padding);
    if (right <= left || bottom <= top) continue;
    out.push({ left, top, width: right - left, height: bottom - top });
  }
  return out;
}

/**
 * 위아래로 붙은 같은 폭의 구멍을 하나로 합친다(표의 이웃한 줄 여러 개 → 테두리 하나).
 * 왼쪽·폭이 tolerance 안에서 같고 세로로 겹치거나 tolerance 안에서 붙어 있으면 합친다.
 */
export function mergeStacked(holes: readonly SpotlightRect[], tolerance = 2): SpotlightRect[] {
  const out = [...holes].sort((a, b) => a.left - b.left || a.top - b.top);
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      const a = out[i];
      const b = out[j];
      const aligned = Math.abs(a.left - b.left) <= tolerance && Math.abs(a.width - b.width) <= tolerance;
      const touching = b.top <= a.top + a.height + tolerance && a.top <= b.top + b.height + tolerance;
      if (!aligned || !touching) continue;
      const left = Math.min(a.left, b.left);
      const top = Math.min(a.top, b.top);
      out[i] = { left, top, width: Math.max(a.left + a.width, b.left + b.width) - left, height: Math.max(a.top + a.height, b.top + b.height) - top };
      out.splice(j, 1);
      j = i;
    }
  }
  return out;
}

/** 두 구멍 목록이 같은가 — 같으면 다시 그리지 않는다. */
export function sameHoles(a: readonly SpotlightRect[], b: readonly SpotlightRect[]): boolean {
  return a.length === b.length && a.every((r, i) => r.left === b[i].left && r.top === b[i].top && r.width === b[i].width && r.height === b[i].height);
}
