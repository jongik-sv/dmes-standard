"use client";

/**
 * 칸 머리 도구 버튼(5단계 I4) — 아이콘 + 글자. 칸 폭이 좁아지면 글자만 CSS 로 감춰 아이콘만 남는다(styles.ts 의 @container).
 * - 글자는 <span class="pb-lbl"> 안에 둔다. 감춰져도 접근 이름 · 마우스오버는 남도록 ariaLabel · title 을 늘 준다.
 * - 못 쓰는 이유는 바깥 <Why> 의 title 이 먼저다 — 흐린(disabled) 버튼은 자기 title 을 달지 않는다.
 * - 폭이 바뀔 때 React 는 다시 그리지 않는다 — 전환은 CSS 만 한다.
 */
import { memo, type ReactNode } from "react";
import { Button } from "@dk-oasis/shared/form";

export const ToolBtn = memo(function ToolBtn({ icon, label, tip, className, disabled, onClick }: {
  icon: ReactNode;
  /** 짧은 이름 — 글자로도 보이고 아이콘만일 때 마우스오버 · 접근 이름이 된다. */
  label: string;
  /** 긴 설명. 있으면 마우스오버 = 「짧은 이름 — 설명」. */
  tip?: string;
  className?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  const title = tip ? `${label} — ${tip}` : label;
  return (
    <Button size="mini" className={className} ariaLabel={tip ?? label} title={disabled ? undefined : title} disabled={disabled} onClick={onClick}>
      {icon}
      <span className="pb-lbl">{label}</span>
    </Button>
  );
});
