/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: GroupSimilarity 순수 단위 시험(in-memory PermGraph, DB 없음)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.similar;

import com.dongkuk.dmes.mcm.csa.commPermBench.similar.GroupSimilarity.Same;
import com.dongkuk.dmes.mcm.security.perm.GroupMeta;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.RoleMeta;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class GroupSimilarityTest {

    private static Map<String, RolePerm> perms(String role, String... objects) {
        Map<String, RolePerm> out = new LinkedHashMap<>();
        for (String o : objects) {
            out.put(o, new RolePerm(role, o, List.of("find"), List.of(), null));
        }
        return out;
    }

    /** 권한 합이 같으면 역할 구성이 달라도 쌍. 사용 안 함 그룹·SYSADMIN 든 그룹·검사 그룹끼리는 쌍이 아니다. */
    @Test
    void same_union_of_active_roles_matches_existing_groups_only() {
        Map<String, Map<String, RolePerm>> rolePerms = new LinkedHashMap<>();
        rolePerms.put("R1", perms("R1", "O1"));
        rolePerms.put("R2", perms("R2", "O2"));
        rolePerms.put("BOTH", perms("BOTH", "O1", "O2"));
        rolePerms.put("OFF", perms("OFF", "O3"));
        Map<String, Set<String>> groupRoles = new LinkedHashMap<>();
        groupRoles.put("NEW", Set.of("R1", "R2"));
        groupRoles.put("NEW2", Set.of("BOTH"));
        groupRoles.put("NONE", Set.of("OFF"));
        groupRoles.put("G_SAME", Set.of("BOTH", "OFF"));
        groupRoles.put("G_OTHER", Set.of("R1"));
        groupRoles.put("G_OFF", Set.of("BOTH"));
        groupRoles.put("G_SYS", Set.of("BOTH", "SYSADMIN"));
        PermGraph g = new PermGraph(Map.of(), groupRoles,
                Map.of("OFF", new RoleMeta("OFF", "N", null, null)),
                Map.of("G_OFF", new GroupMeta("G_OFF", "N", null, null)), Map.of(), rolePerms, List.of());

        assertThat(GroupSimilarity.sameGroups(g, Set.of("NEW", "NEW2", "NONE")))
                .containsExactly(new Same("NEW", "G_SAME"), new Same("NEW2", "G_SAME"));
    }
}
