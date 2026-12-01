/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-01
 * 내용: PermChangeValidator — 팀 표준에 쓰인 그룹의 역할에 SYSADMIN 전용 화면 퍼미션을 더하지 못한다(4단계 Q4b)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PermChangeValidatorTeamStdObjTest {

    /** R_STD 는 팀 표준 그룹 G_STD 에 든 역할, R_FREE 는 어느 팀 표준에도 없다. */
    private final PermChangeLookup lookup = new PermChangeLookup() {
        @Override public Map<String, ObjAllowed> objectAllowed(Collection<String> ids) {
            Map<String, ObjAllowed> out = new LinkedHashMap<>();
            ids.forEach(id -> out.put(id, new ObjAllowed(List.of("search"), List.of())));
            return out;
        }
        @Override public Map<String, Set<String>> rolesOfGroups(Collection<String> ids) {
            return Map.of("G1", Set.of("R_FREE"));
        }
        @Override public Set<String> existing(Target kind, Collection<String> ids) {
            return Set.copyOf(ids);
        }
        @Override public boolean currentUserIsSysadmin() {
            return true;
        }
    };

    private final PermTeamLookup teams = new PermTeamLookup() {
        @Override public Set<String> existingDepts(Collection<String> deptCds) {
            return Set.copyOf(deptCds);
        }
        @Override public Set<String> usedGroups(Collection<String> groupIds) {
            return Set.copyOf(groupIds);
        }
        @Override public Set<String> groupsInTeamStd(Collection<String> groupIds) {
            Set<String> out = new HashSet<>(groupIds);
            out.retainAll(Set.of("G_STD"));
            return out;
        }
        @Override public Set<String> teamStdGroupsOfRoles(Collection<String> roleIds) {
            return roleIds.contains("R_STD") ? Set.of("G_STD") : Set.of();
        }
        @Override public Map<String, TeamRow> userTeams(Collection<String> ids) {
            return Map.of();
        }
    };

    private final PermChangeValidator validator = new PermChangeValidator(lookup, teams);

    private static Map<String, Object> row(String tp, String k1, String k2, String op) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("TP", tp);
        m.put("KEY1", k1);
        m.put("KEY2", k2);
        m.put("OP", op);
        if ("ROLE_OBJ".equals(tp) && !"DEL".equals(op)) {
            m.put("BTN_PERM", "search");
        }
        return m;
    }

    @Test
    @DisplayName("ROLE_OBJ ADD·UPD: 팀 표준 그룹의 역할에 dbViewer 를 못 더한다. DEL · 다른 화면 · 팀 표준 밖 역할은 통과")
    void roleObj() {
        for (String op : List.of("ADD", "UPD")) {
            assertThatThrownBy(() -> validator.validate(List.of(row("ROLE_OBJ", "R_STD", "dbViewer", op))))
                    .hasMessageStartingWith("PERM_TEAM_STD_SENSITIVE: ").hasMessageContaining("G_STD");
        }
        validator.validate(List.of(row("ROLE_OBJ", "R_STD", "dbViewer", "DEL")));
        validator.validate(List.of(row("ROLE_OBJ", "R_STD", "otherScreen", "ADD")));
        validator.validate(List.of(row("ROLE_OBJ", "R_FREE", "dbViewer", "ADD")));
    }

    @Test
    @DisplayName("같은 요청: dbViewer 를 받는 역할이 든 그룹은 팀 표준에 못 넣고, 팀 표준 그룹에 그 역할을 못 붙인다")
    void sameRequest() {
        Map<String, Object> grant = row("ROLE_OBJ", "R_FREE", "dbViewer", "ADD");

        assertThatThrownBy(() -> validator.validate(List.of(grant, row("DEPT_GRP", "D1", "G1", "ADD"))))
                .hasMessageStartingWith("PERM_TEAM_STD_SENSITIVE: ");
        assertThatThrownBy(() -> validator.validate(List.of(grant, row("GRP_ROLE", "G_STD", "R_FREE", "ADD"))))
                .hasMessageStartingWith("PERM_TEAM_STD_SENSITIVE: ");
    }
}
