import { Badge } from "@dk-oasis/shared/form";

/**
 * 품질관리(qca) 샘플 화면 공통 표식. `_` 접두 폴더라 포털 화면 목록에 오르지 않는다.
 * 모양은 m-mls pages/lsi/_shared/m30-common.tsx 의 SampleNotice 와 같다(모듈끼리 import 하지 않으므로 따로 둔다).
 */

export const SAMPLE_NOTICE_TEXT =
  "표본 데이터로 만든 샘플 화면입니다. 조회·저장은 실제 서버에 닿지 않습니다.";

/** [저장] 을 눌렀을 때 안내. 화면 안 목록에만 더하고 서버에는 저장하지 않는다. */
export const SAMPLE_SAVE_MESSAGE =
  "샘플 화면이라 서버에 저장하지 않았습니다. 목록에만 추가했으며, 이 화면을 닫으면 사라집니다.";

const sampleNoticeStyle = {
  display: "flex",
  alignItems: "center",
  gap: "var(--spacing-sm)",
  margin: "0 10px 6px",
  padding: "4px 10px",
  borderRadius: "4px",
  background: "var(--color-warning-soft)",
  color: "var(--color-text-secondary)",
  fontSize: "var(--font-size-xs)",
  flexShrink: 0,
} as const;

/** 샘플 표식 — PageLayout 머리줄 바로 아래, 조회조건 위에 둔다. */
export function SampleNotice() {
  return (
    <div style={sampleNoticeStyle} role="note" data-testid="qca-sample-notice">
      <Badge label="샘플" tone="warning" />
      <span>{SAMPLE_NOTICE_TEXT}</span>
    </div>
  );
}
