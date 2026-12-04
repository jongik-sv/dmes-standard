/** @vitest-environment happy-dom */
/**
 * 상세 영역 상태 단추(잠금 해제·비활성화·퇴직 처리 등)는 확인 창만 연다 — AI 는 확인 카드 없이 누르고,
 * 처리는 창의 실행 단추가 확인 카드 뒤에 한다(13e W7, B6·#2).
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TabPageContext } from "@dk-oasis/shared";
import { createScreenSession, screenOpsStore } from "@dk-oasis/shared/screen-ops";
import { DmesUiProvider } from "@dk-oasis/shared/ui-provider";
import { UserStateSection } from "./CommUserDetailForm";
import type { CommUserMngGridRow } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host.remove();
});

it("상태 단추는 창만 여니 AI 단추 목록에 「바로」 로 오른다", async () => {
  const onStateAction = vi.fn();
  const row = { USER_ID: "u1", USER_NM: "시험", USER_ST: "LOCKED" } as unknown as CommUserMngGridRow;
  const perms = { unlock: true, suspend: true, resume: true, retire: true, handover: true, reRegCmUser: true };
  await act(async () =>
    root!.render(
      createElement(
        DmesUiProvider,
        null,
        createElement(
          TabPageContext.Provider,
          { value: { pageId: "mcm:csa/commUserMng", serviceId: "", tabId: "u1" } },
          createElement(UserStateSection, { row, saving: false, statePerms: perms, ownedCnt: 0, ownedError: null, onStateAction }),
        ),
      ),
    ),
  );
  await act(async () => undefined);
  const list = createScreenSession(() => screenOpsStore.get("u1")).describe()?.buttons ?? [];
  expect(list.map((b) => [b.label, b.kind])).toEqual([
    ["잠금 해제", "direct"],
    ["비활성화", "direct"],
    ["퇴직 처리", "direct"],
  ]);
});
