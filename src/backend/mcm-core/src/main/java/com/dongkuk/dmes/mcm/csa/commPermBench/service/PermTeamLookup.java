/*
 * 작성자: p4-engine
 * 작성일: 2026-12-01
 * 내용: 팀 변경(DEPT_GRP · USER_TEAM) 검사가 DB 를 읽는 이음매(4단계 계약 §3.5)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.Map;
import java.util.Set;

/** {@link PermChangeValidator} 의 팀 검사용 읽기. 구현 = {@code repository.PermTeamLookupRepository}, 시험 = 가짜. */
public interface PermTeamLookup {

    /** 사람-팀 소속 한 줄(TB_MCM_SEC_USER_TEAM). end null = 상시. */
    record TeamRow(String userTeamId, String userId, String deptCd, String teamTp, LocalDateTime start,
                   LocalDateTime end, String rsn) {
    }

    /** 주어진 팀 코드 가운데 부서 마루 코드 DEPT(MDM)에 있는 것. 읽을 수 없으면 업무 예외(실패 닫힘). */
    Set<String> existingDepts(Collection<String> deptCds);

    /** 주어진 그룹 가운데 사용 중(USE_TP='Y')인 것. */
    Set<String> usedGroups(Collection<String> groupIds);

    /** 주어진 그룹 가운데 팀 표준(TB_MCM_SEC_DEPT_ROLEGROUP)에 한 곳이라도 쓰인 것. */
    Set<String> groupsInTeamStd(Collection<String> groupIds);

    /** 주어진 역할이 든 그룹 가운데 팀 표준에 쓰인 것. 기본 = 없음(시험 가짜용). */
    default Set<String> teamStdGroupsOfRoles(Collection<String> roleIds) {
        return Set.of();
    }

    /** USER_TEAM_ID → 줄. 없는 ID 는 키가 없다. */
    Map<String, TeamRow> userTeams(Collection<String> userTeamIds);

    /** 팀 자료가 없는 구성(기존 시험용) — 팀 · 그룹은 모두 있고 사용 중, 팀 표준 · 소속 줄은 없다. */
    PermTeamLookup NONE = new PermTeamLookup() {
        @Override
        public Set<String> existingDepts(Collection<String> deptCds) {
            return Set.copyOf(deptCds);
        }

        @Override
        public Set<String> usedGroups(Collection<String> groupIds) {
            return Set.copyOf(groupIds);
        }

        @Override
        public Set<String> groupsInTeamStd(Collection<String> groupIds) {
            return Set.of();
        }

        @Override
        public Map<String, TeamRow> userTeams(Collection<String> userTeamIds) {
            return Map.of();
        }
    };
}
