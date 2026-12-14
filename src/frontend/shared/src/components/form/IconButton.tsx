"use client";

import { useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { ActionIcon } from "@mantine/core";
import type { AiPress } from "../../screen-ops/button-kind";
import { useScreenActions } from "../../screen-ops/useScreenActions";

/** 아이콘 단추 색 — default 는 흐린 글색, danger 는 위험(삭제·빼기). */
export type IconButtonTone = "default" | "danger";
/** 아이콘 단추 크기 — default 24px, sm 20px(트리 줄·칩 안). */
export type IconButtonSize = "default" | "sm";

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type" | "title" | "children"> {
  /** 단추 안 아이콘(@tabler/icons-react 등). */
  icon: ReactNode;
  /** 화면 읽기 이름이자 기본 툴팁. AI 도우미도 이 이름으로 부른다. 글자가 없는 단추라 꼭 준다. */
  label: string;
  /** 툴팁을 이름과 다르게 보일 때(단축키 안내 등). 생략하면 label. */
  title?: string;
  tone?: IconButtonTone;
  size?: IconButtonSize;
  /** 켜고 끄는 단추면 현재 켜짐 — aria-pressed 로 나가고 켜진 모양이 된다. */
  pressed?: boolean;
  type?: "button" | "submit" | "reset";
  /** AI 도우미가 누르는 방식(Button 과 같다). "never" 면 AI 목록에서 뺀다. */
  aiPress?: AiPress;
}

const PX: Record<IconButtonSize, number> = { default: 24, sm: 20 };

/**
 * 글자 없이 아이콘만 있는 작은 단추 — 닫기 ×·연필·눈·새로 고침 같은 도구 단추(화면 리팩토링 2026-12 R3).
 * 화면이 원시 `<button>` 과 화면 CSS 로 만들던 것을 대신한다. 글자가 있는 단추는 {@link Button}, 글자 링크 모양은 `LinkButton`.
 */
export function IconButton({
  icon,
  label,
  title,
  tone = "default",
  size = "default",
  pressed,
  type = "button",
  disabled = false,
  aiPress,
  className = "",
  ...rest
}: IconButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  useScreenActions(
    () => (ref.current && !ref.current.closest("[data-screen-actions]") ? ref.current : null),
    [{ label, disabled, aiPress, source: "body", onClick: () => ref.current?.click() }],
  );
  const cls = [
    "form-icon-button",
    tone !== "default" ? `form-icon-button-${tone}` : "",
    size !== "default" ? `form-icon-button-${size}` : "",
    pressed ? "is-pressed" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <ActionIcon
      ref={ref}
      type={type}
      variant="subtle"
      color={tone === "danger" ? "danger" : "gray"}
      size={PX[size]}
      disabled={disabled}
      aria-label={label}
      title={title ?? label}
      aria-pressed={pressed === undefined ? undefined : pressed}
      className={cls}
      {...rest}
    >
      {icon}
    </ActionIcon>
  );
}
