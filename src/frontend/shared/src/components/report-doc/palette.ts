/**
 * 파일(엑셀·파워포인트)에 쓰는 색. 화면은 토큰을 쓰므로 여기 값은 `styles/variables.css` 의 같은 토큰 값을 그대로 옮긴 것이다.
 */
export const REPORT_FONT = "맑은 고딕";

export const PALETTE = {
  ink: "0F1720", // --color-text
  sub: "2B3440", // --color-text-secondary
  muted: "5B6573", // --color-text-muted
  line: "E3E7EC", // --color-border-light
  lineStrong: "C9D0D9", // --color-border
  head: "F1F3F6", // --color-bg-header
  card: "F6F8FA", // --color-bg-light
  accent: "0B62D6", // --color-primary
  accentDeep: "084BA5", // 강조색 카드 안의 막대 바탕
  accentLine: "3B82E0", // 강조색 바탕 위의 가는 줄
  accentPale: "CFE0F8", // 강조색 바탕 위의 작은 글
  soft: "9DC0EF", // 강조하지 않는 막대(강조색 40%)
  cover: "1C2530", // --shell-header-bg
  coverSub: "C9D0D9",
  white: "FFFFFF",
} as const;

/** 계열색. 1~5 는 `--color-chart-1..5`, 6 은 화면에서 `--rd-c6` 으로 둔 보라. */
export const SERIES_COLORS = ["0B62D6", "7AABEE", "13663A", "A15C07", "8A94A3", "6B4FA0"] as const;

/** 계열색 위에 얹는 글자색이 어두운 색이어야 하는가(밝은 하늘·회색). */
export const DARK_LABEL = [false, true, false, false, true, false] as const;

export const MAX_SERIES = SERIES_COLORS.length;
