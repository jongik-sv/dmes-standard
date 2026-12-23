package com.dongkuk.dmes.mcm.ai.agent.run;

import com.dongkuk.dmes.mcm.ai.agent.store.AgentRunStore;
import com.dongkuk.dmes.mcm.job.server.RunScope;
import java.util.Optional;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;

/**
 * 대기 행을 꺼내 실행하는 작업자(설계 2026-12-23-ai-scheduled-tasks §4.3). 스레드마다 10초 간격으로 깨어나 더 없을 때까지 하나씩 처리한다.
 * 예약 작업 실행 풀(스레드 4, 대기열 0)과 따로 두어, 예약이 몰리거나 AI 답이 늦어도 다른 예약 작업이 밀리지 않는다.
 * 종료 때 실행 중이던 행은 선점이 만료된 뒤 다시 실행된다.
 */
public class AgentWorker implements SmartLifecycle {

    static final int POLL_SEC = 10;
    private static final Logger log = LoggerFactory.getLogger(AgentWorker.class);

    private final AgentRunStore store;
    private final AgentRunner runner;
    private final int threads;
    private final AtomicBoolean failing = new AtomicBoolean();
    private volatile ScheduledExecutorService pool;

    public AgentWorker(AgentRunStore store, AgentRunner runner, int threads) {
        this.store = store;
        this.runner = runner;
        this.threads = Math.max(1, Math.min(threads, 8));
    }

    @Override
    public synchronized void start() {
        if (pool != null) return;
        ScheduledExecutorService p = Executors.newScheduledThreadPool(threads, r -> {
            Thread t = new Thread(r, "ai-agent");
            t.setDaemon(true);
            return t;
        });
        for (int i = 0; i < threads; i++) p.scheduleWithFixedDelay(this::drain, POLL_SEC, POLL_SEC, TimeUnit.SECONDS);
        pool = p;
        log.info("[aiAgent] 작업자 시작 — 스레드 {}", threads);
    }

    @Override
    public synchronized void stop() {
        ScheduledExecutorService p = pool;
        pool = null;
        if (p != null) p.shutdownNow();
    }

    @Override
    public boolean isRunning() {
        return pool != null;
    }

    /** 더 없을 때까지 처리한다. 예외가 새면 스케줄러가 이 스레드의 다음 회차를 멈추므로 모두 잡는다. */
    void drain() {
        try {
            while (!Thread.currentThread().isInterrupted()) {
                Optional<AgentRunStore.Run> next = store.claim();
                recovered();
                if (next.isEmpty()) return;
                AgentRunStore.Run run = next.get();
                RunScope.logged("aiAgentRun", run.runId(), () -> runner.run(run));
            }
        } catch (RuntimeException e) {
            if (failing.compareAndSet(false, true)) log.warn("[aiAgent] 대기 행을 읽지 못했습니다 종류={}", e.getClass().getSimpleName());
        }
    }

    private void recovered() {
        if (failing.compareAndSet(true, false)) log.info("[aiAgent] 대기 행 조회가 복구되었습니다");
    }
}
