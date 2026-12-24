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

it("닫히는 효과가 도는 창은 열린 창으로 세지 않는다", async () => {
  const { openDialogs } = await import("../../src/screen-ops/auto-form");
  const { Modal } = await import("../../src/components/modal");
  const { MantineProvider } = await import("@mantine/core");
  const { act, createElement: h } = await import("react");
  const { createRoot } = await import("react-dom/client");
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const draw = (open: boolean) => act(async () => root.render(h(MantineProvider, null, h(Modal, { open, title: "등록", onClose: () => {}, children: "본문" }))));
  await draw(true);
  await vi.waitFor(() => expect(openDialogs()).toHaveLength(1));
  await draw(false);
  expect(document.querySelectorAll('[aria-modal="true"]')).toHaveLength(1);
  expect(openDialogs()).toHaveLength(0);
  await act(async () => root.unmount());
  host.remove();
});
