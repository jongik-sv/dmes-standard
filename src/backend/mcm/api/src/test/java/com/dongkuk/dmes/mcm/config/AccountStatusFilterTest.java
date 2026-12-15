package com.dongkuk.dmes.mcm.config;

import com.dongkuk.dmes.cactus.dmom.DmomProperties;
import com.dongkuk.dmes.mcm.security.account.AccountStatusCache;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 계정 상태 필터 — 사람은 사용자 표의 상태로 끊고, 정해진 시스템 호출자(이름 + 역할 SYSTEM)는 사용자 표를 보지 않고 통과시킨다.
 * 2026-11-28 부터 사용자 표에 없는 {@code system:mdm} 을 퇴직자처럼 끊어 MDM 변경 신호가 mcm 에서 늘 401 이었다(2026-12-15).
 */
class AccountStatusFilterTest {

    private final AccountStatusCache cache = mock(AccountStatusCache.class);

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    /** 사용자 표에 없거나 막힌 계정(shouldCut = true)으로 요청했을 때 통과했으면 true. */
    private boolean passes(AccountStatusFilter filter, String user, String... authorities) throws Exception {
        when(cache.shouldCut(anyString())).thenReturn(true);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(user, null, AuthorityUtils.createAuthorityList(authorities)));
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockFilterChain chain = new MockFilterChain();
        filter.doFilter(new MockHttpServletRequest("POST", "/internal/mdm/metaSignal"), response, chain);
        boolean passed = chain.getRequest() != null;
        assertThat(response.getStatus()).isEqualTo(passed ? 200 : 401);
        return passed;
    }

    private AccountStatusFilter filter(DmomProperties dmom) {
        return new AccountStatusFilter(cache, dmom == null ? null : dmom.getReceiveCallers());
    }

    @Test
    @DisplayName("MDM 변경 신호(system:mdm + SYSTEM) — 사용자 표에 없어도 통과")
    void mdmSignalPasses() throws Exception {
        assertThat(passes(filter(new DmomProperties()), "system:mdm", "ROLE_SYSTEM")).isTrue();
    }

    @Test
    @DisplayName("전문 수신 호출자(cactus.dmom.receive-callers + SYSTEM) — 통과. 목록을 바꾸면 그 목록을 따른다")
    void dmomCallersPass() throws Exception {
        AccountStatusFilter byDefault = filter(new DmomProperties());
        assertThat(passes(byDefault, "SERAI", "ROLE_SYSTEM")).isTrue();
        assertThat(passes(byDefault, "CARAVANHUB", "ROLE_SYSTEM")).isTrue();

        DmomProperties changed = new DmomProperties();
        changed.setReceiveCallers(List.of("HUB2"));
        assertThat(passes(filter(changed), "HUB2", "ROLE_SYSTEM")).isTrue();
        assertThat(passes(filter(changed), "SERAI", "ROLE_SYSTEM")).isFalse();
    }

    @Test
    @DisplayName("이름만 같거나 역할만 SYSTEM 이면 통과하지 못한다 — 두 조건을 모두 본다")
    void bothConditionsRequired() throws Exception {
        AccountStatusFilter f = filter(new DmomProperties());
        assertThat(passes(f, "system:mdm", "ROLE_SYSADMIN")).isFalse();
        assertThat(passes(f, "system:mdm")).isFalse();
        assertThat(passes(f, "SERAI", "ROLE_USER")).isFalse();
        assertThat(passes(f, "hong", "ROLE_SYSTEM")).isFalse();
        assertThat(passes(f, "system:etc", "ROLE_SYSTEM")).isFalse();
    }

    @Test
    @DisplayName("전문 설정이 없는 환경(cactus.dmom 꺼짐) — MDM 신호만 통과")
    void withoutDmom() throws Exception {
        assertThat(passes(filter(null), "system:mdm", "ROLE_SYSTEM")).isTrue();
        assertThat(passes(filter(null), "SERAI", "ROLE_SYSTEM")).isFalse();
    }

    @Test
    @DisplayName("사람 — 비활성·퇴직이면 SYSADMIN 이어도 401·A006 이고 인증을 비운다, 정상 계정은 통과")
    void peopleAsBefore() throws Exception {
        AccountStatusFilter f = filter(new DmomProperties());
        assertThat(passes(f, "retired", "ROLE_SYSADMIN")).isFalse();
        assertThat(SecurityContextHolder.getContext().getAuthentication()).isNull();

        when(cache.shouldCut("hong")).thenReturn(false);
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("hong", null, AuthorityUtils.createAuthorityList("ROLE_USER")));
        MockFilterChain chain = new MockFilterChain();
        f.doFilter(new MockHttpServletRequest(), new MockHttpServletResponse(), chain);
        assertThat(chain.getRequest()).isNotNull();
    }
}
