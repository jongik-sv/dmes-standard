package com.dongkuk.dmes.mdm.dma.lgcColMng.infer;

import com.dongkuk.dmes.mcm.widget.chat.llm.LlmException;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmReply;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmTimeoutException;
import com.dongkuk.dmes.mdm.common.llm.MdmLlm;
import com.dongkuk.dmes.mdm.common.llm.MdmLlmModels;
import com.dongkuk.dmes.mdm.common.llm.MdmLlmProperties;
import com.dongkuk.dmes.mdm.common.security.MdmStdAdminGuard;
import com.dongkuk.dmes.mdm.common.support.MdmClockConfig;
import com.dongkuk.dmes.mdm.common.support.MdmErrors;
import com.dongkuk.dmes.mdm.common.support.MdmTemporalBinder;
import com.dongkuk.dmes.mdm.contract.common.AuditStamp;
import com.dongkuk.dmes.mdm.contract.common.MdmCheckIssue;
import com.dongkuk.dmes.mdm.contract.common.MdmErrorCode;
import com.dongkuk.dmes.mdm.contract.common.MdmNativeAuditSupport;
import com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcCandRules;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 용어 대상 내용 유추(LLM) 실행기 — 설계 2026-12-21-legacy-column-migration §9.2.
 *
 * <p>OASIS 동작({@link #start}·{@link #status}·{@link #stop})은 바로 끝난다. LLM 호출은 이 서비스가 가진 실행기에서 돈다 — mdm 은
 * OASIS 동작마다 트랜잭션을 열고 연결을 잡으므로, 동작 안에서 LLM 을 기다리면 그동안 연결 1개를 쥔다.
 *
 * <ul>
 *   <li>낱말 {@code batch-size} 개씩: 짧은 읽기 트랜잭션(입력 모으기) → 연결 놓음 → LLM 호출 → 짧은 쓰기 트랜잭션({@code AI_JSON}, 유추 전 →
 *       유추됨, {@code INFER_ERR} 비움). LLM 을 기다리는 동안 트랜잭션·연결이 없다.</li>
 *   <li>묶음은 {@code concurrency} 개까지 동시에 부른다(2026-12-22, 기본 1). 호출 제한·과부하(HTTP 429·503·529)는 잠시 쉬고 다시 부른다
 *       ({@link #RETRY_WAIT_MS}).</li>
 *   <li>실패는 낱말 단위로 남긴다: 묶음 호출이 시간 초과·연결 실패·답 잘림·JSON 깨짐이면 그 묶음 낱말마다 {@code INFER_ERR}, 답에 빠진 낱말은 그
 *       낱말만 {@code INFER_ERR}. 상태는 유추 전 그대로 두고 다음 묶음으로 넘어간다. 항목 칸 검사 실패는 그 칸만 비우고 {@code checks} 에 남긴다.</li>
 *   <li>작업은 하나만 돈다. 도는 중에 다시 시작하면 같은 작업 뒤에 붙는다(이미 줄에 있는 대상은 다시 넣지 않는다). 멈춤은 남은 줄을 비운다 —
 *       지금 부르는 묶음들은 끝까지 간다.</li>
 *   <li>진행은 메모리에만 둔다. 서버를 다시 켜면 작업은 사라지고 남은 낱말은 유추 전이라 다시 시작하면 된다.</li>
 *   <li>감사 칸은 시작한 사람 값이다 — 실행기 스레드에는 요청 문맥이 없어 시작 때 잡아 둔다.</li>
 *   <li>모델 고르기(2026-12-21): 줄의 대상마다 시작 때 고른 모델 ID 를 같이 둔다. 묶음은 같은 모델의 잇단 대상만 모은다(한 묶음에 두 모델을
 *       섞지 않는다). {@code AI_JSON.model} 은 실제로 부른 모델 이름이다.</li>
 *   <li>사람 힌트(2026-12-21): 유추 입력은 묶음을 부를 때 읽은 {@code HINT} 다. {@code start} 의 {@code hint} 는 줄에 넣기 전에 별도
 *       트랜잭션(REQUIRES_NEW)으로 먼저 커밋한다 — 동작 트랜잭션 안에서 쓰면 실행기 스레드가 커밋 전 값을 읽을 수 있다.
 *       {@code AI_JSON.hint} 는 그 유추에 실제로 넣은 힌트다.</li>
 * </ul>
 */
@Service
public class LgcInferService {

    private static final Logger log = LoggerFactory.getLogger(LgcInferService.class);
    /** {@code INFER_ERR} 칸 길이({@code VARCHAR2(1000 CHAR)}). */
    static final int ERR_MAX = 1000;
    /** {@code HINT} 칸 길이({@code VARCHAR2(1000 CHAR)}). */
    public static final int HINT_MAX = 1000;
    /** 동시에 부르는 묶음 수 상한. */
    static final int MAX_CONCURRENCY = 20;
    /** 호출 제한·과부하 때 다시 부르기 전 쉬는 시간 — 다 쓰면 실패로 남긴다. */
    static final long[] RETRY_WAIT_MS = {3_000, 10_000, 30_000};
    private static final java.util.regex.Pattern RETRYABLE = java.util.regex.Pattern.compile("HTTP (429|503|529)\\b");
    static final String ERR_MISSING = "답에 이 낱말이 없습니다";
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final DateTimeFormatter AT = DateTimeFormatter.ofPattern(MdmTemporalBinder.TEXT_PATTERN);

    private final MdmLlm llm;
    private final MdmLlmModels models;
    private final LgcInferStore store;
    private final TransactionTemplate readTx;
    private final TransactionTemplate writeTx;
    /** {@code start} 의 힌트 저장 — 동작 트랜잭션과 따로 바로 커밋한다. */
    private final TransactionTemplate hintTx;
    private final MdmStdAdminGuard guard;
    private final MdmNativeAuditSupport audit;
    private final Clock clock;
    private final ExecutorService executor;
    /** 동시에 부르는 묶음 수. */
    private final int concurrency;
    private final long[] retryWaitMs;

    private final Object lock = new Object();
    /** 기다리는 대상(순서대로). */
    private final Deque<Item> queue = new ArrayDeque<>();
    /** 줄에 있거나 지금 처리 중인 대상 — 같은 대상을 두 번 넣지 않는다. */
    private final Set<Long> pending = new HashSet<>();
    /** 도는 작업자 수 — 0 이면 쉬는 중. */
    private int workers;
    private String jobId;
    private long jobSeq;
    private int done;
    private int failed;
    private int skipped;
    private int inFlight;
    /** 작업자마다 지금 부르는 묶음(시작 순서대로). */
    private final Map<Thread, Active> active = new LinkedHashMap<>();

    /** 줄의 대상 하나 — 시작한 사람의 감사 값, 고른 모델 ID, 조치를 합성어로 정했는지를 함께 둔다. */
    record Item(long candId, AuditStamp stamp, String modelId, boolean compound) {
    }

    /** 지금 부르는 묶음 — 모델 ID 와 낱말 글(입력을 읽기 전이면 null). */
    private record Active(String modelId, String words) {
    }

    @Autowired
    public LgcInferService(MdmLlm llm, MdmLlmModels models, LgcInferStore store, PlatformTransactionManager transactionManager,
                           MdmStdAdminGuard guard, MdmNativeAuditSupport audit, Clock clock,
                           MdmLlmProperties props) {
        this(llm, models, store, transactionManager, guard, audit, clock, Executors.newFixedThreadPool(limit(props.getConcurrency()), r -> {
            Thread t = new Thread(r, "mdm-lgc-infer");
            t.setDaemon(true);
            return t;
        }), props.getConcurrency(), RETRY_WAIT_MS);
    }

    private static int limit(int concurrency) {
        return Math.max(1, Math.min(MAX_CONCURRENCY, concurrency));
    }

    /** 모델 하나({@code llm})만 고를 수 있는 실행기(시험용). */
    LgcInferService(MdmLlm llm, LgcInferStore store, PlatformTransactionManager transactionManager, MdmStdAdminGuard guard,
                    MdmNativeAuditSupport audit, Clock clock, ExecutorService executor) {
        this(llm, MdmLlmModels.single(llm), store, transactionManager, guard, audit, clock, executor);
    }

    LgcInferService(MdmLlm llm, MdmLlmModels models, LgcInferStore store, PlatformTransactionManager transactionManager,
                    MdmStdAdminGuard guard, MdmNativeAuditSupport audit, Clock clock, ExecutorService executor) {
        this(llm, models, store, transactionManager, guard, audit, clock, executor, 1, RETRY_WAIT_MS);
    }

    LgcInferService(MdmLlm llm, MdmLlmModels models, LgcInferStore store, PlatformTransactionManager transactionManager,
                    MdmStdAdminGuard guard, MdmNativeAuditSupport audit, Clock clock, ExecutorService executor, int concurrency,
                    long[] retryWaitMs) {
        this.llm = llm;
        this.models = models == null ? MdmLlmModels.single(llm) : models;
        this.store = store;
        this.readTx = new TransactionTemplate(transactionManager);
        this.readTx.setReadOnly(true);
        this.writeTx = new TransactionTemplate(transactionManager);
        this.hintTx = new TransactionTemplate(transactionManager);
        this.hintTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.guard = guard;
        this.audit = audit;
        this.clock = clock;
        this.executor = executor;
        this.concurrency = limit(concurrency);
        this.retryWaitMs = retryWaitMs;
    }

    /**
     * 유추 시작(설계 §9.2 {@code inferStart}). 표준 관리자만. 고른 대상은 유추 전·유추됨만(유추됨은 다시 유추), {@code all} 은 유추 전 전체.
     * {@code modelId} 는 고를 수 있는 모델 ID({@link #status} 의 {@code models}), 비면 기본 모델. 목록에 없으면 MDM021({@code LLM_MODEL_UNKNOWN}).
     * {@code hint} 가 있으면 고른 대상 중 유추할 수 있는 것마다 {@code HINT} 로 먼저 저장·커밋한다(비면 기존 힌트 그대로). {@code all} 과 함께
     * 주면 막는다 — 유추 전 전체에 한 힌트를 넣는 일은 없다.
     *
     * @return {@code {jobId, queued, skipped, left, modelId, model}} — queued = 이번에 줄에 넣은 수, skipped = 고른 대상 중 유추할 수 없는
     *         상태라 뺀 수
     */
    public Map<String, Object> start(LgcInferStartRequest r) {
        guard.requireStdAdmin();
        if (!models.enabled()) {
            throw llmDisabled();
        }
        String modelId = models.resolveId(r == null ? null : r.getModelId());
        if (modelId == null) {
            throw modelUnknown(r.getModelId());
        }
        boolean all = r != null && Boolean.TRUE.equals(r.getAll());
        String hint = r == null ? null : hintOf(r.getHint());
        if (all && hint != null) {
            throw MdmErrors.invalid("힌트는 고른 낱말에만 넣습니다. 유추 전 전체 실행에는 힌트를 넣을 수 없습니다");
        }
        String fixAction = r == null || r.getFixAction() == null || r.getFixAction().isBlank() ? null : r.getFixAction().strip();
        if (fixAction != null && !LgcCandRules.COMPOUND.equals(fixAction)) {
            throw MdmErrors.invalid("조치를 정한 유추는 합성어(COMPOUND)만 할 수 있습니다: " + fixAction);
        }
        if (all && fixAction != null) {
            throw MdmErrors.invalid("조치를 정한 유추는 고른 낱말에만 합니다");
        }
        List<Long> requested = all || r == null || r.getCandIds() == null ? List.of()
                : r.getCandIds().stream().filter(Objects::nonNull).distinct().toList();
        if (!all && requested.isEmpty()) {
            throw MdmErrors.invalid("유추할 용어 대상을 고르세요");
        }
        List<Long> ids = all ? store.newCandIds() : store.inferableIds(requested);
        AuditStamp stamp = audit.currentStamp();
        int hinted = 0;
        if (hint != null && !ids.isEmpty()) {
            Integer n = hintTx.execute(s -> store.saveHints(ids, hint, stamp));
            hinted = n == null ? 0 : n;
        }
        Map<String, Object> out = new LinkedHashMap<>();
        synchronized (lock) {
            List<Long> fresh = ids.stream().filter(id -> !pending.contains(id)).toList();
            if (workers == 0 && !fresh.isEmpty()) {
                jobId = "INF" + (++jobSeq) + "-" + Long.toString(clock.millis(), 36).toUpperCase();
                done = 0;
                failed = 0;
                skipped = 0;
            }
            for (Long id : fresh) {
                pending.add(id);
                queue.addLast(new Item(id, stamp, modelId, fixAction != null));
            }
            // 남은 줄에 필요한 만큼만 작업자를 더한다(도는 작업자 + 새 작업자 ≤ concurrency)
            int size = llm.batchSize();
            int want = Math.min(concurrency - workers, (queue.size() + size - 1) / size);
            for (int i = 0; i < want; i++) {
                workers++;
                try {
                    executor.execute(this::drain);
                } catch (RejectedExecutionException e) {
                    workers--;
                    if (workers == 0) {
                        queue.clear();
                        pending.clear();
                        throw MdmErrors.invalid("유추 실행기가 닫혀 있습니다");
                    }
                    break;
                }
            }
            out.put("jobId", jobId);
            out.put("queued", fresh.size());
            out.put("skipped", all ? 0 : requested.size() - ids.size());
            out.put("left", queue.size() + inFlight);
            out.put("modelId", modelId);
            out.put("model", models.choice(modelId).model());
            out.put("hinted", hinted);
        }
        log.info("[lgcInfer] start — jobId={} queued={} all={} model={}", out.get("jobId"), out.get("queued"), all, modelId);
        return out;
    }

    /**
     * 진행 상태(설계 §9.2 {@code inferStatus}). 화면이 몇 초마다 부른다. 권한 가드 없음(읽기). {@code model}·{@code modelId} 는 지금 부르는 묶음의
     * 모델, 쉬는 중이면 기본 모델이다. {@code models} = 고를 수 있는 모델 {@code [{id, label, model, isDefault}]}(주소·키는 싣지 않음),
     * {@code defaultModel} = 기본 모델 ID.
     */
    public Map<String, Object> status() {
        Map<String, Object> out = new LinkedHashMap<>();
        List<Map<String, Object>> choices = new ArrayList<>();
        for (MdmLlmModels.Choice c : models.choices()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", c.id());
            m.put("label", c.label());
            m.put("model", c.model());
            m.put("isDefault", c.isDefault());
            choices.add(m);
        }
        synchronized (lock) {
            Active first = active.isEmpty() ? null : active.values().iterator().next();
            String shownId = first != null ? first.modelId() : models.defaultId();
            MdmLlmModels.Choice shown = shownId == null ? null : models.choice(shownId);
            out.put("enabled", models.enabled());
            out.put("model", shown == null ? null : shown.model());
            out.put("modelId", shownId);
            out.put("defaultModel", models.defaultId());
            out.put("models", choices);
            out.put("running", workers > 0);
            out.put("jobId", jobId);
            out.put("done", done);
            out.put("left", queue.size() + inFlight);
            out.put("failed", failed);
            out.put("skipped", skipped);
            out.put("current", currentText());
            out.put("activeBatches", active.size());
        }
        return out;
    }

    /** 멈춤(설계 §9.2 {@code inferStop}). 표준 관리자만. 남은 줄을 비운다 — 지금 부르는 묶음은 끝까지 간다. */
    public Map<String, Object> stop() {
        guard.requireStdAdmin();
        int n;
        synchronized (lock) {
            n = queue.size();
            for (Item i : queue) {
                pending.remove(i.candId());
            }
            queue.clear();
        }
        log.info("[lgcInfer] stop — 줄에서 뺀 대상 {}", n);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("stopped", n);
        return out;
    }

    /** 힌트 다듬기({@code candHint}·{@code inferStart} 공통) — 앞뒤 빈칸을 떼고 비면 null. {@value #HINT_MAX}자 넘으면 입력 오류. */
    public static String hintOf(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        String h = raw.strip();
        if (h.length() > HINT_MAX) {
            throw MdmErrors.invalid("힌트는 " + HINT_MAX + "자까지 넣을 수 있습니다(지금 " + h.length() + "자)");
        }
        return h;
    }

    static RuntimeException modelUnknown(String modelId) {
        return MdmErrors.of(MdmErrorCode.INVALID_INPUT, "고를 수 없는 LLM 모델입니다(LLM_MODEL_UNKNOWN): " + modelId,
                List.of(new MdmCheckIssue("LLM_MODEL_UNKNOWN", "고를 수 없는 LLM 모델입니다: " + modelId, "modelId", null)));
    }

    static RuntimeException llmDisabled() {
        return MdmErrors.of(MdmErrorCode.INVALID_INPUT, "LLM 설정이 없습니다(LLM_DISABLED)",
                List.of(new MdmCheckIssue("LLM_DISABLED", "LLM 설정이 없습니다", null, null)));
    }

    // ── 실행기 ─────────────────────────────────────────────────────

    /** 작업자 하나 — 줄이 빌 때까지 묶음을 하나씩 꺼내 처리한다. 여럿이 같은 줄을 나눠 쓴다. */
    private void drain() {
        List<Item> batch = List.of();
        try {
            while (true) {
                synchronized (lock) {
                    batch = nextBatch();
                    if (batch.isEmpty()) {
                        workers--;
                        return;
                    }
                    inFlight += batch.size();
                    active.put(Thread.currentThread(), new Active(batch.get(0).modelId(), null));
                }
                Counts c;
                try {
                    c = runBatch(batch);
                } catch (RuntimeException e) {
                    log.warn("[lgcInfer] 묶음 처리 실패 — {}건: {}", batch.size(), e.toString());
                    c = new Counts(0, batch.size(), 0);
                }
                synchronized (lock) {
                    done += c.done();
                    failed += c.failed();
                    skipped += c.skipped();
                    release(batch);
                    batch = List.of();
                }
            }
        } catch (Throwable t) {
            synchronized (lock) {
                workers--;
                release(batch);
                queue.forEach(i -> pending.remove(i.candId()));
                queue.clear();
            }
            log.error("[lgcInfer] 실행기가 멈췄습니다", t);
            if (t instanceof Error err) {
                throw err;
            }
        }
    }

    /** 줄 앞에서 같은 모델의 잇단 대상만 한 묶음 꺼낸다 — 모델이 바뀌면 다음 묶음으로 넘긴다. {@code lock} 안에서 부른다. */
    private List<Item> nextBatch() {
        List<Item> batch = new ArrayList<>();
        Item first = queue.peekFirst();
        if (first != null) {
            MdmLlm firstLlm = models.get(first.modelId());
            int size = firstLlm != null ? firstLlm.batchSize() : llm.batchSize();
            while (batch.size() < size && !queue.isEmpty() && Objects.equals(queue.peekFirst().modelId(), first.modelId())) {
                batch.add(queue.pollFirst());
            }
        }
        return batch;
    }

    /** 끝난 묶음을 진행 상태에서 뺀다. {@code lock} 안에서 부른다. */
    private void release(List<Item> batch) {
        inFlight -= batch.size();
        batch.forEach(i -> pending.remove(i.candId()));
        active.remove(Thread.currentThread());
    }

    /** 화면에 보일 지금 묶음 — 첫 묶음의 낱말, 여럿이면 「외 n묶음」. {@code lock} 안에서 부른다. */
    private String currentText() {
        String words = active.values().stream().map(Active::words).filter(Objects::nonNull).findFirst().orElse(null);
        return words == null || active.size() < 2 ? words : words + " 외 " + (active.size() - 1) + "묶음";
    }

    /** LLM 호출 — 호출 제한·과부하면 쉬고 다시 부른다. 그 밖의 오류는 바로 던진다. */
    private LlmReply complete(MdmLlm chosen, String system, String user) {
        for (int i = 0; ; i++) {
            try {
                return chosen.complete(system, user);
            } catch (LlmTimeoutException e) {
                throw e;
            } catch (LlmException e) {
                if (i >= retryWaitMs.length || e.getMessage() == null || !RETRYABLE.matcher(e.getMessage()).find()) {
                    throw e;
                }
                log.warn("[lgcInfer] 호출 제한·과부하 — {}ms 뒤 다시 부름({}회): {}", retryWaitMs[i], i + 1, e.getMessage());
                try {
                    Thread.sleep(retryWaitMs[i]);
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    throw e;
                }
            }
        }
    }

    /** 묶음 결과 수 — 유추됨·실패·건너뜀(그사이 상태가 바뀐 대상). */
    record Counts(int done, int failed, int skipped) {
    }

    /** 묶음 하나: 읽기 트랜잭션 → (연결 없이) LLM 호출 → 쓰기 트랜잭션. 묶음의 대상은 모두 같은 모델이다. */
    Counts runBatch(List<Item> batch) {
        MdmLlm chosen = models.get(batch.get(0).modelId());
        List<Long> ids = batch.stream().map(Item::candId).toList();
        Map<Long, AuditStamp> stamps = batch.stream().collect(Collectors.toMap(Item::candId, Item::stamp, (a, b) -> a));
        Set<Long> compound = batch.stream().filter(Item::compound).map(Item::candId).collect(Collectors.toSet());
        List<LgcInferInput> inputs = readTx.execute(s -> store.loadInputs(ids).stream()
                .map(in -> compound.contains(in.candId()) ? in.withCompound(store.compoundParts(in.word())) : in).toList());
        if (inputs == null || inputs.isEmpty()) {
            return new Counts(0, 0, ids.size());
        }
        int skippedHere = ids.size() - inputs.size();
        List<String> words = inputs.stream().map(LgcInferInput::word).toList();
        synchronized (lock) {
            active.computeIfPresent(Thread.currentThread(), (t, a) -> new Active(a.modelId(), String.join(", ", words)));
        }

        // ── LLM 호출 — 트랜잭션·연결 없음 ──
        String batchErr = null;
        Map<String, JsonNode> items = Map.of();
        try {
            if (chosen == null) {
                throw new LlmException("고를 수 없는 모델: " + batch.get(0).modelId());
            }
            LlmReply reply = complete(chosen, LgcInferPrompt.system(), LgcInferPrompt.user(inputs));
            String stop = reply.stopReason();
            if ("length".equalsIgnoreCase(stop) || "max_tokens".equalsIgnoreCase(stop)) {
                batchErr = "답이 잘렸습니다(max-tokens)";
            } else {
                items = new LinkedHashMap<>(LgcInferReply.parse(reply.text(), words));
                for (LgcInferInput in : inputs) {
                    if (in.compound() != null) {
                        items.computeIfPresent(in.word(), (w, n) -> LgcInferCheck.forceCompound(n, w, in.compound()));
                    }
                }
            }
        } catch (LlmTimeoutException e) {
            batchErr = "LLM 시간 초과";
        } catch (LlmException e) {
            batchErr = "LLM 호출 실패: " + e.getMessage();
        } catch (LgcInferReply.BadReply e) {
            batchErr = "답 JSON 을 읽지 못했습니다: " + e.getMessage();
        } catch (RuntimeException e) {
            batchErr = "유추 실패(" + e.getClass().getSimpleName() + ")";
        }
        String model = chosen == null ? batch.get(0).modelId() : chosen.model();
        String at = LocalDateTime.ofInstant(Instant.now(clock), MdmClockConfig.KST).format(AT);
        String err = batchErr;
        Map<String, JsonNode> got = items;

        Counts written = writeTx.execute(s -> {
            int ok = 0;
            int bad = 0;
            if (err != null) {
                for (LgcInferInput in : inputs) {
                    store.saveError(in.candId(), cut(err), stamp(stamps.get(in.candId())));
                    bad++;
                }
                return new Counts(0, bad, 0);
            }
            List<JsonNode> list = new ArrayList<>(got.values());
            Set<Long> repIds = LgcInferCheck.repTermIds(list);
            Set<String> abbrs = LgcInferCheck.abbrs(list);
            Set<String> surfaces = LgcInferCheck.surfaceWords(list);
            LgcInferCheck.Dict dict = new LgcInferCheck.Dict(
                    repIds.isEmpty() ? Set.of() : store.existingTermIds(repIds),
                    abbrs.isEmpty() ? Map.of() : store.termIdsByAbbr(abbrs),
                    surfaces.isEmpty() ? Map.of() : store.termsBySurface(surfaces),
                    abbrs.isEmpty() ? Map.of() : store.peersByAbbr(abbrs));
            for (LgcInferInput in : inputs) {
                AuditStamp st = stamp(stamps.get(in.candId()));
                JsonNode item = got.get(in.word());
                if (item == null) {
                    store.saveError(in.candId(), ERR_MISSING, st);
                    bad++;
                    continue;
                }
                try {
                    Map<String, Object> checked = LgcInferCheck.check(item, in.word(), dict, model, at);
                    if (in.hint() != null) {
                        checked.put("hint", in.hint()); // 이 유추에 실제로 넣은 사람 힌트
                    }
                    if (in.compound() != null) {
                        checked.put("fixAction", LgcCandRules.COMPOUND); // 담당자가 정한 조치
                        @SuppressWarnings("unchecked")
                        List<Map<String, Object>> checks = (List<Map<String, Object>>) checked.get("checks");
                        checks.addAll(LgcInferCheck.compoundIssues(in.compound()));
                    }
                    String json = JSON.writeValueAsString(checked);
                    store.saveResult(in.candId(), json, st);
                    ok++;
                } catch (Exception e) {
                    // 한 낱말 쓰기 실패가 묶음 전체를 무르지 않게 — 그 낱말만 실패로 남긴다
                    log.warn("[lgcInfer] 유추 값 저장 실패 candId={}: {}", in.candId(), e.toString());
                    store.saveError(in.candId(), cut("유추 값 저장 실패(" + e.getClass().getSimpleName() + ")"), st);
                    bad++;
                }
            }
            return new Counts(ok, bad, 0);
        });
        if (err != null) {
            log.warn("[lgcInfer] 묶음 실패 — {}: {}", words, err);
        }
        return written == null ? new Counts(0, inputs.size(), skippedHere)
                : new Counts(written.done(), written.failed(), skippedHere);
    }

    /** 시작한 사람 값 + 지금 시각. */
    private AuditStamp stamp(AuditStamp s) {
        Instant now = Instant.now(clock);
        return s == null ? new AuditStamp(null, null, null, now) : new AuditStamp(s.userId(), s.serviceId(), s.programId(), now);
    }

    private static String cut(String s) {
        return s.length() > ERR_MAX ? s.substring(0, ERR_MAX) : s;
    }

    @PreDestroy
    void close() {
        executor.shutdownNow();
    }
}
