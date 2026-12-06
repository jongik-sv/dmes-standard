"use client";

/**
 * 화면 도움말 창 — 마크다운 문서 하나 또는 여러 개를 목차와 함께 떠 있는 창(FloatingPanel, 비모달)으로 보여 준다. 문서가 둘 이상이면 위에 탭 줄이 생긴다.
 * 도움말을 보면서 화면을 같이 조작할 수 있게 배경을 막지 않는다(2026-12-07, 큰 모달에서 바꿈).
 * - 막대를 끌어 옮기고, 왼쪽·오른쪽 가장자리나 오른쪽 아래 손잡이를 끌어 크기를 바꾼다. 위치·크기는 모든 도움말 창이 함께 기억한다(localStorage).
 *   처음에는 화면 오른쪽에 화면 높이로 붙여 연다.
 * - 화면의 등록 팝업(Modal)을 열어도 그 위에 보이게 층을 Modal(200) 위·드롭다운(300) 아래에 둔다. 알림(10000)·도식 확대(9000)는 이 창 위다.
 *   Modal 이 배경 스크롤을 막고 Tab 을 가두는 동안에도 이 창의 본문은 휠로 스크롤되고 Tab 으로 옮겨 다닌다(이벤트가 문서까지 올라가지 않게 창에서 멈춘다).
 *   창 안에서 누른 Esc 는 이 창만 닫는다(아래 Modal 은 `.cm-float-win` 안의 Esc 를 건너뛴다).
 * - 창이 좁으면(600px 아래) 목차를 숨겨 본문 폭을 지킨다.
 * 문서 렌더·목차는 MarkdownDocViewer 가 맡는다. 문서 보기(tiptap·marked)가 무거우므로 화면은 이 서브패스를 지연 import 한다(`lazy`·`dynamic`).
 * 이름(DocHelpModal)은 부르는 쪽이 많아 그대로 둔다.
 */
import { useCallback, useEffect, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

import { MarkdownDocViewer } from "@dk-oasis/shared/markdown-editor";

import { Button } from "../form";
import { FloatingPanel } from "../floating-panel";

export interface DocHelpDoc {
  /** 탭을 가리키는 키 — 탭 단추 testId(`{접두}-tab-{key}`)에 쓰인다. */
  key: string;
  /** 탭에 보이는 글자. */
  tab: string;
  /** 창 제목. */
  title: string;
  /** 목차·본문 영역의 접근 이름. */
  ariaLabel: string;
  markdown: string;
  /** 문서 영역 testId. */
  testId: string;
}

export interface DocHelpModalProps {
  open: boolean;
  onClose: () => void;
  docs: readonly DocHelpDoc[];
  /** 창 최상위 클래스 — 창 안 요소를 찾는 선택자의 기준(기본 "cm-doc-help-modal"). */
  className?: string;
  /** testId 접두: `{접두}-tabs`, `{접두}-tab-{key}`, `{접두}-body`(기본 "doc-help"). */
  testIdPrefix?: string;
}

/** 도움말 창 층 — Mantine Modal(200) 위, 드롭다운(300) 아래. */
export const DOC_HELP_Z_INDEX = 250;
/** 모든 도움말 창이 위치·크기를 함께 기억하는 키. */
export const DOC_HELP_STORAGE_KEY = "doc-help";
/** 이 폭(px) 아래면 목차를 숨긴다. */
const NARROW_WIDTH = 600;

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
@container (max-width: ${NARROW_WIDTH - 1}px) { .${className} nav[aria-label$="목차"] { display: none; } }
`;

export function DocHelpModal({ open, onClose, docs, className = "cm-doc-help-modal", testIdPrefix = "doc-help" }: DocHelpModalProps) {
  const [docKey, setDocKey] = useState(docs[0]?.key ?? "");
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

  const doc = docs.find((d) => d.key === docKey) ?? docs[0];
  if (!doc) return null;
  const tabs = docs.length > 1;
  return (
    <FloatingPanel
      title={doc.title}
      open={open}
      onClose={onClose}
      storageKey={DOC_HELP_STORAGE_KEY}
      defaultRect={rect}
      minWidth={360}
      minHeight={240}
      zIndex={DOC_HELP_Z_INDEX}
      edgeResize
      className={className}
      testId={`${testIdPrefix}-window`}
    >
      <style>{winStyle(className)}</style>
      <div
        ref={setRoot}
        onKeyDown={onKeyDown}
        style={{ display: "flex", flexDirection: "column", gap: 6, height: "100%", padding: 8, boxSizing: "border-box" }}
      >
        {tabs && (
          <div role="group" aria-label="도움말 문서" style={{ display: "flex", flexWrap: "wrap", gap: 6, flex: "0 0 auto" }} data-testid={`${testIdPrefix}-tabs`}>
            {docs.map((d) => (
              <Button
                key={d.key}
                size="sm"
                variant={d.key === doc.key ? "primary" : "default"}
                aria-pressed={d.key === doc.key}
                data-testid={`${testIdPrefix}-tab-${d.key}`}
                onClick={() => setDocKey(d.key)}
              >
                {d.tab}
              </Button>
            ))}
          </div>
        )}
        <div style={{ flex: "1 1 0", minHeight: 0 }} data-testid={`${testIdPrefix}-body`}>
          <MarkdownDocViewer key={doc.key} markdown={doc.markdown} testId={doc.testId} skipTitle ariaLabel={doc.ariaLabel} />
        </div>
      </div>
    </FloatingPanel>
  );
}
