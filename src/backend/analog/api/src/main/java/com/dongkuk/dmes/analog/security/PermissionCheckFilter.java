package com.dongkuk.dmes.analog.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;
import java.util.regex.Pattern;

/**
 * 로그 조회·DB 조회 화면 권한 검사 — 포털(BFF)이 본 것을 analog 가 한 번 더 본다(2026-12-15).
 * 주소마다 필요한 권한키가 정해져 있어({@code cactus.security.permission-check.routes}) 로그 조회 권한으로 DB 조회를 부를 수 없다.
 *
 * <p>{@link ClientKeyFilter} 다음에 돈다 — {@code X-Authenticated-User} 는 키 검사를 통과한 뒤에만 믿을 수 있다.
 * 주소는 온 글자 그대로 비교하고, 적지 않은 주소는 403 이다. 권한을 확인할 수 없으면 503 이다.
 */
public class PermissionCheckFilter extends OncePerRequestFilter {

    /** @param path 문맥 경로를 뺀 주소 전체와 맞출 정규식 */
    public record Route(String method, String path, String key) {
    }

    private record Compiled(String method, Pattern path, String key) {
    }

    private static final Logger log = LoggerFactory.getLogger(PermissionCheckFilter.class);

    private final List<Compiled> routes;
    private final UserPermissionKeys permissionKeys;

    public PermissionCheckFilter(List<Route> routes, UserPermissionKeys permissionKeys) {
        this.routes = routes.stream()
                .map(r -> new Compiled(r.method(), Pattern.compile("^" + r.path() + "$"), r.key())).toList();
        this.permissionKeys = permissionKeys;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String path = request.getRequestURI().substring(request.getContextPath().length());
        if (path.startsWith("/actuator/")) {
            chain.doFilter(request, response);
            return;
        }
        String user = request.getHeader("X-Authenticated-User");
        if (user == null || user.isBlank()) {
            send(response, HttpServletResponse.SC_UNAUTHORIZED, "A001", "인증이 필요합니다");
            return;
        }
        String key = routes.stream()
                .filter(r -> r.method().equals(request.getMethod()) && r.path().matcher(path).matches())
                .map(Compiled::key).findFirst().orElse(null);
        if (key == null) {
            log.warn("[permission-check] 403 등록되지 않은 경로 user={} {} {}", user, request.getMethod(), path);
            send(response, HttpServletResponse.SC_FORBIDDEN, "A003", "등록되지 않은 경로입니다");
            return;
        }
        String roles = request.getHeader("X-Authenticated-Role");
        boolean allowed;
        try {
            allowed = permissionKeys.allows(user, roles == null ? "" : roles, key);
        } catch (UserPermissionKeys.UnavailableException e) {
            log.error("[permission-check] 503 권한 확인 실패 user={} permKey={} 이유={}", user, key, String.valueOf(e.getCause()));
            send(response, HttpServletResponse.SC_SERVICE_UNAVAILABLE, "A003", "권한을 확인할 수 없습니다. 잠시 뒤 다시 시도하세요");
            return;
        }
        if (!allowed) {
            log.warn("[permission-check] 403 권한 없음 user={} {} {} permKey={}", user, request.getMethod(), path, key);
            send(response, HttpServletResponse.SC_FORBIDDEN, "A003", "접근 권한이 없습니다");
            return;
        }
        chain.doFilter(request, response);
    }

    /** {@link ClientKeyFilter} 의 401 과 같은 모양. */
    private static void send(HttpServletResponse response, int status, String code, String message) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"success\":false,\"data\":null,\"message\":\"" + message
                + "\",\"errorCode\":\"" + code + "\"}");
    }
}
