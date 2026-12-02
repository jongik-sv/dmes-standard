"use client";

/**
 * 안내 상자 — 폼·창 안에서 결과·경고·주의 한두 줄을 색 상자로 보인다(저장 전 확인, 막힘 이유, 영향 수 안내).
 * - tone 은 의미 토큰 쌍(배경 soft + 글자색)만 쓴다. 16진수 색을 받지 않는다.
 * - alert 를 켜면 role="alert" 로 읽혀, 막힘·실패 글을 스크린리더가 바로 알린다.
 * - 짧은 표지는 Badge, 토스트·확인 창은 useMessage 다.
 * 스타일은 컴포넌트가 직접 넣는다(포털이 원격 모듈의 CSS 파일을 싣지 않는다 — Part B §18-3).
 */
import type { ReactNode } from "react";

export type NoticeBoxTone = "neutral" | "primary" | "success" | "warning" | "danger";

export interface NoticeBoxProps {
  /** 상자 안에 보일 내용. */
  children: ReactNode;
  /** 의미 색(기본 neutral 회색). */
  tone?: NoticeBoxTone;
  /** role="alert" — 막힘·실패처럼 바로 알려야 하는 글. */
  alert?: boolean;
  /** 마우스오버 설명. */
  title?: string;
  /** 뿌리에 더할 클래스. */
  className?: string;
  /** 뿌리 data-testid. */
  testId?: string;
}

const STYLE_HREF = "cm-notice-box";

export const NOTICE_BOX_CSS = `
.cm-notice-box { box-sizing: border-box; padding: 6px 10px; border-radius: var(--radius-md); font-size: var(--font-size-sm); line-height: 1.5; }
.cm-notice-box--neutral { background: var(--color-bg-hover); color: var(--color-text); }
.cm-notice-box--primary { background: var(--color-primary-soft); color: var(--color-primary); }
.cm-notice-box--success { background: var(--color-success-soft); color: var(--color-success); }
.cm-notice-box--warning { background: var(--color-warning-soft); color: var(--color-warning); }
.cm-notice-box--danger { background: var(--color-danger-soft); color: var(--color-danger); }
`;

export function NoticeBox({ children, tone = "neutral", alert = false, title, className, testId }: NoticeBoxProps) {
  const classes = ["cm-notice-box", `cm-notice-box--${tone}`];
  if (className) classes.push(className);
  return (
    <>
      <style href={STYLE_HREF} precedence="default">
        {NOTICE_BOX_CSS}
      </style>
      <div className={classes.join(" ")} role={alert ? "alert" : undefined} title={title} data-testid={testId} data-tone={tone}>
        {children}
      </div>
    </>
  );
}
