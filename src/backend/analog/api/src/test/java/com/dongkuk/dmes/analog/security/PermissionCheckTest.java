package com.dongkuk.dmes.analog.security;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;

/** 로그 조회·DB 조회 화면 권한 검사 — 실제 application.yml 의 주소 목록으로 HTTP 를 부른다. mcm 은 로컬 HTTP 서버가 대신한다. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "analog-express.log_base_dir=src/test/resources/fixture-logs",
        "analog-express.modules=test",
        "analog-express.client_types=app",
        "analog-express.stage=DEV",
        "analog-express.minimum_minutes_for_binary_search=99999",
        "analog-express.minimum_mega_bytes_for_multi_thread=99999",
        "cactus.security.client-key=test-analog-client-key",
        "cactus.security.permission-check.enabled=true"
})
@DisplayName("로그 조회·DB 조회 화면 권한 검사 — 실제 설정")
class PermissionCheckTest {

    private static final Map<String, String> KEYS = Map.of(
            "logger", "\"analog/logviewer/search\"", "dba", "\"analog/dbviewer/query\"", "both", "\"*\"");
    private static final List<String> ASKED = new CopyOnWriteArrayList<>();
    private static final HttpServer MCM = startMcm();

    @LocalServerPort
    int port;

    private final HttpClient client = HttpClient.newHttpClient();

    private static HttpServer startMcm() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
            server.createContext("/api/sec/perm-keys", ex -> {
                String user = ex.getRequestHeaders().getFirst("X-Authenticated-User");
                ASKED.add(user);
                byte[] body = ("{\"data\":{\"permKeys\":[" + KEYS.getOrDefault(user, "") + "]}}").getBytes(StandardCharsets.UTF_8);
                ex.sendResponseHeaders("down".equals(user) ? 500 : 200, body.length);
                ex.getResponseBody().write(body);
                ex.close();
            });
            server.start();
            return server;
        } catch (IOException e) {
            throw new ExceptionInInitializerError(e);
        }
    }

    @DynamicPropertySource
    static void mcm(DynamicPropertyRegistry registry) {
        registry.add("cactus.security.permission-check.mcm-base-url",
                () -> "http://" + MCM.getAddress().getHostString() + ":" + MCM.getAddress().getPort());
    }

    @AfterAll
    static void stop() {
        MCM.stop(0);
    }

    private HttpResponse<String> call(String user, String method, String path) throws Exception {
        return call("test-analog-client-key", user, method, path);
    }

    private HttpResponse<String> call(String key, String user, String method, String path) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("X-Client-Key", key).header("Content-Type", "application/json")
                .method(method, HttpRequest.BodyPublishers.ofString("{}"));
        if (user != null) b.header("X-Authenticated-User", user);
        return client.send(b.build(), HttpResponse.BodyHandlers.ofString());
    }

    /** DB 가 없는 시험이라 통과한 /db 요청은 다른 오류로 끝난다 — 권한 검사의 응답인지로 가린다. */
    private static boolean denied(HttpResponse<String> r) {
        return r.statusCode() == 403 && r.body().contains("\"errorCode\":\"A003\"");
    }

    @Test
    @DisplayName("로그 조회 권한으로 DB 조회를, DB 조회 권한으로 로그 조회를 부를 수 없다")
    void keysAreSeparate() throws Exception {
        assertThat(call("logger", "GET", "/api/meta").statusCode()).isEqualTo(200);
        assertThat(denied(call("logger", "POST", "/db/query"))).isTrue();
        assertThat(denied(call("logger", "GET", "/db/tables"))).isTrue();
        assertThat(denied(call("dba", "GET", "/api/meta"))).isTrue();
        assertThat(denied(call("dba", "GET", "/log/range/time"))).isTrue();
        assertThat(denied(call("dba", "POST", "/db/query"))).isFalse();
        assertThat(denied(call("guest", "GET", "/api/meta"))).isTrue();
    }

    @Test
    @DisplayName("적지 않은 주소와 모양을 바꾼 주소는 전체 권한으로도 403")
    void unknownPaths() throws Exception {
        for (String path : List.of("/", "/db/query/x", "/db/%71uery", "/db/query;a=1", "//db/query", "/log/range/time/")) {
            assertThat(call("both", "POST", path).statusCode()).as(path).isIn(400, 403);
        }
    }

    @Test
    @DisplayName("키 검사가 먼저다 — 키가 틀리면 mcm 에 묻지 않고 401, 사용자가 없으면 401, mcm 이 답하지 못하면 503")
    void orderAndFailure() throws Exception {
        assertThat(call("wrong", "intruder", "GET", "/api/meta").statusCode()).isEqualTo(401);
        assertThat(ASKED).doesNotContain("intruder");
        assertThat(call(null, "GET", "/api/meta").statusCode()).isEqualTo(401);
        assertThat(call("down", "GET", "/api/meta").statusCode()).isEqualTo(503);
        assertThat(client.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/actuator/health")).build(),
                HttpResponse.BodyHandlers.ofString()).statusCode()).isEqualTo(200);
    }
}
