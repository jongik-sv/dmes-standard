/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-29
 * 내용: 작업대 메뉴 캐시(m25 F2) — 한 번 읽고 같이 쓴다, TTL·무효화·이벤트·읽는 중 무효화
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.common.event.MenuChangedEvent;
import com.dongkuk.dmes.mcm.csa.commPermBench.repository.CommPermBenchQueryRepository;
import com.dongkuk.dmes.mcm.csa.commPermBench.repository.CommPermBenchQueryRepository.MenuRow;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PermBenchMenuCacheTest {

    /** 읽은 횟수를 센다. {@code duringLoad} 는 searchMenus 도중에 돈다(읽는 중 무효화 시험). */
    static class CountingQuery extends CommPermBenchQueryRepository {
        int menuReads;
        int nameReads;
        int useTpReads;
        List<MenuRow> menus = new ArrayList<>(List.of(new MenuRow("M1", null, "메뉴1", "obj1", "1", "Y", "Y", false, "WEB")));
        Runnable duringLoad = () -> { };

        @Override public List<MenuRow> searchMenus() {
            menuReads++;
            duringLoad.run();
            return menus;
        }
        @Override public Map<String, String> objectNames() { nameReads++; return Map.of("obj1", "오브젝트1"); }
        @Override public Map<String, String> objectUseTps() { useTpReads++; return Map.of("obj1", "Y"); }
    }

    /** 시험이 움직이는 시계. */
    static class MutableClock extends Clock {
        Instant now = Instant.parse("2026-11-29T00:00:00Z");
        @Override public ZoneOffset getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(java.time.ZoneId zone) { return this; }
        @Override public Instant instant() { return now; }
    }

    final CountingQuery query = new CountingQuery();
    final MutableClock clock = new MutableClock();
    final PermBenchMenuCache cache = new PermBenchMenuCache(query, clock, Duration.ofMinutes(5));

    @Test
    @DisplayName("세 목록을 한 번씩 읽고 TTL 안에서는 다시 읽지 않는다, 목록은 불변")
    void readsOnce() {
        assertThat(cache.menus()).extracting(MenuRow::menuId).containsExactly("M1");
        assertThat(cache.objectNames()).containsEntry("obj1", "오브젝트1");
        assertThat(cache.objectUseTps()).containsEntry("obj1", "Y");
        cache.menus();
        assertThat(query.menuReads).isEqualTo(1);
        assertThat(query.nameReads).isEqualTo(1);
        assertThat(query.useTpReads).isEqualTo(1);
        assertThatThrownBy(() -> cache.menus().add(null)).isInstanceOf(UnsupportedOperationException.class);
        assertThatThrownBy(() -> cache.objectNames().put("x", "y")).isInstanceOf(UnsupportedOperationException.class);
    }

    @Test
    @DisplayName("TTL 이 지나면 다시 읽는다")
    void expires() {
        cache.menus();
        clock.now = clock.now.plus(Duration.ofMinutes(5));
        cache.menus();
        assertThat(query.menuReads).isEqualTo(2);
    }

    @Test
    @DisplayName("MenuChangedEvent(즉시·트랜잭션 끝)와 invalidate 가 비운다 — 바뀐 메뉴가 바로 보인다")
    void invalidates() {
        cache.menus();
        query.menus = List.of(new MenuRow("M2", null, "메뉴2", "obj1", "1", "Y", "Y", false, "MOBIL"));
        cache.onChanged(new MenuChangedEvent(MenuChangedEvent.MENU));
        assertThat(cache.menus()).extracting(MenuRow::menuId).containsExactly("M2");
        cache.onChangedAfterCompletion(new MenuChangedEvent(MenuChangedEvent.OBJECT));
        cache.menus();
        cache.invalidate();
        cache.menus();
        assertThat(query.menuReads).isEqualTo(4);
    }

    @Test
    @DisplayName("읽는 도중 무효화가 오면 읽은 결과는 그 호출에만 주고 저장하지 않는다")
    void invalidatedDuringLoad() {
        query.duringLoad = () -> {
            query.duringLoad = () -> { };
            cache.invalidate();
        };
        assertThat(cache.menus()).extracting(MenuRow::menuId).containsExactly("M1");
        cache.menus();
        assertThat(query.menuReads).isEqualTo(2);
        cache.menus();
        assertThat(query.menuReads).isEqualTo(2);
    }

    @Test
    @DisplayName("TTL 0 = 캐시 없음(시험용 서비스 구성) — 부를 때마다 읽는다")
    void zeroTtl() {
        PermBenchMenuCache none = new PermBenchMenuCache(query, clock, Duration.ZERO);
        none.menus();
        none.menus();
        assertThat(query.menuReads).isEqualTo(2);
    }
}
