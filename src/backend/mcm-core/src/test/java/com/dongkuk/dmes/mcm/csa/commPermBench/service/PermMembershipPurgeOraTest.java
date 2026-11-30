/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: 만료 소속 정리 Oracle 시험 — 대상 판정(종료일+7일 경계·시작일 무시)·지움·이력·커밋 뒤 이벤트·잠긴 줄 건너뜀
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.common.event.RoleChangedEvent;
import com.dongkuk.dmes.mcm.csa.commPermBench.repository.PermApplyRepository;
import com.dongkuk.dmes.mcm.repository.SecPermHisDtlRepository;
import com.dongkuk.dmes.mcm.repository.SecPermHisRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecRolePermRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.testdb.McmCoreOraTestDb;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManagerFactory;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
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
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;

/** 데이터는 {@code T_J3_} 접두. 이력은 적용자 {@link PermMembershipPurger#APPLY_USER} 로 지운다. */
@SpringJUnitConfig(PermMembershipPurgeOraTest.OraConfig.class)
class PermMembershipPurgeOraTest {

    private static final List<Object> EVENTS = new CopyOnWriteArrayList<>();
    private static final LocalDateTime TODAY = LocalDate.now(ZoneId.of("Asia/Seoul")).atStartOfDay();

    @Autowired PermMembershipPurger purger;
    @Autowired JdbcTemplate jdbc;
    @Autowired DataSource dataSource;

    @BeforeEach
    void seed() {
        clean();
        EVENTS.clear();
        for (String n : List.of("1", "2")) {
            jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLEGROUP (ROLE_GROUP_ID, ROLE_GROUP_NM, USE_TP) VALUES (?, ?, 'Y')",
                    "T_J3_G" + n, "T_J3_G" + n);
            jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLE (ROLE_ID, ROLE_NM, USE_TP) VALUES (?, ?, 'Y')",
                    "T_J3_R" + n, "T_J3_R" + n);
            jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_ROLEGROUP_MAPPING (ROLE_GROUP_ID, ROLE_ID) VALUES (?, ?)",
                    "T_J3_G" + n, "T_J3_R" + n);
        }
    }

    @AfterEach
    void clean() {
        jdbc.update("DELETE FROM MCMAPUSER.TB_MCM_SEC_PERM_HIS_DTL WHERE APPLY_ID IN "
                + "(SELECT APPLY_ID FROM MCMAPUSER.TB_MCM_SEC_PERM_HIS WHERE APPLY_USER_ID = ?)", PermMembershipPurger.APPLY_USER);
        jdbc.update("DELETE FROM MCMAPUSER.TB_MCM_SEC_PERM_HIS WHERE APPLY_USER_ID = ?", PermMembershipPurger.APPLY_USER);
        for (String[] t : new String[][]{{"TB_MCM_SEC_USER_MAPPING", "USER_ID"}, {"TB_MCM_SEC_ROLEGROUP_MAPPING", "ROLE_GROUP_ID"},
                {"TB_MCM_SEC_ROLE", "ROLE_ID"}, {"TB_MCM_SEC_ROLEGROUP", "ROLE_GROUP_ID"}}) {
            jdbc.update("DELETE FROM MCMAPUSER." + t[0] + " WHERE " + t[1] + " LIKE 'T\\_J3\\_%' ESCAPE '\\'");
        }
    }

    private void member(String user, String group, LocalDateTime start, LocalDateTime end, String rsn) {
        jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_USER_MAPPING (USER_ID, ROLE_GROUP_ID, START_ACTIVE_DATE, END_ACTIVE_DATE, PERIOD_RSN) "
                        + "VALUES (?, ?, ?, ?, ?)", user, group,
                start == null ? null : Timestamp.valueOf(start), end == null ? null : Timestamp.valueOf(end), rsn);
    }

    private List<String> members() {
        return jdbc.queryForList("SELECT USER_ID || '/' || ROLE_GROUP_ID FROM MCMAPUSER.TB_MCM_SEC_USER_MAPPING "
                + "WHERE USER_ID LIKE 'T\\_J3\\_%' ESCAPE '\\' ORDER BY USER_ID, ROLE_GROUP_ID", String.class);
    }

    private List<String> headers() {
        return jdbc.queryForList("SELECT CHANGE_CNT || '/' || GAIN_USER_CNT || '/' || LOSE_USER_CNT || '/' || APPLY_MEMO "
                        + "FROM MCMAPUSER.TB_MCM_SEC_PERM_HIS WHERE APPLY_USER_ID = ? AND APPLY_ID LIKE 'PJ%' ORDER BY APPLY_ID",
                String.class, PermMembershipPurger.APPLY_USER);
    }

    @Test
    @Timeout(value = 60, threadMode = Timeout.ThreadMode.SEPARATE_THREAD) // SKIP LOCKED 가 빠지면 잠긴 줄에서 끝없이 기다린다
    @DisplayName("종료일+7일이 지난 줄만 지우고 이력·이벤트를 남긴다. 잠긴 줄은 건너뛰고 다음 실행이 지우며, 지울 줄이 없으면 이력도 없다")
    void purgesEndedMemberships() throws SQLException {
        member("T_J3_U1", "T_J3_G1", null, TODAY.minusDays(8), "교대");            // 경계 — 지움
        member("T_J3_U1", "T_J3_G2", null, TODAY.minusDays(7), null);              // 경계 — 남김
        member("T_J3_U2", "T_J3_G1", TODAY.minusDays(30), TODAY.minusDays(20), null); // 지움
        member("T_J3_U2", "T_J3_G2", TODAY.minusDays(3), TODAY.plusDays(30), "대행"); // 최근 7일 안에 시작 — 남김
        member("T_J3_U3", "T_J3_G1", null, TODAY.minusDays(30), null);             // 잠근 줄
        member("T_J3_U4", "T_J3_G1", null, null, null);                            // 상시 — 남김
        member("T_J3_U4", "T_J3_G2", TODAY.plusDays(5), TODAY.plusDays(40), null); // 시작 전 — 남김

        try (Connection other = dataSource.getConnection()) {
            other.setAutoCommit(false);
            try (Statement lock = other.createStatement()) {
                lock.executeQuery("SELECT USER_ID FROM MCMAPUSER.TB_MCM_SEC_USER_MAPPING WHERE USER_ID = 'T_J3_U3' FOR UPDATE")
                        .next();
                assertThat(purger.purgeExpired()).isEqualTo(2);
            } finally {
                other.rollback();
            }
        }

        assertThat(members()).containsExactly("T_J3_U1/T_J3_G2", "T_J3_U2/T_J3_G2", "T_J3_U3/T_J3_G1",
                "T_J3_U4/T_J3_G1", "T_J3_U4/T_J3_G2");
        assertThat(headers()).containsExactly("2/0/0/" + PermMembershipPurger.MEMO);
        assertThat(jdbc.queryForList("SELECT D.TARGET_TP || '/' || D.KEY1 || '/' || D.KEY2 || '/' || D.OP_TP || '/' "
                + "|| D.BEFORE_VAL || '/' || D.AFTER_VAL FROM MCMAPUSER.TB_MCM_SEC_PERM_HIS_DTL D "
                + "JOIN MCMAPUSER.TB_MCM_SEC_PERM_HIS H ON H.APPLY_ID = D.APPLY_ID WHERE H.APPLY_USER_ID = ? ORDER BY D.SEQ_NO",
                String.class, PermMembershipPurger.APPLY_USER))
                .containsExactly(
                        "USER_GRP/T_J3_U1/T_J3_G1/DEL/Y|START=|END=" + TODAY.minusDays(8).toLocalDate() + "|RSN=교대/N",
                        "USER_GRP/T_J3_U2/T_J3_G1/DEL/Y|START=" + TODAY.minusDays(30).toLocalDate() + "|END="
                                + TODAY.minusDays(20).toLocalDate() + "|RSN=/N");
        assertThat(EVENTS).singleElement().isInstanceOfSatisfying(RoleChangedEvent.class,
                e -> assertThat(e.getRoleIds()).containsExactly("T_J3_R1"));

        assertThat(purger.purgeExpired()).as("잠금이 풀린 줄").isEqualTo(1);
        assertThat(members()).doesNotContain("T_J3_U3/T_J3_G1");
        assertThat(headers()).hasSize(2);

        EVENTS.clear();
        assertThat(purger.purgeExpired()).isZero();
        assertThat(headers()).hasSize(2);
        assertThat(EVENTS).isEmpty();
    }

    @Configuration
    @EnableTransactionManagement(proxyTargetClass = true)
    @EnableJpaRepositories(
            basePackageClasses = SecUserMappingRepository.class,
            includeFilters = @ComponentScan.Filter(type = FilterType.ASSIGNABLE_TYPE, classes = {
                    SecUserMappingRepository.class, SecRoleGroupMappingRepository.class, SecRolePermRepository.class,
                    SecPermHisRepository.class, SecPermHisDtlRepository.class
            }))
    static class OraConfig {

        @Bean
        DataSource dataSource() {
            HikariDataSource ds = McmCoreOraTestDb.appDataSource("perm-purge-j3");
            ds.setMaximumPoolSize(3); // 정리 트랜잭션 + 줄을 잠근 연결 + 확인 조회
            return ds;
        }

        @Bean
        LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource dataSource) {
            return McmCoreOraTestDb.entityManagerFactory(dataSource, "com.dongkuk.dmes.mcm.entity");
        }

        @Bean
        PlatformTransactionManager transactionManager(EntityManagerFactory emf) {
            return new JpaTransactionManager(emf);
        }

        @Bean
        JdbcTemplate jdbcTemplate(DataSource dataSource) {
            return new JdbcTemplate(dataSource);
        }

        @Bean
        PermApplyRepository permApplyRepository(SecUserMappingRepository ug, SecRoleGroupMappingRepository gr,
                                                SecRolePermRepository rp, SecPermHisRepository his) {
            return new PermApplyRepository(ug, gr, rp, his);
        }

        @Bean
        PermMembershipPurger permMembershipPurger(PermApplyRepository repository) {
            return new PermMembershipPurger(repository, EVENTS::add);
        }
    }
}
