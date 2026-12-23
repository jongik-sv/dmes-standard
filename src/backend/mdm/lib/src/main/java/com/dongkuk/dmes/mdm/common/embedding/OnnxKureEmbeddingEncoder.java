package com.dongkuk.dmes.mdm.common.embedding;

import ai.djl.huggingface.tokenizers.Encoding;
import ai.djl.huggingface.tokenizers.HuggingFaceTokenizer;
import ai.onnxruntime.NodeInfo;
import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;
import ai.onnxruntime.TensorInfo;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.Map;
import java.util.concurrent.locks.ReentrantReadWriteLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * KURE-v1·KURE-v3 ONNX INT8 실 구현 — poc/mdm-embedding-bench 의 {@code KureEncoder} 를 이식했다(design.md §3.3).
 * {@code mdm.embedding.encoder=onnx} 로만 활성화되고 testAll 은 이 값을 절대 켜지 않는다(I13).
 *
 * <p>모델은 {@code mdm.embedding.model-dir} 폴더로 고른다. v1 인지 v3 인지는 설정으로 받지 않고 {@code model.onnx} 의 출력을 보고
 * 정한다({@link Kind#of}) — 설정과 파일이 어긋나 엉뚱한 풀링으로 벡터를 만드는 일이 없다. 두 모델 다 1,024차원 L2 정규화 벡터를 낸다.
 *
 * <ul>
 *   <li>KURE-v1 — CLS(첫 토큰), 접두어 없음.</li>
 *   <li>KURE-v3 — 그래프가 평균 풀링까지 한 2,048차원에서 앞 1,024차원을 잘라 다시 정규화한다. 입력 앞에 {@code "query: "} 를 붙인다.
 *       붙이지 않으면 결과가 무너진다(별칭 72개 중 1위 0개). 용어끼리 비교라 저장·질의 양쪽에 같은 접두어를 쓴다.</li>
 * </ul>
 *
 * <p>인코딩 입력 문자열은 호출부({@code TermWriter.buildEncodingInput})가 {@code "{표기} ({영문명})"} 형식으로 조합해서 넘긴다.
 *
 * <p>{@code modelId()} 는 실제 로드한 {@code model.onnx} 파일의 sha256 앞 8자로 만든다(하드코딩 금지, I9)
 * — {@code "KURE-v1/int8-{sha8}/cls-l2/in2"}, {@code "KURE-v3/int8-{sha8}/mean-l2-1024/in2-query"}. {@code in2} 는 입력 형식 버전이다. 2026-12-17 입력에서 정의를 빼며
 * {@code in1 → in2} 로 올렸다(결정 7) — 옛 {@code in1} 벡터는 재인코딩 배치(I11)가 다시 만든다.
 *
 * <p>로컬은 {@code be-run.sh} 가 모델 파일이 있으면 켠다(환경 변수 {@code MDM_EMBEDDING_ENCODER=onnx}). 운영 기본은 꺼짐(none)이다.
 * 켜면 mdm 프로세스 RSS 가 KURE-v1 약 1.3 GB, KURE-v3 약 2-2.6 GB 늘어난다(대부분 JVM 힙 밖 ONNX 네이티브).
 */
@Component
@ConditionalOnProperty(name = "mdm.embedding.encoder", havingValue = "onnx")
public class OnnxKureEmbeddingEncoder implements TermEmbeddingEncoder, AutoCloseable {

    private static final Logger log = LoggerFactory.getLogger(OnnxKureEmbeddingEncoder.class);
    private static final int DIM = 1024;
    /** 인코딩 입력 형식 버전 — {@code in2} = {@code "{표기} ({영문명})"}(결정 7). 형식을 바꾸면 올려 I11 재인코딩 대상이 되게 한다. */
    static final String INPUT_FORMAT = "in2";

    /** 모델마다 다른 것 — 이름, 입력 접두어, {@code EMBEDDING_MODEL} 의 풀링·입력 형식 표기, 점수 기준. */
    enum Kind {
        KURE_V1("KURE-v1", "", "cls-l2", INPUT_FORMAT, ScoreGuide.KURE_V1),
        KURE_V3("KURE-v3", "query: ", "mean-l2-" + DIM, INPUT_FORMAT + "-query", ScoreGuide.KURE_V3);

        private final String label;
        private final String prefix;
        private final String pooling;
        private final String inputFormat;
        private final ScoreGuide guide;

        Kind(String label, String prefix, String pooling, String inputFormat, ScoreGuide guide) {
            this.label = label;
            this.prefix = prefix;
            this.pooling = pooling;
            this.inputFormat = inputFormat;
            this.guide = guide;
        }

        /**
         * 그래프의 첫 출력으로 모델을 가린다. {@code last_hidden_state [배치, 토큰, 1024]} = v1,
         * {@code sentence_embedding [배치, 2048]} = v3.
         *
         * @throws IllegalStateException 아는 모양이 아닐 때 — 모르는 모델로 벡터를 만들지 않는다
         */
        static Kind of(String outputName, long[] shape) {
            if ("last_hidden_state".equals(outputName) && shape.length == 3 && shape[2] == DIM) {
                return KURE_V1;
            }
            if ("sentence_embedding".equals(outputName) && shape.length == 2 && shape[1] == 2 * DIM) {
                return KURE_V3;
            }
            throw new IllegalStateException("KURE-v1·KURE-v3 가 아닌 모델이다 — 출력 " + outputName + Arrays.toString(shape));
        }

        String modelId(String sha8) {
            return label + "/int8-" + sha8 + "/" + pooling + "/" + inputFormat;
        }

        String input(String text) {
            return prefix + text;
        }
    }

    private final OrtEnvironment env;
    private final OrtSession session;
    private final HuggingFaceTokenizer tokenizer;
    private final boolean hasTokenTypeIds;
    private final Kind kind;
    private final String modelId;
    /**
     * 인코딩(읽기 잠금, 여럿이 함께)과 닫기(쓰기 잠금)를 겹치지 않게 한다. 서버를 끌 때 뒤에서 도는 인코딩이 끝나기 전에 세션을 닫으면
     * onnxruntime 이 이미 푼 메모리를 읽어 JVM 이 SIGSEGV 로 죽는다(2026-12-22·23 hs_err 3건).
     */
    private final ReentrantReadWriteLock lifecycle = new ReentrantReadWriteLock();
    private boolean closed;

    /** 스프링 빈 생성자. public 생성자가 둘이라 이 생성자를 지정해야 빈을 만들 수 있다. */
    @Autowired
    public OnnxKureEmbeddingEncoder(@Value("${mdm.embedding.model-dir:}") String modelDirProperty,
                                    @Value("${mdm.embedding.threads:1}") int threads) {
        this(resolveModelDir(modelDirProperty), Math.max(1, threads));
    }

    /** 순수 JUnit 테스트({@code OnnxKureEmbeddingEncoderManualTest})가 스프링 컨텍스트 없이 직접 호출하는 생성자. */
    public OnnxKureEmbeddingEncoder(Path modelDir, int intraOpThreads) {
        try {
            this.env = OrtEnvironment.getEnvironment();
            OrtSession.SessionOptions opts = new OrtSession.SessionOptions();
            opts.setIntraOpNumThreads(intraOpThreads);
            opts.setInterOpNumThreads(1);
            opts.setExecutionMode(OrtSession.SessionOptions.ExecutionMode.SEQUENTIAL);
            opts.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
            Path modelFile = modelDir.resolve("model.onnx");
            this.session = env.createSession(modelFile.toString(), opts);
            Map.Entry<String, NodeInfo> output = session.getOutputInfo().entrySet().iterator().next();
            this.kind = Kind.of(output.getKey(), output.getValue().getInfo() instanceof TensorInfo t ? t.getShape() : new long[0]);
            this.hasTokenTypeIds = session.getInputNames().contains("token_type_ids");
            this.tokenizer = HuggingFaceTokenizer.builder()
                    .optTokenizerPath(modelDir.resolve("tokenizer.json"))
                    .optAddSpecialTokens(true)
                    .optPadding(false)
                    .optTruncation(true)
                    .optMaxLength(2048)
                    .build();
            this.modelId = kind.modelId(sha256Prefix8(modelFile));
            log.info("[OnnxKureEmbeddingEncoder] 모델 적재 — modelDir={} modelId={} threads={}", modelDir, modelId, intraOpThreads);
        } catch (OrtException | IOException e) {
            throw new IllegalStateException(
                    "OnnxKureEmbeddingEncoder 초기화 실패 — modelDir=" + modelDir
                            + "(model.onnx·tokenizer.json 이 있는지 확인)", e);
        }
    }

    private static Path resolveModelDir(String modelDirProperty) {
        if (modelDirProperty == null || modelDirProperty.isBlank()) {
            throw new IllegalStateException(
                    "mdm.embedding.encoder=onnx 인데 mdm.embedding.model-dir 이 비어 있다 — 모델 경로를 지정해야 한다.");
        }
        return Path.of(modelDirProperty);
    }

    @Override
    public boolean isEnabled() {
        return true;
    }

    @Override
    public float[] encode(String text) {
        lifecycle.readLock().lock();
        try {
            if (closed) {
                throw new IllegalStateException("인코더가 닫혔다 — 서버가 꺼지는 중이다");
            }
            Encoding enc = tokenizer.encode(kind.input(text == null ? "" : text));
            long[] ids = enc.getIds();
            long[] mask = enc.getAttentionMask();
            int len = ids.length;
            long[][] idsBatch = { ids };
            long[][] maskBatch = { mask };
            try (OnnxTensor tIds = OnnxTensor.createTensor(env, idsBatch);
                 OnnxTensor tMask = OnnxTensor.createTensor(env, maskBatch)) {
                Map<String, OnnxTensor> in = hasTokenTypeIds
                        ? Map.of("input_ids", tIds, "attention_mask", tMask,
                                "token_type_ids", OnnxTensor.createTensor(env, new long[][] { new long[len] }))
                        : Map.of("input_ids", tIds, "attention_mask", tMask);
                try (OrtSession.Result r = session.run(in)) {
                    Object out = r.get(0).getValue();
                    float[] pooled = kind == Kind.KURE_V1
                            ? ((float[][][]) out)[0][0]  // last_hidden_state [1, len, 1024] 의 CLS
                            : ((float[][]) out)[0];      // sentence_embedding [1, 2048]
                    return firstDimsNormalized(pooled);
                }
            }
        } catch (OrtException e) {
            throw new IllegalStateException("ONNX 인코딩 실패: " + e.getMessage(), e);
        } finally {
            lifecycle.readLock().unlock();
        }
    }

    @Override
    public String modelId() {
        return modelId;
    }

    @Override
    public ScoreGuide scoreGuide() {
        return kind.guide;
    }

    /** 앞 1,024차원만 남겨 L2 정규화한다. 자른 벡터는 노름이 1이 아니므로 반드시 자른 뒤에 정규화한다. */
    static float[] firstDimsNormalized(float[] pooled) {
        return l2Normalize(Arrays.copyOf(pooled, DIM));
    }

    private static float[] l2Normalize(float[] v) {
        double s = 0;
        for (float x : v) {
            s += (double) x * x;
        }
        float inv = (float) (1.0 / Math.sqrt(s));
        for (int i = 0; i < v.length; i++) {
            v[i] *= inv;
        }
        return v;
    }

    private static String sha256Prefix8(Path file) {
        try (InputStream in = Files.newInputStream(file)) {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) {
                digest.update(buf, 0, n);
            }
            String hex = HexFormat.of().formatHex(digest.digest());
            return hex.substring(0, 8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 알고리즘을 찾을 수 없다", e);
        }
    }

    /** 돌고 있는 인코딩이 끝나기를 기다렸다가 닫는다. 그 뒤의 인코딩은 {@link IllegalStateException} 이다. */
    @Override
    public void close() throws OrtException {
        lifecycle.writeLock().lock();
        try {
            if (closed) {
                return;
            }
            closed = true;
            session.close();
            tokenizer.close();
        } finally {
            lifecycle.writeLock().unlock();
        }
    }
}
