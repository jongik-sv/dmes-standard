package com.dongkuk.dmes.mdm.dma.support;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.mdm.common.embedding.TermEmbeddingEncoder;
import com.dongkuk.dmes.mdm.common.embedding.TermEmbeddingRepository;
import com.dongkuk.dmes.mdm.entity.MdmTerm;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

/**
 * 추천 캐시는 지금 인코더의 모델 값({@code EMBEDDING_MODEL})으로 만든 벡터만 싣는다(term-embedding.md §6 규칙 3).
 * 입력 형식을 바꿔 모델 값이 {@code in1 → in2} 로 바뀌면, 재인코딩 배치가 끝나기 전의 옛 벡터는 2차 추천에 섞이지 않는다.
 */
class TermRecommendationCacheModelTest {

    private MdmTermRepository repo;
    private TermEmbeddingRepository embeddings;
    private TermEmbeddingEncoder encoder;
    private TermRecommendationCache cache;
    private final float[] vector = { 1f, 0f };

    @BeforeEach
    void setUp() {
        repo = mock(MdmTermRepository.class);
        embeddings = mock(TermEmbeddingRepository.class);
        encoder = mock(TermEmbeddingEncoder.class);
        cache = new TermRecommendationCache(repo, embeddings, encoder);
        MdmTerm t = new MdmTerm("유형", 1, "");
        ReflectionTestUtils.setField(t, "termId", 1L);
        when(repo.findAll()).thenReturn(List.of(t));
        when(repo.findById(1L)).thenReturn(Optional.of(t));
    }

    @Test
    void 인코더가_켜져_있으면_지금_모델_값의_벡터만_읽는다() {
        when(encoder.isEnabled()).thenReturn(true);
        when(encoder.modelId()).thenReturn("KURE-v1/int8-x/cls-l2/in2");
        when(embeddings.loadAllEmbeddings("KURE-v1/int8-x/cls-l2/in2")).thenReturn(Map.of(1L, vector));
        when(embeddings.findEmbedding(1L, "KURE-v1/int8-x/cls-l2/in2")).thenReturn(Optional.of(vector));

        cache.reloadAll();
        assertArrayEquals(vector, cache.get(1L).embedding());

        cache.refresh(1L);
        assertArrayEquals(vector, cache.get(1L).embedding());
    }

    @Test
    void 인코더가_꺼져_있으면_벡터를_읽지_않는다() {
        when(encoder.isEnabled()).thenReturn(false);

        cache.reloadAll();
        cache.refresh(1L);

        assertNull(cache.get(1L).embedding());
        verify(embeddings, never()).loadAllEmbeddings(anyString());
        verify(embeddings, never()).findEmbedding(anyLong(), anyString());
        verify(encoder, never()).modelId();
    }
}
