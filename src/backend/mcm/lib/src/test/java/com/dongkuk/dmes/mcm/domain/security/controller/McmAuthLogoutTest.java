/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-10
 * 내용: 로그아웃이 사용자 ID 를 서명 확인한 토큰에서 읽는지, 유효한 토큰만 회수하는지
 */
package com.dongkuk.dmes.mcm.domain.security.controller;

import com.dongkuk.dmes.cactus.security.auth.PasswordEncoder;
import com.dongkuk.dmes.cactus.security.auth.SecUserRepository;
import com.dongkuk.dmes.mcm.audit.entity.LoginLog;
import com.dongkuk.dmes.mcm.audit.entity.RevokedToken;
import com.dongkuk.dmes.mcm.audit.repository.LoginLogRepository;
import com.dongkuk.dmes.mcm.audit.repository.RevokedTokenRepository;
import com.dongkuk.dmes.mcm.domain.security.service.McmAuthService;
import com.dongkuk.dmes.mcm.domain.security.service.McmSecUserRepository;
import com.dongkuk.dmes.mcm.repository.SecUserPwdHisRepository;
import com.dongkuk.dmes.mcm.security.endpoint.UserPermCache;
import com.dongkuk.dmes.mcm.security.password.PasswordPolicyEvaluator;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockHttpServletRequest;

import javax.crypto.SecretKey;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class McmAuthLogoutTest {

    private static final String SECRET = Base64.getEncoder()
            .encodeToString("logout-test-secret-0123456789-abcdefghij".getBytes());
    private static final String OTHER_SECRET = Base64.getEncoder()
            .encodeToString("other-secret-xxxxxxxxxxxxxxxxxxxxxxxxxxxx".getBytes());

    private final LoginLogRepository loginLogs = mock(LoginLogRepository.class);
    private final RevokedTokenRepository revoked = mock(RevokedTokenRepository.class);
    private final UserPermCache permCache = mock(UserPermCache.class);

    private McmAuthController controller() {
        when(revoked.findById(anyString())).thenReturn(Optional.empty());
        return new McmAuthController(mock(McmAuthService.class), loginLogs, mock(SecUserRepository.class),
                mock(PasswordPolicyEvaluator.class), revoked, permCache, mock(PasswordEncoder.class),
                mock(McmSecUserRepository.class), mock(SecUserPwdHisRepository.class), SECRET);
    }

    private static String token(String secret, String sub, String jti, Instant exp) {
        SecretKey key = Keys.hmacShaKeyFor(Decoders.BASE64.decode(secret));
        return Jwts.builder().subject(sub).id(jti)
                .issuedAt(Date.from(exp.minusSeconds(28800))).expiration(Date.from(exp))
                .signWith(key).compact();
    }

    private static MockHttpServletRequest bearer(String token) {
        MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/auth/logout");
        if (token != null) req.addHeader("Authorization", "Bearer " + token);
        return req;
    }

    private String loggedOutUser() {
        ArgumentCaptor<LoginLog> log = ArgumentCaptor.forClass(LoginLog.class);
        verify(loginLogs).save(log.capture());
        assertThat(log.getValue().getEventType()).isEqualTo("LOGOUT");
        return log.getValue().getUserId();
    }

    @Test
    @DisplayName("유효한 토큰: 본문 userId 가 달라도 토큰 sub 로 LOGOUT 을 남기고 jti 를 회수한다")
    void validTokenWinsOverBody() {
        String t = token(SECRET, "u1", "jti-1", Instant.now().plusSeconds(3600));
        controller().logout(Map.of("userId", "someone-else"), bearer(t));

        assertThat(loggedOutUser()).isEqualTo("u1");
        verify(permCache).invalidate("u1");
        ArgumentCaptor<RevokedToken> rt = ArgumentCaptor.forClass(RevokedToken.class);
        verify(revoked).save(rt.capture());
        assertThat(rt.getValue().getJti()).isEqualTo("jti-1");
        assertThat(rt.getValue().getUserId()).isEqualTo("u1");
    }

    @Test
    @DisplayName("만료된 토큰: 서명이 맞으면 sub 로 LOGOUT 을 남기고, 회수는 하지 않는다")
    void expiredTokenStillIdentifiesUser() {
        String t = token(SECRET, "u2", "jti-2", Instant.now().minusSeconds(60));
        controller().logout(null, bearer(t));

        assertThat(loggedOutUser()).isEqualTo("u2");
        verify(revoked, never()).save(any());
    }

    @Test
    @DisplayName("서명이 틀린 토큰이나 토큰 없이 본문 userId 만 오면 아무것도 남기지 않는다")
    void noTrustedTokenNoRecord() {
        String t = token(OTHER_SECRET, "attacker", "jti-3", Instant.now().plusSeconds(3600));
        controller().logout(Map.of("userId", "u3"), bearer(t));
        controller().logout(Map.of("userId", "u3"), bearer(null));

        verify(loginLogs, never()).save(any());
        verify(permCache, never()).invalidate(anyString());
        verify(revoked, never()).save(any());
    }

    @Test
    @DisplayName("토큰도 본문도 없으면 아무것도 남기지 않는다")
    void nothingToLogOut() {
        controller().logout(null, bearer(null));

        verify(loginLogs, never()).save(any());
        verify(revoked, never()).save(any());
    }
}
