/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: 사람↔역할 그룹 소속 기간(D26)을 보는 경로 — SYSADMIN 보유자 판정·소속 종료일 뒤 0명, 역할 복사 2곳, 끝난 소속 덮어쓰기
 */
package com.dongkuk.dmes.mcm.csa.commUserMng.service;

import com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard;
import com.dongkuk.dmes.mcm.csa.commUserMng.dto.CommUserMngRoleCopyRequest;
import com.dongkuk.dmes.mcm.csa.commUserMng.support.CommUserMngJpaTestConfig;
import com.dongkuk.dmes.mcm.csa.commUserRoleCopy.dto.CommUserRoleCopySaveRequest;
import com.dongkuk.dmes.mcm.csa.commUserRoleCopy.service.CommUserRoleCopyService;
import com.dongkuk.dmes.mcm.entity.SecUser;
import com.dongkuk.dmes.mcm.entity.SecUserMapping;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** 소속 기간 시험(Oracle 시험 PDB). */
class CommUserMngMembershipPeriodTest extends CommUserMngJpaTestBase {

    static final LocalDateTime START = LocalDateTime.of(2026, 1, 1, 0, 0);
    static final LocalDateTime END = LocalDateTime.of(9999, 12, 31, 0, 0);

    static final LocalDateTime TODAY = LocalDate.now().atStartOfDay();
    static final LocalDateTime PAST = TODAY.minusDays(30);
    static final LocalDateTime YESTERDAY = TODAY.minusDays(1);
    static final LocalDateTime TOMORROW = TODAY.plusDays(1);
    static final LocalDateTime LATER = TODAY.plusDays(60);

    @Autowired DataSource dataSource;
    @Autowired SysadminGuard guard;
    @Autowired ApplicationContext context;

    @BeforeEach
    void setUp() {
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        jdbc.update("MERGE INTO MCMAPUSER.TB_MCM_SEC_ROLE R USING DUAL ON (R.ROLE_ID = 'SYSADMIN') "
                + "WHEN NOT MATCHED THEN INSERT (ROLE_ID, ROLE_NM, USE_TP, START_ACTIVE_DATE, END_ACTIVE_DATE) "
                + "VALUES ('SYSADMIN', '시스템관리자', 'Y', DATE '2026-01-01', DATE '9999-12-31')");
        jdbc.update("UPDATE MCMAPUSER.TB_MCM_SEC_ROLE SET USE_TP = 'Y', START_ACTIVE_DATE = DATE '2026-01-01', "
                + "END_ACTIVE_DATE = DATE '9999-12-31' WHERE ROLE_ID = 'SYSADMIN'");
        for (String g : List.of("G_SYS", "G_PERM", "G_TEMP", "G_ENDED", "G_FUTURE")) {
            fx.roleGroup(g, g, "Y", START, END);
            fx.roleGroupRoles(g, "G_SYS".equals(g) ? "SYSADMIN" : "R_" + g);
        }
        CommUserMngJpaTestConfig.CURRENT_USER.set(null);
    }

    private void member(String userId, String roleGroupId, LocalDateTime start, LocalDateTime end, String rsn) {
        SecUserMapping m = new SecUserMapping();
        m.setUserId(userId);
        m.setRoleGroupId(roleGroupId);
        m.setStartActiveDate(start);
        m.setEndActiveDate(end);
        m.setPeriodRsn(rsn);
        secUserMappingRepository.save(m);
    }

    /** "그룹|시작|종료|사유" — 한 사람의 소속 줄 전부(그룹 순). */
    private List<String> membersOf(String userId) {
        return secUserMappingRepository.findByUserId(userId).stream()
                .map(m -> m.getRoleGroupId() + "|" + m.getStartActiveDate() + "|" + m.getEndActiveDate() + "|" + m.getPeriodRsn())
                .sorted()
                .toList();
    }

    private static String line(String roleGroupId, LocalDateTime start, LocalDateTime end, String rsn) {
        return roleGroupId + "|" + start + "|" + end + "|" + rsn;
    }

    /** 권한부여 이력 "그룹/RESP_GBN". */
    private List<String> rollHisOf(String userId) {
        return secUserRollHisRepository.findAll().stream()
                .filter(h -> userId.equals(h.getUserId()))
                .map(h -> h.getRoleGroupId() + "/" + h.getRespGbn())
                .sorted()
                .toList();
    }

    private void copyByUserMng(String userId, String from) {
        CommUserMngRoleCopyRequest r = new CommUserMngRoleCopyRequest();
        r.setUSER_ID(userId);
        r.setUSER_ID_COPY(from);
        inTx(() -> service.saveUserRoleGrpCopy(r));
    }

    private void copyByRoleCopy(String userId, String from) {
        CommUserRoleCopyService copy = context.getAutowireCapableBeanFactory().createBean(CommUserRoleCopyService.class);
        CommUserRoleCopySaveRequest r = new CommUserRoleCopySaveRequest();
        r.setPUserIdCopy(from);
        inTx(() -> copy.save(r, List.of(row("USER_ID", userId))));
    }

    @Test
    @DisplayName("SYSADMIN 보유자: 끝난·시작 전 소속은 빠지고(오늘 자정 끝은 포함), 남은 유효 보유자를 빼면 LAST_SYSADMIN")
    void sysadminHoldersFollowMembershipPeriod() {
        for (String u : List.of("adm", "today", "ended", "future")) fx.user(u, null, START);
        member("adm", "G_SYS", null, null, null);
        member("today", "G_SYS", PAST, TODAY, "오늘까지");
        member("ended", "G_SYS", PAST, YESTERDAY, "끝남");
        member("future", "G_SYS", TOMORROW, null, null);

        assertThat(inTx(() -> guard.activeHolders())).containsExactlyInAnyOrder("adm", "today");

        secUserMappingRepository.deleteById(new SecUserMapping.PK("today", "G_SYS"));
        assertThatThrownBy(() -> inTx(() -> service.saveUserRoleGrp(List.of(
                row("rowStatus", "deleted", "USER_ID", "adm", "ROLE_GROUP_ID", "G_SYS")))))
                .hasMessageStartingWith("LAST_SYSADMIN: ");
        assertThat(fx.roleGroupIdsOf("adm")).containsExactly("G_SYS");
    }

    @Test
    @DisplayName("소속 종료일 뒤 0명이 되게 하는 저장 = LAST_SYSADMIN. 저장 전부터 있던 틈은 다른 저장을 막지 않는다")
    void removingLeavesOnlyDatedHolder() {
        for (String u : List.of("adm", "temp1", "temp2")) fx.user(u, null, START);
        member("adm", "G_SYS", null, null, null);
        member("temp1", "G_SYS", PAST, LATER, "대행");

        assertThatThrownBy(() -> inTx(() -> service.saveUserRoleGrp(List.of(
                row("rowStatus", "deleted", "USER_ID", "adm", "ROLE_GROUP_ID", "G_SYS")))))
                .hasMessageStartingWith("LAST_SYSADMIN: " + LATER.toLocalDate() + " ");
        assertThat(fx.roleGroupIdsOf("adm")).containsExactly("G_SYS");

        // 상시 관리자가 없는 상태(틈이 이미 있음) — 같은 날 끝나는 다른 관리자를 빼는 것은 틈을 앞당기지 않는다
        secUserMappingRepository.deleteById(new SecUserMapping.PK("adm", "G_SYS"));
        member("temp2", "G_SYS", PAST, LATER, "대행");
        inTx(() -> service.saveUserRoleGrp(List.of(
                row("rowStatus", "deleted", "USER_ID", "temp2", "ROLE_GROUP_ID", "G_SYS"))));
        assertThat(fx.roleGroupIdsOf("temp2")).isEmpty();
    }

    @Test
    @DisplayName("역할 복사 2곳: 원본의 지금 유효한 소속만, 기간·사유 그대로(시스템관리자 그룹은 상시)")
    void copyTakesActiveMembershipsWithPeriod() {
        for (String u : List.of("src", "dst1", "dst2")) fx.user(u, null, START);
        member("src", "G_PERM", null, null, null);
        member("src", "G_TEMP", PAST, LATER, "파견");
        member("src", "G_ENDED", PAST, YESTERDAY, "끝남");
        member("src", "G_FUTURE", TOMORROW, null, null);
        member("src", "G_SYS", PAST, LATER, "대행");

        copyByUserMng("dst1", "src");
        copyByRoleCopy("dst2", "src");

        for (String dst : List.of("dst1", "dst2")) {
            assertThat(membersOf(dst)).containsExactly(
                    line("G_PERM", null, null, null),
                    line("G_SYS", null, null, null),
                    line("G_TEMP", PAST, LATER, "파견"));
            assertThat(rollHisOf(dst)).containsExactly("G_PERM/A", "G_SYS/A", "G_TEMP/A");
        }
    }

    @Test
    @DisplayName("역할 복사 2곳: 대상의 끝난 줄은 원본 기간으로 덮어쓰고(이력 U), 유효한 줄·예정 줄은 그대로")
    void copyOverwritesOnlyEndedTargetRows() {
        for (String u : List.of("src", "dst1", "dst2")) fx.user(u, null, START);
        member("src", "G_PERM", null, null, null);
        member("src", "G_TEMP", PAST, LATER, "파견");
        member("src", "G_FUTURE", null, null, null);
        for (String dst : List.of("dst1", "dst2")) {
            member(dst, "G_PERM", PAST, TOMORROW, "본인 것");
            member(dst, "G_TEMP", PAST, YESTERDAY, "옛 파견");
            member(dst, "G_FUTURE", TOMORROW, null, "예정");
        }

        copyByUserMng("dst1", "src");
        copyByRoleCopy("dst2", "src");

        for (String dst : List.of("dst1", "dst2")) {
            assertThat(membersOf(dst)).containsExactly(
                    line("G_FUTURE", TOMORROW, null, "예정"),
                    line("G_PERM", PAST, TOMORROW, "본인 것"),
                    line("G_TEMP", PAST, LATER, "파견"));
            assertThat(rollHisOf(dst)).containsExactly("G_TEMP/U");
        }
    }

    @Test
    @DisplayName("사용자 관리 역할 그룹 넣기: 끝난 줄은 상시로 덮어쓰고(이력 U), 유효한 줄·예정 줄은 그대로. 예정 줄은 이력 없이 건너뜀으로 알린다")
    void insertOverwritesOnlyEndedRow() {
        fx.user("u1", null, START);
        member("u1", "G_ENDED", PAST, YESTERDAY, "끝남");
        member("u1", "G_FUTURE", TOMORROW, null, "예정");
        member("u1", "G_TEMP", PAST, LATER, "파견");

        Map<String, Object> out = inTx(() -> service.saveUserRoleGrp(List.of(
                row("rowStatus", "inserted", "USER_ID", "u1", "ROLE_GROUP_ID", "G_ENDED"),
                row("rowStatus", "inserted", "USER_ID", "u1", "ROLE_GROUP_ID", "G_FUTURE"),
                row("rowStatus", "inserted", "USER_ID", "u1", "ROLE_GROUP_ID", "G_TEMP"))));

        assertThat(out).containsEntry("cnt_save", 2).containsEntry("cnt_skip", 1);
        assertThat(String.valueOf(out.get("skip_msg"))).contains("G_FUTURE").doesNotContain("G_TEMP");

        assertThat(membersOf("u1")).containsExactly(
                line("G_ENDED", null, null, null),
                line("G_FUTURE", TOMORROW, null, "예정"),
                line("G_TEMP", PAST, LATER, "파견"));
        assertThat(rollHisOf("u1")).containsExactly("G_ENDED/U", "G_TEMP/A");
    }

    @Test
    @DisplayName("계정 종료일 뒤 0명이 되게 하는 삭제 = LAST_SYSADMIN")
    void removingLeavesOnlyHolderWithAccountEnd() {
        fx.user("adm2", null, START);
        SecUser leaving = fx.user("leaving", null, START);
        leaving.setEndActiveDate(LATER);
        fx.user(leaving);
        member("adm2", "G_SYS", null, null, null);
        member("leaving", "G_SYS", null, null, null);

        assertThatThrownBy(() -> inTx(() -> service.saveUserRoleGrp(List.of(
                row("rowStatus", "deleted", "USER_ID", "adm2", "ROLE_GROUP_ID", "G_SYS")))))
                .hasMessageStartingWith("LAST_SYSADMIN: " + LATER.toLocalDate() + " ");
        assertThat(fx.roleGroupIdsOf("adm2")).containsExactly("G_SYS");
    }

    @Test
    @DisplayName("틈 뒤에 시작하는 예정 관리자를 지우는 저장 = LAST_SYSADMIN")
    void removingPlannedHolderAfterGapRejected() {
        for (String u : List.of("temp", "planned")) fx.user(u, null, START);
        member("temp", "G_SYS", PAST, TOMORROW, "대행");
        member("planned", "G_SYS", LATER, null, "예정");

        assertThatThrownBy(() -> inTx(() -> service.saveUserRoleGrp(List.of(
                row("rowStatus", "deleted", "USER_ID", "planned", "ROLE_GROUP_ID", "G_SYS")))))
                .hasMessageStartingWith("LAST_SYSADMIN: " + LATER.toLocalDate().minusDays(1) + " ");
        assertThat(fx.roleGroupIdsOf("planned")).containsExactly("G_SYS");
    }

}
