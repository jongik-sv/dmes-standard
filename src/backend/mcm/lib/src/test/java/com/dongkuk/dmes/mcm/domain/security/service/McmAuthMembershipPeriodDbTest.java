/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: 로그인 JWT 권한(ROLE_ 클레임)이 사람↔역할 그룹 소속 기간(D26)을 보는지
 */
package com.dongkuk.dmes.mcm.domain.security.service;

import com.dongkuk.dmes.cactus.autoconfigure.CactusProperties;
import com.dongkuk.dmes.cactus.security.auth.PasswordEncoder;
import com.dongkuk.dmes.cactus.security.auth.SecUserRepository;
import com.dongkuk.dmes.cactus.security.jwt.JwtTokenProvider;
import com.dongkuk.dmes.mcm.entity.SecRoleGroupMapping;
import com.dongkuk.dmes.mcm.entity.SecUserMapping;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.security.password.PasswordPolicyEvaluator;
import com.dongkuk.dmes.mcm.testdb.McmOraTestDb;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.FilterType;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;

import javax.sql.DataSource;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

/** 소속 기간과 로그인 권한(Oracle 시험 PDB). */
class McmAuthMembershipPeriodDbTest {

    private static final ZoneId KST = ZoneId.of("Asia/Seoul");

    @Test
    @DisplayName("로그인 권한: 상시·오늘까지 소속만 들어가고 끝난 소속·시작 전 소속은 빠진다")
    void loginRolesFollowMembershipPeriod() throws Exception {
        McmOraTestDb.resetSchemas();
        try (AnnotationConfigApplicationContext ctx = new AnnotationConfigApplicationContext(Config.class)) {
            JdbcTemplate jdbc = new JdbcTemplate(ctx.getBean(DataSource.class));
            LocalDateTime today = LocalDate.now(KST).atStartOfDay();
            member(jdbc, "NOW", null, null);
            member(jdbc, "TODAY", today.minusDays(30), today);
            member(jdbc, "ENDED", today.minusDays(30), today.minusDays(1));
            member(jdbc, "FUTURE", today.plusDays(1), null);
            McmAuthService auth = new McmAuthService(mock(JwtTokenProvider.class), mock(PasswordEncoder.class),
                    mock(SecUserRepository.class), new CactusProperties(),
                    ctx.getBean(SecUserMappingRepository.class), ctx.getBean(SecRoleGroupMappingRepository.class),
                    mock(McmSecUserRepository.class), mock(PasswordPolicyEvaluator.class),
                    mock(SysadminLockAlert.class), List.of(15L), Clock.system(KST));

            assertThat(auth.loadUserRoles("u1")).containsExactlyInAnyOrder("ROLE_R_NOW", "ROLE_R_TODAY");
        }
    }

    private static void member(JdbcTemplate jdbc, String x, LocalDateTime start, LocalDateTime end) {
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLEGROUP_MAPPING (ROLE_GROUP_ID, ROLE_ID) VALUES (?, ?)", "G_" + x, "R_" + x);
        jdbc.update("INSERT INTO TB_MCM_SEC_USER_MAPPING (USER_ID, ROLE_GROUP_ID, START_ACTIVE_DATE, END_ACTIVE_DATE) "
                        + "VALUES ('u1', ?, ?, ?)", "G_" + x,
                start == null ? null : Timestamp.valueOf(start), end == null ? null : Timestamp.valueOf(end));
    }

    @Configuration
    @EnableTransactionManagement(proxyTargetClass = true)
    @EnableJpaRepositories(
            basePackageClasses = SecUserMappingRepository.class,
            includeFilters = @ComponentScan.Filter(type = FilterType.ASSIGNABLE_TYPE,
                    classes = {SecUserMappingRepository.class, SecRoleGroupMappingRepository.class}))
    static class Config {

        @Bean(destroyMethod = "close")
        DataSource dataSource() {
            return McmOraTestDb.appDataSource("login-membership-test");
        }

        @Bean
        LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource dataSource) {
            return McmOraTestDb.entityManagerFactory(dataSource, "default",
                    SecUserMapping.class.getName(), SecRoleGroupMapping.class.getName());
        }

        @Bean
        PlatformTransactionManager transactionManager(EntityManagerFactory emf) {
            return new JpaTransactionManager(emf);
        }
    }
}
