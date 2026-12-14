/*
 * 작성자: p4-engine
 * 작성일: 2026-12-01
 * 내용: PermTeamLookup 의 Oracle 구현 — 팀 코드 · 그룹 사용 여부 · 팀 표준 사용 · 소속 줄 읽기(native, 읽기 전용)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.repository;

import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermTeamLookup;
import com.dongkuk.dmes.mcm.dept.DeptLookup;
import com.dongkuk.dmes.mcm.dept.DeptUnavailableException;
import com.dongkuk.dmes.mcm.dept.Depts;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** IN 목록은 {@link PermScopeRowRepository#chunks} 로 500개씩 끊는다. */
@Repository
public class PermTeamLookupRepository implements PermTeamLookup {

    private static final String S = "MCMAPUSER.";

    @PersistenceContext(unitName = "default")
    private EntityManager entityManager;

    /** 팀 = 부서 마루 코드 DEPT 의 코드(2026-12-14, 옛 TB_MCM_DEPT_INFO 대체). */
    @Autowired(required = false)
    private DeptLookup deptLookup;

    /**
     * DEPT 지금 적용 버전에 있는 팀 코드. MDM 을 읽을 수 없으면 {@link DeptUnavailableException} — 「없는 팀」(NOT_FOUND)으로 바꾸지 않는다.
     */
    @Override
    public Set<String> existingDepts(Collection<String> deptCds) {
        if (deptLookup == null) {
            throw new DeptUnavailableException(new IllegalStateException("DeptLookup 빈이 없다"));
        }
        Depts depts = deptLookup.snapshot();
        Set<String> out = new LinkedHashSet<>();
        for (String d : deptCds) {
            if (depts.exists(d)) out.add(d);
        }
        return out;
    }

    @Override
    public Set<String> usedGroups(Collection<String> groupIds) {
        return ids("SELECT ROLE_GROUP_ID FROM " + S + "TB_MCM_SEC_ROLEGROUP WHERE USE_TP = 'Y' AND ROLE_GROUP_ID IN (:ids)",
                groupIds);
    }

    @Override
    public Set<String> groupsInTeamStd(Collection<String> groupIds) {
        return ids("SELECT DISTINCT ROLE_GROUP_ID FROM " + S + "TB_MCM_SEC_DEPT_ROLEGROUP WHERE ROLE_GROUP_ID IN (:ids)",
                groupIds);
    }

    @Override
    public Set<String> teamStdGroupsOfRoles(Collection<String> roleIds) {
        return ids(com.dongkuk.dmes.mcm.repository.CommPermQueryRepository.TEAM_STD_GROUPS_OF_ROLES_SQL, roleIds);
    }

    @Override
    @SuppressWarnings("unchecked")
    public Map<String, TeamRow> userTeams(Collection<String> userTeamIds) {
        Map<String, TeamRow> out = new LinkedHashMap<>();
        if (userTeamIds == null || userTeamIds.isEmpty()) {
            return out;
        }
        for (List<String> chunk : PermScopeRowRepository.chunks(new ArrayList<>(new LinkedHashSet<>(userTeamIds)))) {
            List<Object[]> rows = entityManager.createNativeQuery("SELECT USER_TEAM_ID, USER_ID, DEPT_CD, TEAM_TP, "
                            + "START_ACTIVE_DATE, END_ACTIVE_DATE, RSN FROM " + S + "TB_MCM_SEC_USER_TEAM WHERE USER_TEAM_ID IN (:ids)")
                    .setParameter("ids", chunk)
                    .getResultList();
            for (Object[] r : rows) {
                out.put(str(r[0]), new TeamRow(str(r[0]), str(r[1]), str(r[2]), str(r[3]), time(r[4]), time(r[5]), str(r[6])));
            }
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private Set<String> ids(String sql, Collection<String> wanted) {
        Set<String> out = new LinkedHashSet<>();
        if (wanted == null || wanted.isEmpty()) {
            return out;
        }
        for (List<String> chunk : PermScopeRowRepository.chunks(new ArrayList<>(new LinkedHashSet<>(wanted)))) {
            for (Object r : (List<Object>) entityManager.createNativeQuery(sql).setParameter("ids", chunk).getResultList()) {
                if (r != null) {
                    out.add(r.toString());
                }
            }
        }
        return out;
    }

    /** 드라이버가 Timestamp · LocalDateTime 어느 쪽을 줘도 LocalDateTime 으로. */
    static LocalDateTime time(Object o) {
        if (o == null) {
            return null;
        }
        if (o instanceof LocalDateTime t) {
            return t;
        }
        if (o instanceof Timestamp t) {
            return t.toLocalDateTime();
        }
        return Timestamp.valueOf(o.toString()).toLocalDateTime();
    }

    private static String str(Object o) {
        return o == null ? null : o.toString();
    }
}
