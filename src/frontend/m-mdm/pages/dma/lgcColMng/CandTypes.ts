/**
 * 탭 ② 용어 대상·내용 유추 — 이 탭만 쓰는 상수·형. 서버(P2)가 아직 없어 행 모양은 ASSUMED 다. `candSearch`·`candView` 응답이 정해지면 맞춘다.
 * 상태 키는 `TB_MDM_TERM_CAND.CAND_STAT`(기능설계서 §7.2)과 같다.
 */
import type { BadgeTone, BadgeVariant } from "@dk-oasis/shared/form";

/** 비활성 단추의 툴팁. 서버 동작은 P2 에서 붙는다. */
export const NEXT_PHASE_TIP = "다음 단계에서 열립니다";

/** 상태 탭 순서(시안). `ALL` 은 전체. */
export const CAND_TAB_KEYS = ["ALL", "NEW", "INFERRED", "CONFIRMED", "REGISTERED", "HOLD", "REJECTED"] as const;
export type CandTabKey = (typeof CAND_TAB_KEYS)[number];
export type CandStatKey = Exclude<CandTabKey, "ALL">;

export const CAND_TAB_LABEL: Record<CandTabKey, string> = {
  ALL: "전체",
  NEW: "유추 전",
  INFERRED: "유추됨",
  CONFIRMED: "확인함",
  REGISTERED: "등록 끝",
  HOLD: "보류",
  REJECTED: "반려",
};

/** 상태 표지 색. 유추됨(LLM 값, 확인 대기)은 파랑 외곽선, 확인함은 파랑, 등록 끝은 초록, 보류는 주황, 반려는 회색 외곽선. */
export const CAND_STAT_BADGE: Record<CandStatKey, { tone: BadgeTone; variant: BadgeVariant }> = {
  NEW: { tone: "neutral", variant: "soft" },
  INFERRED: { tone: "primary", variant: "outline" },
  CONFIRMED: { tone: "primary", variant: "soft" },
  REGISTERED: { tone: "success", variant: "soft" },
  HOLD: { tone: "warning", variant: "soft" },
  REJECTED: { tone: "neutral", variant: "outline" },
};

/** 목표 막대의 범례(시안). 유추 전·보류는 한 칸으로 센다. */
export const CAND_PROGRESS_LEGEND: ReadonlyArray<{ label: string; stats: readonly CandStatKey[]; tone: BadgeTone }> = [
  { label: "등록 끝", stats: ["REGISTERED"], tone: "success" },
  { label: "확인함", stats: ["CONFIRMED"], tone: "primary" },
  { label: "유추됨", stats: ["INFERRED"], tone: "warning" },
  { label: "유추 전·보류", stats: ["NEW", "HOLD"], tone: "neutral" },
];

/** 상태별 건수. 서버가 없어 지금은 모두 0. */
export type CandCounts = Partial<Record<CandTabKey, number>>;

/** 머리(§4.1) — 회차, 남은 한글 모르는 낱말, 분해 안 끝난 설명. 값이 없으면 「—」. */
export interface CandGoal {
  round?: number | null;
  unknownLeft?: number | null;
  unknownTotal?: number | null;
  descLeft?: number | null;
  descTotal?: number | null;
}

/** 진행 순서 ①~⑤(시안 그대로). */
export const CAND_STEPS: ReadonlyArray<{ title: string; body: string }> = [
  { title: "① 자동 등록", body: "분해에서 모르는 낱말 → 용어 대상 행 생성. 걸린 설명·기존 컬럼명 같이 저장" },
  { title: "② 내용 유추", body: "버튼으로 실행(선택·전체). KURE 로 있는 용어 후보를 찾고, LLM 이 조치(대체·새 용어·합성어)와 항목을 채움" },
  { title: "③ 자동 검사", body: "약어·영문명 겹침(사전·대상끼리), 대표 용어 있음 여부" },
  { title: "④ 사람 확인", body: "유추 값 옆 칸에서 고치거나 그대로 확정. 고친 칸은 「사람 수정」 표시" },
  { title: "⑤ 등록 → 다시 분해", body: "확인함 → 용어 사전 저장 → 걸린 설명 다시 분해. 걸린 컬럼은 가안 → 등록 가능. 새로 나온 낱말은 ①로 (반복)" },
];

/** D-101 항목 표의 줄(시안 순서, 「사용 시스템」 포함). */
export const CAND_FIELDS = ["조치", "용어명", "약어", "영문명", "정의", "대표 용어", "구성 용어", "사용 시스템"] as const;
export type CandField = (typeof CAND_FIELDS)[number];

/** 고른 용어 대상의 상세(A-CDETAIL). ASSUMED. */
export interface CandDetailView {
  word: string;
  candStat?: CandStatKey | null;
  cmtCnt?: number | null;
  rowCnt?: number | null;
  inferredAt?: string | null;
  /** 항목별 LLM 유추 값. */
  ai?: Partial<Record<CandField, string>>;
  /** 항목별 확정 값(사람). */
  fixed?: Partial<Record<CandField, string>>;
  /** 사람이 고친 항목. */
  edited?: readonly CandField[];
  /** 참고사항(참고 단어 사전) 한 줄. */
  refNote?: string | null;
  /** 예시 설명·기존 컬럼명. */
  evidence?: string | null;
  /** 검사 결과 한 줄. */
  checks?: string | null;
}

/** D-102 KURE 후보 한 행. ASSUMED. */
export interface KureRow {
  termId: number;
  termName: string;
  abbr?: string | null;
  score?: number | null;
  /** 찾은 근거 — 의미·글자. */
  reason?: string | null;
}

/** KURE 점수 기준. 이 값 이상(의미 일치)이면 진하게 보인다. */
export const KURE_STRONG_SCORE = 0.65;
