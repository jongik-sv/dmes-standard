"use client";

import { useEffect, useId, useRef } from "react";
import { useTabPage } from "../portal-shell/tab-page-context";
import { isVisible } from "./auto-form";
import { useScreenFillOff } from "./ScreenFillOff";
import { screenOpsStore } from "./store";
import type { ScreenAction } from "./types";

/** 새로 쓰기를 시작하는 단추 이름인가 — 「신규」「추가」「행추가」「새 …」「… 추가」「… 등록」. 「등록」은 저장일 수 있어 같은 자리에 「저장」이 따로 있을 때만 친다. 「새 버전」은 누르면 바로 만들어져 뺀다. */
export function isNewButtonLabel(label: string, siblings: readonly string[] = []): boolean {
  const t = label.replace(/\s+/g, " ").replace(/^\+ ?/, "").trim();
  if (t === "등록") return siblings.some((s) => s.trim() === "저장");
  return !/버전/.test(t) && /^(신규|새 .+|.*추가|.+ (등록|추가))$/.test(t);
}

export interface ScreenActionButton {
  label: string;
  disabled?: boolean;
  /** 새로 쓰기를 시작하는 단추인가. 없으면 이름으로 정한다. */
  startsNew?: boolean;
  onClick: () => void;
}

/** 화면 머리·목록 머리의 단추 가운데 새로 쓰기를 시작하는 것을 등록소에 올린다. 렌더를 일으키지 않는다. */
export function useScreenActions(el: () => HTMLElement | null, buttons: readonly ScreenActionButton[]): void {
  const { tabId, pageId } = useTabPage();
  const off = useScreenFillOff();
  const key = off ? "" : tabId || pageId;
  const owner = useId();
  const ref = useRef({ el, buttons });
  ref.current = { el, buttons };
  useEffect(() => {
    if (!key) return undefined;
    return screenOpsStore.registerAction(key, owner, {
      list() {
        const box = ref.current.el();
        if (!box || !isVisible(box)) return [];
        const labels = ref.current.buttons.map((b) => b.label);
        return ref.current.buttons
          .filter((b) => b.startsNew ?? isNewButtonLabel(b.label, labels))
          .map((b): ScreenAction => ({ label: b.label, disabled: !!b.disabled, run: () => b.onClick() }));
      },
    });
  }, [key, owner]);
}
