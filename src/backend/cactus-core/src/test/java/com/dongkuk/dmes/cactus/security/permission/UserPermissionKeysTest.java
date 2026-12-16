package com.dongkuk.dmes.cactus.security.permission;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@DisplayName("사용자별 권한키 — 캐시 · 다시 받기 · mcm 중단")
class UserPermissionKeysTest {

    private static final String KEY = "mdm/codeedit/save";

    private long now;
    private Set<String> answer = Set.of(KEY);
    private boolean down;
    private int loads;

    private final UserPermissionKeys keys = new UserPermissionKeys((user, roles) -> {
        loads++;
        if (down) throw new IllegalStateException("연결 거부");
        return answer;
    }, Duration.ofSeconds(60), Duration.ofSeconds(5), Duration.ofMinutes(5), () -> now);

    @Test
    @DisplayName("60초 동안 한 번만 받고, 회수한 권한은 60초 안에 막힌다")
    void ttl() {
        assertThat(keys.allows("kim", "", KEY)).isTrue();
        answer = Set.of();
        now = 60_000;
        assertThat(keys.allows("kim", "", KEY)).isTrue();
        assertThat(loads).isEqualTo(1);
        now = 60_001;
        assertThat(keys.allows("kim", "", KEY)).isFalse();
    }

    @Test
    @DisplayName("방금 준 권한은 5초 뒤면 통하고, 권한 없는 요청이 몰려도 5초에 한 번만 받는다")
    void recheckOnDeny() {
        answer = Set.of();
        assertThat(keys.allows("kim", "", KEY)).isFalse();
        assertThat(keys.allows("kim", "", KEY)).isFalse();
        assertThat(loads).isEqualTo(1);
        answer = Set.of(KEY);
        now = 5_001;
        assertThat(keys.allows("kim", "", KEY)).isTrue();
        assertThat(loads).isEqualTo(2);
    }

    @Test
    @DisplayName("mcm 이 멈추면 만료 뒤 5분까지 옛 값, 그 뒤에는 확인 불가 — 옛 값을 쓰는 동안 5초에 한 번만 다시 부른다")
    void stale() {
        keys.allows("kim", "", KEY);
        down = true;
        now = 70_000;
        assertThat(keys.allows("kim", "", KEY)).isTrue();
        assertThat(keys.allows("kim", "", KEY)).isTrue();
        assertThat(loads).isEqualTo(2);
        now = 360_001;
        assertThatThrownBy(() -> keys.allows("kim", "", KEY)).isInstanceOf(UserPermissionKeys.UnavailableException.class);
        assertThatThrownBy(() -> keys.allows("lee", "", KEY)).isInstanceOf(UserPermissionKeys.UnavailableException.class);
    }

    @Test
    @DisplayName("mcm 응답 읽기 — 헤더를 싣고 소문자로 받는다. 401(사용 중지 계정)은 권한 없음, 500 은 실패")
    void mcmSource() throws Exception {
        AtomicInteger status = new AtomicInteger(200);
        AtomicReference<String> headers = new AtomicReference<>();
        HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/mcm/api/sec/perm-keys", ex -> {
            headers.set(ex.getRequestHeaders().getFirst("X-Client-Key") + "|"
                    + ex.getRequestHeaders().getFirst("X-Authenticated-User") + "|"
                    + ex.getRequestHeaders().getFirst("X-Authenticated-Role"));
            byte[] body = "{\"data\":{\"permKeys\":[\"mdm/codeEdit/save\"],\"roles\":[]}}".getBytes(StandardCharsets.UTF_8);
            ex.sendResponseHeaders(status.get(), body.length);
            ex.getResponseBody().write(body);
            ex.close();
        });
        server.start();
        try {
            PermissionCheckProperties props = new PermissionCheckProperties();
            props.setMcmBaseUrl("http://" + server.getAddress().getHostString() + ":" + server.getAddress().getPort() + "/mcm/");
            McmPermissionKeySource source = new McmPermissionKeySource(props, "k1");
            assertThat(source.load("kim", "ROLE_USER")).containsExactly(KEY);
            assertThat(headers.get()).isEqualTo("k1|kim|ROLE_USER");
            status.set(401);
            assertThat(source.load("kim", "")).isEmpty();
            status.set(500);
            assertThatThrownBy(() -> source.load("kim", "")).isInstanceOf(RuntimeException.class);
        } finally {
            server.stop(0);
        }
    }
}
