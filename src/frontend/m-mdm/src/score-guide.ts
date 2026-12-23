/**
 * 유사도 점수 기준값 — 임베딩 모델(KURE-v1·KURE-v3)마다 점수 분포가 달라 서버가 지금 모델의 기준을 응답(`scoreGuide`)에 싣는다.
 * 값이 없으면(인코더 꺼짐·옛 서버) KURE-v1 기준으로 본다. 정한 까닭은 docs/mdm/term-embedding.md §8.
 */
export interface ScoreGuide {
  /** 낱말만으로 물을 때(기존 컬럼 관리) 「같은 뜻 후보」·이름 추천의 최소 점수. */
  wordSame: number;
  /** 낱말만으로 물을 때 이 값 이상이면 진하게, 미만이면 흐리게. */
  wordNear: number;
  /** 「용어명 (영문명)」으로 물을 때(용어 관리) 이 값 미만이면 흐리게. */
  termNear: number;
  /** 「용어명 (영문명)」으로 물을 때 새 용어 저장 전에 한 번 묻는 최소 점수. */
  termSame: number;
}

/** KURE-v1 기준(서버 `ScoreGuide.KURE_V1` 과 같다). */
export const DEFAULT_SCORE_GUIDE: ScoreGuide = { wordSame: 0.8, wordNear: 0.65, termNear: 0.8, termSame: 0.85 };

/** 응답의 `scoreGuide` → 기준값. 빠지거나 숫자가 아닌 값만 KURE-v1 기준으로 채운다. */
export function scoreGuideOf(raw: Partial<Record<keyof ScoreGuide, unknown>> | null | undefined): ScoreGuide {
  if (!raw) return DEFAULT_SCORE_GUIDE;
  const pick = (k: keyof ScoreGuide) => (typeof raw[k] === "number" && Number.isFinite(raw[k]) ? (raw[k] as number) : DEFAULT_SCORE_GUIDE[k]);
  return { wordSame: pick("wordSame"), wordNear: pick("wordNear"), termNear: pick("termNear"), termSame: pick("termSame") };
}
