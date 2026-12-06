"use client";

/**
 * 화면 도움말 창 — 마크다운 문서 하나 또는 여러 개를 목차와 함께 떠 있는 창(DocHelpWindow, 비모달)으로 보여 준다. 문서가 둘 이상이면 위에 탭 줄이 생긴다.
 * 창 동작(옮기기·가장자리로 폭 조절·위치 기억·팝업 위 층·Esc)은 DocHelpWindow 가 맡는다(2026-12-07, 큰 모달에서 바꿈).
 * 문서 렌더·목차는 MarkdownDocViewer 가 맡는다. 문서 보기(tiptap·marked)가 무거우므로 화면은 이 서브패스를 지연 import 한다(`lazy`·`dynamic`).
 * 이름(DocHelpModal)은 부르는 쪽이 많아 그대로 둔다.
 */
import { useState } from "react";

import { MarkdownDocViewer } from "@dk-oasis/shared/markdown-editor";

import { Button } from "../form";
import { DocHelpWindow } from "./DocHelpWindow";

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

export function DocHelpModal({ open, onClose, docs, className = "cm-doc-help-modal", testIdPrefix = "doc-help" }: DocHelpModalProps) {
  const [docKey, setDocKey] = useState(docs[0]?.key ?? "");
  const doc = docs.find((d) => d.key === docKey) ?? docs[0];
  if (!doc) return null;
  const tabs = docs.length > 1;
  return (
    <DocHelpWindow title={doc.title} open={open} onClose={onClose} className={className} testId={`${testIdPrefix}-window`}>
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
    </DocHelpWindow>
  );
}
