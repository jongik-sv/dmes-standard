package com.dongkuk.dmes.mcm.security.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.entity.SecRoleMapping;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.PermResolver;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** 볼 수 있는 화면 판정 — v2·legacy·비상 통과. 내 메뉴 결과는 SecUserService 시험이 그대로 지킨다. */
class ScreenVisibilityTest {

    private final SecurityIdentity identity = mock(SecurityIdentity.class);
    private final SecUserMappingRepository userMapping = mock(SecUserMappingRepository.class);
    private final SecRoleGroupMappingRepository groupMapping = mock(SecRoleGroupMappingRepository.class);
    private final SecRoleMappingRepository roleMapping = mock(SecRoleMappingRepository.class);
    private final PermGraphLoader loader = mock(PermGraphLoader.class);
    private final PermResolver resolver = mock(PermResolver.class);

    private ScreenVisibility.Scope scope(boolean freepass, String model) {
        return new ScreenVisibility(identity, EffectiveMemberships.personalOnly(userMapping), groupMapping, roleMapping, freepass, model,
                loader, resolver).scopeOf("u1");
    }

    @BeforeEach
    void fixture() {
        when(userMapping.findByUserId("u1")).thenReturn(MembershipRows.permanent("u1", "G1"));
        roles("R1");
        SecRoleMapping rm = new SecRoleMapping();
        rm.setObjectId("legacyObj");
        when(roleMapping.findByRoleIdIn(any())).thenReturn(List.of(rm));
        when(resolver.visibleObjects(any(), any())).thenReturn(Set.of("v2Obj"));
    }

    private void roles(String... roleIds) {
        when(groupMapping.findRoleIdsByRoleGroupIdIn(List.of("G1"))).thenReturn(List.of(roleIds));
    }

    @Test
    void v2_는_visibleObjects() {
        assertThat(scope(false, " V2 ")).isEqualTo(new ScreenVisibility.Scope(false, Set.of("v2Obj")));
        verifyNoInteractions(roleMapping);
    }

    @Test
    void legacy_는_옛_역할_매핑() {
        assertThat(scope(false, "legacy")).isEqualTo(new ScreenVisibility.Scope(false, Set.of("legacyObj")));
        verifyNoInteractions(loader, resolver);
    }

    @Test
    void 비상_통과는_토큰_권한이나_DB_역할이_SYSADMIN_이면_전부() {
        when(identity.hasAuthority("ROLE_SYSADMIN")).thenReturn(true);
        assertThat(scope(true, "v2").includes("아무거나")).isTrue();
        assertThat(scope(false, "v2").includes("아무거나")).as("꺼져 있으면 보지 않는다").isFalse();
        when(identity.hasAuthority("ROLE_SYSADMIN")).thenReturn(false);
        assertThat(scope(true, "v2").all()).isFalse();
        roles("SYSADMIN");
        assertThat(scope(true, "v2").all()).isTrue();
        assertThat(scope(true, "legacy").all()).isTrue();
        assertThat(scope(false, "legacy").all()).isFalse();
    }

    @Test
    void 사용자나_역할이_없으면_없다() {
        roles();
        assertThat(scope(true, "legacy").objectIds()).isEmpty();
        assertThat(new ScreenVisibility(identity, EffectiveMemberships.personalOnly(userMapping), groupMapping, roleMapping, true, "v2",
                loader, resolver).scopeOf(" ").includes("v2Obj")).isFalse();
    }
}
