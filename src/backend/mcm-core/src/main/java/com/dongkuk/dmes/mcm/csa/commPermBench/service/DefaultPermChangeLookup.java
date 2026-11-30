/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: PermChangeLookup 의 JPA 구현 — 기존 저장소·SecurityIdentity 재사용(security/** 무수정)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.repository.SecObjRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleRepository;
import com.dongkuk.dmes.mcm.repository.SecUserRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.security.perm.PermTokens;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 「사용자가 SYSADMIN 인가」= {@link com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard#currentUserIsSysadmin}(활성 보유자 — 사람·그룹·역할의
 * 사용 여부·기간과 소속 기간까지 본다, 2026-11-28 m19 에서 한 곳으로 모았다). 가드는 필수다 — 기간을 안 보는 대체 길은 없다.
 * 인증 컨텍스트 권한({@code hasAuthority})은 보지 않는다 — 판정 기준을 한 곳(DB)으로 둔다.
 */
@Component
public class DefaultPermChangeLookup implements PermChangeLookup {

    private final SecObjRepository objects;
    private final SecRoleGroupMappingRepository groupRoles;
    private final SecUserMappingRepository userGroups;
    private final SecUserRepository users;
    private final SecRoleGroupRepository groups;
    private final SecRoleRepository roles;
    private final com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard guard;

    /** {@code identity} 는 SYSADMIN 판정이 {@code guard} 하나가 된 뒤로 쓰지 않는다(호출 모양 유지). {@code userGroups} = 기한 있는 소속 조회. */
    public DefaultPermChangeLookup(SecObjRepository objects, SecRoleGroupMappingRepository groupRoles,
                                   SecUserMappingRepository userGroups, SecurityIdentity identity,
                                   SecUserRepository users, SecRoleGroupRepository groups, SecRoleRepository roles,
                                   com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard guard) {
        this.guard = java.util.Objects.requireNonNull(guard, "guard");
        this.users = users;
        this.groups = groups;
        this.roles = roles;
        this.objects = objects;
        this.groupRoles = groupRoles;
        this.userGroups = userGroups;
    }

    @Override
    public Map<String, ObjAllowed> objectAllowed(Collection<String> objectIds) {
        Map<String, ObjAllowed> out = new HashMap<>();
        if (objectIds == null || objectIds.isEmpty()) {
            return out;
        }
        objects.findAllById(objectIds).forEach(o -> out.put(o.getObjectId(),
                new ObjAllowed(PermTokens.parse(o.getBtnPerm()), PermTokens.parse(o.getPopupPerm()))));
        return out;
    }

    @Override
    public Set<String> existing(Target kind, Collection<String> ids) {
        Set<String> out = new HashSet<>();
        if (ids == null || ids.isEmpty()) {
            return out;
        }
        switch (kind) {
            case USER -> users.findAllById(ids).forEach(u -> out.add(u.getUserId()));
            case GROUP -> groups.findAllById(ids).forEach(g -> out.add(g.getRoleGroupId()));
            case ROLE -> roles.findAllById(ids).forEach(r -> out.add(r.getRoleId()));
        }
        return out;
    }

    /** searchByFilter 는 대소문자 무시 부분 일치라서 같은 ID 만 다시 거른다. */
    @Override
    public Set<String> takenIds(Target kind, Collection<String> ids) {
        Set<String> out = new HashSet<>();
        for (String id : ids) {
            boolean taken = switch (kind) {
                case USER -> users.existsById(id);
                case GROUP -> groups.searchByFilter(id, null, null).stream()
                        .anyMatch(g -> id.equalsIgnoreCase(g.getRoleGroupId()));
                case ROLE -> roles.searchByFilter(id, null, null).stream()
                        .anyMatch(r -> id.equalsIgnoreCase(r.getRoleId()));
            };
            if (taken) {
                out.add(id);
            }
        }
        return out;
    }

    @Override
    public Map<String, Set<String>> rolesOfGroups(Collection<String> groupIds) {
        Map<String, Set<String>> out = new HashMap<>();
        for (String g : groupIds) {
            List<String> roles = groupRoles.findRoleIdsByRoleGroupIdIn(List.of(g));
            out.put(g, roles == null ? Set.of() : new HashSet<>(roles));
        }
        return out;
    }

    @Override
    public List<DatedMember> datedMembers(Collection<String> groupIds) {
        if (groupIds == null || groupIds.isEmpty()) {
            return List.of();
        }
        return userGroups.findDatedByRoleGroupIdIn(groupIds).stream()
                .map(m -> new DatedMember(m.getUserId(), m.getRoleGroupId(),
                        m.getStartActiveDate() != null, m.getEndActiveDate() != null))
                .toList();
    }

    @Override
    public boolean currentUserIsSysadmin() {
        return guard.currentUserIsSysadmin();
    }

    @Override
    public Set<String> rolesWithSysadminOnlyObjects() {
        return guard.rolesWithSysadminOnlyObjects();
    }
}
