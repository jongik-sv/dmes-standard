"use client";

/**
 * 도움말 창 틀 — 도움말 문서를 떠 있는 창(FloatingPanel, 비모달)에 담는다. DocHelpModal 과 앱의 도움말 창(문서 주소로 여는 창 등)이 함께 쓴다.
 * 도움말을 보면서 화면을 같이 조작할 수 있게 배경을 막지 않는다(2026-12-07, 큰 모달에서 바꿈).
 * - 막대를 끌어 옮기고, 왼쪽·오른쪽 가장자리나 오른쪽 아래 손잡이를 끌어 크기를 바꾼다. 위치·크기는 모든 도움말 창이 함께 기억한다(localStorage).
 *   처음에는 화면 오른쪽에 화면 높이로 붙여 연다.
 * - 화면의 등록 팝업(Modal)을 열어도 그 위에 보이게 층을 Modal(200) 위·드롭다운(300) 아래에 둔다. 알림(10000)·도식 확대(9000)는 이 창 위다.
 *   Modal 이 배경 스크롤을 막고 Tab 을 가두는 동안에도 이 창의 본문은 휠로 스크롤되고 Tab 으로 옮겨 다닌다(이벤트가 문서까지 올라가지 않게 창에서 멈춘다).
 *   창 안에서 누른 Esc 는 이 창만 닫는다(아래 Modal 은 `.cm-float-win` 안의 Esc 를 건너뛴다).
 * - 창이 좁으면(600px 아래) 문서 목차를 숨겨 본문 폭을 지킨다.
 * - children 은 세로 flex 칸(높이 = 창 본문)에 들어간다. 문서 보기 칸은 `flex: 1 1 0; min-height: 0` 으로 남은 높이를 채운다.
 */
import { useCallback, useEffect, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";

import { FloatingPanel } from "../floating-panel";

export interface DocHelpWindowProps {
  title: string;
  open: boolean;
  onClose: () => void;
  /** 창 최상위 클래스 — 창 안 요소를 찾는 선택자의 기준. */
  className: string;
  /** 창 data-testid. */
  testId?: string;
  children: ReactNode;
}

/** 도움말 창 층 — Mantine Modal(200) 위, 드롭다운(300) 아래. */
export const DOC_HELP_Z_INDEX = 250;
/** 모든 도움말 창이 위치·크기를 함께 기억하는 키. */
export const DOC_HELP_STORAGE_KEY = "doc-help";
/** 이 폭(px) 아래면 목차를 숨긴다. */
export const DOC_HELP_NARROW_WIDTH = 600;

/** 처음 열 때 자리: 화면 오른쪽에 붙이고 폭은 화면의 42%(480~900px), 높이는 머리 아래 화면 높이. */
function defaultRect(): { x: number; y: number; width: number; height: number } {
  const vw = typeof window === "undefined" ? 1600 : window.innerWidth;
  const vh = typeof window === "undefined" ? 900 : window.innerHeight;
  const width = Math.round(Math.min(900, Math.max(480, vw * 0.42)));
  const y = 56;
  return { x: Math.max(0, vw - width - 12), y, width, height: Math.max(320, vh - y - 12) };
}

const winStyle = (className: string): string => `
.${className} .cm-float-win__body { container-type: inline-size; }
.${className} .cm-doc-body-inner { max-width: 960px; }
@container (max-width: ${DOC_HELP_NARROW_WIDTH - 1}px) { .${className} nav[aria-label$="목차"] { display: none; } }
`;

export function DocHelpWindow({ title, open, onClose, className, testId, children }: DocHelpWindowProps) {
  const [rect] = useState(defaultRect);
  // 화면 Modal 이 열려 있어도 이 창을 쓴다. Modal 의 스크롤 잠금(react-remove-scroll)과 Tab 가둠은 document 에서 듣는다.
  // 창(막대 포함) 안에서 난 휠·touchmove·Tab 은 창에서 멈춰 그쪽에 닿지 않게 한다(AI 채팅창 ChatPanel 과 같은 방법).
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const win = root?.closest(".cm-float-win");
    if (!win) return;
    const keep = (e: Event) => {
      if (e.type !== "keydown" || (e as KeyboardEvent).key === "Tab") e.stopPropagation();
    };
    const types = ["keydown", "wheel", "touchmove"] as const;
    for (const t of types) win.addEventListener(t, keep);
    return () => {
      for (const t of types) win.removeEventListener(t, keep);
    };
  }, [root]);
  const onKeyDown = useCallback(
    (e: ReactKeyboardEvent) => {
      if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
      e.preventDefault();
      onClose();
    },
    [onClose],
  );

  return (
    <FloatingPanel
      title={title}
      open={open}
      onClose={onClose}
      storageKey={DOC_HELP_STORAGE_KEY}
      defaultRect={rect}
      minWidth={360}
      minHeight={240}
      zIndex={DOC_HELP_Z_INDEX}
      edgeResize
      className={className}
      testId={testId}
    >
      <style>{winStyle(className)}</style>
      <div
        ref={setRoot}
        onKeyDown={onKeyDown}
        style={{ display: "flex", flexDirection: "column", gap: 6, height: "100%", padding: 8, boxSizing: "border-box" }}
      >
        {children}
      </div>
    </FloatingPanel>
  );
}
