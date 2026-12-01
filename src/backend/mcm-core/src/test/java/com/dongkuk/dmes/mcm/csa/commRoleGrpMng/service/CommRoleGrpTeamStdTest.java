/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-01
 * 내용: 팀 표준(4단계 Q4) — 받은 사람 수(개인 ∪ 팀 표준, 인사 제외), 그룹 삭제 · 민감 역할 · 민감 퍼미션 더하기 검사,
 *       작업대 팀 표준 금지 칸(Oracle)
 */
package com.dongkuk.dmes.mcm.csa.commRoleGrpMng.service;

import com.dongkuk.dmes.mcm.csa.commObjMng.support.CommSecMngJpaTestBase;
import com.dongkuk.dmes.mcm.csa.commPerm.GroupUsageQuery;
import com.dongkuk.dmes.mcm.csa.commPermBench.dto.PermBenchGroupsRow;
import com.dongkuk.dmes.mcm.csa.commPermBench.dto.PermBenchRolesRow;
import com.dongkuk.dmes.mcm.csa.commPermBench.dto.PermBenchUsersRow;
import com.dongkuk.dmes.mcm.csa.commPermBench.repository.CommPermBenchQueryRepository;
import com.dongkuk.dmes.mcm.csa.commPermBench.repository.PermTeamLookupRepository;
import com.dongkuk.dmes.mcm.csa.commPermMng.service.CommPermMngService;
import com.dongkuk.dmes.mcm.csa.commRoleMng.dto.CommRoleMngRoleRequest;
import com.dongkuk.dmes.mcm.csa.commRoleMng.service.CommRoleMngService;
import com.dongkuk.dmes.mcm.entity.SecRoleGroupMapping;
import com.dongkuk.dmes.mcm.entity.SecUserMapping;
import com.dongkuk.dmes.mcm.repository.CommPermQueryRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupRepository;
import com.dongkuk.dmes.mcm.repository.SecRolePermRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ContextConfiguration;

import javax.sql.DataSource;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@ContextConfiguration(classes = CommRoleGrpTeamStdTest.BenchQueryConfig.class)
class CommRoleGrpTeamStdTest extends CommSecMngJpaTestBase {

    @Configuration
    @Import({CommPermBenchQueryRepository.class, PermTeamLookupRepository.class})
    static class BenchQueryConfig {
    }

    private static final String DEPT = "TSTD01";

    @Autowired CommRoleGrpMngService service;
    @Autowired CommRoleMngService roleService;
    @Autowired CommPermMngService permService;
    @Autowired PermTeamLookupRepository teamLookup;
    @Autowired SecRolePermRepository rolePermRepo;
    @Autowired CommPermQueryRepository permQuery;
    @Autowired CommPermBenchQueryRepository benchQuery;
    @Autowired GroupUsageQuery groupUsage;
    @Autowired SecRoleGroupRepository groupRepo;
    @Autowired SecRoleGroupMappingRepository groupRoleRepo;
    @Autowired SecUserMappingRepository userGroupRepo;
    @Autowired GuardUsers guardUsers;
    @Autowired DataSource dataSource;

    private JdbcTemplate jdbc;

    @BeforeEach
    void setUp() {
        jdbc = new JdbcTemplate(dataSource);
        clearTeams();
        fx.role("R1", "Y");
        fx.group("G1", "Y");
        fx.groupRole("G1", "R1");
        teamStd("G1");
    }

    @AfterEach
    void clearTeams() {
        if (jdbc == null) return;
        jdbc.update("DELETE FROM MCMAPUSER.TB_MCM_SEC_DEPT_ROLEGROUP WHERE DEPT_CD = ?", DEPT);
        jdbc.update("DELETE FROM MCMAPUSER.TB_MCM_SEC_USER_TEAM WHERE DEPT_CD = ?", DEPT);
        guardUsers.clear();
    }

    @Test
    void recipientCounts_unionOfPersonalAndTeam_withoutEndedAndHrExcluded() {
        people();

        // 받는 사람 = GUARD_P(개인) · GUARD_T(팀) · GUARD_B(둘 다, 한 번)
        assertThat(permQuery.userCntByRole()).containsEntry("R1", 3L);
        assertThat(permQuery.distinctUserCnt(List.of("R1"))).isEqualTo(3L);
        assertThat(permQuery.groupsOfRole("R1")).extracting(r -> r.get("USER_CNT")).containsExactly(3L);
        assertThat(inTx(() -> groupUsage.byGroup()).get("G1").userCnt()).isEqualTo(3L);
        assertThat(benchQuery.searchGroups()).filteredOn(g -> "G1".equals(g.roleGroupId()))
                .extracting(PermBenchGroupsRow::userCnt).containsExactly(3L);
        assertThat(benchQuery.searchRoles()).filteredOn(r -> "R1".equals(r.roleId()))
                .extracting(PermBenchRolesRow::userCnt).containsExactly(3L);
    }

    @Test
    void benchUserFilter_addsTeamRecipientsToPersonalRows() {
        people();

        // 개인 줄은 기간 밖 · 휴직도 남고(GUARD_E · GUARD_L), 팀 길은 지금 받는 사람만(GUARD_X · GUARD_LT 없음)
        String[] expected = {"GUARD_B", "GUARD_E", "GUARD_L", "GUARD_P", "GUARD_T"};
        assertThat(benchQuery.searchUsers(new CommPermBenchQueryRepository.UserFilter(null, "G1", null), 50))
                .extracting(PermBenchUsersRow::userId).containsExactly(expected);
        assertThat(benchQuery.searchUsers(new CommPermBenchQueryRepository.UserFilter(null, null, "R1"), 50))
                .extracting(PermBenchUsersRow::userId).containsExactly(expected);
    }

    @Test
    void benchUsers_carryHrSt() {
        user("GUARD_L", "LEAVE");
        user("GUARD_P", null);

        assertThat(benchQuery.searchUsers(new CommPermBenchQueryRepository.UserFilter("%GUARD\\_%", null, null), 50))
                .extracting(r -> r.toRow().get("HR_ST")).containsExactly("LEAVE", null);
    }

    @Test
    void teamOnlyGroup_rowDeleteBlockedAndDeleteRejected() {
        user("GUARD_T", null);
        team("GUARD_T", "MAIN", null);

        assertThat(groupRepo.findOneUserIdByRoleGroupId("G1")).isEqualTo("GUARD_T");
        assertThatThrownBy(() -> inTx(() -> service.saveCmRoleGrp(List.of(row("rowStatus", "deleted",
                "ROLE_GROUP_ID", "G1")))))
                .hasMessageContaining("팀 표준 1곳에서 쓰는 그룹");
        assertThat(groupRepo.existsById("G1")).isTrue();
    }

    @Test
    void sensitiveRole_cannotBeAddedToTeamStdGroup() {
        fx.role("SYSADMIN", "Y");
        dbViewerRole("R_DB");
        fx.role("R2", "Y");

        for (String roleId : List.of("SYSADMIN", "R_DB")) {
            assertThatThrownBy(() -> inTx(() -> service.saveCmRoleGrpMap(List.of(row("rowStatus", "inserted",
                    "ROLE_GROUP_ID", "G1", "ROLE_ID", roleId)))))
                    .hasMessageStartingWith("PERM_TEAM_STD_SENSITIVE: ");
            assertThat(groupRoleRepo.existsById(new SecRoleGroupMapping.PK("G1", roleId))).isFalse();
        }
        inTx(() -> service.saveCmRoleGrpMap(List.of(row("rowStatus", "inserted", "ROLE_GROUP_ID", "G1", "ROLE_ID", "R2"))));
        assertThat(groupRoleRepo.existsById(new SecRoleGroupMapping.PK("G1", "R2"))).isTrue();
    }

    @Test
    void dbViewerPerm_cannotBeGivenToRoleOfTeamStdGroup() {
        fx.obj("dbViewer", "Y", "search", null);
        fx.role("R_FREE", "Y");
        Map<String, Object> toStdRole = row("ROLE_ID", "R1", "OBJECT_ID", "dbViewer", "BTN_PERM", "search", "OP_TP", "MERGE");
        CommRoleMngRoleRequest request = new CommRoleMngRoleRequest();
        request.setRoleId("R1");

        assertThatThrownBy(() -> inTx(() -> roleService.saveCmRoleMap(request, List.of(toStdRole))))
                .hasMessageStartingWith("PERM_TEAM_STD_SENSITIVE: ");
        assertThatThrownBy(() -> inTx(() -> permService.saveCmPerm(List.of(toStdRole))))
                .hasMessageStartingWith("PERM_TEAM_STD_SENSITIVE: ");
        assertThat(rolePermRepo.countByObjectId("dbViewer")).isZero();
        assertThat(teamLookup.teamStdGroupsOfRoles(List.of("R1", "R_FREE"))).containsExactly("G1");

        // 팀 표준 밖 역할은 줄 수 있다
        inTx(() -> permService.saveCmPerm(List.of(
                row("ROLE_ID", "R_FREE", "OBJECT_ID", "dbViewer", "BTN_PERM", "search", "OP_TP", "MERGE"))));
        assertThat(rolePermRepo.countByObjectId("dbViewer")).isEqualTo(1L);
    }

    @Test
    void benchGroups_markSensitiveGroupAsTeamStdBlocked() {
        dbViewerRole("R_DB");
        fx.group("G_DB", "Y");
        fx.groupRole("G_DB", "R_DB");

        Map<String, Object> blocked = benchRow("G_DB");
        assertThat(blocked).containsEntry("TEAM_STD_BLOCK_YN", "Y");
        assertThat(benchRow("G1")).containsEntry("TEAM_STD_BLOCK_YN", "N");
    }

    /** SYSADMIN 전용 화면(dbViewer) 퍼미션을 가진 역할 — 퍼미션은 오브젝트 행이 있어야 넣는다(FK). */
    private void dbViewerRole(String roleId) {
        fx.obj("dbViewer", "Y");
        fx.role(roleId, "Y");
        fx.rolePerm(roleId, "dbViewer", "search", null);
    }

    private Map<String, Object> benchRow(String groupId) {
        return benchQuery.searchGroups().stream().filter(g -> groupId.equals(g.roleGroupId()))
                .findFirst().orElseThrow().toRow();
    }

    /** G1 · 팀 DEPT 에 대한 사람 일곱 — 개인 · 팀 · 둘 다 · 끝난 개인 · 휴직 · 끝난 팀 소속. */
    private void people() {
        LocalDate yesterday = LocalDate.now().minusDays(1);
        user("GUARD_P", null);
        fx.userGroup("GUARD_P", "G1");
        user("GUARD_T", "ACTIVE");
        team("GUARD_T", "MAIN", null);
        user("GUARD_B", null);
        fx.userGroup("GUARD_B", "G1");
        team("GUARD_B", "MAIN", null);
        user("GUARD_E", null);
        SecUserMapping ended = new SecUserMapping();
        ended.setUserId("GUARD_E");
        ended.setRoleGroupId("G1");
        ended.setEndActiveDate(yesterday.atStartOfDay());
        userGroupRepo.save(ended);
        user("GUARD_L", "LEAVE");
        fx.userGroup("GUARD_L", "G1");
        user("GUARD_LT", "RETIRED");
        team("GUARD_LT", "MAIN", null);
        user("GUARD_X", null);
        team("GUARD_X", "PREV", yesterday);
    }

    private void user(String userId, String hrSt) {
        guardUsers.user(userId);
        jdbc.update("UPDATE MCMAPUSER.TB_MCM_SEC_USER SET HR_ST = ? WHERE USER_ID = ?", hrSt, userId);
    }

    private void team(String userId, String teamTp, LocalDate end) {
        jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_USER_TEAM "
                        + "(USER_TEAM_ID, USER_ID, DEPT_CD, TEAM_TP, START_ACTIVE_DATE, END_ACTIVE_DATE) "
                        + "VALUES (?, ?, ?, ?, DATE '2026-01-01', ?)",
                "UT_" + userId, userId, DEPT, teamTp, end == null ? null : java.sql.Date.valueOf(end));
    }

    private void teamStd(String roleGroupId) {
        jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_DEPT_ROLEGROUP (DEPT_CD, ROLE_GROUP_ID) VALUES (?, ?)",
                DEPT, roleGroupId);
    }
}
