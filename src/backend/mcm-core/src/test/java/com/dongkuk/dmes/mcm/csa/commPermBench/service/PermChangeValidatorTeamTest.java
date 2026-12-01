/*
 * 작성자: p4-engine
 * 작성일: 2026-12-01
 * 내용: PermChangeValidator 팀 변경 시험 — DEPT_GRP · USER_TEAM parse · 팀 표준 민감 그룹 금지 · 바로 끝내기 검사(4단계 계약 §3.5)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.security.perm.PermChange;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PermChangeValidatorTeamTest {

    private static final LocalDate TODAY = LocalDate.now(ZoneId.of("Asia/Seoul"));
    private static final LocalDateTime PREV_END = TODAY.plusDays(20).atStartOfDay();

    private final Set<String> stdGroups = new HashSet<>(Set.of("G_STD"));

    private final PermChangeLookup lookup = new PermChangeLookup() {
        @Override public Map<String, ObjAllowed> objectAllowed(Collection<String> ids) {
            return Map.of();
        }
        @Override public Map<String, Set<String>> rolesOfGroups(Collection<String> ids) {
            return Map.of("G_ADM", Set.of("SYSADMIN"), "G_OBJ", Set.of("R_DB"), "G1", Set.of("R1"));
        }
        @Override public Set<String> existing(Target kind, Collection<String> ids) {
            return Set.copyOf(ids);
        }
        @Override public boolean currentUserIsSysadmin() {
            return true;
        }
        @Override public Set<String> rolesWithSysadminOnlyObjects() {
            return Set.of("R_DB");
        }
    };

    private final PermTeamLookup teams = new PermTeamLookup() {
        @Override public Set<String> existingDepts(Collection<String> deptCds) {
            Set<String> out = new HashSet<>(deptCds);
            out.retainAll(Set.of("D1"));
            return out;
        }
        @Override public Set<String> usedGroups(Collection<String> groupIds) {
            Set<String> out = new HashSet<>(groupIds);
            out.remove("G_OFF");
            return out;
        }
        @Override public Set<String> groupsInTeamStd(Collection<String> groupIds) {
            Set<String> out = new HashSet<>(groupIds);
            out.retainAll(stdGroups);
            return out;
        }
        @Override public Map<String, TeamRow> userTeams(Collection<String> ids) {
            Map<String, TeamRow> all = Map.of(
                    "UT_PREV", new TeamRow("UT_PREV", "u1", "D0", "PREV", TODAY.minusMonths(1).atStartOfDay(), PREV_END, "발령"),
                    "UT_MAIN", new TeamRow("UT_MAIN", "u1", "D1", "MAIN", TODAY.minusMonths(1).atStartOfDay(), null, null));
            Map<String, TeamRow> out = new LinkedHashMap<>();
            ids.forEach(id -> { if (all.containsKey(id)) out.put(id, all.get(id)); });
            return out;
        }
    };

    private final PermChangeValidator validator = new PermChangeValidator(lookup, teams);

    private static Map<String, Object> row(String tp, String k1, String k2, String op, String... pairs) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("TP", tp);
        m.put("KEY1", k1);
        m.put("KEY2", k2);
        m.put("OP", op);
        for (int i = 0; i < pairs.length; i += 2) {
            m.put(pairs[i], pairs[i + 1]);
        }
        return m;
    }

    private static Map<String, Object> endTeam(String id, LocalDate end, String rsn) {
        return rsn == null ? row("USER_TEAM", id, "", "UPD", "END_DATE", end.toString())
                : row("USER_TEAM", id, "", "UPD", "END_DATE", end.toString(), "PERIOD_RSN", rsn);
    }

    private void failsBoth(Map<String, Object> r, String message) {
        List<PermChange> changes = PermChangeValidator.parse(List.of(r));
        for (PermChangeValidator.Mode mode : PermChangeValidator.Mode.values()) {
            assertThatThrownBy(() -> validator.check(changes, mode)).hasMessageStartingWith(message);
        }
    }

    @Test
    @DisplayName("parse: DEPT_GRP 는 ADD · DEL, USER_TEAM 은 UPD 만(KEY2 빔) · attrs endDate · periodRsn")
    void parse() {
        List<PermChange> out = PermChangeValidator.parse(List.of(
                row("DEPT_GRP", "D1", "G1", "ADD"),
                endTeam("UT_PREV", TODAY.minusDays(1), "다른 팀으로 옮김")));
        assertThat(out.get(0).tp()).isEqualTo(PermChange.DEPT_GRP);
        assertThat(out.get(1).attrs()).containsExactly(
                Map.entry("endDate", TODAY.minusDays(1).toString()), Map.entry("periodRsn", "다른 팀으로 옮김"));
        assertThatThrownBy(() -> PermChangeValidator.parse(List.of(row("DEPT_GRP", "D1", "G1", "UPD"))))
                .hasMessageContaining("DEPT_GRP 는 ADD, DEL 만 쓸 수 있습니다");
        assertThatThrownBy(() -> PermChangeValidator.parse(List.of(row("USER_TEAM", "UT_PREV", "", "DEL"))))
                .hasMessageContaining("USER_TEAM 는 UPD 만 쓸 수 있습니다");
        assertThatThrownBy(() -> PermChangeValidator.parse(List.of(row("USER_TEAM", "UT_PREV", "X", "UPD"))))
                .hasMessageContaining("USER_TEAM 의 KEY2 는 비어 있어야 합니다");
    }

    @Test
    @DisplayName("DEPT_GRP: 없는 팀 = APPLY NOT_FOUND, 사용 안 함 그룹 = PERM_BAD_VALUE, 민감 그룹 = PERM_TEAM_STD_SENSITIVE")
    void deptGroup() {
        validator.validate(List.of(row("DEPT_GRP", "D1", "G1", "ADD")));
        validator.check(PermChangeValidator.parse(List.of(row("DEPT_GRP", "D1", "G1", "ADD"))), PermChangeValidator.Mode.APPLY);
        assertThatThrownBy(() -> validator.check(PermChangeValidator.parse(List.of(row("DEPT_GRP", "D9", "G1", "DEL"))),
                PermChangeValidator.Mode.APPLY)).hasMessage("NOT_FOUND: 변경 대상이 없습니다: dept:D9");
        failsBoth(row("DEPT_GRP", "D1", "G_OFF", "ADD"), "PERM_BAD_VALUE: group:G_OFF useTp");
        failsBoth(row("DEPT_GRP", "D1", "G_ADM", "ADD"), "PERM_TEAM_STD_SENSITIVE: ");
        failsBoth(row("DEPT_GRP", "D1", "G_OBJ", "ADD"), "PERM_TEAM_STD_SENSITIVE: ");
        // DEL 은 민감 그룹이어도 막지 않는다(빼는 쪽)
        validator.validate(List.of(row("DEPT_GRP", "D1", "G_ADM", "DEL")));
    }

    @Test
    @DisplayName("GRP_ROLE ADD: 팀 표준에 쓰인 그룹(DB ∪ 같은 요청 DEPT_GRP ADD)에 민감 역할을 줄 수 없다")
    void sensitiveGrantToTeamStdGroup() {
        failsBoth(row("GRP_ROLE", "G_STD", "SYSADMIN", "ADD"), "PERM_TEAM_STD_SENSITIVE: ");
        failsBoth(row("GRP_ROLE", "G_STD", "R_DB", "ADD"), "PERM_TEAM_STD_SENSITIVE: ");
        assertThatThrownBy(() -> validator.validate(List.of(row("DEPT_GRP", "D1", "G1", "ADD"), row("GRP_ROLE", "G1", "SYSADMIN", "ADD"))))
                .hasMessageStartingWith("PERM_TEAM_STD_SENSITIVE: ");
        validator.validate(List.of(row("GRP_ROLE", "G_STD", "R1", "ADD")));
        validator.validate(List.of(row("GRP_ROLE", "G1", "SYSADMIN", "ADD")));
    }

    @Test
    @DisplayName("USER_TEAM UPD: PREV 만 · 새 종료일 ≤ 지금 종료일 · ≥ 오늘-1 · 사유 필수, 없는 줄 = APPLY NOT_FOUND")
    void userTeam() {
        validator.validate(List.of(endTeam("UT_PREV", TODAY.minusDays(1), "바로 끝내기")));
        validator.validate(List.of(endTeam("UT_PREV", PREV_END.toLocalDate(), "그대로")));
        failsBoth(endTeam("UT_MAIN", TODAY, "주 팀"), "PERM_BAD_VALUE: team:UT_MAIN teamTp");
        failsBoth(endTeam("UT_PREV", PREV_END.toLocalDate().plusDays(1), "늘리기"), "PERM_PERIOD: team:UT_PREV");
        failsBoth(endTeam("UT_PREV", TODAY.minusDays(2), "너무 이름"), "PERM_PERIOD: team:UT_PREV");
        failsBoth(endTeam("UT_PREV", TODAY, null), "PERM_PERIOD: team:UT_PREV");
        failsBoth(row("USER_TEAM", "UT_PREV", "", "UPD", "PERIOD_RSN", "날짜 없음"), "PERM_PERIOD: team:UT_PREV");
        assertThatThrownBy(() -> validator.check(PermChangeValidator.parse(List.of(endTeam("UT_X", TODAY, "없음"))),
                PermChangeValidator.Mode.APPLY)).hasMessage("NOT_FOUND: 변경 대상이 없습니다: team:UT_X");
        assertThatThrownBy(() -> validator.validate(List.of(endTeam("UT_X", TODAY, "없음"))))
                .hasMessageStartingWith("PERM_BAD_VALUE: team:UT_X");
    }
}
