/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-29
 * 내용: commPermBench 메뉴·오브젝트 전수 목록 캐시(m25 F2) — 메뉴·폴더·오브젝트 변경 이벤트로 비운다
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.common.event.MenuChangedEvent;
import com.dongkuk.dmes.mcm.csa.commPermBench.repository.CommPermBenchQueryRepository;
import com.dongkuk.dmes.mcm.csa.commPermBench.repository.CommPermBenchQueryRepository.MenuRow;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 작업대가 요청마다 읽던 전수 목록 — 메뉴 줄({@link CommPermBenchQueryRepository#searchMenus}, 폴더 + 화면 메뉴),
 * 오브젝트 이름·사용 여부 — 을 한 벌 캐시한다. 사람·역할과 상관없는 목록이라 모든 요청이 같이 쓴다.
 * 메뉴 셋(menuTp) 거르기는 캐시 뒤에서 한다(셋별 키 없음).
 *
 * <p>규칙은 {@code menu.MenuCatalog} 를 따른다 — 불변 스냅샷 + TTL({@value #TTL_MINUTES}분) + 세대 번호.
 * 읽는 도중 무효화가 오면 읽은 결과를 그 호출에만 돌려주고 저장하지 않는다. 저장한 스냅샷에도 적재 때의 세대를 담고,
 * 읽을 때 현재 세대와 다르면 버린다.
 * <br>MenuCatalog 와 달리 적재 잠금이 없다. 동시에 비어 있으면 요청마다 따로 읽는다(결과는 같고, 많아야 처음 한 번).
 * 잠금이 있으면 연결을 쥔 요청들이 잠금에서 기다려 작은 풀(레인 Hikari 3)을 묶을 수 있다.
 *
 * <p>무효화 = {@link MenuChangedEvent}(메뉴·폴더·OBJECT 저장, 기동 시드). 발행 즉시 한 번, 트랜잭션이 끝난 뒤(커밋·롤백,
 * 트랜잭션이 없으면 즉시) 한 번 더 — 이벤트가 커밋 전에 나가 그 사이 옛 값으로 다시 채울 수 있어서다. 예외는 밖으로 던지지 않는다.
 * 다른 인스턴스·DB 직접 변경은 TTL 로 따라잡는다. DB 를 직접 바꾸는 시험은 {@link #invalidate()} 를 부른다.
 */
@Component
public class PermBenchMenuCache {

    static final long TTL_MINUTES = 5;
    static final Duration TTL = Duration.ofMinutes(TTL_MINUTES);

    private static final Logger log = LoggerFactory.getLogger(PermBenchMenuCache.class);

    /** 한 시점의 목록 — 모두 불변. */
    record Snapshot(List<MenuRow> menus, Map<String, String> objectNames, Map<String, String> objectUseTps) {
    }

    private record Cached(Snapshot snapshot, Instant expiresAt, long gen) {
    }

    private final CommPermBenchQueryRepository query;
    private final Clock clock;
    private final Duration ttl;
    final AtomicLong generation = new AtomicLong();
    private volatile Cached cached;

    @Autowired
    public PermBenchMenuCache(CommPermBenchQueryRepository query) {
        this(query, Clock.systemUTC(), TTL);
    }

    PermBenchMenuCache(CommPermBenchQueryRepository query, Clock clock, Duration ttl) {
        this.query = query;
        this.clock = clock;
        this.ttl = ttl;
    }

    /** 메뉴 줄 전부(폴더 먼저, 화면 메뉴 다음 — {@code searchMenus} 순서). 불변. */
    public List<MenuRow> menus() {
        return snapshot().menus();
    }

    /** OBJECT_ID → OBJECT_NM 전부. 불변. */
    public Map<String, String> objectNames() {
        return snapshot().objectNames();
    }

    /** OBJECT_ID → USE_TP 전부. 불변. */
    public Map<String, String> objectUseTps() {
        return snapshot().objectUseTps();
    }

    Snapshot snapshot() {
        Cached c = cached;
        Instant now = clock.instant();
        if (c != null && c.gen() == generation.get() && now.isBefore(c.expiresAt())) {
            return c.snapshot();
        }
        long gen = generation.get();
        Snapshot loaded = new Snapshot(List.copyOf(query.searchMenus()),
                Collections.unmodifiableMap(new LinkedHashMap<>(query.objectNames())),
                Collections.unmodifiableMap(new LinkedHashMap<>(query.objectUseTps())));
        if (generation.get() == gen) {
            cached = new Cached(loaded, now.plus(ttl), gen);
        }
        return loaded;
    }

    /** 다음 호출이 다시 읽게 한다. */
    public void invalidate() {
        generation.incrementAndGet();
        cached = null;
    }

    /** 메뉴·폴더·OBJECT 변경 — 발행 즉시 비운다. */
    @EventListener(MenuChangedEvent.class)
    public void onChanged(MenuChangedEvent event) {
        safeInvalidate(event, "즉시");
    }

    /** 같은 변경 — 트랜잭션이 끝나면(커밋·롤백 모두) 한 번 더 비운다(트랜잭션이 없으면 즉시). */
    @TransactionalEventListener(classes = MenuChangedEvent.class, phase = TransactionPhase.AFTER_COMPLETION,
            fallbackExecution = true)
    public void onChangedAfterCompletion(MenuChangedEvent event) {
        safeInvalidate(event, "트랜잭션 끝");
    }

    private void safeInvalidate(MenuChangedEvent event, String when) {
        try {
            invalidate();
        } catch (RuntimeException e) {
            log.warn("[permBenchMenuCache] {} 무효화 실패 — TTL({}) 뒤 다시 읽는다 event={}", when, ttl, event, e);
        }
    }
}
