/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-01
 * 내용: 인사 사건(발령 · 입사 · 퇴사 · 휴직 · 복직)과 사용자 저장을 사람-팀 소속 줄(TB_MCM_SEC_USER_TEAM)에 반영한다(D44~D47, 4단계 계약 §3.3)
 */
package com.dongkuk.dmes.mcm.csa.commUserMng.service;

import com.dongkuk.dmes.mcm.common.event.RoleChangedEvent;
import com.dongkuk.dmes.mcm.csa.commPerm.PermHistoryWriter;
import com.dongkuk.dmes.mcm.entity.SecDeptRoleGroup;
import com.dongkuk.dmes.mcm.entity.SecPermHisDtl;
import com.dongkuk.dmes.mcm.entity.SecUserTeam;
import com.dongkuk.dmes.mcm.repository.SecDeptRoleGroupRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserTeamRepository;
import com.dongkuk.dmes.mcm.security.service.UserTeamPeriod;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * 사람-팀 소속 줄을 쓰는 곳. 트랜잭션은 부르는 쪽을 따른다.
 *
 * <p>규칙:
 * <ul>
 *   <li>기준 날짜는 부르는 쪽이 준다(인사 = 발령일, 화면 = 오늘 KST). 처리 시각을 쓰지 않아 재시도가 늦어도 결과가 같다</li>
 *   <li>시작 · 종료는 날짜 0시로 넣는다. 종료가 0시면 그날 끝까지다({@link UserTeamPeriod})</li>
 *   <li>종료일은 당기기만 한다 — 두 번 처리해도 결과가 같다</li>
 *   <li>이전 팀 유예는 하루 이상 있던 팀에만 준다 — 옛 주 팀이 발령일에 시작한 줄(같은 날 정정 · 되돌림)이면 전날로 닫는다</li>
 *   <li>(사람, 팀, 시작일)이 같은 줄이 있으면 새로 넣지 않고 그 줄을 다시 MAIN 으로 쓴다(유일 인덱스, 같은 날 A → B → A)</li>
 *   <li>바뀐 팀(옛 팀 ∪ 새 팀)의 팀 표준 그룹이 가진 역할로 커밋 뒤 {@link RoleChangedEvent} 를 낸다. 역할이 없으면 내지 않는다</li>
 *   <li>바뀐 팀 가운데 팀 표준이 있는 팀이 있으면 바뀐 줄을 권한 이력({@link PermHistoryWriter})에 남긴다. 팀 표준이 하나도 없으면
 *       팀을 옮겨도 권한이 그대로라 남기지 않는다(소속 줄 자체가 TB_MCM_SEC_USER_TEAM 에 남는다)</li>
 * </ul>
 */
@Component("userTeamSync")
public class UserTeamSync {

    /** 발령 뒤 이전 팀 표준을 더 받는 기간(D45). */
    private static final int PREV_MONTHS = 1;
    private static final int RSN_MAX = 300;
    /** V34 · 시드가 처음 만든 줄의 사유 앞말 — 시작일이 적용일일 뿐, 그 전부터 있던 팀이다. */
    private static final String INITIAL_RSN = "처음 반영";

    private final SecUserTeamRepository teams;
    private final SecDeptRoleGroupRepository deptGroups;
    private final SecRoleGroupMappingRepository roleGroupMappings;
    private final ApplicationEventPublisher eventPublisher;
    private final PermHistoryWriter historyWriter;

    UserTeamSync(SecUserTeamRepository teams,
                 SecDeptRoleGroupRepository deptGroups,
                 SecRoleGroupMappingRepository roleGroupMappings,
                 ApplicationEventPublisher eventPublisher,
                 PermHistoryWriter historyWriter) {
        this.teams = teams;
        this.deptGroups = deptGroups;
        this.roleGroupMappings = roleGroupMappings;
        this.eventPublisher = eventPublisher;
        this.historyWriter = historyWriter;
    }

    /** 이 인사 정보(EVT_ID)로 만든 소속 줄이 이미 있는가. */
    boolean applied(String userId, String evtId) {
        return evtId != null && teams.findByUserId(userId).stream().anyMatch(t -> evtId.equals(t.getEvtId()));
    }

    /**
     * 부서 이동. 살아 있는 MAIN → PREV(종료 = day + 1개월 - 1일, 발령일에 처음 들어간 팀이면 유예 없이 day - 1일로 닫음),
     * 새 팀의 살아 있는 줄은 day - 1일로 닫고 새 MAIN(시작 = day).
     * 살아 있는 MAIN 이 이미 새 팀이면 아무것도 하지 않는다. 새 팀이 비면 MAIN → PREV 만 한다.
     */
    void move(String userId, String newDeptCd, LocalDate day, String evtId, String rsn) {
        if (applied(userId, evtId)) return;
        String dept = blankToNull(newDeptCd);
        List<SecUserTeam> rows = teams.findByUserId(userId);
        List<SecUserTeam> mains = rows.stream()
                .filter(t -> SecUserTeam.TP_MAIN.equals(t.getTeamTp()) && openOn(t, day))
                .toList();
        if (dept != null && mains.stream().anyMatch(t -> dept.equals(t.getDeptCd()))) return;

        Set<String> touched = new LinkedHashSet<>();
        List<SecPermHisDtl> his = new ArrayList<>();
        for (SecUserTeam t : mains) {
            String before = PermHistoryWriter.teamVal(t);
            if (heldBefore(t, rows, day)) {
                t.setTeamTp(SecUserTeam.TP_PREV);
                shorten(t, day.plusMonths(PREV_MONTHS).minusDays(1));
            } else {
                shorten(t, day.minusDays(1));
            }
            t.setRsn(clip(rsn));
            teams.save(t);
            his.add(PermHistoryWriter.userTeamRow(t, before));
            touched.add(t.getDeptCd());
        }
        if (dept != null) {
            putMain(userId, dept, day, evtId, rsn, rows, his);
            touched.add(dept);
        }
        writeHistory(touched, rsn, his);
        publishFor(touched);
    }

    /** 입사 · 계정 생성 · 계정 재생성 · 사용자 저장의 빠진 줄 채우기. 부서가 있고 day 뒤에도 이어지는 MAIN 이 없으면 MAIN(시작 = day)을 넣는다. */
    void ensureMain(String userId, String deptCd, LocalDate day, String evtId, String rsn) {
        String dept = blankToNull(deptCd);
        if (dept == null || applied(userId, evtId)) return;
        List<SecUserTeam> rows = teams.findByUserId(userId);
        boolean hasMain = rows.stream().anyMatch(t -> SecUserTeam.TP_MAIN.equals(t.getTeamTp())
                && (t.getEndActiveDate() == null || t.getEndActiveDate().toLocalDate().isAfter(day)));
        if (hasMain) return;
        List<SecPermHisDtl> his = new ArrayList<>();
        putMain(userId, dept, day, evtId, rsn, rows, his);
        writeHistory(Set.of(dept), rsn, his);
        publishFor(Set.of(dept));
    }

    /**
     * 퇴사 — day 에 살아 있거나 뒤에 시작할 줄을 모두 day 끝까지로 닫는다.
     *
     * @return 권한 이력 줄(팀 표준이 없으면 빈 목록). 퇴직 한 번이 이력 한 건이 되게 부른 쪽이 역할 그룹 회수 줄과 같이 쓴다
     */
    List<SecPermHisDtl> retire(String userId, LocalDate day) {
        Set<String> touched = new LinkedHashSet<>();
        List<SecPermHisDtl> his = new ArrayList<>();
        for (SecUserTeam t : teams.findByUserId(userId)) {
            String before = PermHistoryWriter.teamVal(t);
            if (openOn(t, day) && shorten(t, day)) {
                teams.save(t);
                touched.add(t.getDeptCd());
                his.add(PermHistoryWriter.userTeamRow(t, before));
            }
        }
        publishFor(touched);
        return hasTeamStd(touched) ? his : List.of();
    }

    /** 휴직 · 복직 — 줄은 그대로 두고, 지금 살아 있는 팀의 역할이 바뀌었다고만 알린다. */
    void publishLive(String userId) {
        LocalDateTime now = UserTeamPeriod.now();
        Set<String> depts = new LinkedHashSet<>();
        for (SecUserTeam t : teams.findByUserId(userId)) {
            if (UserTeamPeriod.live(t, now)) depts.add(t.getDeptCd());
        }
        publishFor(depts);
    }

    private void putMain(String userId, String dept, LocalDate day, String evtId, String rsn, List<SecUserTeam> rows,
                         List<SecPermHisDtl> his) {
        SecUserTeam same = null;
        for (SecUserTeam t : rows) {
            if (!dept.equals(t.getDeptCd())) continue;
            LocalDate start = t.getStartActiveDate().toLocalDate();
            String before = PermHistoryWriter.teamVal(t);
            if (start.equals(day)) {
                same = t;
            } else if (start.isBefore(day) && openOn(t, day) && shorten(t, day.minusDays(1))) {
                teams.save(t);
                his.add(PermHistoryWriter.userTeamRow(t, before));
            }
        }
        SecUserTeam main = same;
        String mainBefore = same == null ? null : PermHistoryWriter.teamVal(same);
        if (main == null) {
            main = new SecUserTeam();
            main.setUserTeamId("UT" + UUID.randomUUID().toString().replace("-", "").substring(0, 30));
            main.setUserId(userId);
            main.setDeptCd(dept);
            main.setStartActiveDate(day.atStartOfDay());
        }
        main.setTeamTp(SecUserTeam.TP_MAIN);
        main.setEndActiveDate(null);
        main.setRsn(clip(rsn));
        // 다시 쓰는 줄의 인사 정보 아이디는 지우지 않는다 — 지우면 그 발령을 다시 처리할 때 또 반영된다
        if (evtId != null) main.setEvtId(evtId);
        teams.save(main);
        his.add(PermHistoryWriter.userTeamRow(main, mainBefore));
    }

    /**
     * 이 주 팀에 day 전부터 있었는가. day 에 시작한 줄이라도 같은 팀의 앞 줄이 전날까지 이어졌으면
     * (같은 날 다른 팀으로 갔다가 돌아온 경우) 있던 팀이다. 처음 반영 줄도 있던 팀이다.
     */
    private static boolean heldBefore(SecUserTeam main, List<SecUserTeam> rows, LocalDate day) {
        if (!main.getStartActiveDate().toLocalDate().equals(day)) return true;
        if (main.getRsn() != null && main.getRsn().startsWith(INITIAL_RSN)) return true;
        return rows.stream().anyMatch(t -> t != main && main.getDeptCd().equals(t.getDeptCd())
                && t.getStartActiveDate().toLocalDate().isBefore(day) && openOn(t, day.minusDays(1)));
    }

    /** 종료가 day 이후(그날 포함)이거나 없다. */
    private static boolean openOn(SecUserTeam t, LocalDate day) {
        return t.getEndActiveDate() == null || !t.getEndActiveDate().toLocalDate().isBefore(day);
    }

    /** 종료일을 lastDay 로 당긴다. 이미 같거나 이르면 그대로 두고 false. */
    private static boolean shorten(SecUserTeam t, LocalDate lastDay) {
        if (t.getEndActiveDate() != null && !t.getEndActiveDate().toLocalDate().isAfter(lastDay)) return false;
        t.setEndActiveDate(lastDay.atStartOfDay());
        return true;
    }

    /** 팀 표준이 있는 팀이 바뀌었을 때만 권한 이력 한 건. 메모 = {@code [팀 소속] 사유}. */
    private void writeHistory(Set<String> deptCds, String rsn, List<SecPermHisDtl> his) {
        if (hasTeamStd(deptCds)) {
            historyWriter.write("[팀 소속] " + (rsn == null ? "팀 변경" : rsn), his);
        }
    }

    private boolean hasTeamStd(Set<String> deptCds) {
        return !deptCds.isEmpty() && !deptGroups.findByDeptCdIn(deptCds).isEmpty();
    }

    private void publishFor(Set<String> deptCds) {
        if (deptCds.isEmpty()) return;
        Set<String> groupIds = new LinkedHashSet<>();
        for (SecDeptRoleGroup d : deptGroups.findByDeptCdIn(deptCds)) {
            groupIds.add(d.getRoleGroupId());
        }
        if (groupIds.isEmpty()) return;
        List<String> roleIds = roleGroupMappings.findRoleIdsByRoleGroupIdIn(new ArrayList<>(groupIds));
        if (roleIds == null || roleIds.isEmpty()) return;
        RoleChangedEvent event = new RoleChangedEvent(new LinkedHashSet<>(roleIds));
        // 구독처가 트랜잭션과 상관없이 바로 도는 @EventListener 라, 커밋 전에 내면 옛 값으로 다시 캐시될 수 있다
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            eventPublisher.publishEvent(event);
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                eventPublisher.publishEvent(event);
            }
        });
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static String clip(String s) {
        if (s == null) return null;
        return s.length() <= RSN_MAX ? s : s.substring(0, RSN_MAX);
    }
}
