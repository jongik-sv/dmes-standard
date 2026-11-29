import { Badge } from "@dk-oasis/shared/form";
import { GridBadge } from "@dk-oasis/shared/grid";
import type { GridColumn } from "@dk-oasis/shared/grid";

/**
 * 부재료관리(lsi) 샘플 화면 공통 도우미. 동작 없는 업무 버튼 안내와 숫자·배지 표시만 둔다.
 * m-design-dummy/src/screens/m30/m30-common.tsx 에서 옮겼다. `_` 접두 폴더라 포털 화면 목록에 오르지 않는다.
 */

export const SAMPLE_ACTION_MESSAGE =
  "샘플 화면입니다. 이 버튼은 실제로 처리하지 않습니다.";

/** [저장] 을 눌렀을 때 안내. 표본 데이터라 아무것도 저장하지 않는다. */
export const SAMPLE_SAVE_MESSAGE = "샘플 화면이라 저장하지 않았습니다.";

export const SAMPLE_NOTICE_TEXT =
  "표본 데이터로 만든 샘플 화면입니다. 조회·저장은 실제 DB에 닿지 않습니다.";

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

/**
 * 샘플 표식 — PageLayout 머리줄(제목·버튼) 바로 아래, 조회조건 위에 둔다.
 * PageLayout 의 title 은 문자열만 받아 제목 옆 칸이 없으므로, 화면이 PageLayout 첫 자식으로 이 줄을 넣는다.
 */
export function SampleNotice() {
  return (
    <div style={sampleNoticeStyle} role="note" data-testid="lsi-sample-notice">
      <Badge label="샘플" tone="warning" />
      <span>{SAMPLE_NOTICE_TEXT}</span>
    </div>
  );
}

/** 숫자 칸 표시: 빈 값은 비우고 천 단위 쉼표를 넣는다. */
export const formatNumber = (value: unknown) =>
  value == null || value === "" ? "" : Number(value).toLocaleString();

export const numberColumn = (
  key: string,
  header: string,
  width = 90,
): GridColumn => ({
  key,
  header,
  width,
  align: "right",
  type: "number",
  render: (value) => formatNumber(value),
});

const BADGE_TONE = {
  success: { bg: "var(--color-success-soft)", color: "var(--color-success)" },
  info: { bg: "var(--color-primary-soft)", color: "var(--color-primary)" },
  warning: { bg: "var(--color-warning-soft)", color: "var(--color-warning)" },
  danger: { bg: "var(--color-danger-soft)", color: "var(--color-danger)" },
} as const;

export type BadgeTone = keyof typeof BADGE_TONE | "muted";

/** 값에 따라 배지 색을 고른다. 표에 없는 값은 흐린 배지로 보인다. */
export function ToneBadge({
  value,
  tones,
}: {
  value: unknown;
  tones: Record<string, BadgeTone>;
}) {
  const text = String(value ?? "");
  if (!text) return null;
  const tone = tones[text] ?? "muted";
  return tone === "muted" ? (
    <GridBadge label={text} muted />
  ) : (
    <GridBadge label={text} {...BADGE_TONE[tone]} />
  );
}

/** 문자열 포함 검색(대소문자 무시). 조건이 비면 통과한다. */
export const includesText = (value: unknown, keyword: string) =>
  !keyword.trim() ||
  String(value ?? "")
    .toUpperCase()
    .includes(keyword.trim().toUpperCase());

/** 날짜 문자열(yyyy-MM-dd…) 기간 검사. 조건이 비면 통과한다. */
export const inDateRange = (value: unknown, from: string, to: string) => {
  const day = String(value ?? "").slice(0, 10);
  if (from && day < from) return false;
  if (to && day > to) return false;
  return true;
};
