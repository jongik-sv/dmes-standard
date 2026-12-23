package com.dongkuk.dmes.mdm.common.embedding;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.dongkuk.dmes.mdm.common.embedding.OnnxKureEmbeddingEncoder.Kind;
import org.junit.jupiter.api.Test;

/** KURE-v1·v3 를 파일 출력으로 가리고 모델마다 다른 처리를 하는지 — 모델 파일 없이 본다. */
class OnnxKureKindTest {

    @Test
    void 출력_모양으로_v1과_v3를_가린다() {
        assertEquals(Kind.KURE_V1, Kind.of("last_hidden_state", new long[] { -1, -1, 1024 }));
        assertEquals(Kind.KURE_V3, Kind.of("sentence_embedding", new long[] { -1, 2048 }));
    }

    @Test
    void 모르는_모델은_거절한다() {
        assertThrows(IllegalStateException.class, () -> Kind.of("last_hidden_state", new long[] { -1, -1, 768 }));
        assertThrows(IllegalStateException.class, () -> Kind.of("sentence_embedding", new long[] { -1, 1024 }));
        assertThrows(IllegalStateException.class, () -> Kind.of("logits", new long[0]));
    }

    @Test
    void v1_모델값은_전과_똑같아야_저장된_벡터가_그대로_쓰인다() {
        assertEquals("KURE-v1/int8-1808718e/cls-l2/in2", Kind.KURE_V1.modelId("1808718e"));
        assertEquals("KURE-v3/int8-3e672325/mean-l2-1024/in2-query", Kind.KURE_V3.modelId("3e672325"));
    }

    @Test
    void v3만_입력_앞에_query를_붙인다() {
        assertEquals("작업자 (Worker)", Kind.KURE_V1.input("작업자 (Worker)"));
        assertEquals("query: 작업자 (Worker)", Kind.KURE_V3.input("작업자 (Worker)"));
    }

    @Test
    void 앞_1024차원을_자른_뒤에_정규화한다() {
        float[] pooled = new float[2048];
        pooled[0] = 3f;
        pooled[1] = 4f;
        pooled[2000] = 100f; // 잘려 나가야 한다
        float[] v = OnnxKureEmbeddingEncoder.firstDimsNormalized(pooled);
        assertEquals(1024, v.length);
        assertEquals(0.6f, v[0], 1e-6);
        assertEquals(0.8f, v[1], 1e-6);
        TermEmbeddingCodec.assertL2Normalized(v);
        assertEquals(3f, pooled[0], "모델 출력 배열은 바꾸지 않는다");
    }

    @Test
    void 점수_기준은_모델마다_다르고_꺼지면_없다() {
        assertNotEquals(ScoreGuide.KURE_V1, ScoreGuide.KURE_V3);
        assertNull(ScoreGuide.of(new NoopTermEmbeddingEncoder()));
        assertEquals(0.80, ScoreGuide.of(new DeterministicHashTermEmbeddingEncoder()).get("wordSame"));
    }
}
