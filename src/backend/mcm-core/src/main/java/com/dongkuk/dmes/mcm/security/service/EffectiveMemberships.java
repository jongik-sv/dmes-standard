/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-01
 * 내용: 사람이 지금 받는 역할 그룹 = 개인 소속 ∪ 팀 표준(D46) — 런타임 권한(로그인 클레임 · 메뉴 · 버튼 · 키 캐시)이 쓴다
 */
package com.dongkuk.dmes.mcm.security.service;

import com.dongkuk.dmes.mcm.entity.SecDeptRoleGroup;
import com.dongkuk.dmes.mcm.entity.SecUserMapping;
import com.dongkuk.dmes.mcm.entity.SecUserTeam;
import com.dongkuk.dmes.mcm.repository.SecDeptRoleGroupRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserTeamRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * 지금 받는 역할 그룹 계산(4단계 계약 §3.2).
 *
 * <ul>
 *   <li>개인 소속 = {@link ActiveMemberships}(USER_MAPPING, {@code UserGroupPeriod.active})</li>
 *   <li>팀 경로 = 살아 있는 팀 소속 줄({@link UserTeamPeriod#live})의 팀 표준(DEPT_ROLEGROUP). 인사 상태 LEAVE · RETIRED 면
 *       팀 경로 전체를 뺀다(A6). 개인 소속은 인사 상태와 상관없다(지금과 같다)</li>
 *   <li>시각 = 인자 없는 메서드는 KST 지금(A7). {@code now} 를 받는 메서드는 개인 · 팀 모두 그 시각으로 판정한다</li>
 * </ul>
 *
 * <p>역할 복사 · 개인 소속 저장은 이 클래스가 아니라 {@link ActiveMemberships} 를 쓴다 — 팀 그룹이 개인 줄로 복사되면 안 된다.
 * SYSADMIN 통과 검사도 개인 소속만 본다(SYSADMIN 은 팀 표준에 넣지 않는다).
 */
@Component
public class EffectiveMemberships {

    /** 그룹을 받은 길 — 개인 소속. */
    public static final String KIND_PERSONAL = "PERSONAL";
    /** 그룹을 받은 길 — 팀 표준. */
    public static final String KIND_TEAM = "TEAM";

    /**
     * 그룹 하나를 받은 길 하나. kind = {@link #KIND_PERSONAL} 이면 deptCd · teamTp = null, end = 개인 소속 종료일.
     * kind = {@link #KIND_TEAM} 이면 end = 팀 소속 줄 종료일.
     */
    public record Source(String roleGroupId, String kind, String deptCd, String teamTp, LocalDateTime end) {
    }

    private final SecUserMappingRepository mappings;
    /** null = 팀 경로 없음(개인 소속만 — 옛 생성자 · 시험용). */
    private final SecUserTeamRepository teams;
    private final SecDeptRoleGroupRepository deptGroups;

    @Autowired
    public EffectiveMemberships(SecUserMappingRepository mappings,
                                SecUserTeamRepository teams,
                                SecDeptRoleGroupRepository deptGroups) {
        this.mappings = mappings;
        this.teams = teams;
        this.deptGroups = deptGroups;
    }

    /** 개인 소속만 보는 계산 — 팀 저장소 없이 만든 런타임 클래스(옛 생성자 · 시험)가 쓴다. */
    public static EffectiveMemberships personalOnly(SecUserMappingRepository mappings) {
        return new EffectiveMemberships(mappings, null, null);
    }

    /** userId 가 지금(KST) 받는 ROLE_GROUP_ID(개인 먼저, 그다음 팀 표준, 중복 없음). */
    public Set<String> roleGroupIds(String userId) {
        return roleGroupIds(userId, UserTeamPeriod.now());
    }

    /** userId 가 now 에 받는 ROLE_GROUP_ID. */
    public Set<String> roleGroupIds(String userId, LocalDateTime now) {
        Set<String> out = new LinkedHashSet<>();
        for (Source s : sources(userId, now)) {
            out.add(s.roleGroupId());
        }
        return out;
    }

    /** 받은 길 전부(같은 그룹이 여러 길로 오면 모두). 개인 먼저, 그다음 팀 소속 줄(시작일 순) × 팀 표준. */
    public List<Source> sources(String userId) {
        return sources(userId, UserTeamPeriod.now());
    }

    public List<Source> sources(String userId, LocalDateTime now) {
        if (userId == null || userId.isBlank()) {
            return List.of();
        }
        List<Source> out = new ArrayList<>();
        for (SecUserMapping m : ActiveMemberships.of(mappings, userId, now)) {
            out.add(new Source(m.getRoleGroupId(), KIND_PERSONAL, null, null, m.getEndActiveDate()));
        }
        List<SecUserTeam> live = liveTeams(userId, now);
        if (live.isEmpty()) {
            return out;
        }
        Set<String> depts = new LinkedHashSet<>();
        live.forEach(t -> depts.add(t.getDeptCd()));
        Map<String, List<String>> groupsOfDept = new LinkedHashMap<>();
        for (SecDeptRoleGroup d : deptGroups.findByDeptCdIn(depts)) {
            groupsOfDept.computeIfAbsent(d.getDeptCd(), k -> new ArrayList<>()).add(d.getRoleGroupId());
        }
        groupsOfDept.values().forEach(l -> l.sort(Comparator.naturalOrder()));
        for (SecUserTeam t : live) {
            for (String g : groupsOfDept.getOrDefault(t.getDeptCd(), List.of())) {
                out.add(new Source(g, KIND_TEAM, t.getDeptCd(), t.getTeamTp(), t.getEndActiveDate()));
            }
        }
        return out;
    }

    /**
     * now 뒤에 받는 그룹이 처음 바뀔 수 있는 시각 — 개인 소속 · 팀 소속 줄의 시작 · 종료 가운데 가장 이른 것.
     * 팀 표준 줄 · 인사 상태 변경은 역할 변경 이벤트로 캐시를 비우므로 여기서 보지 않는다.
     */
    public Optional<LocalDateTime> nextChange(String userId) {
        return nextChange(userId, UserTeamPeriod.now());
    }

    public Optional<LocalDateTime> nextChange(String userId, LocalDateTime now) {
        if (userId == null || userId.isBlank()) {
            return Optional.empty();
        }
        LocalDateTime next = ActiveMemberships.nextChange(mappings.findByUserId(userId), now);
        if (teams != null) {
            for (SecUserTeam t : teams.findByUserId(userId)) {
                next = ActiveMemberships.nextChange(next, t.getStartActiveDate(), t.getEndActiveDate(), now);
            }
        }
        return Optional.ofNullable(next);
    }

    /** 팀 경로가 열린 사람의 살아 있는 소속 줄(시작일 · ID 순). 팀 저장소가 없거나 인사 제외면 빈 목록. */
    private List<SecUserTeam> liveTeams(String userId, LocalDateTime now) {
        if (teams == null || deptGroups == null) {
            return List.of();
        }
        List<SecUserTeam> live = new ArrayList<>();
        for (SecUserTeam t : teams.findByUserId(userId)) {
            if (t.getDeptCd() != null && UserTeamPeriod.live(t, now)) {
                live.add(t);
            }
        }
        if (live.isEmpty()) {
            return live;
        }
        List<String> hr = teams.findHrStOfUser(userId);
        if (!hr.isEmpty() && UserTeamPeriod.hrExcluded(hr.get(0))) {
            return List.of();
        }
        live.sort(Comparator.comparing(SecUserTeam::getStartActiveDate, Comparator.nullsFirst(Comparator.naturalOrder()))
                .thenComparing(SecUserTeam::getUserTeamId, Comparator.nullsFirst(Comparator.naturalOrder())));
        return live;
    }
}
