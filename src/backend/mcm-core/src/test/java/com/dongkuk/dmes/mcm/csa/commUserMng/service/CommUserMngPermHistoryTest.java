/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-16
 * 내용: 사용자 관리·사용자 권한 일괄 등록·인사 연동이 권한 이력(TB_MCM_SEC_PERM_HIS·DTL)을 남기는지 시험
 */
package com.dongkuk.dmes.mcm.csa.commUserMng.service;

import com.dongkuk.dmes.mcm.csa.commUserMng.dto.CommUserMngRoleCopyRequest;
import com.dongkuk.dmes.mcm.csa.commUserMng.support.CommUserMngJpaTestConfig;
import com.dongkuk.dmes.mcm.csa.commUserRoleCopy.dto.CommUserRoleCopySaveRequest;
import com.dongkuk.dmes.mcm.csa.commUserRoleCopy.service.CommUserRoleCopyService;
import com.dongkuk.dmes.mcm.entity.SecDeptRoleGroup;
import com.dongkuk.dmes.mcm.entity.SecPermHis;
import com.dongkuk.dmes.mcm.entity.SecPermHisDtl;
import com.dongkuk.dmes.mcm.entity.SecUser;
import com.dongkuk.dmes.mcm.entity.SecUserMapping;
import com.dongkuk.dmes.mcm.entity.SecUserTeam;
import com.dongkuk.dmes.mcm.repository.SecDeptRoleGroupRepository;
import com.dongkuk.dmes.mcm.repository.SecPermHisDtlRepository;
import com.dongkuk.dmes.mcm.repository.SecPermHisRepository;
import com.dongkuk.dmes.mcm.repository.SecUserTeamRepository;
import com.dongkuk.dmes.mcm.security.service.UserTeamPeriod;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

@DisplayName("권한 이력 — 사용자 관리 · 사용자 권한 일괄 등록 · 인사 연동")
class CommUserMngPermHistoryTest extends CommUserMngJpaTestBase {

    static final LocalDateTime START = LocalDateTime.of(2026, 1, 1, 0, 0);
    static final LocalDateTime END = LocalDateTime.of(9999, 12, 31, 0, 0);

    @Autowired DataSource dataSource;
    @Autowired ApplicationContext context;
    @Autowired CommUserMngHrService hrService;
    @Autowired UserLifecycleCore core;
    @Autowired SecPermHisRepository hisRepo;
    @Autowired SecPermHisDtlRepository dtlRepo;
    @Autowired SecUserTeamRepository teams;
    @Autowired SecDeptRoleGroupRepository deptGroups;

    @BeforeEach
    void setUp() {
        new JdbcTemplate(dataSource).update("MERGE INTO MCMAPUSER.TB_MCM_SEC_ROLE R USING DUAL ON (R.ROLE_ID = 'SYSADMIN') "
                + "WHEN NOT MATCHED THEN INSERT (ROLE_ID, ROLE_NM, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE) "
                + "VALUES ('SYSADMIN', '시스템관리자', 'Y', DATE '2026-01-01', DATE '9999-12-31')");
        fx.roleGroup("G_SYS", "시스템관리자 그룹", "Y", START, END);
        fx.roleGroupRoles("G_SYS", "SYSADMIN");
        for (String g : List.of("G_A", "G_B", "G_STD")) {
            fx.roleGroup(g, g, "Y", START, END);
            fx.roleGroupRoles(g, "R_" + g);
        }
        fx.dept("A", "팀A", "Y");
        fx.dept("B", "팀B", "Y");
        // 퇴직의 마지막 시스템관리자 검사를 지나게 한 명 둔다
        fx.user("boss", null, START);
        fx.mapping("boss", "G_SYS");
        CommUserMngJpaTestConfig.CURRENT_USER.set("boss");
    }

    @AfterEach
    void logout() {
        CommUserMngJpaTestConfig.CURRENT_USER.set(null);
    }

    static LocalDate today() {
        return LocalDate.now(UserTeamPeriod.KST);
    }

    private void member(String userId, String group, LocalDateTime start, LocalDateTime end, String rsn) {
        SecUserMapping m = new SecUserMapping();
        m.setUserId(userId);
        m.setRoleGroupId(group);
        m.setStartActiveDate(start);
        m.setEndActiveDate(end);
        m.setPeriodRsn(rsn);
        secUserMappingRepository.save(m);
    }

    private void mainTeam(String userId, String dept, LocalDate start) {
        SecUserTeam t = new SecUserTeam();
        t.setUserTeamId("UT-" + userId + "-" + dept);
        t.setUserId(userId);
        t.setDeptCd(dept);
        t.setTeamTp(SecUserTeam.TP_MAIN);
        t.setStartActiveDate(start.atStartOfDay());
        teams.save(t);
    }

    private SecPermHis onlyHeader() {
        List<SecPermHis> all = hisRepo.findAll();
        assertThat(all).hasSize(1);
        return all.get(0);
    }

    private List<SecPermHisDtl> rows(SecPermHis h) {
        return dtlRepo.findAll().stream().filter(d -> h.getApplyId().equals(d.getApplyId()))
                .sorted(Comparator.comparing(SecPermHisDtl::getSeqNo)).toList();
    }

    /** "종류 작업 키1/키2 전 → 뒤". */
    private List<String> lines(SecPermHis h) {
        return rows(h).stream().map(d -> d.getTargetTp() + " " + d.getOpTp() + " " + d.getKey1() + "/" + d.getKey2()
                + " " + d.getBeforeVal() + " → " + d.getAfterVal()).toList();
    }

    @Test
    @DisplayName("역할 그룹 저장 — 준 것·뺀 것·끝난 소속을 덮어쓴 것만 한 이력에 남긴다")
    void saveUserRoleGrp() {
        LocalDateTime past = today().minusDays(30).atStartOfDay();
        LocalDateTime ended = today().minusDays(2).atStartOfDay();
        fx.user("u1", null, START);
        fx.mapping("u1", "G_B");
        member("u1", "G_STD", past, ended, "지원");

        inTx(() -> service.saveUserRoleGrp(List.of(
                row("rowStatus", "inserted", "USER_ID", "u1", "ROLE_GROUP_ID", "G_A"),
                row("rowStatus", "deleted", "USER_ID", "u1", "ROLE_GROUP_ID", "G_B"),
                row("rowStatus", "inserted", "USER_ID", "u1", "ROLE_GROUP_ID", "G_STD"))));

        SecPermHis h = onlyHeader();
        assertThat(h.getApplyMemo()).isEqualTo("[사용자 관리] 역할 그룹 저장");
        assertThat(h.getApplyUserId()).isEqualTo("boss");
        assertThat(h.getGainUserCnt()).isEqualTo(-1);
        assertThat(h.getLoseUserCnt()).isEqualTo(-1);
        assertThat(lines(h)).containsExactly(
                "USER_GRP ADD u1/G_A N → Y",
                "USER_GRP DEL u1/G_B Y → N",
                "USER_GRP UPD u1/G_STD START=" + past.toLocalDate() + "|END=" + ended.toLocalDate() + "|RSN=지원 → START=|END=|RSN=");
    }

    @Test
    @DisplayName("바뀐 것이 없으면(이미 있는 그룹 주기 · 예정 소속 · 없는 그룹 빼기) 권한 이력도 없다")
    void noChangeNoHistory() {
        fx.user("u1", null, START);
        fx.mapping("u1", "G_A");
        member("u1", "G_B", today().plusDays(3).atStartOfDay(), null, "예정");

        inTx(() -> service.saveUserRoleGrp(List.of(
                row("rowStatus", "inserted", "USER_ID", "u1", "ROLE_GROUP_ID", "G_A"),
                row("rowStatus", "inserted", "USER_ID", "u1", "ROLE_GROUP_ID", "G_B"),
                row("rowStatus", "deleted", "USER_ID", "u1", "ROLE_GROUP_ID", "G_STD"))));

        assertThat(hisRepo.count()).isZero();
    }

    @Test
    @DisplayName("사용자 관리의 역할 그룹 복사 — 원본과 기간을 남긴다")
    void copyInUserMng() {
        LocalDateTime from = today().minusDays(1).atStartOfDay();
        LocalDateTime to = today().plusDays(30).atStartOfDay();
        fx.user("src", null, START);
        fx.user("u1", null, START);
        fx.mapping("src", "G_A");
        member("src", "G_B", from, to, "지원");
        CommUserMngRoleCopyRequest req = new CommUserMngRoleCopyRequest();
        req.setUSER_ID("u1");
        req.setUSER_ID_COPY("src");

        inTx(() -> service.saveUserRoleGrpCopy(req));

        SecPermHis h = onlyHeader();
        assertThat(h.getApplyMemo()).isEqualTo("[사용자 관리] 역할 그룹 복사 — 원본 src");
        assertThat(lines(h)).containsExactlyInAnyOrder(
                "USER_GRP ADD u1/G_A N → Y",
                "USER_GRP ADD u1/G_B N → Y|START=" + from.toLocalDate() + "|END=" + to.toLocalDate() + "|RSN=지원");
    }

    @Test
    @DisplayName("사용자 권한 일괄 등록 — 받는 사람이 여럿이어도 저장 한 번에 이력 한 건")
    void roleCopyScreen() {
        for (String u : List.of("src", "u1", "u2")) fx.user(u, null, START);
        fx.mapping("src", "G_A");
        CommUserRoleCopyService copy = context.getAutowireCapableBeanFactory().createBean(CommUserRoleCopyService.class);
        CommUserRoleCopySaveRequest req = new CommUserRoleCopySaveRequest();
        req.setPUserIdCopy("src");

        inTx(() -> copy.save(req, List.of(row("USER_ID", "u1"), row("USER_ID", "u2"))));

        SecPermHis h = onlyHeader();
        assertThat(h.getApplyMemo()).isEqualTo("[사용자 권한 일괄 등록] 역할 그룹 복사 — 원본 src");
        assertThat(lines(h)).containsExactly("USER_GRP ADD u1/G_A N → Y", "USER_GRP ADD u2/G_A N → Y");
    }

    @Test
    @DisplayName("퇴직 — 회수한 역할 그룹과 끝낸 팀 소속을 한 이력에 남긴다")
    void retire() {
        SecUser u = fx.user("u1", "A", START);
        fx.mapping("u1", "G_A");
        mainTeam("u1", "A", today().minusMonths(2));
        deptGroups.save(new SecDeptRoleGroup("A", "G_STD"));

        inTx(() -> core.retire(u, "퇴사", false, null));

        SecPermHis h = onlyHeader();
        assertThat(h.getApplyMemo()).isEqualTo("[사용자 관리] 퇴직 처리");
        String main = "TP=MAIN|START=" + today().minusMonths(2) + "|END=";
        assertThat(lines(h)).containsExactly(
                "USER_GRP DEL u1/G_A Y → N",
                "USER_TEAM UPD u1/A " + main + "|RSN= → " + main + today() + "|RSN=");
    }

    @Test
    @DisplayName("인사 발령 — 팀 표준이 있는 팀이 바뀌면 옛 팀·새 팀 줄을 남기고, 로그인 사용자가 없으면 SYSTEM 으로 적는다")
    void hrMove() {
        SecUser u = fx.user("u1", "A", START);
        u.setUserEmpNo("100");
        fx.user(u);
        mainTeam("u1", "A", today().minusMonths(2));
        deptGroups.save(new SecDeptRoleGroup("B", "G_STD"));
        CommUserMngJpaTestConfig.CURRENT_USER.set(null);

        inTx(() -> hrService.receive(List.of(row("EVT_ID", "M1", "EMP_NO", "100", "EVT_TP", "MOVE",
                "EVT_DT", yyyymmdd(today()), "DEPT_CD", "B", "USER_NM", "이름u1"))));
        inTx(() -> hrService.processPending());

        SecPermHis h = onlyHeader();
        assertThat(h.getApplyUserId()).isEqualTo("SYSTEM");
        assertThat(h.getApplyMemo()).startsWith("[팀 소속] 발령 ");
        List<SecPermHisDtl> rows = rows(h);
        assertThat(rows).extracting(d -> d.getTargetTp() + " " + d.getOpTp() + " " + d.getKey1() + "/" + d.getKey2())
                .containsExactly("USER_TEAM UPD u1/A", "USER_TEAM ADD u1/B");
        assertThat(rows.get(0).getBeforeVal()).startsWith("TP=MAIN|").contains("|END=|");
        assertThat(rows.get(0).getAfterVal()).startsWith("TP=PREV|")
                .contains("|END=" + today().plusMonths(1).minusDays(1) + "|");
        assertThat(rows.get(1).getBeforeVal()).isNull();
        assertThat(rows.get(1).getAfterVal()).startsWith("TP=MAIN|START=" + today() + "|END=|RSN=발령 ");
    }

    @Test
    @DisplayName("사용자 화면에서 팀 표준이 있는 팀으로 부서를 바꾸면 저장한 사람 이름으로 남긴다")
    void deptChangeOnScreen() {
        fx.user("u1", "A", START);
        mainTeam("u1", "A", today().minusMonths(2));
        deptGroups.save(new SecDeptRoleGroup("B", "G_STD"));

        inTx(() -> service.saveCmUser(List.of(row("rowStatus", "updated", "USER_ID", "u1",
                "USER_EMP_NO", "Eu1", "USER_NM", "이름u1", "DEPT_CD", "B"))));

        SecPermHis h = onlyHeader();
        assertThat(h.getApplyUserId()).isEqualTo("boss");
        assertThat(h.getApplyMemo()).startsWith("[팀 소속] ");
        assertThat(rows(h)).extracting(d -> d.getTargetTp() + " " + d.getOpTp() + " " + d.getKey1() + "/" + d.getKey2())
                .containsExactly("USER_TEAM UPD u1/A", "USER_TEAM ADD u1/B");
    }

    @Test
    @DisplayName("계정 재생성 — 회수한 역할 그룹을 남긴다")
    void reReg() {
        SecUser u = fx.user("u1", null, START);
        u.setUserEmpNo("Eu1");
        fx.user(u);
        fx.mapping("u1", "G_A");

        inTx(() -> service.reRegCmUser(List.of(row("USER_ID", "u1", "USER_EMP_NO", "Eu1", "USER_NM", "이름u1"))));

        SecPermHis h = onlyHeader();
        assertThat(h.getApplyUserId()).isEqualTo("boss");
        assertThat(h.getApplyMemo()).startsWith("[사용자 관리] ");
        assertThat(lines(h)).containsExactly("USER_GRP DEL u1/G_A Y → N");
        assertThat(secUserMappingRepository.findAll()).noneMatch(m -> "u1".equals(m.getUserId()));
    }

    @Test
    @DisplayName("팀 표준이 없는 팀끼리 옮기면 권한이 그대로라 권한 이력이 없다")
    void moveWithoutTeamStd() {
        fx.user("u1", "A", START);
        mainTeam("u1", "A", today().minusMonths(2));

        inTx(() -> service.saveCmUser(List.of(row("rowStatus", "updated", "USER_ID", "u1",
                "USER_EMP_NO", "Eu1", "USER_NM", "이름u1", "DEPT_CD", "B"))));

        assertThat(teams.findByUserId("u1")).hasSize(2);
        assertThat(hisRepo.count()).isZero();
    }
}
