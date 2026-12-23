/**
 * 보고서 문서 형식 — 엑셀·파워포인트·화면이 함께 읽는다. 서버나 AI 가 JSON 으로 만든다.
 * 자료(`datasets`)와 배치(`pages[].blocks`)를 나누고, 블록은 자료 id 와 열 key 로만 자료를 가리킨다.
 */

/** 값 표시 형식. pct 는 19.8 이 19.8% 라는 뜻이다. */
export type ReportFmt = "int" | "dec1" | "dec2" | "pct" | "text" | "date";

export interface ReportColumn {
  key: string;
  label: string;
  fmt: ReportFmt;
}

export interface ReportDataset {
  id: string;
  title: string;
  columns: ReportColumn[];
  rows: Record<string, unknown>[];
  /** 조회 상한에 걸려 앞부분만 담았는가. */
  truncated?: boolean;
}

export type ReportChartKind = "bar" | "hbar" | "stacked" | "line" | "pie" | "doughnut";

export type ReportBlock =
  /** 완성된 문장 목록. */
  | { type: "text"; items: string[] }
  /** 지표 카드 1~6개. `text` 는 이미 서식을 입힌 값이다. */
  | { type: "kpi"; items: { label: string; text: string; unit?: string; note?: string }[] }
  /** `x`·`series` 는 열 key. pie·doughnut 은 `series[0]` 만 쓴다. */
  | { type: "chart"; chart: ReportChartKind; title: string; dataset: string; x: string; series: string[]; maxRows?: number }
  | { type: "table"; title: string; dataset: string; columns: string[]; maxRows?: number };

export interface ReportPage {
  title: string;
  /** 한 줄 요점. */
  lead?: string;
  blocks: ReportBlock[];
}

export interface ReportDoc {
  title: string;
  subtitle?: string;
  /** 기준 시각(보이는 글 그대로). */
  asOf: string;
  author?: string;
  datasets: ReportDataset[];
  pages: ReportPage[];
  notes?: string[];
}
