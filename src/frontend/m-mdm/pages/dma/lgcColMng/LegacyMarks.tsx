"use client";

/**
 * 용어 사전에 없는 낱말을 표시한 글(목록 설명 칸·「선택한 컬럼」 설명 줄·관련 테이블 설명).
 * 조각은 `LegacyJudge` 의 `listDescParts`·`markWords` 가 만든다. 표시는 모르는 낱말 칩과 같은 주의 색 + 점선 밑줄, 툴팁 「용어 사전에 없음」.
 * 색은 탭 ③ 과 같은 값(`UNKNOWN_WORD_COLOR`·`UNKNOWN_WORD_LINE`)이다.
 */
import { memo, type CSSProperties } from "react";

import { UNKNOWN_WORD_TIP, type MarkPart } from "./LegacyJudge";

/** 탭 ①·③ 이 같이 쓰는 표시 색(모르는 낱말 칩과 같은 주황 글자 + 점선 밑줄). */
export const UNKNOWN_WORD_COLOR = "#a63c06";
export const UNKNOWN_WORD_LINE = "#e8590c";

const UNKNOWN: CSSProperties = {
  color: UNKNOWN_WORD_COLOR,
  borderBottom: `1px dashed ${UNKNOWN_WORD_LINE}`,
  fontWeight: 600,
};

export const MarkedText = memo(function MarkedText({ parts, testId }: { parts: readonly MarkPart[]; testId?: string }) {
  return (
    <span data-testid={testId}>
      {parts.map((p, i) =>
        p.unknown ? (
          <span key={i} style={UNKNOWN} title={UNKNOWN_WORD_TIP} data-unknown-word="">
            {p.text}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </span>
  );
});
