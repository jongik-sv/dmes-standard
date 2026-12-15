package com.dongkuk.dmes.mdm.common.security;

import static org.assertj.core.api.Assertions.assertThat;

import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import com.sun.net.httpserver.HttpServer;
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
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/**
 * mdm 의 화면 권한 검사(2026-12-15) — 실제 application.yml 의 {@code permission-check} 설정으로 HTTP 를 부른다.
 * mcm 은 로컬 HTTP 서버가 대신한다. 막힌 응답은 {@code meta.code=A003}, 통과한 요청은 서비스 응답이다.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT, properties = {
        "cactus.security.client-key=" + MdmSecurityChainTest.TEST_CLIENT_KEY,
        "cactus.security.permission-check.enabled=true"})
@ActiveProfiles("local")
@DisplayName("mdm 화면 권한 검사 — 실제 설정")
class MdmPermissionCheckTest extends AbstractMdmSharedDbTest {

    private static final Map<String, String> KEYS = Map.of(
            "steward", "\"mdm/codeedit/search\",\"mdm/erdedit/view\"",
            "guest", "");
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
                ex.sendResponseHeaders(200, body.length);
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

    private HttpResponse<String> post(String user, String role, String path) throws Exception {
        return send(user, role, path, "POST");
    }

    private HttpResponse<String> send(String user, String role, String path, String method) throws Exception {
        String env = System.getenv("BACKEND_CLIENT_KEY");
        HttpRequest request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header("Content-Type", "application/json")
                .header("X-Client-Key", env != null && !env.isBlank() ? env : MdmSecurityChainTest.TEST_CLIENT_KEY)
                .header("X-Authenticated-User", user)
                .header("X-Authenticated-Role", role)
                .method(method, HttpRequest.BodyPublishers.ofString("{\"meta\":{},\"params\":{}}"))
                .build();
        return client.send(request, HttpResponse.BodyHandlers.ofString());
    }

    @Test
    @DisplayName("권한이 있는 action 만 실행된다")
    void grantedOnly() throws Exception {
        assertThat(post("steward", "MDM_STEWARD", "/oasis/codeEdit/search").statusCode()).isEqualTo(200);
        assertThat(post("steward", "MDM_STEWARD", "/api/mdm/oasis/codeEdit/save"))
                .satisfies(r -> assertThat(r.statusCode()).isEqualTo(403))
                .satisfies(r -> assertThat(r.body()).contains("A003", "접근 권한이 없습니다"));
        assertThat(post("guest", "SYSADMIN", "/oasis/codeEdit/search").statusCode()).as("역할 이름만으로는 통과하지 못한다").isEqualTo(403);
    }

    @Test
    @DisplayName("업무 모듈의 메타 캐시 · 개발 도구 · 계산기 위젯은 mcm 에 묻지 않고 통과한다")
    void exemptCallers() throws Exception {
        for (String module : List.of("mcm", "mls", "mpn", "mpp", "mqc")) {
            assertThat(post("system:" + module, "SYSTEM", "/oasis/metaFeed/search").statusCode()).as(module).isEqualTo(200);
        }
        assertThat(post("system:mls", "SYSTEM", "/oasis/codeEdit/search").statusCode()).isEqualTo(403);
        assertThat(post("erd-mcp", "MDM_STEWARD", "/api/mdm/oasis/erdEdit/search").statusCode()).isEqualTo(200);
        assertThat(post("mdm-meta-register", "MDM_STEWARD", "/api/mdm/oasis/columnMng/search").statusCode()).isEqualTo(200);
        assertThat(post("guest", "USER", "/oasis/ruleCalc/search").statusCode()).isEqualTo(200);
        assertThat(post("guest", "USER", "/oasis/metaFeed/search").statusCode()).as("사용자는 메타를 통째로 받지 못한다").isEqualTo(403);
        assertThat(ASKED).doesNotContain("system:mls", "erd-mcp", "mdm-meta-register");
    }

    @Test
    @DisplayName("ERD 실시간 주소는 ERD 편집 화면의 view 권한, 등록하지 않은 주소는 403")
    void erdStreamAndUnknown() throws Exception {
        assertThat(send("guest", "USER", "/api/mdm/erd/stream/mcm", "GET").statusCode()).isEqualTo(403);
        assertThat(send("steward", "USER", "/mdm/erd/stream/mcm", "GET").statusCode()).isEqualTo(403);
        HttpRequest stream = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/mdm/erd/stream/mcm"))
                .header("X-Client-Key", System.getenv().getOrDefault("BACKEND_CLIENT_KEY", MdmSecurityChainTest.TEST_CLIENT_KEY))
                .header("X-Authenticated-User", "steward").header("X-Authenticated-Role", "USER").GET().build();
        HttpResponse<java.io.InputStream> opened = client.send(stream, HttpResponse.BodyHandlers.ofInputStream());
        opened.body().close();
        assertThat(opened.statusCode()).isNotIn(401, 403, 503);
        // 시스템 주소는 컨트롤러가 호출자를 본다(권한키가 아니라 system:mcm)
        assertThat(post("steward", "USER", "/internal/mdm/userOwnership/summary").body()).doesNotContain("등록되지 않은 경로");
    }
}
