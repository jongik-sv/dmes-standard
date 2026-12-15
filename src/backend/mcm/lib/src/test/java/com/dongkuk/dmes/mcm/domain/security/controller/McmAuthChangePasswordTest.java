/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-15
 * 내용: 비밀번호 변경 — 기존 비밀번호 확인을 McmAuthService 에 맡기고, 실패하면 이력만 남기고 아무것도 바꾸지 않는지(권한관리 검토 ③)
 */
package com.dongkuk.dmes.mcm.domain.security.controller;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.cactus.common.ErrorCode;
import com.dongkuk.dmes.cactus.security.auth.PasswordEncoder;
import com.dongkuk.dmes.cactus.security.auth.SecUserRepository;
import com.dongkuk.dmes.mcm.audit.entity.LoginLog;
import com.dongkuk.dmes.mcm.audit.repository.LoginLogRepository;
import com.dongkuk.dmes.mcm.audit.repository.RevokedTokenRepository;
import com.dongkuk.dmes.mcm.domain.security.service.McmAuthService;
import com.dongkuk.dmes.mcm.domain.security.service.McmSecUserRepository;
import com.dongkuk.dmes.mcm.repository.SecUserPwdHisRepository;
import com.dongkuk.dmes.mcm.security.account.McmAccount;
import com.dongkuk.dmes.mcm.security.endpoint.UserPermCache;
import com.dongkuk.dmes.mcm.security.password.PasswordPolicyEvaluator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mock.web.MockHttpServletRequest;

import java.util.Base64;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

class McmAuthChangePasswordTest {

    private static final String SECRET = Base64.getEncoder()
            .encodeToString("change-pwd-test-secret-0123456789-abcdef".getBytes());

    private final McmAuthService authService = mock(McmAuthService.class);
    private final LoginLogRepository loginLogs = mock(LoginLogRepository.class);
    private final McmSecUserRepository accounts = mock(McmSecUserRepository.class);
    private final PasswordPolicyEvaluator policy = mock(PasswordPolicyEvaluator.class);
    private final PasswordEncoder encoder = mock(PasswordEncoder.class);
    private final McmAuthController controller = new McmAuthController(authService, loginLogs, mock(SecUserRepository.class),
            policy, mock(RevokedTokenRepository.class), mock(UserPermCache.class), encoder, accounts,
            mock(SecUserPwdHisRepository.class), SECRET);

    private void change(String userId) {
        controller.changePassword(Map.of("email", userId, "currentPassword", "old-pwd1", "newPassword", "new-pwd1",
                "confirmPassword", "new-pwd1"), new MockHttpServletRequest("PATCH", "/api/auth/change-password"));
    }

    private void rejectCurrent() {
        when(authService.verifyCurrentPassword(anyString(), anyString()))
                .thenThrow(new BusinessException(ErrorCode.AUTH_FAILED, "기존 비밀번호가 올바르지 않습니다."));
    }

    @Test
    @DisplayName("기존 비밀번호가 틀리면 LOGIN_FAIL 만 남기고, 새 비밀번호 정책은 보지 않고 바꾸지도 않는다")
    void wrongCurrentPassword() {
        rejectCurrent();
        when(accounts.findAccount("u1")).thenReturn(Optional.of(mock(McmAccount.class)));

        assertThatThrownBy(() -> change("u1")).isInstanceOf(BusinessException.class).hasMessage("기존 비밀번호가 올바르지 않습니다.");

        ArgumentCaptor<LoginLog> log = ArgumentCaptor.forClass(LoginLog.class);
        verify(loginLogs).save(log.capture());
        assertThat(log.getValue().getEventType()).isEqualTo("LOGIN_FAIL");
        verifyNoInteractions(policy);
        verify(accounts, never()).updatePassword(anyString(), any());
    }

    @Test
    @DisplayName("없는 계정은 같은 문구로 거절하고 이력을 남기지 않는다")
    void missingAccount() {
        rejectCurrent();
        when(accounts.findAccount("none")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> change("none")).hasMessage("기존 비밀번호가 올바르지 않습니다.");
        verifyNoInteractions(loginLogs);
    }

    @Test
    @DisplayName("기존 비밀번호가 맞으면 새 비밀번호로 바꾼다")
    void changes() {
        McmAccount acc = mock(McmAccount.class);
        when(authService.verifyCurrentPassword("u1", "old-pwd1")).thenReturn(acc);
        when(encoder.encode("new-pwd1")).thenReturn("HASH");
        when(accounts.updatePassword("u1", "HASH")).thenReturn(1);

        change("u1");

        verify(policy).validate("new-pwd1", "u1");
        verify(accounts).updatePassword("u1", "HASH");
    }
}
