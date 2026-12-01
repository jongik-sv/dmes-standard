package com.dongkuk.dmes.mcm.security.service;

import com.dongkuk.dmes.mcm.entity.SecDeptRoleGroup;
import com.dongkuk.dmes.mcm.entity.SecUserMapping;
import com.dongkuk.dmes.mcm.entity.SecUserTeam;
import com.dongkuk.dmes.mcm.repository.SecDeptRoleGroupRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserTeamRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 4단계 M4 — {@link EffectiveMemberships}(개인 ∪ 팀 표준, 인사 제외, KST 기간)와 {@link UserTeamPeriod}.
 *
 * <p>작성자: @jongik-sv
 * <p>작성일: 2026-12-01
 * <p>내용: 팀 D_A 표준 = G_A, D_B 표준 = G_B. 기준 시각 NOW = 2026-12-01 10:00(KST 로 본다).
 */
class EffectiveMembershipsTest {

    private static final LocalDate DAY = LocalDate.of(2026, 12, 1);
    private static final LocalDateTime NOW = DAY.atTime(10, 0);

    private final SecUserMappingRepository mappings = mock(SecUserMappingRepository.class);
    private final SecUserTeamRepository teams = mock(SecUserTeamRepository.class);
    private final SecDeptRoleGroupRepository depts = mock(SecDeptRoleGroupRepository.class);
    private final List<SecUserMapping> personalRows = new ArrayList<>();
    private final List<SecUserTeam> teamRows = new ArrayList<>();
    private final List<String> hr = new ArrayList<>();
    private EffectiveMemberships eff;

    @BeforeEach
    void setUp() {
        when(mappings.findByUserId(anyString())).thenReturn(personalRows);
        when(teams.findByUserId(anyString())).thenReturn(teamRows);
        when(teams.findHrStOfUser(anyString())).thenReturn(hr);
        when(depts.findByDeptCdIn(anyCollection())).thenAnswer(inv -> {
            Collection<?> ds = inv.getArgument(0);
            List<SecDeptRoleGroup> out = new ArrayList<>();
            if (ds.contains("D_A")) out.add(new SecDeptRoleGroup("D_A", "G_A"));
            if (ds.contains("D_B")) out.add(new SecDeptRoleGroup("D_B", "G_B"));
            return out;
        });
        eff = new EffectiveMemberships(mappings, teams, depts);
    }

    private void personal(String group, LocalDateTime start, LocalDateTime end) {
        SecUserMapping m = new SecUserMapping();
        m.setUserId("u");
        m.setRoleGroupId(group);
        m.setStartActiveDate(start);
        m.setEndActiveDate(end);
        personalRows.add(m);
    }

    private void team(String id, String dept, String tp, LocalDateTime start, LocalDateTime end) {
        SecUserTeam t = new SecUserTeam();
        t.setUserTeamId(id);
        t.setUserId("u");
        t.setDeptCd(dept);
        t.setTeamTp(tp);
        t.setStartActiveDate(start);
        t.setEndActiveDate(end);
        teamRows.add(t);
    }

    @Test
    @DisplayName("개인만 — 팀 줄이 없으면 지금 유효한 개인 소속 그대로")
    void personalOnly() {
        personal("G_P", null, null);
        personal("G_ENDED", null, DAY.minusDays(1).atStartOfDay());

        assertThat(eff.roleGroupIds("u", NOW)).containsExactly("G_P");
        assertThat(eff.sources("u", NOW)).singleElement()
                .satisfies(s -> assertThat(s.kind()).isEqualTo(EffectiveMemberships.KIND_PERSONAL));
    }

    @Test
    @DisplayName("팀만 — 살아 있는 MAIN 줄의 팀 표준")
    void teamOnly() {
        team("UT1", "D_A", "MAIN", DAY.minusDays(10).atStartOfDay(), null);

        assertThat(eff.roleGroupIds("u", NOW)).containsExactly("G_A");
        assertThat(eff.sources("u", NOW)).singleElement().satisfies(s -> {
            assertThat(s.kind()).isEqualTo(EffectiveMemberships.KIND_TEAM);
            assertThat(s.deptCd()).isEqualTo("D_A");
            assertThat(s.teamTp()).isEqualTo("MAIN");
        });
    }

    @Test
    @DisplayName("둘 다 — 같은 그룹이 두 길로 오면 sources 는 둘, roleGroupIds 는 하나")
    void both() {
        personal("G_A", null, null);
        team("UT1", "D_A", "MAIN", DAY.minusDays(10).atStartOfDay(), null);

        assertThat(eff.roleGroupIds("u", NOW)).containsExactly("G_A");
        assertThat(eff.sources("u", NOW)).extracting(EffectiveMemberships.Source::kind)
                .containsExactly(EffectiveMemberships.KIND_PERSONAL, EffectiveMemberships.KIND_TEAM);
    }

    @Test
    @DisplayName("PREV — 종료일(자정) 그날 끝까지 받고 다음 날 사라진다")
    void prevEndsNextDay() {
        team("UT_PREV", "D_A", "PREV", DAY.minusDays(30).atStartOfDay(), DAY.atStartOfDay());
        team("UT_MAIN", "D_B", "MAIN", DAY.minusDays(5).atStartOfDay(), null);

        assertThat(eff.roleGroupIds("u", DAY.atTime(23, 59))).containsExactlyInAnyOrder("G_A", "G_B");
        assertThat(eff.roleGroupIds("u", DAY.plusDays(1).atStartOfDay())).containsExactly("G_B");
    }

    @Test
    @DisplayName("인사 상태 LEAVE · RETIRED = 팀 경로 전체 제외, 개인 소속은 남는다")
    void hrExcluded() {
        personal("G_P", null, null);
        team("UT1", "D_A", "MAIN", DAY.minusDays(10).atStartOfDay(), null);

        hr.add("LEAVE");
        assertThat(eff.roleGroupIds("u", NOW)).containsExactly("G_P");
        hr.set(0, "RETIRED");
        assertThat(eff.roleGroupIds("u", NOW)).containsExactly("G_P");
    }

    @Test
    @DisplayName("인사 상태 NULL(관리자 · 협력사) · ACTIVE · 사용자 줄 없음 = 팀 경로 포함")
    void hrNullIncluded() {
        team("UT1", "D_A", "MAIN", DAY.minusDays(10).atStartOfDay(), null);

        assertThat(eff.roleGroupIds("u", NOW)).as("사용자 줄 없음").containsExactly("G_A");
        hr.add(null);
        assertThat(eff.roleGroupIds("u", NOW)).as("HR_ST NULL").containsExactly("G_A");
        hr.set(0, "ACTIVE");
        assertThat(eff.roleGroupIds("u", NOW)).containsExactly("G_A");
    }

    @Test
    @DisplayName("A→B→A — 옛 A 줄(끝남) · B PREV(유예 중) · 새 A MAIN, 같은 팀 다시 들어와도 새 줄로 계산한다")
    void aToBToA() {
        team("UT1", "D_A", "PREV", DAY.minusDays(90).atStartOfDay(), DAY.minusDays(40).atStartOfDay());
        team("UT2", "D_B", "PREV", DAY.minusDays(40).atStartOfDay(), DAY.plusDays(20).atStartOfDay());
        team("UT3", "D_A", "MAIN", DAY.minusDays(9).atStartOfDay(), null);

        assertThat(eff.sources("u", NOW)).extracting(EffectiveMemberships.Source::deptCd).containsExactly("D_B", "D_A");
        assertThat(eff.roleGroupIds("u", NOW)).containsExactly("G_B", "G_A");
        assertThat(eff.roleGroupIds("u", DAY.plusDays(21).atStartOfDay())).containsExactly("G_A");
    }

    @Test
    @DisplayName("nextChange — 개인 · 팀 줄의 시작 · 종료 중 가장 가까운 미래(자정 종료 = 다음 날 0시)")
    void nextChange() {
        personal("G_P", null, DAY.plusDays(5).atStartOfDay());
        team("UT1", "D_A", "PREV", DAY.minusDays(3).atStartOfDay(), DAY.plusDays(2).atStartOfDay());
        team("UT2", "D_B", "SUB", DAY.plusDays(7).atStartOfDay(), DAY.plusDays(30).atStartOfDay());

        assertThat(eff.nextChange("u", NOW)).contains(DAY.plusDays(3).atStartOfDay());
        assertThat(EffectiveMemberships.personalOnly(mappings).nextChange("u", NOW)).contains(DAY.plusDays(6).atStartOfDay());
    }

    @Test
    @DisplayName("personalOnly — 팀 저장소 없이 만들면 팀 경로를 보지 않는다")
    void personalOnlyFactory() {
        team("UT1", "D_A", "MAIN", DAY.minusDays(10).atStartOfDay(), null);

        assertThat(EffectiveMemberships.personalOnly(mappings).roleGroupIds("u", NOW)).isEmpty();
        assertThat(eff.roleGroupIds("", NOW)).isEmpty();
        assertThat(eff.roleGroupIds(null, NOW)).isEmpty();
    }

    @Test
    @DisplayName("UserTeamPeriod — live(자정 종료 = 그날 끝까지, 시작 전 = 아님) · hrExcluded")
    void userTeamPeriod() {
        SecUserTeam t = new SecUserTeam();
        t.setStartActiveDate(DAY.atStartOfDay());
        t.setEndActiveDate(DAY.atStartOfDay());
        assertThat(UserTeamPeriod.live(t, DAY.atTime(23, 59, 59))).isTrue();
        assertThat(UserTeamPeriod.live(t, DAY.plusDays(1).atStartOfDay())).isFalse();
        assertThat(UserTeamPeriod.live(t, DAY.minusDays(1).atTime(23, 0))).isFalse();
        t.setEndActiveDate(DAY.atTime(12, 0));
        assertThat(UserTeamPeriod.live(t, DAY.atTime(12, 0))).isTrue();
        assertThat(UserTeamPeriod.live(t, DAY.atTime(12, 0, 1))).isFalse();
        assertThat(UserTeamPeriod.live(null, NOW)).isFalse();

        assertThat(UserTeamPeriod.hrExcluded("LEAVE")).isTrue();
        assertThat(UserTeamPeriod.hrExcluded("RETIRED")).isTrue();
        assertThat(UserTeamPeriod.hrExcluded(null)).isFalse();
        assertThat(UserTeamPeriod.hrExcluded("ACTIVE")).isFalse();
        assertThat(UserTeamPeriod.KST.getId()).isEqualTo("Asia/Seoul");
    }
}
