"use client";

import { useEffect, useId, useRef } from "react";
import { useTabPage } from "../portal-shell/tab-page-context";
import { isVisible, placeTitle } from "./auto-form";
import { buttonKind, isNewButtonLabel, type AiPress, type ButtonSource } from "./button-kind";
import { useScreenFillOff } from "./ScreenFillOff";
import { screenOpsStore } from "./store";
import type { ScreenAction } from "./types";

export { isNewButtonLabel } from "./button-kind";

export interface ScreenActionButton {
  /** 단추를 가리키는 값. 없으면 순번. 단추가 그려져 있는 동안 같아야 한다. */
  id?: string;
  /** 화면에 보이는 단추 글. 비면 목록에서 뺀다. */
  label: string;
  disabled?: boolean;
  /** 새로 쓰기를 시작하는 단추인가. 없으면 이름으로 정한다. false 면 aiPress 가 없을 때 확인 뒤 누른다. */
  startsNew?: boolean;
  /** 권한 액션 코드(search·save 등). 단추 종류를 정할 때 쓴다. */
  action?: string;
  /** AI 가 누르는 방식을 화면이 정한다. 없으면 이름으로 정한다. */
  aiPress?: AiPress;
  /** 놓인 곳. 없으면 머리 단추(header). 본문 단추(body)는 새로 쓰기 이름으로 바로 누르지 않고 새로 쓰기 단추로도 치지 않는다. */
  source?: ButtonSource;
  /** 이 단추의 요소. 없으면 등록한 상자를 단추로 본다. */
  el?: () => HTMLElement | null;
  onClick: () => void;
}

/** 단추를 등록소에 올린다. 렌더를 일으키지 않는다. 이름·자리·막힘은 목록을 부를 때 읽는다. */
export function useScreenActions(el: () => HTMLElement | null, buttons: readonly ScreenActionButton[]): void {
  const { tabId, pageId } = useTabPage();
  const off = useScreenFillOff();
  const key = off ? "" : tabId || pageId;
  const owner = useId();
  const ref = useRef({ el, buttons });
  ref.current = { el, buttons };
  useEffect(() => {
    if (!key) return undefined;
    const keyOf = (b: ScreenActionButton, i: number) => b.id ?? String(i);
    const nodeOf = (b: ScreenActionButton) => (b.el ? b.el() : ref.current.el());
    return screenOpsStore.registerAction(key, owner, {
      list() {
        const box = ref.current.el();
        if (!box || !isVisible(box)) return [];
        const all = ref.current.buttons;
        const labels = all.map((b) => b.label);
        return all.flatMap((b, i): ScreenAction[] => {
          const label = b.label.replace(/\s+/g, " ").trim();
          const node = nodeOf(b);
          if (!label || !node || !isVisible(node)) return [];
          const kind = buttonKind(label, { action: b.action, aiPress: b.aiPress ?? (b.startsNew === false ? "confirm" : undefined), siblings: labels, source: b.source });
          if (kind === "never") return [];
          const row = node.closest(".ag-row")?.getAttribute("row-id") ?? undefined;
          const at = keyOf(b, i);
          // 누를 때는 지금 그려진 단추의 처리기를 부른다 — 확인을 기다리는 동안 화면이 다시 그려져도 옛 값을 쓰지 않는다.
          const latest = () => ref.current.buttons.find((x, j) => keyOf(x, j) === at) ?? b;
          return [
            {
              id: `${owner}:${at}`,
              label,
              place: placeTitle(node),
              kind,
              // 행 안 단추는 행마다 같은 이름이라, 본문 단추는 저장일 수 있어 새로 쓰기 단추로 치지 않는다(newForm 이 확인 없이 누른다).
              startsNew: row === undefined && b.source !== "body" && (b.startsNew ?? isNewButtonLabel(label, labels)),
              ...(row === undefined ? {} : { row }),
              disabled: !!b.disabled || (node instanceof HTMLButtonElement && node.disabled),
              el: () => nodeOf(latest()),
              run: () => latest().onClick(),
            },
          ];
        });
      },
    });
  }, [key, owner]);
}
