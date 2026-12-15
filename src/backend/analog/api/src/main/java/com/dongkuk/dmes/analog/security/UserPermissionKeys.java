package com.dongkuk.dmes.analog.security;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.time.Duration;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.LongSupplier;

/**
 * 사용자별 권한키를 잠시 들고 있으면서 권한을 판정한다. cactus-core 의 같은 이름 클래스와 같은 규칙이다(analog 는 cactus-core 를 쓰지 않는다).
 * <ul>
 *   <li>{@code cache-ttl}(60초) 동안 그대로 쓴다.</li>
 *   <li>권한이 없다고 나오면 {@code recheck-after}(5초)보다 오래된 값은 한 번 다시 받는다 — 방금 준 권한이 바로 통한다.</li>
 *   <li>받지 못하면 만료 뒤 {@code stale-max}(5분)까지 옛 값을 쓰고, 그것도 없으면 {@link UnavailableException}.</li>
 * </ul>
 */
public class UserPermissionKeys {

    /** 사용자의 권한키를 주는 곳. 받지 못하면 예외를 던진다. */
    @FunctionalInterface
    interface Source {
        Set<String> load(String userId, String roles);
    }

    /** 권한키를 받지 못했고 쓸 수 있는 옛 값도 없다. */
    public static class UnavailableException extends RuntimeException {
        UnavailableException(Throwable cause) {
            super("권한키를 받지 못했습니다", cause);
        }
    }

    private static final Logger log = LoggerFactory.getLogger(UserPermissionKeys.class);

    /** 이보다 많으면 더 쓸 수 없는 값을 지운다. */
    private static final int CLEAN_OVER = 2_000;
    /** 옛 값을 쓰는 동안 mcm 을 다시 부르기까지의 간격(ms). */
    private static final long RETRY_MS = 5_000;

    /** @param retryAt 이 시각(ms) 전에는 다시 받지 않는다(받기에 실패해 옛 값을 쓰는 동안). */
    private record Entry(Set<String> keys, long loadedAt, long retryAt) {
        boolean allows(String key) {
            return keys.contains("*") || keys.contains(key);
        }
    }

    private final Source source;
    private final long ttlMs;
    private final long recheckMs;
    private final long staleMs;
    private final LongSupplier clockMs;
    private final Map<String, Entry> cache = new ConcurrentHashMap<>();
    /** 같은 사용자의 요청이 몰려도 mcm 은 한 번만 부른다. */
    private final Object[] locks = new Object[64];

    public UserPermissionKeys(Source source, Duration ttl, Duration recheckAfter, Duration staleMax) {
        this(source, ttl, recheckAfter, staleMax, () -> System.nanoTime() / 1_000_000);
    }

    UserPermissionKeys(Source source, Duration ttl, Duration recheckAfter, Duration staleMax,
                       LongSupplier clockMs) {
        this.source = source;
        this.ttlMs = ttl.toMillis();
        this.recheckMs = recheckAfter.toMillis();
        this.staleMs = staleMax.toMillis();
        this.clockMs = clockMs;
        for (int i = 0; i < locks.length; i++) locks[i] = new Object();
    }

    /** @throws UnavailableException 권한을 확인할 수 없을 때 — 통과시키지 않는다 */
    public boolean allows(String userId, String roles, String key) {
        return current(userId, roles, ttlMs).allows(key)
                || current(userId, roles, Math.min(recheckMs, ttlMs)).allows(key);
    }

    private Entry current(String userId, String roles, long maxAgeMs) {
        Entry e = cache.get(userId);
        if (usable(e, maxAgeMs)) return e;
        synchronized (locks[Math.floorMod(userId.hashCode(), locks.length)]) {
            e = cache.get(userId);
            if (usable(e, maxAgeMs)) return e;
            Entry next;
            try {
                next = new Entry(source.load(userId, roles), clockMs.getAsLong(), 0);
            } catch (RuntimeException ex) {
                long now = clockMs.getAsLong();
                if (e == null || now - e.loadedAt() > ttlMs + staleMs) throw new UnavailableException(ex);
                log.warn("[permission-check] 권한키를 받지 못해 이전 값을 씁니다. user={} 이유={}", userId, ex.toString());
                next = new Entry(e.keys(), e.loadedAt(), now + RETRY_MS);
            }
            if (cache.size() > CLEAN_OVER) {
                long now = clockMs.getAsLong();
                cache.values().removeIf(v -> now - v.loadedAt() > ttlMs + staleMs);
            }
            cache.put(userId, next);
            return next;
        }
    }

    private boolean usable(Entry e, long maxAgeMs) {
        if (e == null) return false;
        long now = clockMs.getAsLong();
        return now - e.loadedAt() <= maxAgeMs || now < e.retryAt();
    }
}
