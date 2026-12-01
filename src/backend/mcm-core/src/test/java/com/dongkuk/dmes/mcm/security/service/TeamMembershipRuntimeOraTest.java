/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-01
 * 내용: 팀 표준 권한 계산(D46, 4단계 M4) — 그래프 로더 3곳 · EffectiveMemberships · 런타임 키 캐시 · 버튼 목록이 같은 답을 내는지(Oracle)
 */
package com.dongkuk.dmes.mcm.security.service;

import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.menu.MenuCatalog;
import com.dongkuk.dmes.mcm.repository.SecDeptRoleGroupRepository;
import com.dongkuk.dmes.mcm.repository.SecMenuFldLovRepository;
import com.dongkuk.dmes.mcm.repository.SecObjRepository;
import com.dongkuk.dmes.mcm.repository.SecPermRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserTeamRepository;
import com.dongkuk.dmes.mcm.security.endpoint.UserPermCache;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.impl.DefaultPermResolver;
import com.dongkuk.dmes.mcm.security.perm.load.LegacyPermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.load.V2PermGraphLoader;
import com.dongkuk.dmes.mcm.testdb.McmCoreOraTestDb;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.FilterType;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;

import javax.sql.DataSource;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 팀 표준 권한 계산 시험(Oracle 시험 PDB). 그룹 G_x 는 역할 R_x 하나, 역할은 오브젝트 objX 의 search 하나를 준다(옛 줄 · 새 줄 둘 다).
 * 팀 D_A 표준 = G_A, D_B 표준 = G_B. G_P 는 개인 소속에만 쓴다.
 *
 * <pre>
 *   u_personal  개인 G_P
 *   u_team      MAIN D_A
 *   u_both      개인 G_A + MAIN D_A
 *   u_prev      PREV D_B(어제 끝) + MAIN D_A          → G_A 만
 *   u_prevtoday PREV D_B(오늘 자정 끝 = 오늘 끝까지)    → G_B
 *   u_leave     개인 G_P + MAIN D_A, HR_ST = LEAVE   → G_P 만
 *   u_null      MAIN D_A, HR_ST = NULL               → G_A
 *   u_aba       A(끝남) → B PREV(유예 중) → A MAIN    → G_A · G_B
 * </pre>
 */
@SpringJUnitConfig(TeamMembershipRuntimeOraTest.Config.class)
class TeamMembershipRuntimeOraTest {

    @Configuration
    @EnableTransactionManagement(proxyTargetClass = true)
    @EnableJpaRepositories(
            basePackageClasses = SecObjRepository.class,
            includeFilters = @ComponentScan.Filter(type = FilterType.ASSIGNABLE_TYPE, classes = {
                    SecUserMappingRepository.class, SecRoleGroupMappingRepository.class, SecRoleMappingRepository.class,
                    SecObjRepository.class, SecPermRepository.class, SecUserTeamRepository.class,
                    SecDeptRoleGroupRepository.class}))
    static class Config {
        @Bean DataSource dataSource() { return McmCoreOraTestDb.appDataSource("team-membership"); }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds) {
            return McmCoreOraTestDb.entityManagerFactory(ds, "com.dongkuk.dmes.mcm.entity");
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory emf) { return new JpaTransactionManager(emf); }
        @Bean JdbcTemplate jdbcTemplate(DataSource ds) { return new JdbcTemplate(ds); }
        @Bean V2PermGraphLoader v2PermGraphLoader() { return new V2PermGraphLoader(); }
        @Bean LegacyPermGraphLoader legacyPermGraphLoader() { return new LegacyPermGraphLoader(); }
        @Bean EffectiveMemberships effectiveMemberships(SecUserMappingRepository um, SecUserTeamRepository ut,
                                                        SecDeptRoleGroupRepository dg) {
            return new EffectiveMemberships(um, ut, dg);
        }
    }

    @Autowired V2PermGraphLoader v2Loader;
    @Autowired LegacyPermGraphLoader legacyLoader;
    @Autowired EffectiveMemberships effective;
    @Autowired JdbcTemplate jdbc;
    @Autowired SecUserMappingRepository userMapping;
    @Autowired SecRoleGroupMappingRepository groupMapping;
    @Autowired SecRoleMappingRepository roleMapping;
    @Autowired SecObjRepository objRepo;
    @Autowired SecPermRepository permRepo;
    @Autowired SecUserTeamRepository teamRepo;
    @Autowired SecDeptRoleGroupRepository stdRepo;
    @Autowired PlatformTransactionManager transactionManager;

    private static final List<String> TABLES = List.of(
            "TB_MCM_SEC_ROLE_PERM", "TB_MCM_SEC_ROLE_MAPPING", "TB_MCM_SEC_PERM", "TB_MCM_SEC_USER_MAPPING",
            "TB_MCM_SEC_USER_TEAM", "TB_MCM_SEC_DEPT_ROLEGROUP",
            "TB_MCM_SEC_ROLEGROUP_MAPPING", "TB_MCM_SEC_ROLEGROUP", "TB_MCM_SEC_ROLE", "TB_MCM_SEC_OBJ");
    private static final List<String> USERS = List.of(
            "u_personal", "u_team", "u_both", "u_prev", "u_prevtoday", "u_leave", "u_null", "u_aba");
    private static final LocalDateTime TODAY = UserTeamPeriod.now().toLocalDate().atStartOfDay();

    @BeforeEach
    void seed() {
        clean();
        jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_PERM (PERMISSION_ID, PERMISSION_NM, PERMISSION_COMMON, USE_TP) "
                + "VALUES ('P_READ', 'P_READ', 'search', 'Y')");
        for (String x : List.of("P", "A", "B")) {
            String obj = "obj" + x;
            jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_OBJ (OBJECT_ID, OBJECT_NM, SYSTEM_CODE, SERVICE, FORM_URL, PARAM, USE_TP, BTN_PERM) "
                    + "VALUES (?, ?, 'mcm', 'svc', '/u', 'p', 'Y', 'search')", obj, obj);
            jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLE (ROLE_ID, ROLE_NM, USE_TP) VALUES (?, ?, 'Y')", "R_" + x, "R_" + x);
            jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLEGROUP (ROLE_GROUP_ID, ROLE_GROUP_NM, USE_TP) VALUES (?, ?, 'Y')",
                    "G_" + x, "G_" + x);
            jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLEGROUP_MAPPING (ROLE_GROUP_ID, ROLE_ID) VALUES (?, ?)", "G_" + x, "R_" + x);
            jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLE_MAPPING (ROLE_ID, OBJECT_ID, PERMISSION_ID) VALUES (?, ?, 'P_READ')",
                    "R_" + x, obj);
            jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM) VALUES (?, ?, 'search')",
                    "R_" + x, obj);
        }
        std("D_A", "G_A");
        std("D_B", "G_B");

        member("u_personal", "G_P");
        team("u_team", "D_A", "MAIN", TODAY.minusDays(10), null);
        member("u_both", "G_A");
        team("u_both", "D_A", "MAIN", TODAY.minusDays(10), null);
        team("u_prev", "D_B", "PREV", TODAY.minusDays(60), TODAY.minusDays(1));
        team("u_prev", "D_A", "MAIN", TODAY.minusDays(30), null);
        team("u_prevtoday", "D_B", "PREV", TODAY.minusDays(60), TODAY);
        user("u_leave", "LEAVE");
        member("u_leave", "G_P");
        team("u_leave", "D_A", "MAIN", TODAY.minusDays(10), null);
        user("u_null", null);
        team("u_null", "D_A", "MAIN", TODAY.minusDays(10), null);
        user("u_aba", "ACTIVE");
        team("u_aba", "D_A", "PREV", TODAY.minusDays(120), TODAY.minusDays(60));
        team("u_aba", "D_B", "PREV", TODAY.minusDays(60), TODAY.plusDays(10));
        team("u_aba", "D_A", "MAIN", TODAY.minusDays(5), null);
    }

    @AfterEach
    void clean() {
        for (String t : TABLES) jdbc.update("DELETE FROM MCMAPUSER." + t);
        for (String u : USERS) jdbc.update("DELETE FROM MCMAPUSER.TB_MCM_SEC_USER WHERE USER_ID = ?", u);
    }

    // ── 픽스처 ──
    private void std(String dept, String group) {
        jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_DEPT_ROLEGROUP (DEPT_CD, ROLE_GROUP_ID) VALUES (?, ?)", dept, group);
    }

    private void member(String userId, String group) {
        jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_USER_MAPPING (USER_ID, ROLE_GROUP_ID) VALUES (?, ?)", userId, group);
    }

    private int seq;

    private void team(String userId, String dept, String tp, LocalDateTime start, LocalDateTime end) {
        jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_USER_TEAM (USER_TEAM_ID, USER_ID, DEPT_CD, TEAM_TP, START_ACTIVE_DATE, END_ACTIVE_DATE) "
                        + "VALUES (?, ?, ?, ?, ?, ?)", "UT_T" + (++seq), userId, dept, tp,
                Timestamp.valueOf(start), end == null ? null : Timestamp.valueOf(end));
    }

    private void user(String userId, String hrSt) {
        jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_USER (USER_ID, USE_TP, HR_ST) VALUES (?, 'Y', ?)", userId, hrSt);
    }

    private static final Map<String, Set<String>> EXPECTED = Map.of(
            "u_personal", Set.of("G_P"),
            "u_team", Set.of("G_A"),
            "u_both", Set.of("G_A"),
            "u_prev", Set.of("G_A"),
            "u_prevtoday", Set.of("G_B"),
            "u_leave", Set.of("G_P"),
            "u_null", Set.of("G_A"),
            "u_aba", Set.of("G_A", "G_B"));

    private static Map<String, Set<String>> groupsOf(PermGraph g) {
        Map<String, Set<String>> out = new java.util.TreeMap<>();
        for (String u : USERS) {
            Set<String> gs = g.userGroups(u);
            if (!gs.isEmpty()) out.put(u, new java.util.TreeSet<>(gs));
        }
        return out;
    }

    @Test
    @DisplayName("로더 loadForUsers · loadAll(v2 · legacy) = 개인 ∪ 살아 있는 팀 소속의 팀 표준, 인사 제외 · 끝난 줄 빠짐")
    void loaders() {
        for (PermGraphLoader loader : List.<PermGraphLoader>of(v2Loader, legacyLoader)) {
            assertThat(groupsOf(loader.loadForUsers(Set.copyOf(USERS)))).isEqualTo(EXPECTED);
            assertThat(groupsOf(loader.loadAll())).isEqualTo(EXPECTED);
        }
        PermGraph g = v2Loader.loadForUsers(Set.of("u_both", "u_leave", "u_aba"));
        assertThat(g.personalGroups("u_both")).containsExactly("G_A");
        assertThat(g.userTeams("u_both")).extracting(PermGraph.TeamLink::deptCd).containsExactly("D_A");
        assertThat(g.userTeams("u_leave")).as("휴직 = 팀 줄을 싣지 않는다").isEmpty();
        assertThat(g.userTeams("u_aba")).extracting(PermGraph.TeamLink::deptCd, PermGraph.TeamLink::teamTp)
                .containsExactly(org.assertj.core.groups.Tuple.tuple("D_B", "PREV"), org.assertj.core.groups.Tuple.tuple("D_A", "MAIN"));
        assertThat(g.deptGroups("D_A")).containsExactly("G_A");
        assertThat(g.groupRoles()).containsKeys("G_A", "G_B");
        assertThat(g.rolePerms()).containsKeys("R_A", "R_B");
    }

    @Test
    @DisplayName("로더 loadForRoles — 그룹 → 팀 표준 → 소속 사람(거꾸로 길)까지 사람 범위에 넣는다")
    void loadForRolesReversePath() {
        PermGraph g = v2Loader.loadForRoles(Set.of("R_A"));

        assertThat(groupsOf(g).keySet()).containsExactlyInAnyOrder("u_team", "u_both", "u_prev", "u_null", "u_aba");
        assertThat(g.userGroups("u_aba")).containsExactlyInAnyOrder("G_A", "G_B");

        PermGraph b = v2Loader.loadForRoles(Set.of("R_B"));
        assertThat(groupsOf(b).keySet()).containsExactlyInAnyOrder("u_prevtoday", "u_aba");
    }

    @Test
    @DisplayName("초안 미리보기 — 개인 소속 USER_GRP DEL 뒤에도 팀 표준으로 남고, DEPT_GRP DEL 이면 팀 사람만 잃는다")
    void draftPreview() {
        PermGraph all = v2Loader.loadAll();

        PermGraph delPersonal = all.applyChanges(List.of(PermChange.link(PermChange.USER_GRP, "u_both", "G_A", PermChange.DEL)));
        assertThat(delPersonal.userGroups("u_both")).containsExactly("G_A");
        assertThat(delPersonal.personalGroups("u_both")).isEmpty();

        PermGraph delStd = all.applyChanges(List.of(PermChange.link(PermChange.DEPT_GRP, "D_A", "G_A", PermChange.DEL)));
        assertThat(delStd.userGroups("u_team")).isEmpty();
        assertThat(delStd.userGroups("u_both")).as("개인 소속은 남는다").containsExactly("G_A");
        assertThat(delStd.userGroups("u_leave")).containsExactly("G_P");
    }

    @Test
    @DisplayName("EffectiveMemberships = 로더와 같은 답(런타임 3곳이 부른다)")
    void effectiveMatchesLoader() {
        for (String u : USERS) {
            assertThat(effective.roleGroupIds(u)).as(u).containsExactlyInAnyOrderElementsOf(EXPECTED.get(u));
        }
        assertThat(effective.sources("u_both")).extracting(EffectiveMemberships.Source::kind)
                .containsExactly(EffectiveMemberships.KIND_PERSONAL, EffectiveMemberships.KIND_TEAM);
        assertThat(effective.nextChange("u_prevtoday")).contains(TODAY.plusDays(1));
    }

    @Test
    @DisplayName("권한키 캐시(옛 계산 · v2) · 버튼 목록 — 팀 표준으로 받은 오브젝트가 들어간다")
    void runtimeCallers() {
        UserPermCache legacy = new UserPermCache(userMapping, groupMapping, roleMapping, objRepo, permRepo, false, "legacy",
                null, null, effective);
        UserPermCache v2 = new UserPermCache(userMapping, groupMapping, roleMapping, objRepo, permRepo, false, "v2",
                v2Loader, new DefaultPermResolver(), effective);
        for (UserPermCache cache : List.of(legacy, v2)) {
            assertThat(cache.toKeyStrings("u_team")).containsExactly("mcm/obja/search");
            assertThat(cache.toKeyStrings("u_leave")).containsExactly("mcm/objp/search");
            assertThat(cache.toKeyStrings("u_aba")).containsExactly("mcm/obja/search", "mcm/objb/search");
            assertThat(cache.toKeyStrings("u_prev")).containsExactly("mcm/obja/search");
        }

        SecurityIdentity identity = mock(SecurityIdentity.class);
        when(identity.requireUserId()).thenReturn("u_aba");
        SecUserService service = new SecUserService(userMapping, groupMapping, roleMapping, permRepo,
                mock(MenuCatalog.class), mock(SecMenuFldLovRepository.class), identity, false, "legacy", null, null, effective);
        assertThat(service.getMyButtonEndpoints(null)).extracting(r -> r.get("objId"))
                .containsExactlyInAnyOrder("objA", "objB");
    }

    @Test
    @DisplayName("저장소 finder — 살아 있는 줄(JPQL) = UserTeamPeriod.live, 팀 표준 세기 · 있음 · 지우기")
    void repositoryFinders() {
        LocalDateTime now = UserTeamPeriod.now();
        // 오늘 이른 시각에 끝난 줄(자정 아님) — 지금은 살아 있지 않다(시험이 0시 1분 전에 돌면 건너뛴다)
        if (now.toLocalTime().isAfter(java.time.LocalTime.of(0, 1))) {
            team("u_prevtoday", "D_X", "SUB", TODAY.minusDays(3), TODAY.plusSeconds(30));
        }
        for (String u : USERS) {
            List<String> javaRule = teamRepo.findByUserId(u).stream().filter(t -> UserTeamPeriod.live(t, now))
                    .map(com.dongkuk.dmes.mcm.entity.SecUserTeam::getUserTeamId).sorted().toList();
            assertThat(teamRepo.findLiveByUserId(u, now)).as(u)
                    .extracting(com.dongkuk.dmes.mcm.entity.SecUserTeam::getUserTeamId)
                    .containsExactlyInAnyOrderElementsOf(javaRule);
        }
        assertThat(teamRepo.findLiveByUserId("u_prevtoday", now)).extracting(com.dongkuk.dmes.mcm.entity.SecUserTeam::getDeptCd)
                .containsExactly("D_B");
        assertThat(teamRepo.findLiveByUserIdIn(List.of("u_aba", "u_prev"), now)).hasSize(3);
        assertThat(teamRepo.findLiveByUserIdIn(List.of(), now)).isEmpty();
        assertThat(teamRepo.findLiveByDeptCd("D_A", now)).extracting(com.dongkuk.dmes.mcm.entity.SecUserTeam::getUserId)
                .containsExactly("u_aba", "u_both", "u_leave", "u_null", "u_prev", "u_team");
        String ended = teamRepo.findByUserIdOrderByStartActiveDateAscUserTeamIdAsc("u_aba").get(0).getUserTeamId();
        assertThat(teamRepo.findLiveById(ended, now)).isEmpty();
        assertThat(teamRepo.findByUserIdOrderByStartActiveDateAscUserTeamIdAsc("u_aba"))
                .extracting(com.dongkuk.dmes.mcm.entity.SecUserTeam::getDeptCd).containsExactly("D_A", "D_B", "D_A");

        assertThat(stdRepo.countByRoleGroupId("G_A")).isEqualTo(1);
        assertThat(stdRepo.existsByDeptCdAndRoleGroupId("D_A", "G_A")).isTrue();
        assertThat(stdRepo.findByRoleGroupId("G_B")).extracting(com.dongkuk.dmes.mcm.entity.SecDeptRoleGroup::getDeptCd)
                .containsExactly("D_B");
        Integer n = new org.springframework.transaction.support.TransactionTemplate(transactionManager)
                .execute(st -> stdRepo.deleteByDeptCdAndRoleGroupId("D_A", "G_A"));
        assertThat(n).isEqualTo(1);
        assertThat(stdRepo.existsByDeptCdAndRoleGroupId("D_A", "G_A")).isFalse();
    }
}
