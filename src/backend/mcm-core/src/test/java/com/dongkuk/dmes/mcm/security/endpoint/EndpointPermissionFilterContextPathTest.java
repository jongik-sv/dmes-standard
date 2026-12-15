/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-15
 * 내용: WildFly 처럼 문맥 경로(/mcm)가 있는 배포와 인코딩된 경로에서도 권한 키를 뽑아 판정하는지(권한관리 검토 M2)
 */
package com.dongkuk.dmes.mcm.security.endpoint;

import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 예전에는 문맥 경로가 붙은 원래 URI 로 권한 키를 뽑아, WildFly({@code /mcm} 문맥)에서 REST 경로와 모듈 접두 OASIS 경로의
 * 키를 만들지 못하고 "RBAC 대상 아님" 으로 통과했다. {@code java -jar}(문맥 경로 없음)와 같은 결과여야 한다.
 */
class EndpointPermissionFilterContextPathTest {

    private static final String MEDIA_FILE = "/api/mcm/widgetMedia/file/0123456789abcdef0123456789abcdef";

    private final UserPermCache userPermCache = mock(UserPermCache.class);
    private final SecurityIdentity securityIdentity = mock(SecurityIdentity.class);
    private final EndpointPermissionFilter filter =
            new EndpointPermissionFilter(userPermCache, securityIdentity, "mcm", false);

    private void loginWith(PermKey... perms) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("u1", null, List.of()));
        when(securityIdentity.currentUserId()).thenReturn("u1");
        when(userPermCache.getPermissions("u1")).thenReturn(Set.of(perms));
    }

    @AfterEach
    void logout() {
        SecurityContextHolder.clearContext();
    }

    /** 다음 체인으로 갔으면 true, 403 이면 false. */
    private boolean passes(String contextPath, String method, String pathInContext) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest(method, contextPath + pathInContext);
        request.setContextPath(contextPath);
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(request, response, chain);
        boolean passed = chain.getRequest() == request;
        assertThat(response.getStatus()).as(contextPath + pathInContext).isEqualTo(passed ? 200 : 403);
        return passed;
    }

    private static PermKey oasis(String objId, String action) {
        return new PermKey("mcm", "oasis", objId, action);
    }

    @ParameterizedTest(name = "문맥 {0} · {1}")
    @CsvSource({
            "'',   /oasis/commRoleMng/save",
            "'',   /mcm/oasis/commRoleMng/save",
            "'',   /api/mcm/oasis/commRoleMng/save",
            "'',   /api/mcm/commWidgetMng/upload",
            "/mcm, /oasis/commRoleMng/save",
            "/mcm, /mcm/oasis/commRoleMng/save",
            "/mcm, /api/mcm/oasis/commRoleMng/save",
            "/mcm, /api/mcm/commWidgetMng/upload"})
    @DisplayName("권한이 없으면 문맥 경로와 관계없이 403")
    void deniedWithoutPermission(String contextPath, String path) throws Exception {
        loginWith(oasis("other", "search"));
        assertThat(passes(contextPath, "POST", path)).isFalse();
    }

    @ParameterizedTest(name = "문맥 {0} · {1}")
    @CsvSource({
            "'',   /oasis/commRoleMng/save",
            "'',   /api/mcm/commWidgetMng/upload",
            "/mcm, /oasis/commRoleMng/save",
            "/mcm, /mcm/oasis/commRoleMng/save",
            "/mcm, /api/mcm/oasis/commRoleMng/save",
            "/mcm, /api/mcm/commWidgetMng/upload"})
    @DisplayName("권한이 있으면 문맥 경로와 관계없이 통과")
    void allowedWithPermission(String contextPath, String path) throws Exception {
        loginWith(oasis("commRoleMng", "save"), oasis("commWidgetMng", "upload"));
        assertThat(passes(contextPath, "POST", path)).isTrue();
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(strings = {
            "/%6fasis/commRoleMng/save",
            "/mcm/%6Fasis/commRoleMng/save",
            "/%61pi/mcm/commWidgetMng/upload"})
    @DisplayName("고정 조각을 인코딩해도 키를 뽑는다 — Spring MVC 는 디코드한 경로로 매핑한다")
    void encodedFixedSegmentStillChecked(String path) throws Exception {
        loginWith(oasis("other", "search"));
        assertThat(passes("", "POST", path)).isFalse();
        assertThat(passes("/mcm", "POST", path)).isFalse();
    }

    @Test
    @DisplayName("로그인만 보는 경로(본인 메뉴·미디어 파일 내려받기)는 문맥 경로가 있어도 통과")
    void authOnlyStillPasses() throws Exception {
        loginWith();
        for (String contextPath : List.of("", "/mcm")) {
            assertThat(passes(contextPath, "POST", "/oasis/secUser/myMenus")).isTrue();
            assertThat(passes(contextPath, "GET", MEDIA_FILE)).isTrue();
            assertThat(passes(contextPath, "POST", MEDIA_FILE)).isFalse();
            assertThat(passes(contextPath, "GET", "/api/sec/perm-keys")).isTrue();
        }
    }
}
