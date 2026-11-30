/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: 권한이 같은 기존 역할 그룹 찾기(순수 계산, Spring·DB 안 씀) — 계약 phase2-contract.md §3.5(D22)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.similar;

import com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard;
import com.dongkuk.dmes.mcm.security.perm.GroupMeta;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.UserGroupPeriod;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

public final class GroupSimilarity {

    private GroupSimilarity() {
    }

    /** groupId = 검사한 그룹, sameGroupId = 권한이 같은 기존 그룹. */
    public record Same(String groupId, String sameGroupId) {
    }

    /**
     * 그룹 권한 = 그룹의 사용 중 역할({@link RoleSimilarity#comparable})들 {@link RoleSimilarity#tokens} 합집합. 같으면 쌍.
     * 상대 = {@code groupIds} 밖의 사용 중 그룹. SYSADMIN 든 그룹과 권한이 하나도 없는 그룹은 양쪽 모두 제외.
     * groupId·sameGroupId 순.
     */
    public static List<Same> sameGroups(PermGraph g, Set<String> groupIds) {
        List<Same> out = new ArrayList<>();
        if (groupIds == null || groupIds.isEmpty()) {
            return out;
        }
        Map<String, Set<String>> roleTokens = new HashMap<>();
        Map<Set<String>, List<String>> existing = new HashMap<>();
        LocalDateTime now = LocalDateTime.now();
        for (String group : new TreeSet<>(g.groupRoles().keySet())) {
            if (groupIds.contains(group) || !active(g.groups().get(group), now)) {
                continue;
            }
            Set<String> tokens = groupTokens(g, group, roleTokens);
            if (!tokens.isEmpty()) {
                existing.computeIfAbsent(tokens, k -> new ArrayList<>()).add(group);
            }
        }
        for (String group : new TreeSet<>(groupIds)) {
            Set<String> tokens = groupTokens(g, group, roleTokens);
            if (!tokens.isEmpty()) {
                for (String same : existing.getOrDefault(tokens, List.of())) {
                    out.add(new Same(group, same));
                }
            }
        }
        return out;
    }

    /** SYSADMIN 을 가진 그룹은 빈 집합. */
    private static Set<String> groupTokens(PermGraph g, String group, Map<String, Set<String>> roleTokens) {
        Set<String> out = new TreeSet<>();
        for (String role : g.groupRoles().getOrDefault(group, Set.of())) {
            if (SysadminGuard.isSysadminRoleId(role)) {
                return Set.of();
            }
            if (RoleSimilarity.comparable(g, role)) {
                out.addAll(roleTokens.computeIfAbsent(role, r -> RoleSimilarity.tokens(g.rolePerms().get(r))));
            }
        }
        return out;
    }

    /** 그룹 메타가 없으면 유효(PermEvaluator 와 같음). */
    private static boolean active(GroupMeta m, LocalDateTime now) {
        return m == null || ("Y".equals(m.useTp())
                && UserGroupPeriod.active(m.startActiveDate(), m.endActiveDate(), now));
    }
}
