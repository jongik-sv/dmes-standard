/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: 런타임 권한이 사람↔역할 그룹 소속 기간(D26)을 보는지 — 권한키 캐시(옛 계산·v2·만료)와 버튼 목록
 */
package com.dongkuk.dmes.mcm.security.service;

import com.dongkuk.dmes.mcm.common.event.RoleChangedEvent;
import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.menu.MenuCatalog;
import com.dongkuk.dmes.mcm.repository.SecMenuFldLovRepository;
import com.dongkuk.dmes.mcm.repository.SecObjRepository;
import com.dongkuk.dmes.mcm.repository.SecPermRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.security.endpoint.UserPermCache;
import com.dongkuk.dmes.mcm.security.perm.impl.DefaultPermResolver;
import com.dongkuk.dmes.mcm.security.perm.load.V2PermGraphLoader;
import com.dongkuk.dmes.mcm.testdb.McmCoreOraTestDb;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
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
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** 런타임 권한의 소속 기간 시험(Oracle 시험 PDB). 그룹 G_x 는 역할 R_x 하나, 역할은 오브젝트 objX 의 search 하나를 준다. */
@SpringJUnitConfig(ActiveMembershipRuntimeOraTest.Config.class)
class ActiveMembershipRuntimeOraTest {

    @Configuration
    @EnableTransactionManagement(proxyTargetClass = true)
    @EnableJpaRepositories(
            basePackageClasses = SecObjRepository.class,
            includeFilters = @ComponentScan.Filter(type = FilterType.ASSIGNABLE_TYPE, classes = {
                    SecUserMappingRepository.class, SecRoleGroupMappingRepository.class, SecRoleMappingRepository.class,
                    SecObjRepository.class, SecPermRepository.class}))
    static class Config {
        @Bean DataSource dataSource() { return McmCoreOraTestDb.appDataSource("active-membership"); }
        @Bean LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource ds) {
            return McmCoreOraTestDb.entityManagerFactory(ds, "com.dongkuk.dmes.mcm.entity");
        }
        @Bean PlatformTransactionManager transactionManager(EntityManagerFactory emf) { return new JpaTransactionManager(emf); }
        @Bean JdbcTemplate jdbcTemplate(DataSource ds) { return new JdbcTemplate(ds); }
        @Bean V2PermGraphLoader v2PermGraphLoader() { return new V2PermGraphLoader(); }
        /** 이벤트를 받는 빈 캐시(무효화 시점 시험용). */
        @Bean UserPermCache sharedCache(SecUserMappingRepository um, SecRoleGroupMappingRepository gm,
                                        SecRoleMappingRepository rm, SecObjRepository obj, SecPermRepository perm,
                                        V2PermGraphLoader loader) {
            return new UserPermCache(um, gm, rm, obj, perm, false, "v2", loader, new DefaultPermResolver());
        }
    }

    @Autowired V2PermGraphLoader v2Loader;
    @Autowired UserPermCache sharedCache;
    @Autowired ApplicationEventPublisher events;
    @Autowired PlatformTransactionManager transactionManager;
    @Autowired JdbcTemplate jdbc;
    @Autowired SecUserMappingRepository userMapping;
    @Autowired SecRoleGroupMappingRepository groupMapping;
    @Autowired SecRoleMappingRepository roleMapping;
    @Autowired SecObjRepository objRepo;
    @Autowired SecPermRepository permRepo;

    private static final List<String> TABLES = List.of(
            "TB_MCM_SEC_ROLE_PERM", "TB_MCM_SEC_ROLE_MAPPING", "TB_MCM_SEC_PERM", "TB_MCM_SEC_USER_MAPPING",
            "TB_MCM_SEC_USER_TEAM", "TB_MCM_SEC_DEPT_ROLEGROUP",
            "TB_MCM_SEC_ROLEGROUP_MAPPING", "TB_MCM_SEC_ROLEGROUP", "TB_MCM_SEC_ROLE", "TB_MCM_SEC_OBJ");

    private static final LocalDateTime TODAY = LocalDate.now().atStartOfDay();

    @BeforeEach
    void seed() {
        clean();
        jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_PERM (PERMISSION_ID, PERMISSION_NM, PERMISSION_COMMON, USE_TP) "
                + "VALUES ('P_READ', 'P_READ', 'search', 'Y')");
        for (String x : List.of("NOW", "TODAY", "ENDED", "FUTURE")) {
            String obj = "obj" + x;
            jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_OBJ (OBJECT_ID, OBJECT_NM, SYSTEM_CODE, SERVICE, FORM_URL, PARAM, USE_TP, BTN_PERM) "
                    + "VALUES (?, ?, 'mcm', 'svc', '/u', 'p', 'Y', 'search')", obj, obj);
            jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLE (ROLE_ID, ROLE_NM, USE_TP) VALUES (?, ?, 'Y')", "R_" + x, "R_" + x);
            jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLEGROUP (ROLE_GROUP_ID, ROLE_GROUP_NM, USE_TP) VALUES (?, ?, 'Y')",
                    "G_" + x, "G_" + x);
            jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLEGROUP_MAPPING (ROLE_GROUP_ID, ROLE_ID) VALUES (?, ?)",
                    "G_" + x, "R_" + x);
            jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLE_MAPPING (ROLE_ID, OBJECT_ID, PERMISSION_ID) VALUES (?, ?, 'P_READ')",
                    "R_" + x, obj);
            jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM) VALUES (?, ?, 'search')",
                    "R_" + x, obj);
        }
    }

    @AfterEach
    void clean() {
        for (String t : TABLES) jdbc.update("DELETE FROM MCMAPUSER." + t);
    }

    private void member(String userId, String x, LocalDateTime start, LocalDateTime end) {
        jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_USER_MAPPING (USER_ID, ROLE_GROUP_ID, START_ACTIVE_DATE, END_ACTIVE_DATE) "
                        + "VALUES (?, ?, ?, ?)", userId, "G_" + x,
                start == null ? null : Timestamp.valueOf(start), end == null ? null : Timestamp.valueOf(end));
    }

    /** 상시 · 오늘 자정 종료(그날 끝까지) · 어제 종료 · 내일 시작. */
    private void memberOfAll(String userId) {
        member(userId, "NOW", null, null);
        member(userId, "TODAY", TODAY.minusDays(30), TODAY);
        member(userId, "ENDED", TODAY.minusDays(30), TODAY.minusDays(1));
        member(userId, "FUTURE", TODAY.plusDays(1), null);
    }

    private UserPermCache legacyCache() {
        return new UserPermCache(userMapping, groupMapping, roleMapping, objRepo, permRepo, false);
    }

    private UserPermCache v2Cache() {
        return new UserPermCache(userMapping, groupMapping, roleMapping, objRepo, permRepo, false, "v2",
                v2Loader, new DefaultPermResolver());
    }

    @Test
    @DisplayName("권한키: 끝난 소속·시작 전 소속은 옛 계산과 v2 모두에서 빠진다")
    void keysFollowMembershipPeriod() {
        memberOfAll("u1");

        for (UserPermCache cache : List.of(legacyCache(), v2Cache())) {
            assertThat(cache.toKeyStrings("u1")).containsExactly("mcm/objnow/search", "mcm/objtoday/search");
        }
    }

    @Test
    @DisplayName("캐시: TTL(10분) 안이어도 소속이 끝나거나 시작하면 다음 조회에서 반영한다")
    void cacheExpiresAtMembershipBoundary() throws InterruptedException {
        LocalDateTime soon = LocalDateTime.now().plusSeconds(4);
        member("u1", "NOW", null, soon);
        member("u2", "FUTURE", soon, null);
        UserPermCache cache = v2Cache();
        assertThat(cache.toKeyStrings("u1")).containsExactly("mcm/objnow/search");
        assertThat(cache.toKeyStrings("u2")).isEmpty();

        Thread.sleep(4_300);

        assertThat(cache.toKeyStrings("u1")).isEmpty();
        assertThat(cache.toKeyStrings("u2")).containsExactly("mcm/objfuture/search");
    }

    @Test
    @DisplayName("캐시: TTL(10분) 안이어도 역할·역할 그룹·오브젝트의 사용 기간이 끝나거나 시작하면 다음 조회에서 반영한다")
    void cacheExpiresAtRoleGroupObjectBoundary() throws InterruptedException {
        // 소수 초를 일부러 둔다 — 판정기는 초 단위로 자른 지금을 쓴다(경계 = 다음 정초, 지금부터 4초 안)
        LocalDateTime soon = LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS).plusSeconds(3).plusNanos(500_000_000);
        member("u1", "NOW", null, null);
        member("u2", "FUTURE", null, null);
        member("u3", "TODAY", null, null);
        jdbc.update("UPDATE MCMAPUSER.TB_MCM_SEC_ROLE SET END_ACTIVE_DATE = ? WHERE ROLE_ID = 'R_NOW'",
                Timestamp.valueOf(soon));
        jdbc.update("UPDATE MCMAPUSER.TB_MCM_SEC_ROLEGROUP SET START_ACTIVE_DATE = ? WHERE ROLE_GROUP_ID = 'G_FUTURE'",
                Timestamp.valueOf(soon));
        jdbc.update("UPDATE MCMAPUSER.TB_MCM_SEC_OBJ SET END_ACTIVE_DATE = ? WHERE OBJECT_ID = 'objTODAY'",
                Timestamp.valueOf(soon));
        UserPermCache cache = v2Cache();
        assertThat(cache.toKeyStrings("u1")).containsExactly("mcm/objnow/search");
        assertThat(cache.toKeyStrings("u2")).isEmpty();
        assertThat(cache.toKeyStrings("u3")).containsExactly("mcm/objtoday/search");

        Thread.sleep(4_300);

        assertThat(cache.toKeyStrings("u1")).isEmpty();
        assertThat(cache.toKeyStrings("u2")).containsExactly("mcm/objfuture/search");
        assertThat(cache.toKeyStrings("u3")).isEmpty();
    }

    @Test
    @DisplayName("캐시: 커밋 전에 발행한 무효화 뒤에 다른 요청이 옛 값을 넣어도, 커밋 뒤에 다시 비운다")
    void invalidationRunsAgainAfterCommit() {
        member("u1", "NOW", null, null);
        assertThat(sharedCache.toKeyStrings("u1")).containsExactly("mcm/objnow/search");

        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            jdbc.update("DELETE FROM MCMAPUSER.TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = 'R_NOW'");
            events.publishEvent(new RoleChangedEvent(Set.of("R_NOW")));
            // 다른 스레드(다른 트랜잭션)는 커밋 전 값을 읽어 다시 넣는다
            assertThat(CompletableFuture.supplyAsync(() -> sharedCache.toKeyStrings("u1")).join())
                    .containsExactly("mcm/objnow/search");
        });

        assertThat(sharedCache.toKeyStrings("u1")).isEmpty();
    }

    @Test
    @DisplayName("SecUserService 버튼 목록: 끝난 소속·시작 전 소속의 오브젝트가 없다")
    void buttonsFollowMembershipPeriod() {
        memberOfAll("u1");
        SecurityIdentity identity = mock(SecurityIdentity.class);
        when(identity.requireUserId()).thenReturn("u1");
        SecUserService service = new SecUserService(userMapping, groupMapping, roleMapping, permRepo,
                mock(MenuCatalog.class), mock(SecMenuFldLovRepository.class), identity, false);

        List<Map<String, Object>> rows = service.getMyButtonEndpoints(null);

        assertThat(rows).extracting(r -> r.get("objId")).containsExactlyInAnyOrder("objNOW", "objTODAY");
    }
}
