package com.dongkuk.dmes.mcm.help;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.cactus.security.auth.PasswordEncoder;
import com.dongkuk.dmes.mcm.common.audit.SecurityIdentityHolder;
import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity;
import com.dongkuk.dmes.mcm.init.DataInitializer;
import com.dongkuk.dmes.mcm.init.seed.ObjPermCatalog;
import com.dongkuk.dmes.mcm.repository.SecMenuNativeRepository;
import com.dongkuk.dmes.mcm.repository.SecObjRepository;
import com.dongkuk.dmes.mcm.repository.SecPermRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.security.endpoint.EndpointPermissionFilter;
import com.dongkuk.dmes.mcm.security.endpoint.UserPermCache;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.impl.DefaultPermResolver;
import com.dongkuk.dmes.mcm.security.perm.load.V2PermGraphLoader;
import com.dongkuk.dmes.mcm.testdb.McmOraTestDb;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.jpa.repository.support.JpaRepositoryFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.SharedEntityManagerCreator;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 도움말(helpDoc) 오브젝트·메뉴·처음 권한(설계 2026-12-04-help-docs §6·§12) — 실제 Oracle 시드 + 실제 {@link UserPermCache} + 실제
 * {@link EndpointPermissionFilter}. 새 DB(시더)와 이미 채운 DB(Flyway V40)가 같은 결과인지, 관리자가 뺀 배정이 되살아나지 않는지,
 * read · readIt 이 사용자별로 맞게 막히는지 본다. 구성은 NoticePermissionFilterTest 와 같다(시험 PDB 스키마를 비우고 다시 만든다).
 */
class HelpDocPermSeedTest {

    private static final String V40 = "db/migration/oracle/mcmapuser/V40__help_doc_screen.sql";
    private static final String NOBODY = "help-none";
    private static final String READER = "help-read";
    private static final String COMM = "help-comm";

    private static final String OBJ_SQL = "SELECT OBJECT_NM || '|' || SYSTEM_CODE || '|' || OBJECT_TYPE || '|' || USE_TP || '|' || ACCESS_TP || '|' || FORM_URL"
            + " || '|' || BTN_PERM || '|' || NVL(POPUP_PERM, '-') FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'helpDoc'";
    private static final String MENU_SQL = "SELECT MENU_SEQ || '|' || MENU_NM || '|' || MENU_TP || '|' || OBJECT_ID || '|' || USE_TP || '|' || MENU_VIEW_YN"
            + " || '|' || PARENT_MENU_ID FROM TB_MCM_SEC_MENU WHERE MENU_ID = 'helpDoc'";
    private static final String GRANT_SQL = "SELECT ROLE_ID || '=' || BTN_PERM || NVL2(POPUP_PERM, '+', '') FROM TB_MCM_SEC_ROLE_PERM"
            + " WHERE OBJECT_ID = 'helpDoc' ORDER BY ROLE_ID";

    private static HikariDataSource dataSource;
    private static LocalContainerEntityManagerFactoryBean emfBean;
    private static EntityManagerFactory emf;
    private static DataInitializer initializer;
    private static JdbcTemplate jdbc;
    private static V2PermGraphLoader loader;
    private static UserPermCache v2Cache;
    private static UserPermCache legacyCache;
    private static List<String> seededGrants;
    private static SecurityContext prevSecurityContext;
    private static SecurityIdentity prevIdentity;

    private final SecurityIdentity securityIdentity = mock(SecurityIdentity.class);

    @BeforeAll
    static void seedEmptySchemas() throws Exception {
        prevIdentity = SecurityIdentityHolder.get();
        prevSecurityContext = SecurityContextHolder.getContext();
        SecurityIdentityHolder.set(null);
        SecurityContextHolder.clearContext();

        McmOraTestDb.resetSchemas();
        dataSource = McmOraTestDb.appDataSource("mcm-help-perm");
        emfBean = new LocalContainerEntityManagerFactoryBean();
        emfBean.setDataSource(dataSource);
        emfBean.setJpaVendorAdapter(new org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter());
        emfBean.setJpaProperties(McmOraTestDb.jpaProperties(Map.of()));
        emfBean.setPersistenceUnitName("default");
        emfBean.setPackagesToScan(
                "com.dongkuk.dmes.cactus.security.auth",
                "com.dongkuk.dmes.cactus.mastercode",
                "com.dongkuk.dmes.mcm");
        emfBean.setPersistenceProviderClass(org.hibernate.jpa.HibernatePersistenceProvider.class);
        emfBean.afterPropertiesSet();
        emf = emfBean.getObject();
        EntityManager sharedEm = SharedEntityManagerCreator.createSharedEntityManager(emf);
        JpaRepositoryFactory repos = new JpaRepositoryFactory(sharedEm);
        jdbc = new JdbcTemplate(dataSource);

        loader = new V2PermGraphLoader();
        ReflectionTestUtils.setField(loader, "em", sharedEm);
        v2Cache = cache(repos, "v2");
        legacyCache = cache(repos, "legacy");

        MockEnvironment env = new MockEnvironment();
        env.setActiveProfiles("local");
        initializer = new DataInitializer(new PasswordEncoder(), env);
        SecMenuNativeRepository secMenuNativeRepository = new SecMenuNativeRepository();
        ReflectionTestUtils.setField(secMenuNativeRepository, "entityManager", sharedEm);
        ReflectionTestUtils.setField(initializer, "entityManager", sharedEm);
        ReflectionTestUtils.setField(initializer, "secMenuNativeRepository", secMenuNativeRepository);
        ReflectionTestUtils.setField(initializer, "initEnabled", true);

        // 새 DB 의 Flyway 시점 — csa 폴더가 없어 V40 은 아무 것도 넣지 않았다
        assertThat(count("TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'helpDoc'")).isZero();
        assertThat(count("TB_MCM_SEC_ROLE_PERM WHERE OBJECT_ID = 'helpDoc'")).isZero();
        runSeed();
        seededGrants = jdbc.queryForList(GRANT_SQL, String.class);
    }

    private static UserPermCache cache(JpaRepositoryFactory repos, String model) {
        return new UserPermCache(
                repos.getRepository(SecUserMappingRepository.class),
                repos.getRepository(SecRoleGroupMappingRepository.class),
                repos.getRepository(SecRoleMappingRepository.class),
                repos.getRepository(SecObjRepository.class),
                repos.getRepository(SecPermRepository.class),
                false, model, loader, new DefaultPermResolver());
    }

    @AfterAll
    static void tearDown() {
        SecurityIdentityHolder.set(prevIdentity);
        SecurityContextHolder.setContext(prevSecurityContext);
        if (emfBean != null) emfBean.destroy();
        if (dataSource != null) dataSource.close();
    }

    /** 시험마다 같은 출발점 — 시드 결과의 배정 + READER(read 만 가진 역할) · COMM(공통관리자) 사용자. NOBODY 는 아무 것도 없다. */
    @BeforeEach
    void resetFixture() {
        jdbc.update("DELETE FROM TB_MCM_SEC_USER_MAPPING WHERE USER_ID IN (?, ?, ?)", NOBODY, READER, COMM);
        jdbc.update("DELETE FROM TB_MCM_SEC_ROLEGROUP_MAPPING WHERE ROLE_ID LIKE 'HELP_T%'");
        jdbc.update("DELETE FROM TB_MCM_SEC_ROLEGROUP WHERE ROLE_GROUP_ID = 'RG_HELP_T'");
        jdbc.update("DELETE FROM TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID LIKE 'HELP_T%'");
        jdbc.update("DELETE FROM TB_MCM_SEC_ROLE WHERE ROLE_ID LIKE 'HELP_T%'");
        role("HELP_T", "Y");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM) VALUES ('HELP_T', 'helpDoc', 'read')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLEGROUP (ROLE_GROUP_ID, ROLE_GROUP_NM, USE_TP) VALUES ('RG_HELP_T', '도움말 시험', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLEGROUP_MAPPING (ROLE_GROUP_ID, ROLE_ID) VALUES ('RG_HELP_T', 'HELP_T')");
        jdbc.update("INSERT INTO TB_MCM_SEC_USER_MAPPING (USER_ID, ROLE_GROUP_ID) VALUES (?, 'RG_HELP_T')", READER);
        jdbc.update("INSERT INTO TB_MCM_SEC_USER_MAPPING (USER_ID, ROLE_GROUP_ID) VALUES (?, 'ROLE_GROUP_COMM_ADMIN')", COMM);
        // 권한 판정은 지금을 초 단위로 내려 비교한다. 방금 시드한 행은 다음 초까지 시작 전이므로 시작을 하루 당긴다.
        for (String table : List.of("TB_MCM_SEC_OBJ", "TB_MCM_SEC_ROLE", "TB_MCM_SEC_ROLEGROUP", "TB_MCM_SEC_USER_MAPPING")) {
            jdbc.update("UPDATE " + table + " SET START_ACTIVE_DATE = START_ACTIVE_DATE - INTERVAL '1' DAY WHERE START_ACTIVE_DATE > SYSTIMESTAMP - INTERVAL '1' HOUR");
        }
        v2Cache.invalidateAll();
        legacyCache.invalidateAll();
    }

    @AfterEach
    void logout() {
        SecurityContextHolder.clearContext();
    }

    // ── 시더(새 DB) ─────────────────────────────────────────────

    @Test
    @DisplayName("새 DB — 오브젝트(SCREEN, csa/helpDoc, read,readIt) · 시스템관리 메뉴 · SYSADMIN 옛 매핑")
    void seededRows() {
        assertThat(ObjPermCatalog.btnPerm("helpDoc")).isEqualTo("read,readIt");
        assertThat(jdbc.queryForObject(OBJ_SQL, String.class)).isEqualTo("도움말|mcm|SCREEN|Y|내부|csa/helpDoc|read,readIt|-");
        assertThat(jdbc.queryForObject(MENU_SQL, String.class)).isEqualTo("00000001|도움말|WEB|helpDoc|Y|Y|csa");
        assertThat(count("TB_MCM_SEC_ROLE_MAPPING WHERE OBJECT_ID = 'helpDoc' AND ROLE_ID = 'SYSADMIN' AND PERMISSION_ID = 'PERM_ALL'")).isEqualTo(1);
        assertThat(List.of(jdbc.queryForObject("SELECT PERMISSION_ACTION FROM TB_MCM_SEC_PERM WHERE PERMISSION_ID = 'PERM_ALL'", String.class).split(",")))
                .contains("read", "readIt");
    }

    @Test
    @DisplayName("새 DB — 화면 퍼미션을 가진 모든 역할에 read 한 줄, readIt 은 없음, SYSADMIN 행 없음")
    void seededGrantsToEveryScreenRole() {
        List<String> want = jdbc.queryForList("SELECT DISTINCT P.ROLE_ID || '=read' FROM TB_MCM_SEC_ROLE_PERM P, TB_MCM_SEC_OBJ O"
                + " WHERE O.OBJECT_ID = P.OBJECT_ID AND O.OBJECT_TYPE = 'SCREEN' AND P.OBJECT_ID <> 'helpDoc' ORDER BY 1", String.class);
        assertThat(seededGrants).isEqualTo(want).contains("COMM_ADMIN=read", "LOG_ANALYST=read").noneMatch(g -> g.contains("SYSADMIN"));
    }

    @Test
    @DisplayName("재기동 — 관리자가 뺀 배정을 되살리지 않는다")
    void restartKeepsRemovedGrant() {
        jdbc.update("DELETE FROM TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = 'LOG_ANALYST' AND OBJECT_ID = 'helpDoc'");
        try {
            runSeed();
            assertThat(count("TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = 'LOG_ANALYST' AND OBJECT_ID = 'helpDoc'")).isZero();
            // 모두 뺀 뒤에도 같다(OBJECT 가 있으므로 처음 배정을 하지 않는다)
            jdbc.update("DELETE FROM TB_MCM_SEC_ROLE_PERM WHERE OBJECT_ID = 'helpDoc'");
            runSeed();
            assertThat(count("TB_MCM_SEC_ROLE_PERM WHERE OBJECT_ID = 'helpDoc'")).isZero();
        } finally {
            restoreSeededGrants();
        }
    }

    // ── V40(이미 채운 DB) ──────────────────────────────────────

    @Test
    @DisplayName("V40 — 이미 채운 DB 에 시더와 같은 오브젝트 · 메뉴 · 매핑 · 배정을 넣고, 다시 돌리거나 시더가 돌아도 같다")
    void v40OnFilledDb() throws IOException {
        String obj = jdbc.queryForObject(OBJ_SQL, String.class);
        String menu = jdbc.queryForObject(MENU_SQL, String.class);
        removeHelpDoc();
        // 배정 대상이 아닌 역할 — 사용 안 함, 화면 밖 오브젝트(SUB)만 가진 역할, SYSADMIN 별칭
        role("HELP_T_OFF", "N");
        role("HELP_T_SUB", "Y");
        perm("HELP_T_OFF", "commUserMng");
        perm("HELP_T_SUB", "metaFeed");
        perm("SYSADMIN", "commUserMng");
        try {
            runScript(V40);
            assertThat(jdbc.queryForObject(OBJ_SQL, String.class)).isEqualTo(obj);
            assertThat(jdbc.queryForObject(MENU_SQL, String.class)).isEqualTo(menu);
            assertThat(count("TB_MCM_SEC_ROLE_MAPPING WHERE OBJECT_ID = 'helpDoc'")).isEqualTo(1);
            assertThat(jdbc.queryForList(GRANT_SQL, String.class)).isEqualTo(seededGrants);

            runScript(V40);
            runSeed();
            assertThat(jdbc.queryForObject(OBJ_SQL, String.class)).isEqualTo(obj);
            assertThat(count("TB_MCM_SEC_MENU WHERE OBJECT_ID = 'helpDoc'")).isEqualTo(1);
            assertThat(count("TB_MCM_SEC_ROLE_MAPPING WHERE OBJECT_ID = 'helpDoc'")).isEqualTo(1);
            assertThat(jdbc.queryForList(GRANT_SQL, String.class)).isEqualTo(seededGrants);

            // 관리자가 뺀 배정은 다시 돌려도 생기지 않는다
            jdbc.update("DELETE FROM TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = 'LOG_ANALYST' AND OBJECT_ID = 'helpDoc'");
            runScript(V40);
            assertThat(jdbc.queryForList(GRANT_SQL, String.class)).doesNotContain("LOG_ANALYST=read").hasSize(seededGrants.size() - 1);
        } finally {
            jdbc.update("DELETE FROM TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = 'SYSADMIN'");
            restoreSeededGrants();
        }
    }

    @Test
    @DisplayName("V40 — csa 폴더가 없는 DB(새 DB 의 Flyway 시점)에는 아무 것도 넣지 않는다")
    void v40OnEmptyDb() throws IOException {
        removeHelpDoc();
        jdbc.update("UPDATE TB_MCM_SEC_MENU_FLD SET MENU_ID = 'csaTmp' WHERE MENU_ID = 'csa'");
        try {
            runScript(V40);
            assertThat(count("TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'helpDoc'")).isZero();
            assertThat(count("TB_MCM_SEC_MENU WHERE MENU_ID = 'helpDoc'")).isZero();
            assertThat(count("TB_MCM_SEC_ROLE_MAPPING WHERE OBJECT_ID = 'helpDoc'")).isZero();
            assertThat(count("TB_MCM_SEC_ROLE_PERM WHERE OBJECT_ID = 'helpDoc'")).isZero();
        } finally {
            jdbc.update("UPDATE TB_MCM_SEC_MENU_FLD SET MENU_ID = 'csa' WHERE MENU_ID = 'csaTmp'");
            runSeed();
            restoreSeededGrants();
        }
    }

    // ── 필터(실제 권한 캐시) ───────────────────────────────────

    @Test
    @DisplayName("권한 없음 → read · readIt 모두 403, 인증만으로 열리지 않는다")
    void nobodyIsDenied() throws Exception {
        assertThat(verdict(v2Cache, NOBODY)).isEqualTo("read=403 readIt=403");
    }

    @Test
    @DisplayName("read 만 가진 사용자 → read 통과, readIt 403")
    void readerCannotReadIt() throws Exception {
        assertThat(verdict(v2Cache, READER)).isEqualTo("read=200 readIt=403");
    }

    @Test
    @DisplayName("공통관리자(COMM_ADMIN) → read 만 받고 readIt 은 저절로 가지 않는다")
    void commAdminDoesNotGetReadIt() throws Exception {
        assertThat(jdbc.queryForObject("SELECT BTN_PERM FROM TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = 'COMM_ADMIN' AND OBJECT_ID = 'helpDoc'", String.class))
                .isEqualTo("read");
        assertThat(verdict(v2Cache, COMM)).isEqualTo("read=200 readIt=403");
    }

    @Test
    @DisplayName("SYSADMIN → read · readIt 모두 통과(v2 오브젝트 허용 값, 되돌림 legacy PERM_ALL)")
    void sysadminReadsBoth() throws Exception {
        assertThat(verdict(v2Cache, "admin")).isEqualTo("read=200 readIt=200");
        assertThat(verdict(legacyCache, "admin")).isEqualTo("read=200 readIt=200");
    }

    @Test
    @DisplayName("SYSADMIN 도 오브젝트를 끄면 403 — AUTH_ONLY 가 아니라 권한 데이터로 열린다")
    void sysadminNeedsObject() throws Exception {
        jdbc.update("UPDATE TB_MCM_SEC_OBJ SET USE_TP = 'N' WHERE OBJECT_ID = 'helpDoc'");
        v2Cache.invalidateAll();
        try {
            assertThat(verdict(v2Cache, "admin")).isEqualTo("read=403 readIt=403");
        } finally {
            jdbc.update("UPDATE TB_MCM_SEC_OBJ SET USE_TP = 'Y' WHERE OBJECT_ID = 'helpDoc'");
        }
    }

    // ── 역할 비슷함 ────────────────────────────────────────────

    @Test
    @DisplayName("처음 배정 전 · 뒤에 시드 역할의 막음(100%) · 경고(90%) 쌍이 바뀌지 않는다")
    void similarPairsUnchanged() {
        jdbc.update("DELETE FROM TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID LIKE 'HELP_T%'");
        Set<String> after = pairs();
        jdbc.update("DELETE FROM TB_MCM_SEC_ROLE_PERM WHERE OBJECT_ID = 'helpDoc'");
        Set<String> before;
        try {
            before = pairs();
        } finally {
            restoreSeededGrants();
        }
        assertThat(after).isEqualTo(before);
    }

    /** 일치율 90% 이상 쌍 — 막음(100%) · 경고. 이름만(점수는 조금 오른다). */
    private static Set<String> pairs() {
        PermGraph g = loader.loadAll();
        Set<String> out = new TreeSet<>();
        for (RoleSimilarity.Pair p : RoleSimilarity.pairsAtLeast(g, RoleSimilarity.WARN_PCT)) {
            if (p.samePct() >= RoleSimilarity.WARN_PCT) {
                out.add((p.samePct() >= RoleSimilarity.BLOCK_PCT ? "막음 " : "경고 ") + p.roleA() + " " + p.roleB());
            }
        }
        return out;
    }

    // ── 도우미 ─────────────────────────────────────────────────

    /** 세 URL 모양(FE · BFF→BE · 운영 게이트웨이)의 판정이 같은지 보고 한 줄로 낸다. */
    private String verdict(UserPermCache cache, String userId) throws Exception {
        StringBuilder sb = new StringBuilder();
        for (String action : List.of("read", "readIt")) {
            Set<Integer> st = new TreeSet<>();
            for (String prefix : List.of("/api/mcm/oasis/", "/oasis/", "/mcm/oasis/")) {
                SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(userId, null, List.of()));
                when(securityIdentity.currentUserId()).thenReturn(userId);
                MockHttpServletRequest request = new MockHttpServletRequest("POST", prefix + "helpDoc/" + action);
                MockHttpServletResponse response = new MockHttpServletResponse();
                MockFilterChain chain = new MockFilterChain();
                new EndpointPermissionFilter(cache, securityIdentity, "mcm", false).doFilter(request, response, chain);
                assertThat(chain.getRequest() == request).isEqualTo(response.getStatus() == 200);
                st.add(response.getStatus());
            }
            assertThat(st).as(userId + " " + action).hasSize(1);
            sb.append(sb.isEmpty() ? "" : " ").append(action).append('=').append(st.iterator().next());
        }
        return sb.toString();
    }

    private static void runSeed() {
        new TransactionTemplate(new JpaTransactionManager(emf)).executeWithoutResult(s -> initializer.run(null));
    }

    private static void removeHelpDoc() {
        jdbc.update("DELETE FROM TB_MCM_SEC_ROLE_PERM WHERE OBJECT_ID = 'helpDoc'");
        jdbc.update("DELETE FROM TB_MCM_SEC_ROLE_MAPPING WHERE OBJECT_ID = 'helpDoc'");
        jdbc.update("DELETE FROM TB_MCM_SEC_MENU WHERE MENU_ID = 'helpDoc'");
        jdbc.update("DELETE FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'helpDoc'");
    }

    private static void restoreSeededGrants() {
        jdbc.update("DELETE FROM TB_MCM_SEC_ROLE_PERM WHERE OBJECT_ID = 'helpDoc'");
        for (String g : seededGrants) {
            jdbc.update("INSERT INTO TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM) VALUES (?, 'helpDoc', 'read')", g.substring(0, g.indexOf('=')));
        }
    }

    private static void role(String id, String useTp) {
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE (ROLE_ID, ROLE_NM, USE_TP) VALUES (?, ?, ?)", id, id, useTp);
    }

    private static void perm(String roleId, String objectId) {
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM) VALUES (?, ?, 'search')", roleId, objectId);
    }

    private static int count(String from) {
        Integer n = jdbc.queryForObject("SELECT COUNT(*) FROM " + from, Integer.class);
        return n == null ? 0 : n;
    }

    private static void runScript(String resource) throws IOException {
        String sql = new ClassPathResource(resource).getContentAsString(StandardCharsets.UTF_8).lines()
                .filter(l -> !l.strip().startsWith("--")).collect(Collectors.joining("\n"));
        for (String statement : sql.split(";")) {
            if (!statement.isBlank() && !statement.strip().equalsIgnoreCase("COMMIT")) {
                jdbc.update(statement);
            }
        }
    }
}
