package com.dongkuk.dmes.cactus.security.permission;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * 업무 모듈의 화면 권한 검사 — 포털(BFF)이 본 것을 모듈이 한 번 더 본다(2026-12-15).
 *
 * <p>지금까지 업무 모듈은 {@code X-Client-Key} 와 로그인만 보았다. 포털 검사에 빈틈이 있거나 포털을 거치지 않으면 권한 없이
 * 실행됐다. mcm 은 {@code EndpointPermissionFilter} 가 같은 일을 한다.
 *
 * <p>판정 순서:
 * <ol>
 *   <li>OASIS 주소({@code /oasis/…}, {@code /{모듈}/oasis/…}, {@code /api/{모듈}/oasis/…}) → {@code {이 모듈}/{objId}/{action}}.
 *       주소의 모듈 이름은 쓰지 않는다 — OASIS 는 그 자리에 아무 이름이나 받고 늘 이 모듈의 BPMN 을 실행한다.
 *       아래 예외 접두보다 먼저 본다({@code /internal/oasis/…} 도 BPMN 을 실행한다).</li>
 *   <li>{@code routes} 에 적은 주소 → 적은 권한키.</li>
 *   <li>화면 메타({@code /api/{모듈}/mdmMeta/…})·마스터 코드({@code /lov/master/…}) → 로그인만.</li>
 *   <li>스스로 호출자를 보는 주소({@code /internal/…}·{@code /dmomApi/…})와 {@code /actuator/…}·{@code /auth/…} → 보안 설정대로.</li>
 *   <li>그 밖 → 403. 주소는 온 글자 그대로 비교한다(인코딩으로 모양을 바꾼 주소도 여기로 온다).</li>
 * </ol>
 * 권한키가 정해지면 {@code login-only} → {@code callers} → 사용자의 권한키 순서로 본다. 권한을 확인할 수 없으면 503 이다.
 */
public class EndpointPermissionCheckFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(EndpointPermissionCheckFilter.class);

    private static final Pattern OASIS = Pattern.compile("^(?:(?:/api)?/[^/]+)?/oasis/([^/]+)/([^/]+)/?$");
    private static final Pattern LOGIN_ONLY_PATH = Pattern.compile("^(?:/api/[^/]+/mdmMeta|/lov/master)/.+$");
    private static final List<String> SELF_CHECKED = List.of("/internal/", "/dmomApi/", "/actuator/", "/auth/");

    private record Route(String method, Pattern path, String key) {
    }

    private final String module;
    private final Set<String> loginOnly;
    private final List<Route> routes;
    private final List<PermissionCheckProperties.Caller> callers;
    private final UserPermissionKeys permissionKeys;

    /** @param module 이 모듈의 이름({@code cactus.oasis.service-group}) — OASIS 권한키의 첫 조각 */
    public EndpointPermissionCheckFilter(String module, PermissionCheckProperties props, UserPermissionKeys permissionKeys) {
        this.module = lower(module);
        this.loginOnly = props.getLoginOnly().stream().map(EndpointPermissionCheckFilter::lower)
                .collect(Collectors.toUnmodifiableSet());
        this.routes = props.getRoutes().stream()
                .map(r -> new Route(r.method(), Pattern.compile("^" + r.path() + "$"), lower(r.key()))).toList();
        this.callers = List.copyOf(props.getCallers());
        this.permissionKeys = permissionKeys;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String path = request.getRequestURI().substring(request.getContextPath().length());
        String key = keyOf(request.getMethod(), path);
        if (key == null && (LOGIN_ONLY_PATH.matcher(path).matches() || SELF_CHECKED.stream().anyMatch(path::startsWith))) {
            chain.doFilter(request, response); // 로그인 여부는 보안 설정(authorizeHttpRequests)이 본다
            return;
        }

        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || auth instanceof AnonymousAuthenticationToken) {
            send(response, HttpServletResponse.SC_UNAUTHORIZED, "A001", "인증이 필요합니다.");
            return;
        }
        String user = auth.getName();
        if (key == null) {
            log.warn("[permission-check] 403 등록되지 않은 경로 user={} {} {}", user, request.getMethod(), path);
            send(response, HttpServletResponse.SC_FORBIDDEN, "A003", "등록되지 않은 경로입니다.");
            return;
        }

        boolean allowed;
        try {
            allowed = loginOnly.contains(key) || allows(auth, key);
        } catch (UserPermissionKeys.UnavailableException e) {
            log.error("[permission-check] 503 권한 확인 실패 user={} permKey={} 이유={}", user, key, String.valueOf(e.getCause()));
            send(response, HttpServletResponse.SC_SERVICE_UNAVAILABLE, "A003", "권한을 확인할 수 없습니다. 잠시 뒤 다시 시도하세요.");
            return;
        }
        if (!allowed) {
            log.warn("[permission-check] 403 권한 없음 user={} {} {} permKey={}", user, request.getMethod(), path, key);
            send(response, HttpServletResponse.SC_FORBIDDEN, "A003", "접근 권한이 없습니다.");
            return;
        }
        chain.doFilter(request, response);
    }

    private String keyOf(String method, String path) {
        Matcher oasis = OASIS.matcher(path);
        if (oasis.matches()) return module + "/" + lower(oasis.group(1)) + "/" + lower(oasis.group(2));
        for (Route r : routes) {
            if (r.method().equals(method) && r.path().matcher(path).matches()) return r.key();
        }
        return null;
    }

    /** 이름이 {@code callers} 에 있으면 거기 적은 키만 본다(사용자 표에 없는 이름이라 mcm 에 묻지 않는다). */
    private boolean allows(Authentication auth, String key) {
        String user = auth.getName();
        Set<String> authorities = new HashSet<>();
        for (GrantedAuthority a : auth.getAuthorities()) authorities.add(a.getAuthority());

        boolean registeredCaller = false;
        for (PermissionCheckProperties.Caller c : callers) {
            if (!c.names().contains(user)) continue;
            registeredCaller = true;
            boolean roleOk = c.role() == null || c.role().isBlank() || authorities.contains("ROLE_" + c.role());
            if (roleOk && c.keys().stream().anyMatch(k -> key.startsWith(lower(k)))) return true;
        }
        return !registeredCaller && permissionKeys.allows(user, String.join(",", authorities), key);
    }

    private static String lower(String s) {
        return s.toLowerCase(Locale.ROOT);
    }

    private static void send(HttpServletResponse response, int status, String code, String message) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write(
                "{\"meta\":{\"success\":false,\"code\":\"" + code + "\",\"message\":\"" + message + "\"}}");
    }
}
