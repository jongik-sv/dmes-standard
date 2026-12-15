package com.dongkuk.dmes.cactus.security.permission;

import com.dongkuk.dmes.cactus.security.permission.PermissionCheckProperties.Caller;
import com.dongkuk.dmes.cactus.security.permission.PermissionCheckProperties.Route;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

@DisplayName("업무 모듈 화면 권한 검사 — 주소별 판정")
class EndpointPermissionCheckFilterTest {

    private final List<String> asked = new ArrayList<>();
    private Set<String> keys = Set.of();
    private boolean mcmDown;
    private EndpointPermissionCheckFilter filter;

    @BeforeEach
    void setUp() {
        PermissionCheckProperties props = new PermissionCheckProperties();
        props.setLoginOnly(List.of("mdm/ruleCalc/view"));
        props.setRoutes(List.of(new Route("GET", "/api/mdm/erd/stream/[^/]+", "mdm/erdEdit/view")));
        props.setCallers(List.of(
                new Caller(List.of("system:mcm", "system:mls"), "SYSTEM", List.of("mdm/metaFeed/")),
                new Caller(List.of("erd-mcp"), null, List.of("mdm/erdedit/"))));
        PermissionKeySource source = (user, roles) -> {
            asked.add(user + "|" + roles);
            if (mcmDown) throw new IllegalStateException("연결 거부");
            return keys;
        };
        filter = new EndpointPermissionCheckFilter("mdm", props,
                new UserPermissionKeys(source, Duration.ofSeconds(60), Duration.ofSeconds(5), Duration.ofMinutes(5)));
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private void login(String user, String... authorities) {
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(
                user, null, AuthorityUtils.createAuthorityList(authorities)));
    }

    /** @return 통과면 200, 막으면 그 상태 */
    private int call(String method, String uri) throws Exception {
        return call(method, "", uri);
    }

    private int call(String method, String contextPath, String uri) throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest(method, contextPath + uri);
        req.setContextPath(contextPath);
        MockHttpServletResponse res = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(req, res, chain);
        if (chain.getRequest() == null) assertThat(res.getStatus()).isNotEqualTo(200);
        return res.getStatus();
    }

    @Test
    @DisplayName("OASIS 는 권한키가 있을 때만 — 세 주소 모양과 대소문자가 같은 키를 본다")
    void oasis() throws Exception {
        login("kim", "ROLE_USER");
        keys = Set.of("mdm/codeedit/save");
        assertThat(call("POST", "/oasis/codeEdit/save")).isEqualTo(200);
        assertThat(call("POST", "/mdm/oasis/codeEdit/save")).isEqualTo(200);
        assertThat(call("POST", "/api/mdm/oasis/codeEdit/save")).isEqualTo(200);
        assertThat(call("POST", "/oasis/codeEdit/delete")).isEqualTo(403);
        assertThat(asked).containsOnly("kim|ROLE_USER");
    }

    @Test
    @DisplayName("주소의 모듈 이름을 바꿔도 이 모듈의 권한키로 본다 — 예외 접두 이름을 써도 같다")
    void moduleNameInPathIsIgnored() throws Exception {
        login("kim", "ROLE_USER");
        keys = Set.of("mls/codeedit/save", "internal/codeedit/save");
        for (String uri : List.of("/mls/oasis/codeEdit/save", "/api/mls/oasis/codeEdit/save", "/internal/oasis/codeEdit/save",
                "/actuator/oasis/codeEdit/save", "/auth/oasis/codeEdit/save", "/dmomApi/oasis/codeEdit/save")) {
            assertThat(call("POST", uri)).as(uri).isEqualTo(403);
        }
    }

    @Test
    @DisplayName("문맥 경로가 있는 배포(WildFly /mdm)도 같은 판정")
    void contextPath() throws Exception {
        login("kim", "ROLE_USER");
        assertThat(call("POST", "/mdm", "/oasis/codeEdit/save")).isEqualTo(403);
        keys = Set.of("mdm/codeedit/save");
        login("lee", "ROLE_USER");
        assertThat(call("POST", "/mdm", "/oasis/codeEdit/save")).isEqualTo(200);
    }

    @Test
    @DisplayName("적어 둔 REST 주소는 그 권한키로, 적지 않은 주소는 403 — 인코딩으로 모양을 바꿔도 403")
    void routes() throws Exception {
        login("kim", "ROLE_USER");
        keys = Set.of("mdm/erdedit/view", "mdm/codeedit/save");
        assertThat(call("GET", "/api/mdm/erd/stream/mcm")).isEqualTo(200);
        assertThat(call("GET", "/api/mdm/erd/stream/%EC%9B%90%EA%B0%80")).isEqualTo(200);
        for (String[] c : new String[][] {{"POST", "/api/mdm/erd/stream/mcm"}, {"GET", "/mdm/erd/stream/mcm"},
                {"GET", "/api/mdm/erd/stream/mcm/x"}, {"POST", "/%6fasis/codeEdit/save"}, {"POST", "/service/codeEdit"},
                {"POST", "/query/a.b"}, {"GET", "/api/mls/sample-inventory-items"}, {"GET", "/"}}) {
            assertThat(call(c[0], c[1])).as(c[0] + " " + c[1]).isEqualTo(403);
        }
        login("lee", "ROLE_USER");
        keys = Set.of("mdm/codeedit/save");
        assertThat(call("GET", "/api/mdm/erd/stream/mcm")).isEqualTo(403);
    }

    @Test
    @DisplayName("로그인만 보는 주소 · 스스로 호출자를 보는 주소는 mcm 에 묻지 않는다")
    void exempt() throws Exception {
        login("kim", "ROLE_USER");
        for (String[] c : new String[][] {{"POST", "/oasis/ruleCalc/view"}, {"POST", "/api/mls/mdmMeta/columns"},
                {"GET", "/lov/master/B029"}, {"POST", "/internal/mdm/metaSignal"}, {"POST", "/internal/job/run"},
                {"POST", "/dmomApi/v1/receive"}, {"GET", "/actuator/health"}}) {
            assertThat(call(c[0], c[1])).as(c[1]).isEqualTo(200);
        }
        assertThat(asked).isEmpty();
        assertThat(call("POST", "/oasis/ruleCalc/viewAll")).as("앞부분만 같은 action").isEqualTo(403);
    }

    @Test
    @DisplayName("다른 모듈은 이름·역할이 맞을 때 적어 둔 권한키만 부른다")
    void systemCallers() throws Exception {
        login("system:mls", "ROLE_SYSTEM");
        assertThat(call("POST", "/oasis/metaFeed/search")).isEqualTo(200);
        assertThat(call("POST", "/oasis/codeEdit/save")).isEqualTo(403);
        login("system:mls", "ROLE_USER");
        assertThat(call("POST", "/oasis/metaFeed/search")).as("역할이 다르다").isEqualTo(403);
        login("erd-mcp", "ROLE_MDM_STEWARD");
        assertThat(call("POST", "/oasis/erdEdit/execute")).isEqualTo(200);
        assertThat(call("POST", "/oasis/codeEdit/save")).isEqualTo(403);
        assertThat(asked).isEmpty();
        login("system:unknown", "ROLE_SYSTEM");
        assertThat(call("POST", "/oasis/metaFeed/search")).as("적지 않은 이름").isEqualTo(403);
    }

    @Test
    @DisplayName("전체 권한(*, 비상용)은 OASIS 를 통과하지만 적지 않은 주소는 통과하지 못한다")
    void wildcard() throws Exception {
        login("admin", "ROLE_SYSADMIN");
        keys = Set.of("*");
        assertThat(call("POST", "/oasis/codeEdit/save")).isEqualTo(200);
        assertThat(call("GET", "/api/mls/sample-inventory-items")).isEqualTo(403);
    }

    @Test
    @DisplayName("로그인하지 않았으면 401, 권한을 확인할 수 없으면 503")
    void unauthenticatedAndUnavailable() throws Exception {
        assertThat(call("POST", "/oasis/codeEdit/save")).isEqualTo(401);
        assertThat(call("POST", "/auth/oasis/codeEdit/save")).isEqualTo(401);
        login("kim", "ROLE_USER");
        mcmDown = true;
        assertThat(call("POST", "/oasis/codeEdit/save")).isEqualTo(503);
    }
}
