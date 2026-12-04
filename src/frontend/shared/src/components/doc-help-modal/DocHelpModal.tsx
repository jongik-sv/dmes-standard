"use client";

/**
 * 화면 도움말 모달 — 마크다운 문서 하나 또는 여러 개를 목차와 함께 큰 모달로 보여 준다. 문서가 둘 이상이면 위에 탭 줄이 생긴다.
 * 문서 렌더·목차는 MarkdownDocViewer 가 맡고, 이 부품은 모달 크기·탭 줄·본문 높이만 정한다.
 * 문서 보기(tiptap·marked)가 무거우므로 화면은 이 서브패스를 지연 import 한다(`lazy`·`dynamic`).
 */
import { useState } from "react";

import { MarkdownDocViewer } from "@dk-oasis/shared/markdown-editor";

import { Button } from "../form";
import { Modal } from "../modal";

export interface DocHelpDoc {
  /** 탭을 가리키는 키 — 탭 단추 testId(`{접두}-tab-{key}`)에 쓰인다. */
  key: string;
  /** 탭에 보이는 글자. */
  tab: string;
  /** 모달 제목. */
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
  /** 모달 최상위 클래스 — 크기를 덮어쓰는 선택자의 기준(기본 "cm-doc-help-modal"). */
  className?: string;
  /** testId 접두: `{접두}-tabs`, `{접두}-tab-{key}`, `{접두}-body`(기본 "doc-help"). */
  testIdPrefix?: string;
}

/**
 * 모달을 화면 거의 전체로 키운다: 폭 92vw(최대 1600px), 높이 92dvh.
 * 바깥 여백(inner)도 같은 값(4vw·4dvh)으로 줄여 모달이 바깥 칸 밖으로 넘치지 않게 한다. 본문 줄 길이는 960px 로 제한한다.
 * Modal·MarkdownDocViewer 의 크기 규칙보다 선택자를 한 단계 높여 이 모달에서만 덮어쓴다.
 */
const modalStyle = (className: string): string => `
.cm-modal.${className} { --modal-size: min(92vw, 1600px); --modal-y-offset: 4dvh; min-height: 0; }
.mantine-Modal-inner:has(.${className}) { --modal-inner-x-offset: 4vw; --modal-inner-y-offset: 4dvh; }
.${className} .cm-doc-body-inner { max-width: 960px; }
`;

export function DocHelpModal({ open, onClose, docs, className = "cm-doc-help-modal", testIdPrefix = "doc-help" }: DocHelpModalProps) {
  const [docKey, setDocKey] = useState(docs[0]?.key ?? "");
  const doc = docs.find((d) => d.key === docKey) ?? docs[0];
  if (!doc) return null;
  const tabs = docs.length > 1;
  return (
    <Modal open={open} onClose={onClose} title={doc.title} size="xl" className={className}>
      <style>{modalStyle(className)}</style>
      {tabs && (
        <div role="group" aria-label="도움말 문서" style={{ display: "flex", gap: 6, marginBottom: 8 }} data-testid={`${testIdPrefix}-tabs`}>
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
      {/* 모달 최대 높이(92dvh)에서 머리·본문 여백·탭 줄을 뺀 높이 — 뷰포트가 커도 모달 안에서 이중 스크롤이 생기지 않는다. */}
      <div style={{ height: `calc(92dvh - ${tabs ? 176 : 140}px)`, minHeight: 320 }} data-testid={`${testIdPrefix}-body`}>
        <MarkdownDocViewer key={doc.key} markdown={doc.markdown} testId={doc.testId} skipTitle ariaLabel={doc.ariaLabel} />
      </div>
    </Modal>
  );
}
