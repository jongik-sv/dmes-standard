package com.dongkuk.dmes.mcm.init;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.cactus.security.auth.PasswordEncoder;
import com.dongkuk.dmes.mcm.common.audit.SecurityIdentityHolder;
import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.init.seed.ObjPermCatalog;
import com.dongkuk.dmes.mcm.menu.MenuOrder;
import com.dongkuk.dmes.mcm.repository.SecMenuNativeRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.security.endpoint.EndpointPermissionFilter;
import com.dongkuk.dmes.mcm.security.endpoint.UserPermCache;
import com.dongkuk.dmes.mcm.security.perm.impl.DefaultPermResolver;
import com.dongkuk.dmes.mcm.security.perm.load.V2PermGraphLoader;
import com.dongkuk.dmes.mcm.security.service.EffectiveMemberships;
import com.dongkuk.dmes.mcm.testdb.McmOraTestDb;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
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
 * 마루 MDM 「기존 컬럼 관리」(lgcColMng) 오브젝트·메뉴·역할 퍼미션(기존 컬럼 이관 설계 §12.2, 기능설계서 §6.1·§7.3) — 실제 Oracle 시드 +
 * 실제 {@link UserPermCache}·{@link EndpointPermissionFilter}. 새 DB(시더)와 이미 채운 DB(Flyway V53)가 같은 결과인지, 메뉴가 컬럼 사전
 * 바로 다음에 놓이는지, 표준 관리자·담당자가 동작별로 맞게 막히는지 본다. 구성은 HelpDocPermSeedTest 와 같다(시험 PDB 스키마를 비우고 다시 만든다).
 */
class LgcColMngPermSeedTest {

    private static final String V53 = "db/migration/oracle/mcmapuser/V53__mdm_legacy_column_screen.sql";
    private static final String V54 = "db/migration/oracle/mcmapuser/V54__mdm_legacy_column_map_actions.sql";
    private static final String V55 = "db/migration/oracle/mcmapuser/V55__mdm_legacy_column_cand_actions.sql";
    private static final String V56 = "db/migration/oracle/mcmapuser/V56__mdm_legacy_column_hint_lookup.sql";
    private static final String V57 = "db/migration/oracle/mcmapuser/V57__mdm_legacy_column_cand_split.sql";
    private static final String V58 = "db/migration/oracle/mcmapuser/V58__mdm_legacy_column_cand_rename.sql";
    private static final String V59 = "db/migration/oracle/mcmapuser/V59__mdm_legacy_column_clean_suggest.sql";
    private static final String V60 = "db/migration/oracle/mcmapuser/V60__mdm_legacy_column_cand_delete.sql";
    private static final String STEWARD_USER = "lgc-steward";
    private static final String ADMIN_USER = "lgc-admin";

    /** 조회(담당자 포함) — 기능설계서 §6.1 */
    private static final String VIEW = "search,tables,view,candSearch,candView,mapSearch,dictSearch,tokenSim,targetSearch,inferStatus,termLookup,"
            + "cleanSuggest";
    /** 확인 저장(조회 이상, 담당자도) — 사람 힌트 포함 */
    private static final String CONFIRM_SAVE = "candSave,candHint,candSplit,candRename,wordCut";
    /** 편집(표준 관리자) */
    private static final String EDIT = "upload,uploadType,clean,split,editClean,hold,exclude,release,targetAdd,targetRemove,"
            + "candRegister,candHold,candReject,candRelease,candCollect,candAdd,refUpload,compoundSuggest,compoundAdd,"
            + "candAliasQuick,candAliasCancel,mapSave,mapSaveBatch,mapCancel,groupSame,domainDraft,numReplace,numCancel,candDelete";
    /** LLM 실행(표준 관리자) */
    private static final String LLM = "boundaryStart,inferStart,inferStop";

    private static final String OBJ_SQL = "SELECT OBJECT_NM || '|' || SYSTEM_CODE || '|' || OBJECT_TYPE || '|' || USE_TP || '|' || ACCESS_TP || '|' || FORM_URL"
            + " || '|' || BTN_PERM || '|' || NVL(POPUP_PERM, '-') FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'lgcColMng'";
    private static final String MENU_SQL = "SELECT MENU_SEQ || '|' || MENU_NM || '|' || MENU_TP || '|' || OBJECT_ID || '|' || USE_TP || '|' || MENU_VIEW_YN"
            + " || '|' || PARENT_MENU_ID FROM TB_MCM_SEC_MENU WHERE MENU_ID = 'lgcColMng'";
    private static final String GRANT_SQL = "SELECT ROLE_ID || '=' || BTN_PERM || '|' || AI_PERM || '|' || NVL(POPUP_PERM, '-') FROM TB_MCM_SEC_ROLE_PERM"
            + " WHERE OBJECT_ID = 'lgcColMng' ORDER BY ROLE_ID";

    private static HikariDataSource dataSource;
    private static LocalContainerEntityManagerFactoryBean emfBean;
    private static EntityManagerFactory emf;
    private static DataInitializer initializer;
    private static JdbcTemplate jdbc;
    private static UserPermCache permCache;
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
        dataSource = McmOraTestDb.appDataSource("mcm-lgc-col-perm");
        emfBean = new LocalContainerEntityManagerFactoryBean();
        emfBean.setDataSource(dataSource);
        emfBean.setJpaVendorAdapter(new org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter());
        emfBean.setJpaProperties(McmOraTestDb.jpaProperties(Map.of()));
        emfBean.setPersistenceUnitName("default");
        emfBean.setPackagesToScan(
                "com.dongkuk.dmes.cactus.security.auth",
                "com.dongkuk.dmes.mcm");
        emfBean.setPersistenceProviderClass(org.hibernate.jpa.HibernatePersistenceProvider.class);
        emfBean.afterPropertiesSet();
        emf = emfBean.getObject();
        EntityManager sharedEm = SharedEntityManagerCreator.createSharedEntityManager(emf);
        JpaRepositoryFactory repos = new JpaRepositoryFactory(sharedEm);
        jdbc = new JdbcTemplate(dataSource);

        V2PermGraphLoader loader = new V2PermGraphLoader();
        ReflectionTestUtils.setField(loader, "em", sharedEm);
        permCache = new UserPermCache(
                repos.getRepository(SecUserMappingRepository.class),
                repos.getRepository(SecRoleGroupMappingRepository.class),
                false, loader, new DefaultPermResolver(),
                EffectiveMemberships.personalOnly(repos.getRepository(SecUserMappingRepository.class)));

        MockEnvironment env = new MockEnvironment();
        env.setActiveProfiles("local");
        initializer = new DataInitializer(new PasswordEncoder(), env);
        SecMenuNativeRepository secMenuNativeRepository = new SecMenuNativeRepository();
        ReflectionTestUtils.setField(secMenuNativeRepository, "entityManager", sharedEm);
        ReflectionTestUtils.setField(initializer, "entityManager", sharedEm);
        ReflectionTestUtils.setField(initializer, "secMenuNativeRepository", secMenuNativeRepository);
        ReflectionTestUtils.setField(initializer, "initEnabled", true);

        // 새 DB 의 Flyway 시점 — dma 폴더가 없어 V53 은 아무 것도 넣지 않았다
        assertThat(count("TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'lgcColMng'")).isZero();
        runSeed();
    }

    @AfterAll
    static void tearDown() {
        SecurityIdentityHolder.set(prevIdentity);
        SecurityContextHolder.setContext(prevSecurityContext);
        if (emfBean != null) emfBean.destroy();
        if (dataSource != null) dataSource.close();
    }

    /** 시험 사용자 둘 — MDM 역할 그룹에 바로 붙인다. */
    @BeforeEach
    void resetFixture() {
        jdbc.update("DELETE FROM TB_MCM_SEC_USER_MAPPING WHERE USER_ID IN (?, ?)", STEWARD_USER, ADMIN_USER);
        jdbc.update("INSERT INTO TB_MCM_SEC_USER_MAPPING (USER_ID, ROLE_GROUP_ID) VALUES (?, 'ROLE_GROUP_MDM_STEWARD')", STEWARD_USER);
        jdbc.update("INSERT INTO TB_MCM_SEC_USER_MAPPING (USER_ID, ROLE_GROUP_ID) VALUES (?, 'ROLE_GROUP_MDM_STD_ADMIN')", ADMIN_USER);
        // 권한 판정은 지금을 초 단위로 내려 비교한다. 방금 시드한 행은 다음 초까지 시작 전이므로 시작을 하루 당긴다.
        for (String table : List.of("TB_MCM_SEC_OBJ", "TB_MCM_SEC_ROLE", "TB_MCM_SEC_ROLEGROUP", "TB_MCM_SEC_USER_MAPPING")) {
            jdbc.update("UPDATE " + table + " SET START_ACTIVE_DATE = START_ACTIVE_DATE - INTERVAL '1' DAY WHERE START_ACTIVE_DATE > SYSTIMESTAMP - INTERVAL '1' HOUR");
        }
        permCache.invalidateAll();
    }

    @AfterEach
    void logout() {
        SecurityContextHolder.clearContext();
    }

    // ── 시더(새 DB) ─────────────────────────────────────────────

    @Test
    @DisplayName("카탈로그 — 기능설계서 §6.2 동작 49개(V53 31개 + V54 7개 + V55 4개 + V56 2개 + V57 1개 + V58 2개 + V59 1개 + V60 1개, 이름 바꿈 2개), colMapRule 은 아직 없다")
    void catalogHasAllActions() {
        Set<String> want = new TreeSet<>(List.of((VIEW + "," + CONFIRM_SAVE + "," + EDIT + "," + LLM).split(",")));
        assertThat(want).hasSize(49);
        assertThat(want).doesNotContain("registerAlias", "cancelAlias");
        assertThat(ObjPermCatalog.btnPerm("lgcColMng")).isEqualTo(String.join(",", want));
        assertThat(ObjPermCatalog.objectIds()).doesNotContain("colMapRule");
    }

    @Test
    @DisplayName("새 DB — 오브젝트(SCREEN, dma/lgcColMng, 카탈로그 값) · 용어·도메인 메뉴")
    void seededRows() {
        assertThat(jdbc.queryForObject(OBJ_SQL, String.class))
                .isEqualTo("기존 컬럼 관리|mdm|SCREEN|Y|내부|dma/lgcColMng|" + ObjPermCatalog.btnPerm("lgcColMng") + "|-");
        assertThat(jdbc.queryForObject(MENU_SQL, String.class)).isEqualTo("00000004|기존 컬럼 관리|WEB|lgcColMng|Y|Y|dma");
    }

    @Test
    @DisplayName("새 DB — 메뉴는 컬럼 사전 바로 다음, ERD 설계 앞(MENU_SEQ → MENU_ID)")
    void menuSitsAfterColumnMng() {
        List<Map<String, Object>> rows = new ArrayList<>(jdbc.queryForList(
                "SELECT MENU_ID, MENU_SEQ FROM TB_MCM_SEC_MENU WHERE PARENT_MENU_ID = 'dma'"));
        rows.sort(MenuOrder.rows("MENU_SEQ", "MENU_ID"));
        List<String> ids = rows.stream().map(r -> (String) r.get("MENU_ID")).toList();
        int column = ids.indexOf("columnMng");
        assertThat(column).isNotNegative();
        assertThat(ids.subList(column, ids.size())).startsWith("columnMng", "lgcColMng", "erdEdit");
    }

    @Test
    @DisplayName("새 DB — 표준 관리자 = 조회·확인 저장·편집·LLM 전부, 담당자 = 조회 + candSave, AI 권한 = 버튼 권한, SYSADMIN 행 없음")
    void seededGrants() {
        String admin = VIEW + "," + CONFIRM_SAVE + "," + EDIT + "," + LLM;
        String steward = VIEW + "," + CONFIRM_SAVE;
        assertThat(jdbc.queryForList(GRANT_SQL, String.class)).containsExactly(
                "MDM_STD_ADMIN=" + admin + "|" + admin + "|-",
                "MDM_STEWARD=" + steward + "|" + steward + "|-");
    }

    // ── V53(이미 채운 DB) ──────────────────────────────────────

    @Test
    @DisplayName("V53~V60 — 이미 채운 DB 에 시더와 같은 오브젝트 · 메뉴 · 퍼미션을 넣고, 다시 돌리거나 시더가 돌아도 같다")
    void v53OnFilledDb() throws IOException {
        String obj = jdbc.queryForObject(OBJ_SQL, String.class);
        String menu = jdbc.queryForObject(MENU_SQL, String.class);
        List<String> grants = jdbc.queryForList(GRANT_SQL, String.class);
        removeLgcColMng();
        try {
            runScript(V53);
            runScript(V54);
            runScript(V55);
            runScript(V56);
            runScript(V57);
            runScript(V58);
            runScript(V59);
            runScript(V60);
            assertThat(jdbc.queryForObject(OBJ_SQL, String.class)).isEqualTo(obj);
            assertThat(jdbc.queryForObject(MENU_SQL, String.class)).isEqualTo(menu);
            assertThat(jdbc.queryForList(GRANT_SQL, String.class)).isEqualTo(grants);

            runScript(V53);
            runScript(V54);
            runScript(V55);
            runScript(V56);
            runScript(V57);
            runScript(V58);
            runScript(V59);
            runScript(V60);
            runSeed();
            assertThat(jdbc.queryForObject(OBJ_SQL, String.class)).isEqualTo(obj);
            assertThat(count("TB_MCM_SEC_MENU WHERE OBJECT_ID = 'lgcColMng'")).isEqualTo(1);
            assertThat(jdbc.queryForList(GRANT_SQL, String.class)).isEqualTo(grants);

            // 관리자가 고친 퍼미션은 다시 돌려도 덮지 않는다
            jdbc.update("UPDATE TB_MCM_SEC_ROLE_PERM SET BTN_PERM = 'search', AI_PERM = 'search' WHERE ROLE_ID = 'MDM_STEWARD' AND OBJECT_ID = 'lgcColMng'");
            runScript(V53);
            assertThat(jdbc.queryForObject("SELECT BTN_PERM FROM TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = 'MDM_STEWARD' AND OBJECT_ID = 'lgcColMng'",
                    String.class)).isEqualTo("search");
        } finally {
            removeLgcColMng();
            runSeed();
        }
    }

    @Test
    @DisplayName("V54 — 관리자가 고친 퍼미션은 바꾸지 않고, 조회(mapSearch)·편집(mapSave)을 가진 역할에만 새 동작을 뒤에 더한다")
    void v54OnEditedGrants() throws IOException {
        removeLgcColMng();
        try {
            runScript(V53);
            jdbc.update("UPDATE TB_MCM_SEC_OBJ SET BTN_PERM = BTN_PERM || ',zzLocal' WHERE OBJECT_ID = 'lgcColMng'");
            jdbc.update("UPDATE TB_MCM_SEC_ROLE_PERM SET BTN_PERM = 'search,mapSearch', AI_PERM = 'search' WHERE ROLE_ID = 'MDM_STEWARD' AND OBJECT_ID = 'lgcColMng'");
            jdbc.update("UPDATE TB_MCM_SEC_ROLE_PERM SET BTN_PERM = 'search,mapSave', AI_PERM = 'search,mapSave' WHERE ROLE_ID = 'MDM_STD_ADMIN' AND OBJECT_ID = 'lgcColMng'");
            runScript(V54);
            runScript(V54);
            assertThat(jdbc.queryForObject("SELECT BTN_PERM FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'lgcColMng'", String.class))
                    .endsWith(",zzLocal,dictSearch,mapCancel,mapSaveBatch,targetAdd,targetRemove,targetSearch,tokenSim");
            assertThat(jdbc.queryForList(GRANT_SQL, String.class)).containsExactly(
                    "MDM_STD_ADMIN=search,mapSave,targetAdd,targetRemove,mapSaveBatch,mapCancel|search,mapSave,targetAdd,targetRemove,mapSaveBatch,mapCancel|-",
                    "MDM_STEWARD=search,mapSearch,dictSearch,tokenSim,targetSearch|search|-");
        } finally {
            removeLgcColMng();
            runSeed();
        }
    }

    @Test
    @DisplayName("V55 — 관리자가 고친 퍼미션은 옛 이름 2개만 새 이름으로 바꾸고, 편집(mapSave)·조회(candSearch)를 가진 역할에만 새 동작을 더한다")
    void v55OnEditedGrants() throws IOException {
        removeLgcColMng();
        try {
            runScript(V53);
            runScript(V54);
            jdbc.update("UPDATE TB_MCM_SEC_OBJ SET BTN_PERM = 'search,registerAlias,cancelAlias,zzLocal' WHERE OBJECT_ID = 'lgcColMng'");
            jdbc.update("UPDATE TB_MCM_SEC_ROLE_PERM SET BTN_PERM = 'search,candSearch', AI_PERM = 'search' WHERE ROLE_ID = 'MDM_STEWARD' AND OBJECT_ID = 'lgcColMng'");
            jdbc.update("UPDATE TB_MCM_SEC_ROLE_PERM SET BTN_PERM = 'registerAlias,mapSave,cancelAlias', AI_PERM = 'search,registerAlias' WHERE ROLE_ID = 'MDM_STD_ADMIN' AND OBJECT_ID = 'lgcColMng'");
            runScript(V55);
            runScript(V55);
            assertThat(jdbc.queryForObject("SELECT BTN_PERM FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'lgcColMng'", String.class))
                    .isEqualTo("search,candAliasQuick,candAliasCancel,zzLocal,candAdd,candCollect,candRelease,compoundAdd");
            assertThat(jdbc.queryForList(GRANT_SQL, String.class)).containsExactly(
                    "MDM_STD_ADMIN=candAliasQuick,mapSave,candAliasCancel,candRelease,candCollect,candAdd,compoundAdd|search,candAliasQuick|-",
                    "MDM_STEWARD=search,candSearch,inferStatus|search|-");
        } finally {
            removeLgcColMng();
            runSeed();
        }
    }

    @Test
    @DisplayName("V56 — 관리자가 고친 퍼미션은 바꾸지 않고, 확인 저장(candSave)·조회(candSearch)를 가진 역할에만 candHint·termLookup 을 더한다")
    void v56OnEditedGrants() throws IOException {
        removeLgcColMng();
        try {
            runScript(V53);
            runScript(V54);
            runScript(V55);
            jdbc.update("UPDATE TB_MCM_SEC_OBJ SET BTN_PERM = 'search,zzLocal' WHERE OBJECT_ID = 'lgcColMng'");
            jdbc.update("UPDATE TB_MCM_SEC_ROLE_PERM SET BTN_PERM = 'search,candSearch,candSave', AI_PERM = 'search' WHERE ROLE_ID = 'MDM_STEWARD' AND OBJECT_ID = 'lgcColMng'");
            jdbc.update("UPDATE TB_MCM_SEC_ROLE_PERM SET BTN_PERM = 'candSave,mapSave', AI_PERM = 'candSearch' WHERE ROLE_ID = 'MDM_STD_ADMIN' AND OBJECT_ID = 'lgcColMng'");
            runScript(V56);
            runScript(V56);
            assertThat(jdbc.queryForObject("SELECT BTN_PERM FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'lgcColMng'", String.class))
                    .isEqualTo("search,zzLocal,candHint,termLookup");
            assertThat(jdbc.queryForList(GRANT_SQL, String.class)).containsExactly(
                    "MDM_STD_ADMIN=candSave,mapSave,candHint|candSearch,termLookup|-",
                    "MDM_STEWARD=search,candSearch,candSave,candHint,termLookup|search|-");
            // V57 — 확인 저장(candSave)을 가진 역할에만 candSplit
            runScript(V57);
            runScript(V57);
            assertThat(jdbc.queryForObject("SELECT BTN_PERM FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'lgcColMng'", String.class))
                    .isEqualTo("search,zzLocal,candHint,termLookup,candSplit");
            assertThat(jdbc.queryForList(GRANT_SQL, String.class)).containsExactly(
                    "MDM_STD_ADMIN=candSave,mapSave,candHint,candSplit|candSearch,termLookup|-",
                    "MDM_STEWARD=search,candSearch,candSave,candHint,termLookup,candSplit|search|-");
            // V58 — 확인 저장(candSave)을 가진 역할에만 candRename·wordCut
            runScript(V58);
            runScript(V58);
            assertThat(jdbc.queryForObject("SELECT BTN_PERM FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'lgcColMng'", String.class))
                    .isEqualTo("search,zzLocal,candHint,termLookup,candSplit,candRename,wordCut");
            assertThat(jdbc.queryForList(GRANT_SQL, String.class)).containsExactly(
                    "MDM_STD_ADMIN=candSave,mapSave,candHint,candSplit,candRename,wordCut|candSearch,termLookup|-",
                    "MDM_STEWARD=search,candSearch,candSave,candHint,termLookup,candSplit,candRename,wordCut|search|-");
            // V59 — 목록 조회(candSearch)를 가진 역할에만 cleanSuggest
            runScript(V59);
            runScript(V59);
            assertThat(jdbc.queryForObject("SELECT BTN_PERM FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'lgcColMng'", String.class))
                    .isEqualTo("search,zzLocal,candHint,termLookup,candSplit,candRename,wordCut,cleanSuggest");
            assertThat(jdbc.queryForList(GRANT_SQL, String.class)).containsExactly(
                    "MDM_STD_ADMIN=candSave,mapSave,candHint,candSplit,candRename,wordCut|candSearch,termLookup,cleanSuggest|-",
                    "MDM_STEWARD=search,candSearch,candSave,candHint,termLookup,candSplit,candRename,wordCut,cleanSuggest|search|-");
            // V60 — 반려(candReject, 편집)를 가진 역할에만 candDelete(담당자 제외)
            jdbc.update("UPDATE TB_MCM_SEC_ROLE_PERM SET BTN_PERM = BTN_PERM || ',candReject', AI_PERM = AI_PERM || ',candReject' WHERE ROLE_ID = 'MDM_STD_ADMIN' AND OBJECT_ID = 'lgcColMng'");
            runScript(V60);
            runScript(V60);
            assertThat(jdbc.queryForObject("SELECT BTN_PERM FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'lgcColMng'", String.class))
                    .isEqualTo("search,zzLocal,candHint,termLookup,candSplit,candRename,wordCut,cleanSuggest,candDelete");
            assertThat(jdbc.queryForList(GRANT_SQL, String.class)).containsExactly(
                    "MDM_STD_ADMIN=candSave,mapSave,candHint,candSplit,candRename,wordCut,candReject,candDelete|candSearch,termLookup,cleanSuggest,candReject,candDelete|-",
                    "MDM_STEWARD=search,candSearch,candSave,candHint,termLookup,candSplit,candRename,wordCut,cleanSuggest|search|-");
        } finally {
            removeLgcColMng();
            runSeed();
        }
    }

    @Test
    @DisplayName("V53 — 컬럼 사전 MENU_SEQ 를 운영에서 바꿨어도 그 값을 따라 바로 다음에 놓인다")
    void v53FollowsColumnMngSeq() throws IOException {
        removeLgcColMng();
        jdbc.update("UPDATE TB_MCM_SEC_MENU SET MENU_SEQ = '00000007' WHERE MENU_ID = 'columnMng'");
        try {
            runScript(V53);
            assertThat(jdbc.queryForObject("SELECT MENU_SEQ FROM TB_MCM_SEC_MENU WHERE MENU_ID = 'lgcColMng'", String.class))
                    .isEqualTo("00000007");
        } finally {
            jdbc.update("UPDATE TB_MCM_SEC_MENU SET MENU_SEQ = '00000004' WHERE MENU_ID = 'columnMng'");
            removeLgcColMng();
            runSeed();
        }
    }

    @Test
    @DisplayName("V53 — dma 폴더가 없는 DB(새 DB 의 Flyway 시점)에는 아무 것도 넣지 않는다")
    void v53OnEmptyDb() throws IOException {
        removeLgcColMng();
        jdbc.update("UPDATE TB_MCM_SEC_MENU_FLD SET MENU_ID = 'dmaTmp' WHERE MENU_ID = 'dma'");
        try {
            runScript(V53);
            assertThat(count("TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'lgcColMng'")).isZero();
            assertThat(count("TB_MCM_SEC_MENU WHERE MENU_ID = 'lgcColMng'")).isZero();
            assertThat(count("TB_MCM_SEC_ROLE_PERM WHERE OBJECT_ID = 'lgcColMng'")).isZero();
        } finally {
            jdbc.update("UPDATE TB_MCM_SEC_MENU_FLD SET MENU_ID = 'dma' WHERE MENU_ID = 'dmaTmp'");
            runSeed();
        }
    }

    // ── 필터(실제 권한 캐시) ───────────────────────────────────

    @Test
    @DisplayName("담당자 → 조회·확인 저장(사람 힌트 포함) 통과, 편집·LLM 403")
    void stewardCanViewAndConfirmSaveOnly() throws Exception {
        assertThat(verdict(STEWARD_USER, List.of("search", "tables", "candView", "mapSearch", "dictSearch", "tokenSim", "targetSearch", "candSave",
                "inferStatus", "candHint", "candSplit", "candRename", "wordCut", "termLookup", "cleanSuggest", "upload", "candRegister", "candDelete", "candAliasQuick", "mapSave", "mapCancel", "mapSaveBatch", "targetAdd", "targetRemove",
                "inferStart")))
                .isEqualTo("search=200 tables=200 candView=200 mapSearch=200 dictSearch=200 tokenSim=200 targetSearch=200 candSave=200"
                        + " inferStatus=200 candHint=200 candSplit=200 candRename=200 wordCut=200 termLookup=200 cleanSuggest=200 upload=403 candRegister=403 candDelete=403 candAliasQuick=403 mapSave=403 mapCancel=403 mapSaveBatch=403 targetAdd=403 targetRemove=403 inferStart=403");
    }

    @Test
    @DisplayName("표준 관리자 → 편집·LLM 통과, 카탈로그 밖 동작(save)은 403")
    void adminCanEditAndRunLlm() throws Exception {
        assertThat(verdict(ADMIN_USER, List.of("search", "candSave", "upload", "split", "candAliasQuick", "candCollect", "domainDraft", "dictSearch", "mapSave", "candDelete",
                "mapSaveBatch", "mapCancel", "targetAdd", "targetRemove", "inferStart", "inferStop", "save")))
                .isEqualTo("search=200 candSave=200 upload=200 split=200 candAliasQuick=200 candCollect=200 domainDraft=200 dictSearch=200 mapSave=200 candDelete=200"
                        + " mapSaveBatch=200 mapCancel=200 targetAdd=200 targetRemove=200 inferStart=200 inferStop=200 save=403");
    }

    // ── 도우미 ─────────────────────────────────────────────────

    /** 두 URL 모양(FE · BFF→BE)의 판정이 같은지 보고 한 줄로 낸다. */
    private String verdict(String userId, List<String> actions) throws Exception {
        StringBuilder sb = new StringBuilder();
        for (String action : actions) {
            Set<Integer> st = new TreeSet<>();
            for (String path : List.of("/api/mdm/oasis/lgcColMng/" + action, "/oasis/lgcColMng/" + action)) {
                SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(userId, null, List.of()));
                when(securityIdentity.currentUserId()).thenReturn(userId);
                MockHttpServletRequest request = new MockHttpServletRequest("POST", path);
                MockHttpServletResponse response = new MockHttpServletResponse();
                MockFilterChain chain = new MockFilterChain();
                new EndpointPermissionFilter(permCache, securityIdentity, "mdm", false).doFilter(request, response, chain);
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

    private static void removeLgcColMng() {
        jdbc.update("DELETE FROM TB_MCM_SEC_ROLE_PERM WHERE OBJECT_ID = 'lgcColMng'");
        jdbc.update("DELETE FROM TB_MCM_SEC_MENU WHERE MENU_ID = 'lgcColMng'");
        jdbc.update("DELETE FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'lgcColMng'");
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
