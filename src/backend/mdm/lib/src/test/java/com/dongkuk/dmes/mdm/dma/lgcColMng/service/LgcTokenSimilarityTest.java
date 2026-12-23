package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.mdm.common.embedding.TermEmbeddingEncoder;
import com.dongkuk.dmes.mdm.dma.support.TermRecommendationCache;
import com.dongkuk.dmes.mdm.dma.support.TermRecommendationCache.CachedTerm;
import com.dongkuk.dmes.mdm.entity.MdmTerm;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** 분해 낱말 의미 유사도 — 가짜 인코더(낱말 → 고정 벡터)로 용어 관리 2차 점수와 같은 계산(내적)인지 본다. */
class LgcTokenSimilarityTest {

    /** 2차원 가짜 벡터 — 각도로 유사도가 정해진다. */
    private static final Map<String, float[]> VEC = Map.of(
            "코일", new float[] {1f, 0f},
            "편차", new float[] {0.6f, 0.8f});

    private final List<String> encoded = new ArrayList<>();
    private TermRecommendationCache cache;
    private MdmTermRepository termRepository;

    private final TermEmbeddingEncoder on = new TermEmbeddingEncoder() {
        @Override
        public boolean isEnabled() {
            return true;
        }

        @Override
        public float[] encode(String text) {
            encoded.add(text);
            return VEC.getOrDefault(text, new float[] {0f, 1f});
        }

        @Override
        public String modelId() {
            return "fake-kure";
        }
    };

    @BeforeEach
    void setUp() {
        cache = mock(TermRecommendationCache.class);
        termRepository = mock(MdmTermRepository.class);
        CachedTerm coil = cached(1L, "코일", new float[] {1f, 0f});
        CachedTerm dev = cached(2L, "편차량", new float[] {0f, 1f});
        CachedTerm thk = cached(3L, "두께", new float[] {0.8f, 0.6f});
        CachedTerm noVec = cached(4L, "벡터없음", null);
        when(cache.values()).thenReturn(List.of(coil, dev, thk, noVec));
        when(cache.get(1L)).thenReturn(coil);
        List<MdmTerm> terms = List.of(term(2L, "DEV"), term(3L, "THK"), term(1L, "COIL"));
        when(termRepository.findAllById(any())).thenReturn(terms);
    }

    private static CachedTerm cached(long id, String name, float[] v) {
        return new CachedTerm(id, name, 1, null, List.of(), List.of(), List.of(), v);
    }

    private static MdmTerm term(long id, String abbr) {
        MdmTerm t = mock(MdmTerm.class);
        when(t.getTermId()).thenReturn(id);
        when(t.getEngAbbr()).thenReturn(abbr);
        return t;
    }

    private static Map<String, Object> token(int seq, String surface, String status, Long termId) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("seq", seq);
        m.put("surface", surface);
        m.put("status", status);
        m.put("termId", termId);
        m.put("termName", termId == null ? null : surface);
        m.put("abbr", termId == null ? null : "COIL");
        return m;
    }

    @Test
    void 고른_용어_점수와_고른_용어를_뺀_상위_후보를_낸다() {
        LgcTokenSimilarity sim = new LgcTokenSimilarity(cache, on, termRepository);

        Map<String, Object> out = sim.score(List.of(token(1, "코일", "MATCHED", 1L), token(2, "편차", "UNKNOWN", null),
                token(3, "2", "UNKNOWN", null), token(4, "코일", "MATCHED", 1L)));

        assertEquals(true, out.get("encoderEnabled"));
        assertEquals("fake-kure", out.get("model"));
        assertEquals(0.80, ((Map<?, ?>) out.get("scoreGuide")).get("wordSame"), "화면은 이 기준으로 진하게·추천을 정한다");
        assertEquals(List.of("코일", "편차"), encoded, "같은 낱말은 한 번, 숫자만인 낱말은 인코딩하지 않는다");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> tokens = (List<Map<String, Object>>) out.get("tokens");
        Map<String, Object> coil = tokens.get(0);
        assertEquals(1.0, (Double) coil.get("matchScore"), 1e-6);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> coilCands = (List<Map<String, Object>>) coil.get("candidates");
        assertEquals(List.of(3L, 2L), coilCands.stream().map(c -> c.get("termId")).toList(), "고른 용어(1)와 벡터 없는 용어는 뺀다");
        assertEquals(0.8, (Double) coilCands.get(0).get("score"), 1e-6);
        assertEquals("THK", coilCands.get(0).get("abbr"));

        Map<String, Object> dev = tokens.get(1);
        assertNull(dev.get("matchScore"), "모르는 낱말은 고른 용어 점수가 없다");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> devCands = (List<Map<String, Object>>) dev.get("candidates");
        assertEquals(List.of(3L, 2L, 1L), devCands.stream().map(c -> c.get("termId")).toList());
        assertEquals(0.96, (Double) devCands.get(0).get("score"), 1e-6);

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> top1 = (List<Map<String, Object>>) sim.score(List.of(token(1, "편차", "UNKNOWN", null)), 1).get("tokens");
        assertEquals(1, ((List<?>) top1.get(0).get("candidates")).size(), "후보 수를 따로 정할 수 있다(유추 입력)");

        assertTrue(((List<?>) tokens.get(2).get("candidates")).isEmpty(), "숫자만인 낱말은 빈 목록");
        assertNull(tokens.get(2).get("matchScore"));
    }

    @Test
    void 인코더가_꺼져_있으면_점수_없이_토큰만_돌려준다() {
        TermEmbeddingEncoder off = mock(TermEmbeddingEncoder.class);
        when(off.isEnabled()).thenReturn(false);
        LgcTokenSimilarity sim = new LgcTokenSimilarity(cache, off, termRepository);

        Map<String, Object> out = sim.score(List.of(token(1, "코일", "MATCHED", 1L)));

        assertEquals(false, out.get("encoderEnabled"));
        assertNull(out.get("model"));
        assertNull(out.get("scoreGuide"));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> tokens = (List<Map<String, Object>>) out.get("tokens");
        assertNull(tokens.get(0).get("matchScore"));
        assertTrue(((List<?>) tokens.get(0).get("candidates")).isEmpty());
        verify(off, never()).encode(any());
        verify(termRepository, never()).findAllById(any());
        assertFalse(LgcTokenSimilarity.scorable("123"));
    }
}
