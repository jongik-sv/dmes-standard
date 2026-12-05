/** @vitest-environment happy-dom */

// 창 열린 순번은 번들이 여러 벌 실려도(tsup 진입마다 따로 묶음) 하나다 — globalThis 에 둔다(13f-C 수정 2회차 2).
import { expect, it, vi } from "vitest";

it("두 벌로 실린 auto-form 이 같은 열린 순번을 본다", async () => {
  vi.resetModules();
  const first = await import("../../src/screen-ops/auto-form");
  vi.resetModules();
  const second = await import("../../src/screen-ops/auto-form");
  expect(first.openDialogs).not.toBe(second.openDialogs);
  const box = (name: string) => {
    const d = Object.assign(document.createElement("div"), { title: name });
    d.setAttribute("aria-modal", "true");
    return d;
  };
  const lower = box("아래");
  document.body.appendChild(lower);
  // 한 벌(목록 번들)이 아래 창을 먼저 본다.
  expect(first.openDialogs().map((d) => d.title)).toEqual(["아래"]);
  const upper = box("위");
  document.body.insertBefore(upper, document.body.firstChild);
  // 다른 벌(색인 번들)도 위 창이 나중에 열린 것으로 센다.
  expect(second.openDialogs().map((d) => d.title)).toEqual(["아래", "위"]);
  expect(first.openDialogs().map((d) => d.title)).toEqual(["아래", "위"]);
  lower.remove();
  upper.remove();
});
