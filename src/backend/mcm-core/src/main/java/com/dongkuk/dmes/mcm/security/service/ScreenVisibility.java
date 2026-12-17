package com.dongkuk.dmes.mcm.security.service;

import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.security.perm.PermResolver;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * 볼 수 있는 화면(OBJECT) 판정 — 내 메뉴({@link SecUserService})와 도움말({@code HelpDocService})이 함께 쓴다.
 *
 * <ul>
 *   <li>평시 = {@link PermResolver#visibleObjects}(퍼미션 행이 있는 쓰는 오브젝트, SYSADMIN = 쓰는 오브젝트 전부).</li>
 *   <li>{@code sysadmin-freepass} = 토큰 권한 또는 DB 역할이 SYSADMIN 이면 전부.</li>
 * </ul>
 * 로그인한 본인만 판정한다(토큰 권한을 함께 보므로 남의 ID 를 넘기지 않는다).
 */
@Component
public class ScreenVisibility {

    /** 볼 수 있는 범위. all 이면 objectIds 를 보지 않는다. */
    public record Scope(boolean all, Set<String> objectIds) {

        static final Scope NONE = new Scope(false, Set.of());
        static final Scope ALL = new Scope(true, Set.of());

        public boolean includes(String objectId) {
            return objectId != null && (all || objectIds.contains(objectId));
        }
    }

    private final SecurityIdentity securityIdentity;
    private final EffectiveMemberships memberships;
    private final SecRoleGroupMappingRepository secRoleGroupMappingRepository;
    private final boolean sysadminFreepass;
    private final PermGraphLoader permGraphLoader;
    private final PermResolver permResolver;

    public ScreenVisibility(SecurityIdentity securityIdentity,
                            EffectiveMemberships memberships,
                            SecRoleGroupMappingRepository secRoleGroupMappingRepository,
                            @Value("${mcm.security.sysadmin-freepass:false}") boolean sysadminFreepass,
                            PermGraphLoader permGraphLoader,
                            PermResolver permResolver) {
        this.securityIdentity = securityIdentity;
        this.memberships = memberships;
        this.secRoleGroupMappingRepository = secRoleGroupMappingRepository;
        this.sysadminFreepass = sysadminFreepass;
        this.permGraphLoader = permGraphLoader;
        this.permResolver = permResolver;
    }

    /** 로그인한 사용자가 볼 수 있는 화면. */
    public Scope scopeOf(String userId) {
        if (userId == null || userId.isBlank()) return Scope.NONE;
        if (sysadminFreepass
                && (securityIdentity.hasAuthority("ROLE_SYSADMIN")
                    || securityIdentity.hasAuthority("SYSADMIN"))) {
            return Scope.ALL;
        }
        // 브레이크글라스 DB 역할 검사 — 토큰에 권한 문자열이 없어도 DB 역할이 SYSADMIN 이면 전체
        if (sysadminFreepass && hasSysadminRole(roleIdsOf(userId))) return Scope.ALL;
        return new Scope(false, Set.copyOf(permResolver.visibleObjects(permGraphLoader.loadForUsers(Set.of(userId)), userId)));
    }

    /** SYSADMIN 또는 지금 받는 ROLE_GROUP(개인 소속 ∪ 팀 표준)이 주는 모든 ROLE_ID 도출 (RBAC chain step 1+2). */
    private Set<String> roleIdsOf(String userId) {
        List<String> roleGroupIds = List.copyOf(memberships.roleGroupIds(userId));
        if (roleGroupIds.isEmpty()) return Set.of();
        List<String> roleIds = secRoleGroupMappingRepository.findRoleIdsByRoleGroupIdIn(roleGroupIds);
        if (roleIds == null || roleIds.isEmpty()) return Set.of();
        return new LinkedHashSet<>(roleIds);
    }

    private static boolean hasSysadminRole(Set<String> roleIds) {
        return roleIds.contains("SYSADMIN") || roleIds.contains("ROLE_SYSADMIN");
    }
}
