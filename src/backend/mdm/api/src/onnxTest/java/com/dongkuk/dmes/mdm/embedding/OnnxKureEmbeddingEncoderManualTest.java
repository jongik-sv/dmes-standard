package com.dongkuk.dmes.mdm.embedding;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.mdm.common.embedding.OnnxKureEmbeddingEncoder;
import com.dongkuk.dmes.mdm.common.embedding.TermEmbeddingCodec;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * TSK-04-02 design.md §3.3 — 수동 게이트 전용. 실제 ONNX 모델 파일로 단건 인코딩 p50/p95, {@code recommend}
 * 1만 건 p50/p95 를 재측정하고 로그에 남긴다.
 *
 * <p><b>스프링 컨텍스트를 띄우지 않는다</b> — {@code OnnxKureEmbeddingEncoder} 를 {@code new} 로 직접
 * 만든다. 모델 경로가 없을 때 스프링 빈 생성 자체가 실패하면 SKIPPED 대신 빨강이 나기 때문이다(design.md
 * §3.3). 모델 파일 유무 확인은 {@code @BeforeAll}에서 {@code Assumptions.assumeTrue}로 한다 — 없으면
 * 이후 전부 스킵.
 */
class OnnxKureEmbeddingEncoderManualTest {

    private static Path modelDir;
    private static OnnxKureEmbeddingEncoder encoder;

    @BeforeAll
    static void setUp() {
        String dirProp = System.getProperty("mdm.embedding.model-dir", "");
        Assumptions.assumeTrue(!dirProp.isBlank(), "MDM_EMBEDDING_MODEL_DIR 미지정 — 스킵");
        modelDir = Path.of(dirProp);
        boolean hasModel = Files.isRegularFile(modelDir.resolve("model.onnx"));
        boolean hasTokenizer = Files.isRegularFile(modelDir.resolve("tokenizer.json"));
        Assumptions.assumeTrue(hasModel && hasTokenizer,
                "model.onnx/tokenizer.json 이 " + modelDir + " 에 없다 — 스킵");
        encoder = new OnnxKureEmbeddingEncoder(modelDir, 1);
    }

    @AfterAll
    static void tearDown() throws Exception {
        if (encoder != null) {
            encoder.close();
        }
    }

    @Test
    void 단건_인코딩이_1024차원_L2정규화_벡터를_낸다() {
        float[] v = encoder.encode("코일 (Coil)"); // 입력 형식 in2 = "{표기} ({영문명})"
        assertEquals(1024, v.length);
        TermEmbeddingCodec.assertL2Normalized(v); // 통과하면 예외 없음
    }

    @Test
    void modelId_는_실제_파일_sha256_에서_계산된다() {
        String id = encoder.modelId();
        assertTrue(id.matches("^(KURE-v1/int8-[0-9a-f]{8}/cls-l2/in2|KURE-v3/int8-[0-9a-f]{8}/mean-l2-1024/in2-query)$"), "modelId=" + id);
    }

    /**
     * 파이썬(onnxruntime + tokenizers)으로 같은 파일을 돌린 점수와 맞는지 — 토크나이저·접두어·풀링·차원 자르기가 하나라도 다르면 어긋난다
     * (2026-12-23, v1 {@code int8-1808718e}, v3 {@code int8-3e672325}).
     */
    @Test
    void 파이썬으로_잰_점수와_같다() {
        boolean v3 = encoder.modelId().startsWith("KURE-v3");
        assertEquals(v3 ? 0.6593 : 0.7749, cosine("작업자 (Worker)", "근로자 (Employee)"), 0.002);
        assertEquals(v3 ? 0.9412 : 0.8961, cosine("작업자", "작업자 (Worker)"), 0.002);
        assertEquals(v3 ? 0.0881 : 0.5435, cosine("코일 (Coil)", "수량 (Quantity)"), 0.002);
    }

    /**
     * 서버를 끄는 동안 다른 스레드가 인코딩 중이어도 JVM 이 죽지 않는다 — 계산 중에 세션을 닫으면 onnxruntime 이 이미 푼 메모리를 읽어
     * SIGSEGV 로 끝난다(2026-12-22·23 mdm hs_err 3건, 참고 사전 준비 스레드 {@code lgc-ref-kure-warm}).
     */
    @Test
    void 인코딩_중에_닫아도_죽지_않고_뒤의_인코딩은_거절한다() throws Exception {
        for (int round = 0; round < 5; round++) {
            OnnxKureEmbeddingEncoder own = new OnnxKureEmbeddingEncoder(modelDir, 1);
            java.util.concurrent.atomic.AtomicInteger done = new java.util.concurrent.atomic.AtomicInteger();
            java.util.concurrent.atomic.AtomicReference<Throwable> stopped = new java.util.concurrent.atomic.AtomicReference<>();
            Thread worker = new Thread(() -> {
                try {
                    while (true) {
                        own.encode("참고 사전 준비 " + done.get() + " (Reference Dictionary Warm Up)");
                        done.incrementAndGet();
                    }
                } catch (Throwable t) {
                    stopped.set(t);
                }
            });
            worker.start();
            while (done.get() < 3) {
                Thread.sleep(1);
            }
            Thread.sleep(3L * round);
            own.close();
            worker.join(10_000);
            assertTrue(!worker.isAlive(), "닫은 뒤에도 인코딩이 이어진다");
            assertTrue(stopped.get() instanceof IllegalStateException, "닫힌 뒤 예외=" + stopped.get());
            own.close(); // 두 번 닫아도 된다
        }
    }

    private static double cosine(String a, String b) {
        float[] x = encoder.encode(a);
        float[] y = encoder.encode(b);
        double s = 0;
        for (int i = 0; i < x.length; i++) {
            s += (double) x[i] * y[i];
        }
        System.out.printf("[onnxEmbeddingManualTest] %s · %s = %.4f%n", a, b, s);
        return s;
    }

    @Test
    void 단건_인코딩_p50_p95_를_측정해_로그에_남긴다() {
        int warmup = 3;
        int trials = 20;
        for (int i = 0; i < warmup; i++) {
            encoder.encode("워밍업" + i + " (Warmup)");
        }
        long[] samples = new long[trials];
        for (int i = 0; i < trials; i++) {
            long start = System.nanoTime();
            encoder.encode("코일-" + i + " (Coil)");
            samples[i] = System.nanoTime() - start;
        }
        java.util.Arrays.sort(samples);
        double p50Ms = samples[trials / 2] / 1_000_000.0;
        double p95Ms = samples[(int) (trials * 0.95)] / 1_000_000.0;
        System.out.printf("[onnxEmbeddingManualTest] 단건 인코딩 p50=%.2fms p95=%.2fms (n=%d)%n", p50Ms, p95Ms, trials);
    }
}
