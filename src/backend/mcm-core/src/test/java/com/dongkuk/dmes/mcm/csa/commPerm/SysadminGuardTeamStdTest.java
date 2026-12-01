package com.dongkuk.dmes.mcm.csa.commPerm;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.List;
import java.util.Set;
import java.util.TreeSet;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 4단계 — 팀 표준 금지 그룹(SYSADMIN 역할 · SYSADMIN 전용 오브젝트 퍼미션 역할이 든 그룹) 판정.
 *
 * <p>작성자: @jongik-sv
 * <p>작성일: 2026-12-01
 * <p>내용: G_SYS → SYSADMIN, G_DB → R_DB(dbViewer 퍼미션), G_OK → R_OK. DB 는 가짜 EntityManager.
 */
class SysadminGuardTeamStdTest {

    @SuppressWarnings("unchecked")
    private static SysadminGuard guard() {
        EntityManager em = mock(EntityManager.class);
        Query groupRoles = mock(Query.class);
        when(groupRoles.getResultList()).thenReturn(List.<Object[]>of(
                new Object[]{"G_SYS", "SYSADMIN"}, new Object[]{"G_SYS", "R_OK"},
                new Object[]{"G_DB", "R_DB"}, new Object[]{"G_OK", "R_OK"}, new Object[]{"G_ALIAS", "role_sysadmin"}));
        Query objRoles = mock(Query.class);
        when(objRoles.getResultList()).thenReturn(List.of("R_DB"));
        when(em.createNativeQuery(SysadminGuard.GROUP_ROLES_SQL)).thenReturn(groupRoles);
        when(em.createNativeQuery(SysadminGuard.SENSITIVE_ROLE_SQL)).thenReturn(objRoles);
        SysadminGuard g = new SysadminGuard(mock(ObjectProvider.class));
        ReflectionTestUtils.setField(g, "entityManager", em);
        return g;
    }

    @Test
    @DisplayName("정적 판정 — SYSADMIN(별칭 · 대소문자 무시) 또는 SYSADMIN 전용 오브젝트 역할이 하나라도 있으면 민감")
    void staticPredicate() {
        Set<String> withObj = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
        withObj.add("R_DB");
        assertThat(SysadminGuard.isSensitiveGroup(List.of("R_OK", "SYSADMIN"), withObj)).isTrue();
        assertThat(SysadminGuard.isSensitiveGroup(List.of(" role_sysadmin "), withObj)).isTrue();
        assertThat(SysadminGuard.isSensitiveGroup(List.of("r_db"), withObj)).isTrue();
        assertThat(SysadminGuard.isSensitiveGroup(List.of("R_OK"), withObj)).isFalse();
        assertThat(SysadminGuard.isSensitiveGroup(List.of(), withObj)).isFalse();
        assertThat(SysadminGuard.isSensitiveGroup(null, withObj)).isFalse();
        assertThat(SysadminGuard.isSensitiveRole("R_DB", null)).isFalse();
    }

    @Test
    @DisplayName("DB 판정 — isTeamStdForbidden · requireTeamStdAllowed(PERM_TEAM_STD_SENSITIVE: 접두, 막힌 그룹 이름)")
    void dbCheck() {
        SysadminGuard g = guard();
        assertThat(g.isTeamStdForbidden("G_SYS")).isTrue();
        assertThat(g.isTeamStdForbidden("G_DB")).isTrue();
        assertThat(g.isTeamStdForbidden("G_ALIAS")).isTrue();
        assertThat(g.isTeamStdForbidden("G_OK")).isFalse();
        assertThat(g.isTeamStdForbidden(null)).isFalse();

        g.requireTeamStdAllowed(List.of("G_OK"));
        g.requireTeamStdAllowed(List.of());
        assertThatThrownBy(() -> g.requireTeamStdAllowed(List.of("G_OK", "G_DB", "G_SYS")))
                .isInstanceOf(BusinessException.class)
                .hasMessageStartingWith(SysadminGuard.PERM_TEAM_STD_SENSITIVE + ":")
                .hasMessageContaining("G_DB, G_SYS")
                .hasMessageNotContaining("G_OK");
    }
}
