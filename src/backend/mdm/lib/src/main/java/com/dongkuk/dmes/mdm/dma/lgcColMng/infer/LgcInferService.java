package com.dongkuk.dmes.mdm.dma.lgcColMng.infer;

import com.dongkuk.dmes.mcm.widget.chat.llm.LlmException;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmReply;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmTimeoutException;
import com.dongkuk.dmes.mdm.common.llm.MdmLlm;
import com.dongkuk.dmes.mdm.common.security.MdmStdAdminGuard;
import com.dongkuk.dmes.mdm.common.support.MdmClockConfig;
import com.dongkuk.dmes.mdm.common.support.MdmErrors;
import com.dongkuk.dmes.mdm.common.support.MdmTemporalBinder;
import com.dongkuk.dmes.mdm.contract.common.AuditStamp;
import com.dongkuk.dmes.mdm.contract.common.MdmCheckIssue;
import com.dongkuk.dmes.mdm.contract.common.MdmErrorCode;
import com.dongkuk.dmes.mdm.contract.common.MdmNativeAuditSupport;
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
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 용어 대상 내용 유추(LLM) 실행기 — 설계 2026-12-21-legacy-column-migration §9.2.
 *
 * <p>OASIS 동작({@link #start}·{@link #status}·{@link #stop})은 바로 끝난다. LLM 호출은 이 서비스가 가진 단일 스레드 실행기에서 돈다 — mdm 은
 * OASIS 동작마다 트랜잭션을 열고 연결을 잡으므로, 동작 안에서 LLM 을 기다리면 그동안 연결 1개를 쥔다.
 *
 * <ul>
 *   <li>낱말 {@code batch-size} 개씩: 짧은 읽기 트랜잭션(입력 모으기) → 연결 놓음 → LLM 호출 → 짧은 쓰기 트랜잭션({@code AI_JSON}, 유추 전 →
 *       유추됨, {@code INFER_ERR} 비움). LLM 을 기다리는 동안 트랜잭션·연결이 없다.</li>
 *   <li>실패는 낱말 단위로 남긴다: 묶음 호출이 시간 초과·연결 실패·답 잘림·JSON 깨짐이면 그 묶음 낱말마다 {@code INFER_ERR}, 답에 빠진 낱말은 그
 *       낱말만 {@code INFER_ERR}. 상태는 유추 전 그대로 두고 다음 묶음으로 넘어간다. 항목 칸 검사 실패는 그 칸만 비우고 {@code checks} 에 남긴다.</li>
 *   <li>작업은 하나만 돈다. 도는 중에 다시 시작하면 같은 작업 뒤에 붙는다(이미 줄에 있는 대상은 다시 넣지 않는다). 멈춤은 남은 줄을 비운다 —
 *       지금 부르는 묶음은 끝까지 간다.</li>
 *   <li>진행은 메모리에만 둔다. 서버를 다시 켜면 작업은 사라지고 남은 낱말은 유추 전이라 다시 시작하면 된다.</li>
 *   <li>감사 칸은 시작한 사람 값이다 — 실행기 스레드에는 요청 문맥이 없어 시작 때 잡아 둔다.</li>
 * </ul>
 */
@Service
public class LgcInferService {

    private static final Logger log = LoggerFactory.getLogger(LgcInferService.class);
    /** {@code INFER_ERR} 칸 길이({@code VARCHAR2(1000 CHAR)}). */
    static final int ERR_MAX = 1000;
    static final String ERR_MISSING = "답에 이 낱말이 없습니다";
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final DateTimeFormatter AT = DateTimeFormatter.ofPattern(MdmTemporalBinder.TEXT_PATTERN);

    private final MdmLlm llm;
    private final LgcInferStore store;
    private final TransactionTemplate readTx;
    private final TransactionTemplate writeTx;
    private final MdmStdAdminGuard guard;
    private final MdmNativeAuditSupport audit;
    private final Clock clock;
    private final ExecutorService executor;

    private final Object lock = new Object();
    /** 기다리는 대상(순서대로). */
    private final Deque<Item> queue = new ArrayDeque<>();
    /** 줄에 있거나 지금 처리 중인 대상 — 같은 대상을 두 번 넣지 않는다. */
    private final Set<Long> pending = new HashSet<>();
    private boolean running;
    private String jobId;
    private long jobSeq;
    private int done;
    private int failed;
    private int skipped;
    private int inFlight;
    private String current;

    /** 줄의 대상 하나 — 시작한 사람의 감사 값을 함께 둔다. */
    record Item(long candId, AuditStamp stamp) {
    }

    @Autowired
    public LgcInferService(MdmLlm llm, LgcInferStore store, PlatformTransactionManager transactionManager, MdmStdAdminGuard guard,
                           MdmNativeAuditSupport audit, Clock clock) {
        this(llm, store, transactionManager, guard, audit, clock, Executors.newSingleThreadExecutor(r -> {
            Thread t = new Thread(r, "mdm-lgc-infer");
            t.setDaemon(true);
            return t;
        }));
    }

    LgcInferService(MdmLlm llm, LgcInferStore store, PlatformTransactionManager transactionManager, MdmStdAdminGuard guard,
                    MdmNativeAuditSupport audit, Clock clock, ExecutorService executor) {
        this.llm = llm;
        this.store = store;
        this.readTx = new TransactionTemplate(transactionManager);
        this.readTx.setReadOnly(true);
        this.writeTx = new TransactionTemplate(transactionManager);
        this.guard = guard;
        this.audit = audit;
        this.clock = clock;
        this.executor = executor;
    }

    /**
     * 유추 시작(설계 §9.2 {@code inferStart}). 표준 관리자만. 고른 대상은 유추 전·유추됨만(유추됨은 다시 유추), {@code all} 은 유추 전 전체.
     *
     * @return {@code {jobId, queued, skipped, left}} — queued = 이번에 줄에 넣은 수, skipped = 고른 대상 중 유추할 수 없는 상태라 뺀 수
     */
    public Map<String, Object> start(LgcInferStartRequest r) {
        guard.requireStdAdmin();
        if (!llm.enabled()) {
            throw llmDisabled();
        }
        boolean all = r != null && Boolean.TRUE.equals(r.getAll());
        List<Long> requested = all || r == null || r.getCandIds() == null ? List.of()
                : r.getCandIds().stream().filter(Objects::nonNull).distinct().toList();
        if (!all && requested.isEmpty()) {
            throw MdmErrors.invalid("유추할 용어 대상을 고르세요");
        }
        List<Long> ids = all ? store.newCandIds() : store.inferableIds(requested);
        AuditStamp stamp = audit.currentStamp();
        Map<String, Object> out = new LinkedHashMap<>();
        synchronized (lock) {
            List<Long> fresh = ids.stream().filter(id -> !pending.contains(id)).toList();
            if (!running && !fresh.isEmpty()) {
                jobId = "INF" + (++jobSeq) + "-" + Long.toString(clock.millis(), 36).toUpperCase();
                done = 0;
                failed = 0;
                skipped = 0;
            }
            for (Long id : fresh) {
                pending.add(id);
                queue.addLast(new Item(id, stamp));
            }
            if (!running && !queue.isEmpty()) {
                running = true;
                try {
                    executor.execute(this::drain);
                } catch (RejectedExecutionException e) {
                    running = false;
                    queue.clear();
                    pending.clear();
                    throw MdmErrors.invalid("유추 실행기가 닫혀 있습니다");
                }
            }
            out.put("jobId", jobId);
            out.put("queued", fresh.size());
            out.put("skipped", all ? 0 : requested.size() - ids.size());
            out.put("left", queue.size() + inFlight);
        }
        log.info("[lgcInfer] start — jobId={} queued={} all={}", out.get("jobId"), out.get("queued"), all);
        return out;
    }

    /** 진행 상태(설계 §9.2 {@code inferStatus}). 화면이 몇 초마다 부른다. 권한 가드 없음(읽기). */
    public Map<String, Object> status() {
        Map<String, Object> out = new LinkedHashMap<>();
        synchronized (lock) {
            out.put("enabled", llm.enabled());
            out.put("model", llm.model());
            out.put("running", running);
            out.put("jobId", jobId);
            out.put("done", done);
            out.put("left", queue.size() + inFlight);
            out.put("failed", failed);
            out.put("skipped", skipped);
            out.put("current", current);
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

    static RuntimeException llmDisabled() {
        return MdmErrors.of(MdmErrorCode.INVALID_INPUT, "LLM 설정이 없습니다(LLM_DISABLED)",
                List.of(new MdmCheckIssue("LLM_DISABLED", "LLM 설정이 없습니다", null, null)));
    }

    // ── 실행기 ─────────────────────────────────────────────────────

    private void drain() {
        try {
            while (true) {
                List<Item> batch = new ArrayList<>();
                synchronized (lock) {
                    while (batch.size() < llm.batchSize() && !queue.isEmpty()) {
                        batch.add(queue.pollFirst());
                    }
                    if (batch.isEmpty()) {
                        running = false;
                        current = null;
                        inFlight = 0;
                        return;
                    }
                    inFlight = batch.size();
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
                    inFlight = 0;
                    current = null;
                    batch.forEach(i -> pending.remove(i.candId()));
                }
            }
        } catch (Throwable t) {
            synchronized (lock) {
                running = false;
                inFlight = 0;
                current = null;
                queue.forEach(i -> pending.remove(i.candId()));
                queue.clear();
            }
            log.error("[lgcInfer] 실행기가 멈췄습니다", t);
            if (t instanceof Error err) {
                throw err;
            }
        }
    }

    /** 묶음 결과 수 — 유추됨·실패·건너뜀(그사이 상태가 바뀐 대상). */
    record Counts(int done, int failed, int skipped) {
    }

    /** 묶음 하나: 읽기 트랜잭션 → (연결 없이) LLM 호출 → 쓰기 트랜잭션. */
    Counts runBatch(List<Item> batch) {
        List<Long> ids = batch.stream().map(Item::candId).toList();
        Map<Long, AuditStamp> stamps = batch.stream().collect(Collectors.toMap(Item::candId, Item::stamp, (a, b) -> a));
        List<LgcInferInput> inputs = readTx.execute(s -> store.loadInputs(ids));
        if (inputs == null || inputs.isEmpty()) {
            return new Counts(0, 0, ids.size());
        }
        int skippedHere = ids.size() - inputs.size();
        List<String> words = inputs.stream().map(LgcInferInput::word).toList();
        synchronized (lock) {
            current = String.join(", ", words);
        }

        // ── LLM 호출 — 트랜잭션·연결 없음 ──
        String batchErr = null;
        Map<String, JsonNode> items = Map.of();
        try {
            LlmReply reply = llm.complete(LgcInferPrompt.system(), LgcInferPrompt.user(inputs));
            String stop = reply.stopReason();
            if ("length".equalsIgnoreCase(stop) || "max_tokens".equalsIgnoreCase(stop)) {
                batchErr = "답이 잘렸습니다(max-tokens)";
            } else {
                items = LgcInferReply.parse(reply.text(), words);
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
        String model = llm.model();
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
                    surfaces.isEmpty() ? Map.of() : store.termsBySurface(surfaces));
            for (LgcInferInput in : inputs) {
                AuditStamp st = stamp(stamps.get(in.candId()));
                JsonNode item = got.get(in.word());
                if (item == null) {
                    store.saveError(in.candId(), ERR_MISSING, st);
                    bad++;
                    continue;
                }
                try {
                    String json = JSON.writeValueAsString(LgcInferCheck.check(item, in.word(), dict, model, at));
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
