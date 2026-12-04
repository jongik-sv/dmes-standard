import type { ScreenArrangeResult, ScreenRowPlace } from "./types";

/**
 * 지금 보이는 행 순서에서 `moving` 을 빼고(받은 순서 유지) `place` 자리에 끼운 새 순서.
 * 없는 행이거나 기준 행이 옮기는 행 안에 있으면(또는 없으면) 실패한다.
 */
export function placeRows(order: readonly string[], moving: readonly string[], place: ScreenRowPlace): { ok: true; order: string[] } | Extract<ScreenArrangeResult, { ok: false }> {
  const shown = new Set(order);
  const lost = moving.find((k) => !shown.has(k));
  if (lost !== undefined) return { ok: false, reason: `없는 행이거나 지금 보이지 않는 행입니다: ${lost}.` };
  const rest = order.filter((k) => !moving.includes(k));
  let index: number;
  if (place === "first") index = 0;
  else if (place === "last") index = rest.length;
  else {
    const base = "before" in place ? place.before : place.after;
    if (moving.includes(base)) return { ok: false, reason: `옮기는 행을 기준으로 쓸 수 없습니다: ${base}.` };
    const at = rest.indexOf(base);
    if (at < 0) return { ok: false, reason: `없는 행이거나 지금 보이지 않는 행입니다: ${base}.` };
    index = at + ("after" in place ? 1 : 0);
  }
  return { ok: true, order: [...rest.slice(0, index), ...moving, ...rest.slice(index)] };
}
