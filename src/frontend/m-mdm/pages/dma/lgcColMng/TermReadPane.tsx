"use client";

/**
 * 등록 용어 상세(읽기 전용) — 용어 대상 찾기에서 「용어 등록됨」 행을 고르면 대상 상세 자리에 보인다.
 * 항목과 순서는 용어 관리 「용어 상세」(termMng/TermDetailPane)와 같다. 수정은 용어 관리에서만 한다.
 */
import { memo } from "react";

import { MutedText } from "@dk-oasis/shared/card";
import { Badge, Button, NoticeBox } from "@dk-oasis/shared/form";
import { DETAIL_LABEL_CELL, DETAIL_TABLE_STYLE, DETAIL_VALUE_CELL, PanelFrame } from "@dk-oasis/shared/layout";

import { termFields } from "./CandHelpers";
import type { TermLookupRow } from "./CandTypes";

const ROW = { display: "flex", flexWrap: "wrap", gap: "var(--spacing-xs)", alignItems: "center" } as const;
const BODY = { display: "flex", flexDirection: "column", gap: "var(--spacing-sm)", padding: "0 var(--spacing-sm) var(--spacing-sm)" } as const;
const VALUE = { ...DETAIL_VALUE_CELL, whiteSpace: "pre-wrap", overflowWrap: "anywhere" } as const;

export interface TermReadPaneProps {
  term: TermLookupRow;
  /** [용어 관리에서 보기]. */
  onOpen: (term: TermLookupRow) => void;
}

export const TermReadPane = memo(function TermReadPane({ term, onOpen }: TermReadPaneProps) {
  return (
    <PanelFrame
      testId="lgc-term-read"
      title={
        <span style={ROW}>
          <span>「{term.termName}」</span>
          <Badge label="용어 등록됨" tone="success" />
          <MutedText>수정 불가</MutedText>
        </span>
      }
    >
      <div style={BODY}>
        <NoticeBox tone="success">
          <span style={ROW}>
            이미 용어 관리에 등록된 용어입니다. 수정은 용어 관리에서 하세요.
            <Button size="sm" aiPress="direct" onClick={() => onOpen(term)}>
              용어 관리에서 보기
            </Button>
          </span>
        </NoticeBox>
        <table style={DETAIL_TABLE_STYLE} data-testid="lgc-term-read-table">
          <tbody>
            {termFields(term).map((f) => (
              <tr key={f.label}>
                <th scope="row" style={DETAIL_LABEL_CELL}>{f.label}</th>
                <td style={VALUE}>{f.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PanelFrame>
  );
});
