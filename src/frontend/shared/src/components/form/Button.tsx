"use client";

import { useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Button as MantineButton } from "@mantine/core";
import type { AiPress } from "../../screen-ops/button-kind";
import { useScreenActions } from "../../screen-ops/useScreenActions";

export type ButtonVariant = "default" | "primary" | "danger";

/** 버튼 크기 — 좁은 컨테이너(트리 툴바·드로워·컨텍스트 메뉴)용 sm/mini 제공. */
export type ButtonSize = "default" | "sm" | "mini";

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> {
  children?: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  type?: "button" | "submit" | "reset";
  /** 화면 읽기 이름. 단추 글이 기호뿐(◀·▶ 등)이면 AI 도우미가 이 이름으로 부르고 확인 카드에도 이 이름이 나온다. */
  ariaLabel?: string;
  /**
   * AI 도우미가 이 단추를 누르는 방식. 생략하면 이름으로 정한다 — 조회·분해·상세에 적용 같은 이름은 바로, 모르는 이름은 채팅창 확인 뒤.
   * "never" 면 AI 목록에서 뺀다(전체 배치·비밀번호 초기화처럼 사람만 누를 단추).
   */
  aiPress?: AiPress;
}

/** 단추 이름 — 화면에 보이는 글, 없으면 aria-label. 글이 기호뿐이면 등록소(actionName)가 aria-label·title 로 바꾼다. */
function buttonName(el: HTMLElement | null): string {
  if (!el) return "";
  return el.textContent?.replace(/\s+/g, " ").trim() || el.getAttribute("aria-label")?.trim() || "";
}

const MANTINE_VARIANT: Record<ButtonVariant, { variant: "default" | "filled"; color?: string }> = {
  default: { variant: "default" },
  primary: { variant: "filled", color: "dmes" },
  danger: { variant: "filled", color: "danger" },
};

const MANTINE_SIZE: Record<ButtonSize, string> = {
  default: "sm",
  sm: "xs",
  mini: "compact-xs",
};

export function Button({
  children,
  onClick,
  disabled = false,
  type = "button",
  variant = "default",
  size = "default",
  className = "",
  style,
  ariaLabel,
  aiPress,
  ...rest
}: ButtonProps) {
  // AI 도우미 등록 — 이름·자리·막힘은 목록을 부를 때 읽는다. 머리 단추 묶음(data-screen-actions) 안이면 그 묶음이 올리므로 빼고,
  // 누를 때는 요소를 클릭해 처리기가 진짜 이벤트를 받게 한다.
  const ref = useRef<HTMLButtonElement>(null);
  useScreenActions(
    () => (ref.current && !ref.current.closest("[data-screen-actions]") ? ref.current : null),
    [
      {
        get label() {
          return buttonName(ref.current);
        },
        disabled,
        aiPress,
        source: "body",
        onClick: () => ref.current?.click(),
      },
    ],
  );
  const variantClass = variant !== "default" ? `form-button-${variant}` : "";
  const sizeClass = size !== "default" ? `form-button-${size}` : "";
  const mantineVariant = MANTINE_VARIANT[variant];

  return (
    <MantineButton
      ref={ref}
      type={type}
      variant={mantineVariant.variant}
      color={mantineVariant.color}
      size={MANTINE_SIZE[size]}
      className={`form-button ${variantClass} ${sizeClass} ${className}`.replace(/\s+/g, " ").trim()}
      onClick={onClick}
      disabled={disabled}
      style={style}
      aria-label={ariaLabel}
      {...rest}
    >
      {children}
    </MantineButton>
  );
}
