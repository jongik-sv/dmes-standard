"use client";

/**
 * 캔버스 우클릭·[+] 메뉴(3단계 계획 P4) — shared `react-flow` 의 `ContextMenu` 를 클래스 접두 `rsf`·testid 접두 `flow-menu` 로 쓴다
 * (화면 리팩토링 2026-12 R2 — 예전 사본을 걷어 냄). 열기·닫기(Esc·바깥 누르기·스크롤)·초점·화면 안쪽 당기기·키 끊기는 shared 가 한다.
 *
 * 메뉴 모델(`context-menu.ts`)은 React 의존이 없어 아이콘은 키(`"brush"`), 견본 색은 노드 색 키(`NodeColor`)다. 그리기 전에 여기서 shared 모양으로 바꾼다.
 * - 아이콘 키 → 아이콘 요소(14px, aria-hidden).
 * - 견본 id → 색 키 — testid 가 예전처럼 `flow-menu-swatch-${color}` 다(모델 id `color-${color}` 는 그대로).
 * - 견본 색 → 칠한 색 토큰 `--rsf-c-{color}-bg`·`--rsf-c-{color}-border`. 기본(`default`)은 중립색(`--color-bg`, 테두리는 shared 기본 규칙).
 * 규칙(`rsf-menu*`)은 shared `menuCss("rsf")` 가 넣는다.
 */
import { useMemo, type ReactNode } from "react";

import { IconBrush } from "@tabler/icons-react";

import { ContextMenu as SharedContextMenu, type MenuItem as SharedMenuItem, type MenuSwatch as SharedMenuSwatch } from "@dk-oasis/shared/react-flow";

import type { MenuItem, MenuSwatch } from "./context-menu";

export interface ContextMenuProps {
  items: MenuItem[];
  /** 화면 좌표(clientX·clientY). null 이면 닫힘. */
  at: { x: number; y: number } | null;
  onClose(): void;
}

const ITEM_ICON: Readonly<Record<NonNullable<MenuItem["icon"]>, ReactNode>> = { brush: <IconBrush size={14} aria-hidden="true" /> };

/** 견본 한 칸을 shared 모양으로 — 칸 채움·테두리는 노드 색 토큰. */
export function toSharedSwatch(sw: MenuSwatch): SharedMenuSwatch {
  const base = { id: sw.color, label: sw.label, active: sw.active, run: sw.run };
  if (sw.color === "default") return { ...base, color: "var(--color-bg)" };
  return { ...base, color: `var(--rsf-c-${sw.color}-bg)`, borderColor: `var(--rsf-c-${sw.color}-border)` };
}

/** 메뉴 항목을 shared 모양으로(하위 항목까지). */
export function toSharedItem(item: MenuItem): SharedMenuItem {
  const { icon, swatches, children, ...rest } = item;
  return {
    ...rest,
    ...(icon ? { icon: ITEM_ICON[icon] } : {}),
    ...(swatches ? { swatches: swatches.map(toSharedSwatch) } : {}),
    ...(children ? { children: children.map(toSharedItem) } : {}),
  };
}

export function ContextMenu({ items, at, onClose }: ContextMenuProps) {
  const shared = useMemo(() => items.map(toSharedItem), [items]);
  return <SharedContextMenu items={shared} at={at} onClose={onClose} testId="flow-menu" classPrefix="rsf" />;
}
