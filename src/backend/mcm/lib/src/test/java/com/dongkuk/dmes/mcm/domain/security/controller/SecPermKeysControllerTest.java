/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-01
 * 내용: perm-keys 응답이 지금 받는 역할(roles)을 함께 주는지 — BFF 가 세션 쿠키의 옛 roles 대신 쓴다(S34)
 */
package com.dongkuk.dmes.mcm.domain.security.controller;

import com.dongkuk.dmes.cactus.autoconfigure.CactusProperties;
import com.dongkuk.dmes.cactus.common.ApiResponse;
import com.dongkuk.dmes.cactus.security.auth.PasswordEncoder;
import com.dongkuk.dmes.cactus.security.auth.SecUserRepository;
import com.dongkuk.dmes.cactus.security.jwt.JwtTokenProvider;
import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.domain.security.service.McmAuthService;
import com.dongkuk.dmes.mcm.domain.security.service.McmSecUserRepository;
import com.dongkuk.dmes.mcm.domain.security.service.SysadminLockAlert;
import com.dongkuk.dmes.mcm.entity.SecUserMapping;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.security.endpoint.UserPermCache;
import com.dongkuk.dmes.mcm.security.password.PasswordPolicyEvaluator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class SecPermKeysControllerTest {

    private final SecUserMappingRepository userMappings = mock(SecUserMappingRepository.class);
    private final SecRoleGroupMappingRepository groupMappings = mock(SecRoleGroupMappingRepository.class);
    private final UserPermCache permCache = mock(UserPermCache.class);
    private final SecurityIdentity identity = mock(SecurityIdentity.class);

    private SecPermKeysController controller() {
        McmAuthService auth = new McmAuthService(mock(JwtTokenProvider.class), mock(PasswordEncoder.class),
                mock(SecUserRepository.class), new CactusProperties(), userMappings, groupMappings,
                mock(McmSecUserRepository.class), mock(PasswordPolicyEvaluator.class),
                mock(SysadminLockAlert.class), List.of(15L));
        return new SecPermKeysController(permCache, identity, auth);
    }

    @Test
    @DisplayName("perm-keys: permKeys 는 그대로, roles 는 지금 받는 역할만 ROLE_ 표기로 — 끝난 소속·시작 전 소속은 빠진다")
    @SuppressWarnings("unchecked")
    void rolesFollowMembershipPeriod() {
        LocalDateTime now = LocalDateTime.now();
        when(identity.currentUserId()).thenReturn("u1");
        when(permCache.toKeyStrings("u1")).thenReturn(List.of("mcm/a/search"));
        when(userMappings.findByUserId("u1")).thenReturn(List.of(
                member("G_NOW", null, null),
                member("G_ENDED", now.minusDays(30), now.minusDays(1)),
                member("G_FUTURE", now.plusDays(1), null)));
        when(groupMappings.findRoleIdsByRoleGroupIdIn(anyCollection())).thenAnswer(inv -> {
            Collection<String> groups = inv.getArgument(0);
            return groups.stream().map(g -> g.replace("G_", "R_")).toList();
        });

        ApiResponse<?> res = controller().permKeys();

        Map<String, Object> data = (Map<String, Object>) res.getData();
        assertThat(data.get("permKeys")).isEqualTo(List.of("mcm/a/search"));
        assertThat((List<String>) data.get("roles")).containsExactly("ROLE_R_NOW");
    }

    @Test
    @DisplayName("perm-keys: 소속이 없으면 roles 는 빈 목록(null 아님)")
    @SuppressWarnings("unchecked")
    void noMembershipGivesEmptyRoles() {
        when(identity.currentUserId()).thenReturn("u2");
        when(permCache.toKeyStrings("u2")).thenReturn(List.of());
        when(userMappings.findByUserId("u2")).thenReturn(List.of());

        Map<String, Object> data = (Map<String, Object>) controller().permKeys().getData();

        assertThat((List<String>) data.get("roles")).isEmpty();
        assertThat((List<String>) data.get("permKeys")).isEmpty();
    }

    private static SecUserMapping member(String group, LocalDateTime start, LocalDateTime end) {
        SecUserMapping m = new SecUserMapping();
        m.setUserId("u1");
        m.setRoleGroupId(group);
        m.setStartActiveDate(start);
        m.setEndActiveDate(end);
        return m;
    }
}
