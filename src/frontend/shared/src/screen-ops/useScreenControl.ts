"use client";

import { useEffect, useId, useRef } from "react";
import { useIsomorphicLayoutEffect } from "../hooks/use-isomorphic-layout-effect";
import { useTabPage } from "../portal-shell/tab-page-context";
import { useScreenFillOff } from "./ScreenFillOff";
import { screenOpsStore } from "./store";
import type { FormFieldType } from "./form-value";
import type { ScreenOption } from "./types";

export interface UseScreenControlOptions {
  /** 입력 요소(또는 부품의 뿌리)를 찾는다. 글자면 요소 id 다. */
  el: string | (() => HTMLElement | null);
  type?: FormFieldType;
  value: string;
  ownLabel?: string;
  /** 칸의 안내 글(placeholder). */
  hint?: string;
  /** 고를 수 있는 값. 부를 때 만든다. */
  options?: () => readonly ScreenOption[];
  locked?: boolean;
  hidden?: boolean;
  maxLength?: number;
  min?: string;
  max?: string;
  set: (text: string) => void;
}

/** 공통 입력 부품이 자기를 화면 조작 등록소에 올린다. 포털 탭 밖이면 올리지 않고, 렌더를 일으키지 않는다. */
export function useScreenControl(opts: UseScreenControlOptions): void {
  const { tabId, pageId } = useTabPage();
  const off = useScreenFillOff();
  const key = off ? "" : tabId || pageId;
  const owner = useId();
  const ref = useRef(opts);
  ref.current = opts;

  useEffect(() => {
    if (!key) return undefined;
    return screenOpsStore.registerControl(key, owner, {
      el: () => (typeof ref.current.el === "string" ? document.getElementById(ref.current.el) : ref.current.el()),
      type: () => ref.current.type ?? "text",
      ownLabel: () => ref.current.ownLabel ?? "",
      hint: () => ref.current.hint ?? "",
      value: () => ref.current.value,
      options: () => ref.current.options?.(),
      locked: () => !!ref.current.locked,
      hidden: () => !!ref.current.hidden,
      limits: () => ({ maxLength: ref.current.maxLength, min: ref.current.min, max: ref.current.max }),
      set: (text) => ref.current.set(text),
    });
  }, [key, owner]);

  const last = useRef(opts.value);
  useIsomorphicLayoutEffect(() => {
    if (last.current === opts.value) return;
    last.current = opts.value;
    if (key) screenOpsStore.noteControlChange(key, owner);
  }, [opts.value, key, owner]);
}

/** 참·거짓 칸의 선택지. */
export const YES_NO: readonly ScreenOption[] = [
  { value: "Y", label: "예" },
  { value: "N", label: "아니요" },
];
