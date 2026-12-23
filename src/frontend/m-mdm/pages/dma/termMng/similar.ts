/**
 * 유사어 추천 판정 — 흐리게 보일 행(결정 6)·새 용어 저장 전 확인(결정 6)·저장 경고 문구(I8·결정 4).
 *
 * 기준값은 임베딩 모델마다 달라 추천 응답의 `scoreGuide` 를 쓴다(term-embedding.md §8). KURE-v1 기준값 0.80·0.85 는 실제 사전(8,158건) 실측에서 정했다(docs/mdm/term-embedding.md §2): 「유형 (Type)」→ 타입 0.92·구분 0.86·종류 0.80,
 * 「작업자 (Worker)」→ 근로자 0.87, 「책임자 (Person in Charge)」→ 담당자 0.86. 2차(의미) 점수에만 쓴다 — 1차(이름) 점수는 계산법이 다르다.
 */
import { DEFAULT_SCORE_GUIDE, type ScoreGuide } from "@/score-guide";

import { COLUMNS_RENAMED, COMPOUND_ABBR_CHANGED } from "./compound";
import type { RecommendCandidate } from "./types";

/** 1차(이름) 정확 일치 점수 — 표기·동의어(끝 괄호 뗌)·별칭·영문명 중 하나가 입력과 같다. */
const EXACT_STAGE1_SCORE = 1;

/** 2차(의미) 후보이면서 점수가 흐림 기준(termNear)보다 낮은가(표시만). */
export function isWeakCandidate(c: Pick<RecommendCandidate, "stage" | "score">, guide: ScoreGuide = DEFAULT_SCORE_GUIDE): boolean {
  return c.stage === "2" && c.score < guide.termNear;
}

export interface SimilarAlert {
  termName: string;
  score: number;
}

/**
 * 새 용어 저장 전에 물을 후보. 1차 정확 일치(같은 표기, 또는 다른 용어의 동의어·별칭과 같음)를 먼저 고르고,
 * 없으면 2차 점수가 기준(termSame, KURE-v1 0.85) 이상인 것 중 가장 높은 후보를 고른다. 없으면 null(묻지 않는다).
 */
export function findSimilarAlert(candidates: readonly RecommendCandidate[], guide: ScoreGuide = DEFAULT_SCORE_GUIDE): SimilarAlert | null {
  const exact = candidates.find((c) => c.stage === "1" && c.score >= EXACT_STAGE1_SCORE);
  if (exact) return { termName: exact.termName, score: exact.score };
  const close = candidates
    .filter((c) => c.stage === "2" && c.score >= guide.termSame)
    .reduce<RecommendCandidate | null>((best, c) => (best == null || c.score > best.score ? c : best), null);
  return close ? { termName: close.termName, score: close.score } : null;
}

export function similarAlertMessage(alert: SimilarAlert): string {
  return `비슷한 용어 「${alert.termName}」(${alert.score.toFixed(2)})이(가) 있습니다. 그래도 새 용어로 등록할까요?`;
}

/**
 * 저장 응답의 경고를 화면 문구 줄로 바꾼다. ENG_ABBR_DUP 은 약어 문구로, SYNONYM_CLASH 는 서버가 준 문장(synonymWarnings)으로 보인다.
 * ALIAS_EXISTS 는 [별칭으로 등록] 알림이, COMPOUND_ABBR_CHANGED(합성어 약어도 함께 바뀜, D-172)·COLUMNS_RENAMED(컬럼 이름도 함께 바뀜,
 * D-174)는 저장 알림이 따로 말하므로 뺀다.
 * 모르는 코드는 그대로 보인다.
 */
export function saveWarningLines(
  warnings: readonly string[] | undefined,
  synonymWarnings: readonly string[] | undefined,
  engAbbr: string,
): string[] {
  const lines: string[] = [];
  for (const w of warnings ?? []) {
    if (w === "ENG_ABBR_DUP") lines.push(`영문 약어 \`${engAbbr}\` 이 이미 다른 용어에서 쓰이고 있습니다.`);
    else if (w !== "SYNONYM_CLASH" && w !== "ALIAS_EXISTS" && w !== COMPOUND_ABBR_CHANGED && w !== COLUMNS_RENAMED) lines.push(w);
  }
  return [...lines, ...(synonymWarnings ?? [])];
}

/**
 * 추천 행 차례(2026-12-21 사용자 결정) — 2차(의미) 행을 모두 먼저, 그 아래 1차(이름) 행을 둔다. 단계 안에서는 점수 높은 순이다.
 * 1차 정확 일치(1.0)도 1차 무리 안에 둔다(따로 올리지 않는다). 같은 단계·같은 점수는 받은 차례 그대로다(정렬이 안정적이다).
 * 표시 차례만 바꾼다 — 저장 전 확인(`findSimilarAlert`)·흐림(`isWeakCandidate`)은 차례와 무관하다.
 */
export function orderCandidates<T extends Pick<RecommendCandidate, "stage" | "score">>(candidates: readonly T[]): T[] {
  const group = (c: T) => (c.stage === "2" ? 0 : 1);
  return [...candidates].sort((a, b) => group(a) - group(b) || b.score - a.score);
}
