/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-01
 * 내용: 인사 사건 · 사용자 저장이 사람-팀 소속 줄에 남기는 결과 시험(4단계 계약 §3.3, Oracle 시험 PDB)
 */
package com.dongkuk.dmes.mcm.csa.commUserMng.service;

import com.dongkuk.dmes.mcm.entity.SecDeptRoleGroup;
import com.dongkuk.dmes.mcm.entity.SecUser;
import com.dongkuk.dmes.mcm.entity.SecUserTeam;
import com.dongkuk.dmes.mcm.repository.SecDeptRoleGroupRepository;
import com.dongkuk.dmes.mcm.repository.SecHrEvtRepository;
import com.dongkuk.dmes.mcm.repository.SecUserTeamRepository;
import com.dongkuk.dmes.mcm.security.service.UserTeamPeriod;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

class CommUserMngUserTeamTest extends CommUserMngJpaTestBase {

    static final LocalDateTime START = LocalDateTime.of(2026, 1, 1, 0, 0);

    @Autowired CommUserMngHrService hrService;
    @Autowired SecHrEvtRepository hrEvtRepository;
    @Autowired SecUserTeamRepository teams;
    @Autowired SecDeptRoleGroupRepository deptGroups;
    @Autowired UserTeamSync teamSync;

    /** 사용자 화면 저장은 DEPT 마스터코드에 있는 부서만 받는다 — 시험 팀 A·B·C 를 대역에 넣는다(인사 연동은 검사하지 않는다). */
    @BeforeEach
    void depts() {
        fx.dept("A", "팀A", "Y");
        fx.dept("B", "팀B", "Y");
        fx.dept("C", "팀C", "Y");
    }

    static LocalDate today() {
        return LocalDate.now(UserTeamPeriod.KST);
    }

    static LocalDateTime day(LocalDate d) {
        return d.atStartOfDay();
    }

    SecUser emp(String id, String empNo, String dept) {
        SecUser u = fx.user(id, dept, START);
        u.setUserEmpNo(empNo);
        return fx.user(u);
    }

    void mainRow(String userId, String dept, LocalDate start) {
        SecUserTeam t = new SecUserTeam();
        t.setUserTeamId("UT-" + userId + "-" + dept);
        t.setUserId(userId);
        t.setDeptCd(dept);
        t.setTeamTp(SecUserTeam.TP_MAIN);
        t.setStartActiveDate(day(start));
        teams.save(t);
    }

    /** 인사 정보 한 건을 받아 바로 처리한다. */
    void hr(String evtId, String empNo, String tp, LocalDate evtDt, String dept) {
        inTx(() -> hrService.receive(List.of(row("EVT_ID", evtId, "EMP_NO", empNo, "EVT_TP", tp,
                "EVT_DT", yyyymmdd(evtDt), "DEPT_CD", dept, "USER_NM", "인사이름"))));
        inTx(() -> hrService.processPending());
    }

    String st(String evtId) {
        return hrEvtRepository.findById(evtId).orElseThrow().getProcSt();
    }

    /** 사용자 화면에서 부서를 골라 저장. */
    void saveDept(String userId, String empNo, String dept) {
        inTx(() -> service.saveCmUser(List.of(row("rowStatus", "updated", "USER_ID", userId,
                "USER_EMP_NO", empNo, "USER_NM", "이름" + userId, "DEPT_CD", dept))));
    }

    List<SecUserTeam> rowsOf(String userId) {
        return teams.findByUserId(userId).stream()
                .sorted(Comparator.comparing(SecUserTeam::getStartActiveDate).thenComparing(SecUserTeam::getDeptCd))
                .toList();
    }

    @Test
    @DisplayName("발령 A→B→A — 옛 주 팀은 이전 팀(발령일 + 1개월 - 1일), 돌아간 팀의 이전 줄은 발령 전날로 닫고 새 주 팀 줄")
    void moveAndBack() {
        emp("m1", "100", "A");
        LocalDate d0 = today().minusMonths(6);
        LocalDate d1 = today().minusDays(10);
        LocalDate d2 = today().minusDays(3);
        mainRow("m1", "A", d0);

        hr("M1", "100", "MOVE", d1, "B");
        hr("M2", "100", "MOVE", d2, "A");

        assertThat(rowsOf("m1"))
                .extracting(SecUserTeam::getDeptCd, SecUserTeam::getTeamTp, SecUserTeam::getStartActiveDate,
                        SecUserTeam::getEndActiveDate, SecUserTeam::getEvtId)
                .containsExactly(
                        tuple("A", "PREV", day(d0), day(d2.minusDays(1)), null),
                        tuple("B", "PREV", day(d1), day(d2.plusMonths(1).minusDays(1)), "M1"),
                        tuple("A", "MAIN", day(d2), null, "M2"));

        // 앞 발령을 다시 처리해도 부서 · 소속이 되돌아가지 않는다
        inTx(() -> hrService.retry("M1"));
        assertThat(st("M1")).isEqualTo("SKIP");
        assertThat(secUserRepository.findById("m1").orElseThrow().getDeptCd()).isEqualTo("A");
        assertThat(rowsOf("m1")).hasSize(3);
    }

    @Test
    @DisplayName("사용자 화면에서 같은 날 부서를 B → A → B 로 저장 — 같은 (사람, 팀, 시작일) 줄을 다시 주 팀으로 쓴다")
    void sameDayScreenChanges() {
        emp("m2", "200", "A");
        mainRow("m2", "A", today().minusMonths(1));

        for (String dept : List.of("B", "A", "B")) {
            saveDept("m2", "200", dept);
        }

        assertThat(rowsOf("m2")).filteredOn(t -> UserTeamPeriod.live(t, UserTeamPeriod.now()))
                .extracting(SecUserTeam::getDeptCd, SecUserTeam::getTeamTp)
                .containsExactlyInAnyOrder(tuple("A", "PREV"), tuple("B", "MAIN"));
    }

    @Test
    @DisplayName("같은 날 잘못 고른 팀 B 를 C 로 정정 — B 는 유예 없이 전날로 닫고, 원래 팀 A 만 이전 팀")
    void sameDayCorrectionGivesNoGrace() {
        emp("m4", "500", "A");
        mainRow("m4", "A", today().minusMonths(1));

        for (String dept : List.of("B", "C")) {
            saveDept("m4", "500", dept);
        }

        assertThat(rowsOf("m4"))
                .extracting(SecUserTeam::getDeptCd, SecUserTeam::getTeamTp, SecUserTeam::getEndActiveDate)
                .containsExactlyInAnyOrder(
                        tuple("A", "PREV", day(today().plusMonths(1).minusDays(1))),
                        tuple("B", "MAIN", day(today().minusDays(1))),
                        tuple("C", "MAIN", null));
    }

    @Test
    @DisplayName("V34 · 시드의 처음 반영 줄은 시작이 오늘이어도 있던 팀 — 적용 당일에 옮겨도 이전 팀 유예를 받는다")
    void initialRowKeepsGraceOnApplyDay() {
        emp("m7", "800", "A");
        mainRow("m7", "A", today());
        SecUserTeam initial = rowsOf("m7").get(0);
        initial.setRsn("처음 반영(V34)");
        teams.save(initial);

        saveDept("m7", "800", "B");

        assertThat(rowsOf("m7"))
                .extracting(SecUserTeam::getDeptCd, SecUserTeam::getTeamTp, SecUserTeam::getEndActiveDate)
                .containsExactlyInAnyOrder(
                        tuple("A", "PREV", day(today().plusMonths(1).minusDays(1))),
                        tuple("B", "MAIN", null));
    }

    @Test
    @DisplayName("계정 재생성은 주 팀을 넣고, 부서가 그대로인 저장도 빠진 주 팀을 채운다")
    void reRegisterAndSelfHeal() {
        emp("m5", "600", "A");
        saveDept("m5", "600", "A");
        assertThat(rowsOf("m5"))
                .extracting(SecUserTeam::getDeptCd, SecUserTeam::getTeamTp, SecUserTeam::getStartActiveDate)
                .containsExactly(tuple("A", "MAIN", day(today())));

        emp("m6", "700", "A");
        inTx(() -> service.reRegCmUser(List.of(row("USER_ID", "m6", "USER_EMP_NO", "700", "USER_NM", "이름m6"))));
        assertThat(rowsOf("m6"))
                .extracting(SecUserTeam::getDeptCd, SecUserTeam::getTeamTp, SecUserTeam::getEndActiveDate)
                .containsExactly(tuple("A", "MAIN", null));
    }

    @Test
    @DisplayName("계정 생성 = 발령일부터 주 팀, 인사 퇴사 = 살아 있는 줄을 발령일 끝으로 닫음")
    void hireThenRetire() {
        LocalDate hired = today().minusDays(5);
        hr("H1", "300", "HIRE", hired, "A");
        inTx(() -> hrService.createAccount("H1", "newbie"));

        assertThat(rowsOf("newbie"))
                .extracting(SecUserTeam::getDeptCd, SecUserTeam::getTeamTp, SecUserTeam::getStartActiveDate,
                        SecUserTeam::getEndActiveDate, SecUserTeam::getEvtId)
                .containsExactly(tuple("A", "MAIN", day(hired), null, "H1"));
        assertThat(rowsOf("newbie").get(0).getUserTeamId()).startsWith("UT").hasSize(32);

        LocalDate retired = today().minusDays(1);
        hr("R1", "300", "RETIRE", retired, null);

        assertThat(st("R1")).isEqualTo("DONE");
        assertThat(rowsOf("newbie")).extracting(SecUserTeam::getEndActiveDate).containsExactly(day(retired));
    }

    @Test
    @DisplayName("옛 팀 · 새 팀 표준 그룹의 역할로 커밋 뒤에 한 번 알린다 — 팀 표준이 없거나 롤백되면 알리지 않는다")
    void eventsAfterCommit() {
        emp("m3", "400", "A");
        mainRow("m3", "A", today().minusMonths(1));
        inTx(() -> {
            teamSync.move("m3", "C", today(), null, "시험");
            return null;
        });
        assertThat(events.events()).isEmpty();

        fx.roleGroupRoles("G_A", "R_A");
        fx.roleGroupRoles("G_B", "R_B");
        deptGroups.save(new SecDeptRoleGroup("C", "G_A"));
        deptGroups.save(new SecDeptRoleGroup("B", "G_B"));

        tx.executeWithoutResult(s -> {
            teamSync.move("m3", "B", today(), null, "시험");
            s.setRollbackOnly();
        });
        assertThat(events.events()).isEmpty();

        inTx(() -> {
            teamSync.move("m3", "B", today(), null, "시험");
            assertThat(events.events()).isEmpty();
            return null;
        });
        assertThat(events.events()).hasSize(1);
        assertThat(events.events().get(0).getRoleIds()).containsExactlyInAnyOrder("R_A", "R_B");
    }
}
