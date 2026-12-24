"use client";

import type { CSSProperties, ReactNode } from "react";
import { IconChevronDown, IconChevronUp } from "@tabler/icons-react";
import { Button } from "../components/form/Button";

/** 접힌 동안 단추 옆에 보일 조건 하나 — 값이 있는 조건만 넘긴다. */
export interface SearchFoldCondition {
  label: string;
  value: string;
}

/** 접힌 동안의 요약 글. 걸린 조건이 없으면 「조건 없음」. */
export function searchFoldSummary(conditions: readonly SearchFoldCondition[]): string {
  return conditions.length === 0 ? "조건 없음" : conditions.map((c) => `${c.label}: ${c.value}`).join(" · ");
}

export interface SearchFoldButtonProps {
  /** 접는 영역(`SearchFold`)의 id. */
  foldId: string;
  open: boolean;
  onToggle: (open: boolean) => void;
  /** 접힌 동안 단추 앞에 요약으로 보일 조건. 숨은 조건으로 조회 중인 것을 알 수 있게 꼭 넘긴다. */
  conditions: readonly SearchFoldCondition[];
  /** 요약 글의 최대 폭(px). 넘으면 말줄임이고 마우스를 올리면 모두 보인다. 기본 320. */
  summaryMaxWidth?: number;
}

const ROW: CSSProperties = { display: "inline-flex", alignItems: "center", gap: "var(--spacing-sm)", minWidth: 0 };
const SUMMARY: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: "var(--font-size-sm)" };

/** 조회조건 접기·펼치기 단추 — 자리는 화면이 정한다(탭 줄 오른쪽 등). 접는 영역은 `SearchFold`. */
export function SearchFoldButton({ foldId, open, onToggle, conditions, summaryMaxWidth = 320 }: SearchFoldButtonProps) {
  const summary = searchFoldSummary(conditions);
  const Icon = open ? IconChevronUp : IconChevronDown;
  return (
    <span style={ROW}>
      {open ? null : (
        <span
          data-testid="search-fold-summary"
          title={summary}
          style={{ ...SUMMARY, maxWidth: summaryMaxWidth, color: conditions.length > 0 ? "var(--color-primary)" : "var(--color-text-secondary)" }}
        >
          {summary}
        </span>
      )}
      <Button size="sm" aiPress="direct" aria-expanded={open} aria-controls={foldId} data-testid="search-fold-toggle" onClick={() => onToggle(!open)} style={{ flexShrink: 0 }}>
        <Icon size={14} aria-hidden="true" style={{ marginRight: 4 }} />
        {open ? "조회조건 접기" : "조회조건 펼치기"}
      </Button>
    </span>
  );
}

export interface SearchFoldProps {
  /** 이 영역의 id — `SearchFoldButton` 의 `foldId` 와 같은 값. 한 문서에 하나뿐이어야 하므로 `useId()` 로 만든다. */
  id: string;
  open: boolean;
  /** `SearchArea`. */
  children: ReactNode;
}

/**
 * 조회 영역을 접는다. 접어도 내리지 않고 높이만 0 으로 둔다 — 넣은 조건·조회 기본값·자동 조회(autoSearch)와
 * AI 도우미의 조회가 그대로 동작해야 하기 때문이다(`display: none` 이면 도우미가 「조회 영역이 보이지 않습니다」 로 거절한다).
 * 접힌 동안은 `inert` 라 탭 키와 화면 읽기에서 빠진다.
 */
export function SearchFold({ id, open, children }: SearchFoldProps) {
  return (
    <div id={id} inert={!open} style={open ? { flexShrink: 0 } : { flexShrink: 0, height: 0, overflow: "clip" }}>
      {children}
    </div>
  );
}
