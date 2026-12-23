package com.dongkuk.dmes.mdm.common.embedding;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 유사도 점수를 읽는 기준값 — 모델마다 점수 분포가 달라 인코더가 자기 기준을 갖고, 화면은 응답에 실린 이 값을 쓴다
 * (term-embedding.md §8). KURE-v3 는 같은 뜻이어도 KURE-v1 보다 점수가 낮고 다른 뜻은 0 에 가깝다. v1 기준을 그대로 쓰면
 * 맞는 후보까지 흐리게 보이고 추천·저장 전 확인이 거의 나오지 않는다.
 *
 * @param wordSame 낱말만으로 물을 때(기존 컬럼 관리) 「같은 뜻 후보」·이름 추천의 최소 점수
 * @param wordNear 낱말만으로 물을 때 이 값 이상이면 진하게, 미만이면 흐리게
 * @param termNear 「용어명 (영문명)」으로 물을 때(용어 관리) 이 값 미만이면 흐리게
 * @param termSame 「용어명 (영문명)」으로 물을 때 새 용어 저장 전에 한 번 묻는 최소 점수
 */
public record ScoreGuide(double wordSame, double wordNear, double termNear, double termSame) {

    /** KURE-v1 — 2026-12-17·2026-12-21 에 정해 화면이 써 온 값. */
    public static final ScoreGuide KURE_V1 = new ScoreGuide(0.80, 0.65, 0.80, 0.85);
    /** KURE-v3(1,024차원) — 2026-12-23 로컬 용어 340개로 v1 과 정답률·걸리는 용어쌍 수를 맞춘 값. */
    public static final ScoreGuide KURE_V3 = new ScoreGuide(0.65, 0.45, 0.55, 0.65);

    /** 응답에 싣는 모양. 인코더가 꺼져 있거나 기준을 모르면 null(화면은 v1 기준으로 본다). */
    public static Map<String, Object> of(TermEmbeddingEncoder encoder) {
        ScoreGuide g = encoder.isEnabled() ? encoder.scoreGuide() : null;
        if (g == null) {
            return null;
        }
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("wordSame", g.wordSame());
        m.put("wordNear", g.wordNear());
        m.put("termNear", g.termNear());
        m.put("termSame", g.termSame());
        return m;
    }
}
