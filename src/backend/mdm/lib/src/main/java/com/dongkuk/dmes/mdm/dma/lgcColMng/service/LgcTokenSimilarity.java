package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import com.dongkuk.dmes.mdm.common.embedding.TermEmbeddingEncoder;
import com.dongkuk.dmes.mdm.dma.support.TermRecommendationCache;
import com.dongkuk.dmes.mdm.dma.support.TermRecommendationCache.CachedTerm;
import com.dongkuk.dmes.mdm.dma.support.TermWriter;
import com.dongkuk.dmes.mdm.entity.MdmTerm;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;

/**
 * 분해 낱말마다 용어 의미 유사도(KURE) — 기존 컬럼 관리 {@code tokenSim}(2026-12-21 사용자 「분해한 용어들이 임베딩 모델로 각각 유사도가
 * 보이면 좋겠는데」).
 *
 * <p>용어 관리 추천 2차(의미)와 같은 계산이다({@code TermMngService.recommend}): 질의 입력은 {@link TermWriter#buildEncodingInput}
 * (영문명이 없으니 낱말 그대로), 점수는 L2 정규화 벡터의 내적(코사인), 용어 벡터는 {@link TermRecommendationCache} 의 저장 벡터다.
 * 그래서 같은 낱말이면 용어 관리 「2차 의미」 숫자와 같다.
 *
 * <ul>
 *   <li>{@code matchScore} — 낱말과 분해가 고른 용어의 유사도. 고른 용어가 없거나(모르는 낱말) 그 용어 벡터가 없으면 null.</li>
 *   <li>{@code candidates} — 유사도 상위 {@value #TOP_N} 용어(고른 용어 뺌). 모르는 낱말도 낸다. 숫자만인 낱말은 빈 목록.</li>
 *   <li>인코더가 꺼져 있으면 {@code encoderEnabled=false}, 점수 null·후보 빈 목록. 오류를 내지 않는다.</li>
 * </ul>
 * 인코더는 CPU 로 한 번에 하나씩 인코딩한다(일괄 API 없음). 같은 낱말은 한 번만 인코딩한다.
 */
@Component
public class LgcTokenSimilarity {

    static final int TOP_N = 5;

    private final TermRecommendationCache cache;
    private final TermEmbeddingEncoder encoder;
    private final MdmTermRepository termRepository;

    public LgcTokenSimilarity(TermRecommendationCache cache, TermEmbeddingEncoder encoder, MdmTermRepository termRepository) {
        this.cache = cache;
        this.encoder = encoder;
        this.termRepository = termRepository;
    }

    /** 분해 토큰({@code SPLIT_JSON.tokens}) → 토큰별 점수·후보, 인코더 사용 여부·모델. */
    public Map<String, Object> score(List<?> tokens) {
        boolean enabled = encoder.isEnabled();
        List<Map<?, ?>> list = new ArrayList<>();
        if (tokens != null) {
            for (Object o : tokens) {
                if (o instanceof Map<?, ?> m) {
                    list.add(m);
                }
            }
        }
        Map<String, float[]> vectors = new HashMap<>();
        if (enabled) {
            for (Map<?, ?> t : list) {
                String surface = surface(t);
                if (scorable(surface)) {
                    vectors.computeIfAbsent(surface, s -> encoder.encode(TermWriter.buildEncodingInput(s, null)));
                }
            }
        }
        List<CachedTerm> terms = enabled ? cache.values().stream().filter(c -> c.embedding() != null).toList() : List.of();

        List<Map<String, Object>> out = new ArrayList<>(list.size());
        Set<Long> candIds = new LinkedHashSet<>();
        for (Map<?, ?> t : list) {
            String surface = surface(t);
            Long termId = t.get("termId") instanceof Number n ? n.longValue() : null;
            float[] q = vectors.get(surface);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("seq", t.get("seq"));
            m.put("surface", surface);
            m.put("status", t.get("status"));
            m.put("termId", termId);
            m.put("termName", t.get("termName"));
            m.put("abbr", t.get("abbr"));
            Double match = null;
            if (q != null && termId != null) {
                CachedTerm c = cache.get(termId);
                if (c != null && c.embedding() != null) {
                    match = dot(q, c.embedding());
                }
            }
            m.put("matchScore", match);
            List<Map<String, Object>> cands = new ArrayList<>();
            if (q != null) {
                terms.stream()
                        .filter(c -> !c.termId().equals(termId))
                        .map(c -> Map.entry(c, dot(q, c.embedding())))
                        .sorted(Comparator.comparing((Map.Entry<CachedTerm, Double> e) -> -e.getValue())
                                .thenComparing(e -> e.getKey().termId()))
                        .limit(TOP_N)
                        .forEach(e -> {
                            Map<String, Object> c = new LinkedHashMap<>();
                            c.put("termId", e.getKey().termId());
                            c.put("termName", e.getKey().termName());
                            c.put("abbr", null);
                            c.put("score", e.getValue());
                            cands.add(c);
                            candIds.add(e.getKey().termId());
                        });
            }
            m.put("candidates", cands);
            out.add(m);
        }
        // 캐시에는 약어가 없다 — 후보 용어 약어만 한 번에 읽는다
        if (!candIds.isEmpty()) {
            Map<Long, String> abbrs = new HashMap<>();
            for (MdmTerm term : termRepository.findAllById(candIds)) {
                abbrs.put(term.getTermId(), term.getEngAbbr());
            }
            for (Map<String, Object> m : out) {
                @SuppressWarnings("unchecked")
                List<Map<String, Object>> cands = (List<Map<String, Object>>) m.get("candidates");
                cands.forEach(c -> c.put("abbr", abbrs.get((Long) c.get("termId"))));
            }
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("tokens", out);
        result.put("encoderEnabled", enabled);
        result.put("model", enabled ? encoder.modelId() : null);
        return result;
    }

    /** 확인함 대상 벡터 — 인코딩 입력 글 → 벡터. 같은 확정 값이면 다시 인코딩하지 않는다. 넘치면 비운다. */
    private final Map<String, float[]> peerVectors = new java.util.concurrent.ConcurrentHashMap<>();
    private static final int PEER_CACHE_MAX = 5000;

    /**
     * 확인함 대상(등록 전 용어, 2026-12-22)과 낱말의 유사도 — 용어와 같은 계산(입력 {@link TermWriter#buildEncodingInput}(용어명, 영문명),
     * 내적). 대표가 될 수 있는 대상만({@link LgcCandRules.Peer#repCapable}). 인코더가 꺼지면 빈 목록.
     *
     * @return {@code [{candId, word, termName, abbr, score}]} 점수 높은 순 최대 {@code top}
     */
    public List<Map<String, Object>> scorePeers(String word, List<LgcCandRules.Peer> peers, int top) {
        if (!encoder.isEnabled() || !scorable(word) || peers == null || peers.isEmpty()) {
            return List.of();
        }
        float[] q = encoder.encode(TermWriter.buildEncodingInput(word.trim(), null));
        if (peerVectors.size() > PEER_CACHE_MAX) {
            peerVectors.clear();
        }
        List<Map<String, Object>> out = new ArrayList<>();
        for (LgcCandRules.Peer p : peers) {
            if (!p.repCapable()) {
                continue;
            }
            String input = TermWriter.buildEncodingInput(p.termName(), p.engName());
            float[] v = peerVectors.computeIfAbsent(input, encoder::encode);
            if (v == null) {
                continue;
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("candId", p.candId());
            m.put("word", p.word());
            m.put("termName", p.termName());
            m.put("abbr", p.engAbbr());
            m.put("score", dot(q, v));
            out.add(m);
        }
        out.sort(Comparator.comparing((Map<String, Object> m) -> -((Double) m.get("score"))).thenComparing(m -> (Long) m.get("candId")));
        return out.size() > top ? new ArrayList<>(out.subList(0, top)) : out;
    }

    private static String surface(Map<?, ?> t) {
        Object s = t.get("surface");
        return s == null ? null : s.toString();
    }

    /** 점수를 낼 낱말 — 비지 않고 숫자만이 아닌 것. */
    static boolean scorable(String surface) {
        return surface != null && !surface.isBlank() && !LgcSplitResult.isNumeric(surface.trim());
    }

    private static double dot(float[] a, float[] b) {
        double s = 0;
        int n = Math.min(a.length, b.length);
        for (int i = 0; i < n; i++) {
            s += (double) a[i] * b[i];
        }
        return s;
    }
}
