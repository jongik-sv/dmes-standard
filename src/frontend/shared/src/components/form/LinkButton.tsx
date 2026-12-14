"use client";

import { useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { UnstyledButton } from "@mantine/core";
import type { AiPress } from "../../screen-ops/button-kind";
import { useScreenActions } from "../../screen-ops/useScreenActions";

export interface LinkButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> {
  children?: ReactNode;
  type?: "button" | "submit" | "reset";
  /**
   * 주면 AI 도우미 단추 목록에 오른다(Button 과 같은 뜻). 생략하면 오르지 않는다 —
   * 그리드 셀 링크처럼 행마다 하나씩 생기는 단추가 AI 목록을 채우지 않게 한다.
   */
  aiPress?: AiPress;
}

/**
 * 글자 링크 모양 단추 — 그리드 셀의 「ID 를 누르면 상세·편집 화면으로」, 안내 글 속 「다시 시도」 같은 곳(화면 리팩토링 2026-12 R3).
 * 주소로 가는 진짜 링크가 아니라 처리 함수를 부르는 단추다. 화면이 원시 `<button>` 에 인라인 스타일로 밑줄을 그리던 것을 대신한다.
 */
export function LinkButton(props: LinkButtonProps) {
  // aiPress 가 없으면 등록 훅을 쓰지 않는 단순 단추 — 그리드 행이 생기고 사라질 때마다 등록소에 오르내리지 않게 한다.
  return props.aiPress ? <AiLinkButton {...props} /> : <PlainLinkButton {...props} />;
}

function PlainLinkButton({ children, type = "button", disabled = false, aiPress: _aiPress, className = "", ...rest }: LinkButtonProps) {
  return (
    <UnstyledButton type={type} disabled={disabled} className={`form-link-button ${className}`.trim()} {...rest}>
      {children}
    </UnstyledButton>
  );
}

function AiLinkButton({ children, type = "button", disabled = false, aiPress, className = "", ...rest }: LinkButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  useScreenActions(
    () => (ref.current && !ref.current.closest("[data-screen-actions]") ? ref.current : null),
    [
      {
        get label() {
          return ref.current?.textContent?.replace(/\s+/g, " ").trim() || ref.current?.getAttribute("aria-label")?.trim() || "";
        },
        disabled,
        aiPress,
        source: "body",
        onClick: () => ref.current?.click(),
      },
    ],
  );
  return (
    <UnstyledButton ref={ref} type={type} disabled={disabled} className={`form-link-button ${className}`.trim()} {...rest}>
      {children}
    </UnstyledButton>
  );
}
