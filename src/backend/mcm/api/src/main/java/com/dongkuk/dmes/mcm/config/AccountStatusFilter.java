package com.dongkuk.dmes.mcm.config;

import com.dongkuk.dmes.cactus.dmom.DmomProperties;
import com.dongkuk.dmes.mcm.security.account.AccountStatusCache;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Collection;
import java.util.HashSet;
import java.util.Set;

/**
 * 계정 상태 필터(2026-11-28, 시안 「사용자 비활성화·퇴직 처리」 D2) — JWT 가 살아 있어도 계정이 비활성·퇴직·기한 밖이면
 * SecurityContext 를 비우고 401 로 끊는다. 잠금은 끊지 않는다(들어와 있던 세션은 그대로 둔다).
 *
 * <p>상태는 {@link AccountStatusCache}(사람별 10분)에서 읽는다. 상태를 바꾸는 저장이 그 사람 캐시를 비우므로
 * 같은 서버의 다음 요청부터 끊긴다. 등록 위치 = {@link RevokedTokenFilter} 뒤, 권한 필터 앞.
 *
 * <p>서버끼리 부르는 시스템 호출자는 사람이 아니라 사용자 표에 없다. 이름이 정해진 목록(MDM 변경 신호 {@code system:mdm}, 전문 수신
 * {@code cactus.dmom.receive-callers})에 있고 역할이 {@code SYSTEM} 일 때만 계정 상태를 보지 않는다(2026-12-15 — 전에는 없는 계정으로
 * 보고 401 로 끊어 MDM 변경이 정기 확인 5분 뒤에야 mcm 에 반영됐다).
 */
@Component
public class AccountStatusFilter extends OncePerRequestFilter {

    /** 끊을 때 본문 — 회수 토큰 응답과 같은 모양. 코드 A006(ACCOUNT_DISABLED). */
    static final String BODY = "{\"meta\":{\"success\":false,\"code\":\"A006\",\"message\":\"계정 상태가 바뀌어 로그아웃되었습니다\"}}";

    /** MDM 변경 신호({@code POST /internal/mdm/metaSignal})를 보내는 주체. */
    static final String MDM_SIGNAL_CALLER = "system:mdm";
    static final String SYSTEM_AUTHORITY = "ROLE_SYSTEM";

    private final AccountStatusCache accountStatusCache;
    /** 사용자 표에 없는 것이 정상인 호출자 — {@link #MDM_SIGNAL_CALLER} + 전문 수신 호출자({@code cactus.dmom.receive-callers}). */
    private final Set<String> systemCallers;

    @Autowired
    public AccountStatusFilter(AccountStatusCache accountStatusCache, ObjectProvider<DmomProperties> dmomProperties) {
        this(accountStatusCache, dmomProperties.stream().findFirst().map(DmomProperties::getReceiveCallers).orElse(null));
    }

    AccountStatusFilter(AccountStatusCache accountStatusCache, Collection<String> dmomCallers) {
        this.accountStatusCache = accountStatusCache;
        Set<String> callers = new HashSet<>();
        callers.add(MDM_SIGNAL_CALLER);
        if (dmomCallers != null) callers.addAll(dmomCallers);
        this.systemCallers = Set.copyOf(callers);
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        String userId = auth != null && auth.isAuthenticated() ? auth.getName() : null;
        if (userId != null && !"anonymousUser".equals(userId) && !isSystemCaller(auth)
                && accountStatusCache.shouldCut(userId)) {
            SecurityContextHolder.clearContext();
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            response.setContentType("application/json;charset=UTF-8");
            response.getWriter().write(BODY);
            return;
        }
        chain.doFilter(request, response);
    }

    /** 정해진 시스템 호출자인가 — 이름과 역할({@code SYSTEM})을 모두 본다. */
    private boolean isSystemCaller(Authentication auth) {
        return systemCallers.contains(auth.getName())
                && auth.getAuthorities().stream().anyMatch(a -> SYSTEM_AUTHORITY.equals(a.getAuthority()));
    }
}
