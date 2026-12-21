package com.dongkuk.dmes.mcm.security.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.PermResolver;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** 볼 수 있는 화면 판정 — 받은 권한과 비상 통과. 내 메뉴 결과는 SecUserService 시험이 그대로 지킨다. */
class ScreenVisibilityTest {

    private final SecurityIdentity identity = mock(SecurityIdentity.class);
    private final SecUserMappingRepository userMapping = mock(SecUserMappingRepository.class);
    private final SecRoleGroupMappingRepository groupMapping = mock(SecRoleGroupMappingRepository.class);
    private final PermGraphLoader loader = mock(PermGraphLoader.class);
    private final PermResolver resolver = mock(PermResolver.class);

    private ScreenVisibility visibility(boolean freepass) {
        return new ScreenVisibility(identity, EffectiveMemberships.personalOnly(userMapping), groupMapping, freepass, loader, resolver);
    }

    private ScreenVisibility.Scope scope(boolean freepass) {
        return visibility(freepass).scopeOf("u1");
    }

    @BeforeEach
    void fixture() {
        when(userMapping.findByUserId("u1")).thenReturn(MembershipRows.permanent("u1", "G1"));
        roles("R1");
        when(resolver.visibleObjects(any(), any())).thenReturn(Set.of("objA"));
    }

    private void roles(String... roleIds) {
        when(groupMapping.findRoleIdsByRoleGroupIdIn(List.of("G1"))).thenReturn(List.of(roleIds));
    }

    @Test
    void 받은_권한의_visibleObjects() {
        assertThat(scope(false)).isEqualTo(new ScreenVisibility.Scope(false, Set.of("objA")));
    }

    @Test
    void 비상_통과는_토큰_권한이나_DB_역할이_SYSADMIN_이면_전부() {
        when(identity.hasAuthority("ROLE_SYSADMIN")).thenReturn(true);
        assertThat(scope(true).includes("아무거나")).isTrue();
        assertThat(scope(false).includes("아무거나")).as("꺼져 있으면 보지 않는다").isFalse();
        when(identity.hasAuthority("ROLE_SYSADMIN")).thenReturn(false);
        assertThat(scope(true).all()).isFalse();
        roles("SYSADMIN");
        assertThat(scope(true).all()).isTrue();
    }

    @Test
    void 비상_통과는_권한을_읽지_않는다() {
        roles("SYSADMIN");
        scope(true);
        verifyNoInteractions(loader, resolver);
    }

    @Test
    void 사용자가_없으면_없다() {
        assertThat(visibility(true).scopeOf(" ").includes("objA")).isFalse();
        assertThat(visibility(true).scopeOf(null).includes("objA")).isFalse();
    }
}
