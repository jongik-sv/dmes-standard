/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: commPermBench 11 action 끝에서 끝 시험 — OASIS 실제 경로(BPMN → commPermBenchService) + Oracle 시험 PDB(네이티브 SQL 실행 포함)
 * 수정: 2026-11-30 role-dedup-p1 R7 — searchObjRoles(commPermBenchObjRolesService) 시험 추가
 * 수정: 2026-11-30 role-dedup-p3 P3 — searchMergePlan·searchSplitPlan(commPermBenchCleanService)·V32 시험 추가
 */
package com.dongkuk.dmes.mcm.csa.commPermBench;

import com.dongkuk.dmes.mcm.dept.DeptLookup;
import com.dongkuk.dmes.mcm.dept.Depts;
import com.dongkuk.dmes.cactus.oasis.CactusRequestConverter;
import com.dongkuk.dmes.cactus.oasis.CactusResponseConverter;
import com.dongkuk.dmes.cactus.oasis.OasisAutoConfiguration;
import com.dongkuk.dmes.cactus.oasis.OasisProperties;
import com.dongkuk.dmes.cactus.oasis.OasisServiceExecutor;
import com.dongkuk.dmes.cactus.tx.CactusTxProperties;
import com.dongkuk.dmes.cactus.web.request.CactusRequest;
import com.dongkuk.dmes.cactus.web.request.GridData;
import com.dongkuk.dmes.cactus.web.request.RequestMeta;
import com.dongkuk.dmes.cactus.web.response.CactusResponse;
import com.dongkuk.dmes.cactus.web.response.GridResult;
import com.dongkuk.dmes.mcm.adapter.McmBusinessErrorTranslator;
import com.dongkuk.dmes.mcm.common.security.SecurityIdentity;
import com.dongkuk.dmes.mcm.csa.commObjMng.query.CommObjMngQuery;
import com.dongkuk.dmes.mcm.csa.commPermBench.service.PermBenchMenuCache;
import com.dongkuk.dmes.mcm.init.seed.McmMenuSeeder;
import com.dongkuk.dmes.mcm.init.seed.SeedSupport;
import com.dongkuk.dmes.mcm.repository.SecObjRepository;
import com.dongkuk.dmes.mcm.repository.SecPermDraftRepository;
import com.dongkuk.dmes.mcm.repository.SecPermHisDtlRepository;
import com.dongkuk.dmes.mcm.repository.SecPermHisRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleGroupRepository;
import com.dongkuk.dmes.mcm.repository.SecRolePermRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleRepository;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.repository.SecUserRepository;
import com.dongkuk.dmes.mcm.testdb.McmOraTestDb;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.jpa.HibernatePersistenceProvider;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.parallel.Execution;
import org.junit.jupiter.api.parallel.ExecutionMode;
import org.springframework.core.io.ClassPathResource;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.FilterType;
import org.springframework.context.annotation.Import;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.orm.jpa.SharedEntityManagerCreator;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * commPermBench(권한 작업대) 11 action 을 OASIS 실제 경로로 부르는 끝에서 끝 시험.
 *
 * <p>조립은 {@code MenuCatalogOasisSaveIntegrationTest} 와 같다: {@link OasisAutoConfiguration#serviceStarter}(transactional +
 * multi-tx, 기본 매니저 {@code txBiz} = JPA) → {@link OasisServiceExecutor} → 실제 {@code services/csa/commPermBench/commPermBench.bpmn}
 * → {@code commPermBenchService}. 응답 변환기에는 운영처럼 {@link McmBusinessErrorTranslator} 를 넣어 mcm-core 업무 예외가
 * {@code meta.success=false}·{@code meta.message="CODE: 상세"} 로 나가는지 본다.
 * 빈은 운영 그대로 컴포넌트 스캔한다 — {@code csa.commPermBench}(서비스·저장소) + {@code csa.commPerm}(SysadminGuard)
 * + {@code security.perm}(V2 로더·계산기·설명 서비스).
 *
 * <p>DB 는 Oracle 시험 PDB(Flyway 기준선 + V20·V21). 이 시험이 CommPermBenchQueryRepository·PermScopeRowRepository·
 * PermHistoryRepository·PermApplyRepository·PermDraftRowLockRepository·PermImpactNameRepository 의 네이티브 SQL 을 실제로 돌린다.
 * 권한 작업대 OBJECT·메뉴는 c4 시더({@link McmMenuSeeder#seedPermBenchMenu()})로 넣는다.
 *
 * <p>응답 모양: grid 하나인 action = {@code grids.<grid>.rows}, grid 여럿인 action = {@code data.result.<grid>}.
 *
 * <p>시험 자료: admin(SYSADMIN, 그룹 G_ADMIN) · u1(사용 중, 그룹 G_VIEW) · u_off(사용 안 함, 그룹 G_VIEW).
 * G_VIEW → R_VIEW. R_VIEW 퍼미션 = commPermBench(searchBench,explain) · objA(search). 메뉴 = 공통관리(mcm) › 권한관리(cmc) ›
 * 권한 작업대(commPermBench) · 화면A(objA).
 */
@Execution(ExecutionMode.SAME_THREAD)
class CommPermBenchOasisServiceTest {

    private static final String SVC = "commPermBench";

    /** 부서 대역의 목록(MDM 마스터 코드 DEPT 흉내). */
    static final List<Depts.Dept> DEPTS = new java.util.concurrent.CopyOnWriteArrayList<>();

    private static AnnotationConfigApplicationContext ctx;
    private static OasisServiceExecutor executor;
    private static TransactionTemplate tx;
    private static JdbcTemplate jdbc;

    @BeforeAll
    static void startContext() {
        McmOraTestDb.resetSchemas();
        ctx = new AnnotationConfigApplicationContext(Config.class);
        executor = new OasisServiceExecutor(starter(), ctx, new CactusRequestConverter(),
                new CactusResponseConverter(List.of(new McmBusinessErrorTranslator())));
        tx = new TransactionTemplate(ctx.getBean("transactionManager", PlatformTransactionManager.class));
        jdbc = new JdbcTemplate(ctx.getBean(DataSource.class));
    }

    @AfterAll
    static void stopContext() {
        if (ctx != null) {
            ctx.close();
        }
    }

    @BeforeEach
    void seed() {
        TestIdentity.user = "admin";
        for (String t : List.of("TB_MCM_SEC_PERM_HIS_DTL", "TB_MCM_SEC_PERM_HIS", "TB_MCM_SEC_PERM_DRAFT",
                "TB_MCM_SEC_ROLE_PERM", "TB_MCM_SEC_ROLE_MAPPING", "TB_MCM_SEC_USER_MAPPING", "TB_MCM_SEC_ROLEGROUP_MAPPING",
                "TB_MCM_SEC_USER_TEAM", "TB_MCM_SEC_DEPT_ROLEGROUP",
                "TB_MCM_SEC_MENU", "TB_MCM_SEC_MENU_FLD", "TB_MCM_SEC_OBJ", "TB_MCM_SEC_ROLE", "TB_MCM_SEC_ROLEGROUP",
                "TB_MCM_SEC_USER", "TB_MCM_SEC_TEAM_LOCK")) {
            jdbc.update("DELETE FROM " + t);
        }
        DEPTS.clear();
        DEPTS.add(new Depts.Dept("D1", "생산팀", null, null)); // 부서 = MDM 마스터 코드 DEPT 대역(Config.deptLookup)
        user("admin", "관리자", "Y");
        user("u1", "홍길동", "Y");
        user("u_off", "퇴사자", "N");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE (ROLE_ID, ROLE_NM, USE_TP) VALUES ('SYSADMIN', '시스템 관리자', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE (ROLE_ID, ROLE_NM, USE_TP) VALUES ('R_VIEW', '조회 역할', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLEGROUP (ROLE_GROUP_ID, ROLE_GROUP_NM, USE_TP) VALUES ('G_ADMIN', '관리 그룹', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLEGROUP (ROLE_GROUP_ID, ROLE_GROUP_NM, USE_TP) VALUES ('G_VIEW', '조회 그룹', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLEGROUP_MAPPING (ROLE_GROUP_ID, ROLE_ID) VALUES ('G_ADMIN', 'SYSADMIN')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLEGROUP_MAPPING (ROLE_GROUP_ID, ROLE_ID) VALUES ('G_VIEW', 'R_VIEW')");
        jdbc.update("INSERT INTO TB_MCM_SEC_USER_MAPPING (USER_ID, ROLE_GROUP_ID) VALUES ('admin', 'G_ADMIN')");
        jdbc.update("INSERT INTO TB_MCM_SEC_USER_MAPPING (USER_ID, ROLE_GROUP_ID) VALUES ('u1', 'G_VIEW')");
        jdbc.update("INSERT INTO TB_MCM_SEC_USER_MAPPING (USER_ID, ROLE_GROUP_ID) VALUES ('u_off', 'G_VIEW')");
        jdbc.update("INSERT INTO TB_MCM_SEC_MENU_FLD (MENU_ID, MENU_SEQ, MENU_NM, PARENT_MENU_ID, USE_TP, MENU_VIEW_YN)"
                + " VALUES ('mcm', '1', '공통관리', NULL, 'Y', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_MENU_FLD (MENU_ID, MENU_SEQ, MENU_NM, PARENT_MENU_ID, USE_TP, MENU_VIEW_YN)"
                + " VALUES ('cmc', '1', '권한관리', 'mcm', 'Y', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_OBJ (OBJECT_ID, OBJECT_NM, SYSTEM_CODE, USE_TP, BTN_PERM, POPUP_PERM)"
                + " VALUES ('objA', '화면A', 'mcm', 'Y', 'search,save,excelDown', NULL)");
        jdbc.update("INSERT INTO TB_MCM_SEC_MENU (MENU_ID, MENU_SEQ, MENU_NM, MENU_TP, OBJECT_ID, USE_TP, MENU_VIEW_YN, PARENT_MENU_ID)"
                + " VALUES ('M_A', '002', '화면A', 'WEB', 'objA', 'Y', 'Y', 'cmc')");
        // c4 시더 — 권한 작업대 OBJECT(BTN_PERM = 17 action) + 메뉴 leaf(cmc/commPermBench) + 옛 SYSADMIN 매핑
        tx.executeWithoutResult(s -> new McmMenuSeeder(new SeedSupport(
                SharedEntityManagerCreator.createSharedEntityManager(ctx.getBean(EntityManagerFactory.class))))
                .seedPermBenchMenu());
        // 시더는 START_ACTIVE_DATE = SYSTIMESTAMP(DB 시계)이고 계산기는 JVM 시계로 판정한다 — DB 시계가 조금이라도 앞서면
        // 막 넣은 오브젝트가 「아직 시작 전」(OBJ_UNUSED)이 된다. 시험은 지난 날짜로 고정한다.
        jdbc.update("UPDATE TB_MCM_SEC_OBJ SET START_ACTIVE_DATE = TIMESTAMP '2026-01-01 00:00:00' WHERE OBJECT_ID = 'commPermBench'");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM) VALUES ('R_VIEW', 'commPermBench', 'searchBench,explain')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM) VALUES ('R_VIEW', 'objA', 'search')");
        // 메뉴·오브젝트를 JDBC 로 바로 넣어 이벤트가 없다 — 작업대 메뉴 캐시(m25 F2)를 비워 앞 시험의 목록이 남지 않게 한다
        ctx.getBean(PermBenchMenuCache.class).invalidate();
    }

    // ── 1단계 ─────────────────────────────────────────────────────────

    @Test
    @DisplayName("searchBench — data.result 에 users·groups·roles·userGroups·groupRoles·me, 그룹으로 좁히기, SYSADMIN 이면 ME_SYSADMIN=Y")
    void searchBench() {
        CactusResponse res = ok(call("searchBench", Map.of(), Map.of()));
        Map<String, Object> result = result(res);
        assertThat(result.keySet()).containsExactly("users", "groups", "roles", "userGroups", "groupRoles", "me");
        assertThat(rows(result, "users")).extracting(r -> r.get("USER_ID")).containsExactly("admin", "u1", "u_off");
        assertThat(rows(result, "users").get(1)).containsEntry("USER_NM", "홍길동").containsEntry("DEPT_NM", "생산팀");
        assertThat(rowWith(rows(result, "groups"), "ROLE_GROUP_ID", "G_VIEW")).satisfies(x -> assertNum(x, "USER_CNT", 2));
        assertThat(rowWith(rows(result, "roles"), "ROLE_ID", "R_VIEW"))
                .satisfies(x -> assertNum(x, "GROUP_CNT", 1)).satisfies(x -> assertNum(x, "USER_CNT", 2)).satisfies(x -> assertNum(x, "PERM_CNT", 2));
        assertThat(rows(result, "groupRoles")).hasSize(2);
        assertThat(rows(result, "me")).containsExactly(Map.of("ME_SYSADMIN", "Y"));
        // V31 — 역할 종류 기본값, 퍼미션 두 화면이 같은 폴더(cmc)
        assertThat(rowWith(rows(result, "roles"), "ROLE_ID", "R_VIEW"))
                .containsEntry("ROLE_KIND_TP", "B").satisfies(x -> assertNum(x, "FOLDER_CNT", 1));

        // V31 — 소속 종료일·사유는 DB 값 그대로(날짜 칸은 yyyy-MM-dd)
        jdbc.update("UPDATE TB_MCM_SEC_USER_MAPPING SET END_ACTIVE_DATE = TIMESTAMP '2099-12-31 00:00:00', PERIOD_RSN = '팀 이동'"
                + " WHERE USER_ID = 'u1' AND ROLE_GROUP_ID = 'G_VIEW'");
        Map<String, Object> narrowed = result(ok(call("searchBench", Map.of("roleGroupId", "G_VIEW", "userQ", "홍"), Map.of())));
        assertThat(rows(narrowed, "users")).extracting(r -> r.get("USER_ID")).containsExactly("u1");
        assertThat(rows(narrowed, "userGroups")).singleElement().satisfies(x -> assertThat(x)
                .containsEntry("USER_ID", "u1").containsEntry("ROLE_GROUP_ID", "G_VIEW")
                .containsEntry("START_ACTIVE_DATE", null).containsEntry("END_ACTIVE_DATE", "2099-12-31")
                .containsEntry("PERIOD_RSN", "팀 이동"));

        TestIdentity.user = "u1";
        assertThat(rows(result(ok(call("searchBench", Map.of(), Map.of()))), "me")).containsExactly(Map.of("ME_SYSADMIN", "N"));
    }

    @Test
    @DisplayName("searchMenuTree — grids.menus.rows: 사람 기준·역할 기준 CUR, 사용 안 함 사용자 NO_ROLE, OBJ_USE_TP·메뉴 셋 칸, menuTp 입력")
    void searchMenuTree() {
        List<Map<String, Object>> byUser = grid(ok(call("searchMenuTree", Map.of("userId", "u1", "source", "CUR"), Map.of())), "menus");
        assertThat(byUser).extracting(r -> r.get("MENU_ID")).contains("mcm", "cmc", "commPermBench", "M_A");
        assertThat(rowWith(byUser, "MENU_ID", "commPermBench")).containsEntry("VISIBLE", "Y").containsEntry("REASON", null)
                .containsEntry("OBJ_USE_TP", "Y");
        assertThat(rowWith(byUser, "MENU_ID", "cmc")).containsEntry("VISIBLE", "Y").containsEntry("OBJ_USE_TP", null);
        assertThat(new ArrayList<>(byUser.get(0).keySet())).containsExactly(
                "MENU_ID", "PARENT_MENU_ID", "MENU_NM", "OBJECT_ID", "SORT_SEQ", "SHOW_TP", "USE_TP", "VISIBLE", "REASON", "OBJ_USE_TP",
                "MENU_TP", "MENU_CNT", "MENU_PLACES", "MENU_DESC");
        // 2026-11-29 m23 — params.menuTp 가 DTO 로 넘어간다: 화면 줄은 모두 WEB 이라 MOBIL 이면 빈 트리, WEB 이면 같은 줄
        assertThat(grid(ok(call("searchMenuTree", Map.of("userId", "u1", "menuTp", "MOBIL"), Map.of())), "menus")).isEmpty();
        assertThat(grid(ok(call("searchMenuTree", Map.of("userId", "u1", "menuTp", "WEB"), Map.of())), "menus")).hasSameSizeAs(byUser);
        assertThat(rowWith(byUser, "MENU_ID", "commPermBench")).containsEntry("MENU_TP", "WEB").containsEntry("MENU_CNT", 1);

        List<Map<String, Object>> byRole = grid(ok(call("searchMenuTree", Map.of("roleId", "R_VIEW"), Map.of())), "menus");
        assertThat(rowWith(byRole, "MENU_ID", "M_A")).containsEntry("VISIBLE", "Y");

        List<Map<String, Object>> off = grid(ok(call("searchMenuTree", Map.of("userId", "u_off"), Map.of())), "menus");
        assertThat(off).allSatisfy(r -> assertThat(r).containsEntry("VISIBLE", "N").containsEntry("REASON", "NO_ROLE"));
    }

    @Test
    @DisplayName("searchMenuTree·searchRolePerm·explain DRAFT — 저장된 초안(ROLE_OBJ DEL)이 겹친다, CUR 은 그대로")
    void draftSource() {
        ok(call("saveDraft", Map.of(), Map.of("changes", List.of(change("ROLE_OBJ", "R_VIEW", "objA", "DEL", null)))));

        List<Map<String, Object>> cur = grid(ok(call("searchMenuTree", Map.of("userId", "u1", "source", "CUR"), Map.of())), "menus");
        List<Map<String, Object>> draft = grid(ok(call("searchMenuTree", Map.of("userId", "u1", "source", "DRAFT"), Map.of())), "menus");
        assertThat(rowWith(cur, "MENU_ID", "M_A")).containsEntry("VISIBLE", "Y");
        assertThat(rowWith(draft, "MENU_ID", "M_A")).containsEntry("VISIBLE", "N").containsEntry("REASON", "NO_PERM");

        List<Map<String, Object>> roleDraft = grid(ok(call("searchMenuTree", Map.of("roleId", "R_VIEW", "source", "DRAFT"), Map.of())), "menus");
        assertThat(rowWith(roleDraft, "MENU_ID", "M_A")).containsEntry("VISIBLE", "N");

        List<Map<String, Object>> perms = grid(ok(call("searchRolePerm",
                Map.of("roleId", "R_VIEW", "menuFolderId", "cmc", "source", "DRAFT"), Map.of())), "perms");
        assertThat(rowWith(perms, "OBJECT_ID", "objA")).containsEntry("BTN_PERM", null);

        Map<String, Object> ex = result(ok(call("explain", Map.of("userId", "u1", "objectId", "objA", "source", "DRAFT"), Map.of())));
        assertThat(rows(ex, "buttons")).allSatisfy(b -> assertThat(b).containsEntry("GRANTED", "N"));
        assertThat(rows(ex, "paths")).isEmpty();
    }

    @Test
    @DisplayName("explain — data.result.buttons·paths: 켠 버튼 PERM·잠긴 버튼 NO_PERM, 길 G_VIEW→R_VIEW, 빠진 objectId 는 PERM_REQUIRED")
    void explain() {
        Map<String, Object> result = result(ok(call("explain", Map.of("userId", "u1", "objectId", "commPermBench"), Map.of())));
        List<Map<String, Object>> buttons = rows(result, "buttons");
        assertThat(rowWith(buttons, "CODE", "searchBench")).containsEntry("KIND", "BTN").containsEntry("ALLOWED", "Y")
                .containsEntry("GRANTED", "Y").containsEntry("REASON", "PERM").containsEntry("ROLES", "R_VIEW").containsEntry("GROUPS", "G_VIEW");
        assertThat(rowWith(buttons, "CODE", "apply")).containsEntry("GRANTED", "N").containsEntry("REASON", "NO_PERM");
        assertThat(rows(result, "paths")).singleElement().satisfies(p -> assertThat(p)
                .containsEntry("ROLE_GROUP_ID", "G_VIEW").containsEntry("ROLE_ID", "R_VIEW")
                .containsEntry("BTN_PERM", "searchBench,explain").containsEntry("POPUP_PERM", null));

        CactusResponse bad = call("explain", Map.of("userId", "u1"), Map.of());
        assertError(bad, "PERM_REQUIRED:");
    }

    @Test
    @DisplayName("searchRolePerm — grids.perms.rows: 폴더 아래 오브젝트 전부, MENU_PATH, OBJ_READ_PERM(readPreset), 없는 역할 PERM_BAD_VALUE")
    void searchRolePerm() {
        List<Map<String, Object>> perms = grid(ok(call("searchRolePerm", Map.of("roleId", "R_VIEW", "menuFolderId", "cmc"), Map.of())), "perms");
        assertThat(perms).extracting(r -> r.get("OBJECT_ID")).containsExactlyInAnyOrder("commPermBench", "objA");
        Map<String, Object> bench = rowWith(perms, "OBJECT_ID", "commPermBench");
        assertThat(bench).containsEntry("OBJECT_NM", "권한 작업대").containsEntry("MENU_PATH", "공통관리 › 권한관리 › 권한 작업대")
                .containsEntry("BTN_PERM", "searchBench,explain");
        assertThat(String.valueOf(bench.get("OBJ_BTN_PERM")).split(",")).hasSize(17).contains("apply", "searchUserTeams", "searchHistoryDtl", "searchObjRoles", "searchRoleSimilar", "searchRoleCompare",
                "searchMergePlan", "searchSplitPlan");
        assertThat(String.valueOf(bench.get("OBJ_READ_PERM")).split(","))
                .containsExactlyInAnyOrder("explain", "searchBench", "searchHistory", "searchHistoryDtl", "searchMenuTree", "searchRolePerm",
                        "searchObjRoles", "searchRoleSimilar", "searchRoleCompare", "searchMergePlan", "searchSplitPlan", "searchUserTeams");
        assertThat(rowWith(perms, "OBJECT_ID", "objA")).containsEntry("BTN_PERM", "search").containsEntry("OBJ_READ_PERM", "search");

        assertError(call("searchRolePerm", Map.of("roleId", "R_NONE"), Map.of()), "PERM_BAD_VALUE:");
    }

    @Test
    @DisplayName("searchRolePerm roleIds(2026-11-29 m25 F1) — params 쉼표 글로 역할 여럿, 줄 = 역할마다 따로 부른 줄을 요청 순서로 이은 것, 하나라도 없는 역할이면 PERM_BAD_VALUE")
    void searchRolePermBatch() {
        List<Map<String, Object>> view = grid(ok(call("searchRolePerm", Map.of("roleId", "R_VIEW"), Map.of())), "perms");
        List<Map<String, Object>> admin = grid(ok(call("searchRolePerm", Map.of("roleId", "SYSADMIN"), Map.of())), "perms");
        List<Map<String, Object>> both = grid(ok(call("searchRolePerm", Map.of("roleIds", "SYSADMIN, R_VIEW"), Map.of())), "perms");
        List<Map<String, Object>> expected = new ArrayList<>(admin);
        expected.addAll(view);
        assertThat(both).isEqualTo(expected);
        assertThat(view).isNotEmpty().allSatisfy(r -> assertThat(r).containsEntry("ROLE_ID", "R_VIEW"));

        assertError(call("searchRolePerm", Map.of("roleIds", "R_VIEW,R_NONE"), Map.of()), "PERM_BAD_VALUE:");
        assertError(call("searchRolePerm", Map.of("roleIds", " , "), Map.of()), "PERM_REQUIRED:");
    }

    // ── 2단계 ─────────────────────────────────────────────────────────

    @Test
    @DisplayName("loadDraft·saveDraft(grids.changes.rows)·discardDraft — grids.draft.rows 한 줄, 오브젝트 밖 값은 PERM_NOT_IN_OBJ")
    void draftLifecycle() {
        assertThat(grid(ok(call("loadDraft", Map.of(), Map.of())), "draft").get(0)).satisfies(x -> assertNum(x, "CHANGE_CNT", 0));

        List<Map<String, Object>> saved = grid(ok(call("saveDraft", Map.of(),
                Map.of("changes", List.of(change("ROLE_OBJ", "R_VIEW", "objA", "UPD", "search,save"))))), "draft");
        assertThat(saved).singleElement().satisfies(r -> assertThat(r).satisfies(x -> assertNum(x, "CHANGE_CNT", 1)));
        assertThat(String.valueOf(saved.get(0).get("CHANGES_JSON"))).contains("ROLE_OBJ", "search,save");
        assertThat(grid(ok(call("loadDraft", Map.of(), Map.of())), "draft").get(0)).satisfies(x -> assertNum(x, "CHANGE_CNT", 1));

        assertError(call("saveDraft", Map.of(), Map.of("changes", List.of(change("ROLE_OBJ", "R_VIEW", "objA", "UPD", "delete")))),
                "PERM_NOT_IN_OBJ:");

        ok(call("discardDraft", Map.of(), Map.of()));
        assertThat(grid(ok(call("loadDraft", Map.of(), Map.of())), "draft").get(0)).satisfies(x -> assertNum(x, "CHANGE_CNT", 0));
    }

    @Test
    @DisplayName("impact — data.result.summary·impacts: 그룹에서 u1 을 빼면 잃는 사람 1(사용 안 함 u_off 는 영향 없음)")
    void impact() {
        ok(call("saveDraft", Map.of(), Map.of("changes", List.of(change("USER_GRP", "u1", "G_VIEW", "DEL", null)))));
        Map<String, Object> result = result(ok(call("impact", Map.of(), Map.of())));
        assertThat(rows(result, "summary")).singleElement().satisfies(r -> assertThat(r)
                .satisfies(x -> assertNum(x, "LOSE_USER_CNT", 1)).satisfies(x -> assertNum(x, "GAIN_USER_CNT", 0)));
        assertThat(rows(result, "impacts")).isNotEmpty().allSatisfy(r -> assertThat(r).containsEntry("USER_ID", "u1"));
    }

    @Test
    @DisplayName("apply — 잃는 사람이 있으면 PERM_NEED_CONFIRM, confirmLoss=Y 면 grids.result.rows 와 DB 반영·초안 삭제, 이력 searchHistory·searchHistoryDtl")
    void applyAndHistory() {
        ok(call("saveDraft", Map.of(), Map.of("changes", List.of(change("USER_GRP", "u1", "G_VIEW", "DEL", null)))));

        assertError(call("apply", Map.of("confirmLoss", "N"), Map.of()), "PERM_NEED_CONFIRM: 1");
        assertThat(count("TB_MCM_SEC_USER_MAPPING WHERE USER_ID = 'u1'")).as("거절이면 쓰지 않는다").isEqualTo(1);

        List<Map<String, Object>> result = grid(ok(call("apply", Map.of("confirmLoss", "Y", "memo", "u1 조회 회수"), Map.of())), "result");
        assertThat(result).singleElement().satisfies(r -> assertThat(r).satisfies(x -> assertNum(x, "CHANGE_CNT", 1)));
        String applyId = String.valueOf(result.get(0).get("APPLY_ID"));
        assertThat(count("TB_MCM_SEC_USER_MAPPING WHERE USER_ID = 'u1'")).isZero();
        assertThat(count("TB_MCM_SEC_PERM_DRAFT")).as("적용하면 초안을 비운다").isZero();

        List<Map<String, Object>> his = grid(ok(call("searchHistory", Map.of("applyUserId", "admin"), Map.of())), "his");
        assertThat(rowWith(his, "APPLY_ID", applyId)).containsEntry("APPLY_USER_ID", "admin").satisfies(x -> assertNum(x, "CHANGE_CNT", 1))
                .satisfies(x -> assertNum(x, "LOSE_USER_CNT", 1)).containsEntry("APPLY_MEMO", "u1 조회 회수");

        List<Map<String, Object>> dtl = grid(ok(call("searchHistoryDtl", Map.of("applyId", applyId), Map.of())), "dtl");
        assertThat(dtl).singleElement().satisfies(r -> assertThat(r).satisfies(x -> assertNum(x, "SEQ_NO", 1)).containsEntry("TARGET_TP", "USER_GRP")
                .containsEntry("KEY1", "u1").containsEntry("KEY2", "G_VIEW").containsEntry("OP_TP", "DEL"));

        assertError(call("apply", Map.of(), Map.of()), "VALIDATION_ERROR:");
    }

    @Test
    @DisplayName("apply — 초안 저장 뒤 같은 범위(역할 R_VIEW 퍼미션)를 다른 경로가 바꾸면 PERM_CONFLICT, 아무것도 쓰지 않는다")
    void applyConflict() {
        ok(call("saveDraft", Map.of(), Map.of("changes", List.of(change("ROLE_OBJ", "R_VIEW", "objA", "UPD", "search,save")))));
        jdbc.update("UPDATE TB_MCM_SEC_ROLE_PERM SET BTN_PERM = 'search,excelDown' WHERE ROLE_ID = 'R_VIEW' AND OBJECT_ID = 'objA'");

        CactusResponse res = call("apply", Map.of("confirmLoss", "Y"), Map.of());
        assertError(res, "PERM_CONFLICT:");
        assertThat(res.getMeta().message()).contains("role:R_VIEW");
        assertThat(jdbc.queryForObject("SELECT BTN_PERM FROM TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = 'R_VIEW' AND OBJECT_ID = 'objA'",
                String.class)).isEqualTo("search,excelDown");
        assertThat(count("TB_MCM_SEC_PERM_HIS")).isZero();
    }

    // ── 역할 중복 방지 2단계 — 새 역할·그룹·소속 기간 ───────────────────

    @Test
    @DisplayName("saveDraft·loadDraft·apply — 평평한 칸(ROLE_NM·END_DATE 등)이 attrs 로 저장되어 다시 읽히고, 새 그룹·역할·기간 소속이 적용된다")
    void draftWithAttrsApplied() {
        String end = LocalDate.now().plusDays(10).toString();
        Map<String, Object> member = change("USER_GRP", "u1", "G_NEW1", "ADD", null);
        member.put("END_DATE", end);
        member.put("PERIOD_RSN", "교대");
        Map<String, Object> role = change("ROLE", "R_NEW1", "", "ADD", null);
        role.put("ROLE_NM", "새 역할");
        role.put("ROLE_DESC", "조회 전용으로 새로 만든 역할");
        Map<String, Object> group = change("ROLEGROUP", "G_NEW1", "", "ADD", null);
        group.put("ROLE_GROUP_NM", "새 그룹");
        ok(call("saveDraft", Map.of(), Map.of("changes", List.of(member, role, group,
                change("GRP_ROLE", "G_NEW1", "R_NEW1", "ADD", null),
                change("ROLE_OBJ", "R_NEW1", "objA", "ADD", "search,excelDown")))));

        assertThat(String.valueOf(grid(ok(call("loadDraft", Map.of(), Map.of())), "draft").get(0).get("CHANGES_JSON")))
                .contains("\"roleNm\":\"새 역할\"", "\"roleGroupNm\":\"새 그룹\"", "\"endDate\":\"" + end + "\"",
                        "\"periodRsn\":\"교대\"");

        List<Map<String, Object>> result = grid(ok(call("apply",
                Map.of("confirmLoss", "Y", "simReason", "시험용 새 역할입니다"), Map.of())), "result");
        assertThat(result).singleElement().satisfies(r -> assertThat(r).satisfies(x -> assertNum(x, "CHANGE_CNT", 5)));
        assertThat(jdbc.queryForObject("SELECT ROLE_NM || '/' || ROLE_KIND_TP FROM TB_MCM_SEC_ROLE WHERE ROLE_ID = 'R_NEW1'",
                String.class)).isEqualTo("새 역할/B");
        assertThat(rows(result(ok(call("searchBench", Map.of("roleGroupId", "G_NEW1"), Map.of()))), "userGroups"))
                .anySatisfy(x -> assertThat(x).containsEntry("ROLE_GROUP_ID", "G_NEW1")
                        .containsEntry("END_ACTIVE_DATE", end).containsEntry("PERIOD_RSN", "교대"));
    }

    // ── 역할 중복 방지 1단계(2026-11-30) ───────────────────────────────

    @Test
    @DisplayName("searchObjRoles — grids.roles.rows: SYSADMIN 맨 위(오브젝트 허용 값, SYSADMIN_YN=Y), 이어서 직무 퍼미션 줄, 빈·없는 objectId PERM_BAD_VALUE")
    void searchObjRoles() {
        List<Map<String, Object>> roles = grid(ok(call("searchObjRoles", Map.of("objectId", "objA"), Map.of())), "roles");
        assertThat(roles).extracting(r -> r.get("ROLE_ID")).containsExactly("SYSADMIN", "R_VIEW");
        assertThat(new ArrayList<>(roles.get(0).keySet())).containsExactly(
                "ROLE_ID", "ROLE_NM", "ROLE_USE_TP", "BTN_PERM", "POPUP_PERM", "SYSADMIN_YN");
        assertThat(roles.get(0)).containsEntry("BTN_PERM", "search,save,excelDown").containsEntry("SYSADMIN_YN", "Y");
        assertThat(roles.get(1)).containsEntry("ROLE_NM", "조회 역할").containsEntry("ROLE_USE_TP", "Y")
                .containsEntry("BTN_PERM", "search").containsEntry("SYSADMIN_YN", "N");

        assertError(call("searchObjRoles", Map.of("objectId", " "), Map.of()), "PERM_BAD_VALUE:");
        assertError(call("searchObjRoles", Map.of("objectId", "objNone"), Map.of()), "PERM_BAD_VALUE:");
    }

    @Test
    @DisplayName("searchRoleSimilar·searchRoleCompare — data.result: 같은 역할 쌍·칩·사용자 없는 역할(생성 30일 미만 제외), roleB 없이 비교")
    void searchRoleSimilarAndCompare() {
        // R_SAME = R_VIEW 와 같은 퍼미션, 그룹 없음. R_NEW = 방금 만든 역할(C_AT = 지금), 퍼미션 없음
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE (ROLE_ID, ROLE_NM, USE_TP) VALUES ('R_SAME', '같은 역할', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE (ROLE_ID, ROLE_NM, USE_TP, C_AT) VALUES ('R_NEW', '새 역할', 'Y', SYSTIMESTAMP)");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM)"
                + " SELECT 'R_SAME', OBJECT_ID, BTN_PERM FROM TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = 'R_VIEW'");

        Map<String, Object> report = result(ok(call("searchRoleSimilar", Map.of(), Map.of())));
        assertThat(report.keySet()).containsExactly(
                "roles", "pairs", "contains", "plus", "noUser", "multiFolder", "groupPlus");
        assertThat(rowWith(rows(report, "roles"), "ROLE_ID", "R_VIEW")).containsEntry("SIM_ROLE_ID", "R_SAME")
                .containsEntry("SAME_YN", "Y").satisfies(x -> assertNum(x, "FOLDER_CNT", 1));
        assertThat(rows(report, "pairs")).singleElement().satisfies(x -> {
            assertThat(x).containsEntry("ROLE_A", "R_SAME").containsEntry("ROLE_B", "R_VIEW");
            assertNum(x, "USER_CNT_B", 2);
        });
        assertThat(rows(report, "noUser")).extracting(r -> r.get("ROLE_ID")).containsExactly("R_SAME");

        Map<String, Object> cmp = result(ok(call("searchRoleCompare", Map.of("roleA", "R_VIEW"), Map.of())));
        assertThat(rows(cmp, "summary")).singleElement()
                .satisfies(x -> assertThat(x).containsEntry("ROLE_B", "R_SAME"));
        assertThat(rows(cmp, "rows")).isNotEmpty().allSatisfy(x -> assertThat(x).containsEntry("SIDE", "BOTH"));
        assertThat(rowWith(rows(cmp, "rows"), "OBJECT_ID", "objA")).containsEntry("OBJECT_NM", "화면A");

        assertError(call("searchRoleCompare", Map.of("roleA", "SYSADMIN"), Map.of()), "PERM_BAD_VALUE:");
    }

    // ── 역할 중복 방지 3단계(2026-11-30) — 합치기·나누기 계획 ─────────────

    @Test
    @DisplayName("searchMergePlan·searchSplitPlan — data.result: B 에만 있는 화면과 늘고 주는 사람 수, 조회/편집·화면별(screenParts) 나누기, 오류 코드")
    void searchMergeAndSplitPlan() {
        // R_B = objA 조회·저장 + commPermBench 기본 조회. G_B → R_B, u2 만 소속
        user("u2", "김철수", "Y");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE (ROLE_ID, ROLE_NM, USE_TP) VALUES ('R_B', 'B 역할', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLEGROUP (ROLE_GROUP_ID, ROLE_GROUP_NM, USE_TP) VALUES ('G_B', 'B 그룹', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLEGROUP_MAPPING (ROLE_GROUP_ID, ROLE_ID) VALUES ('G_B', 'R_B')");
        jdbc.update("INSERT INTO TB_MCM_SEC_USER_MAPPING (USER_ID, ROLE_GROUP_ID) VALUES ('u2', 'G_B')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM) VALUES ('R_B', 'objA', 'search,save')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM) VALUES ('R_B', 'commPermBench', 'searchBench')");

        Map<String, Object> merge = result(ok(call("searchMergePlan", Map.of("keepRoleId", "R_VIEW", "retireRoleId", "R_B"), Map.of())));
        assertThat(merge.keySet()).containsExactly("summary", "groups", "onlyRetire");
        assertThat(rows(merge, "summary")).singleElement().satisfies(x -> {
            assertThat(x).containsEntry("KEEP_ROLE_ID", "R_VIEW").containsEntry("RETIRE_ROLE_ID", "R_B").containsEntry("DATA_PERM_YN", "N");
            assertNum(x, "GROUP_CNT", 1);
            assertNum(x, "KEEP_ONLY_GAIN_USER_CNT", 1);
        });
        assertThat(rows(merge, "groups")).containsExactly(Map.of("ROLE_GROUP_ID", "G_B", "HAS_KEEP_YN", "N", "ROLE_GROUP_NM", "B 그룹"));
        assertThat(rows(merge, "onlyRetire")).singleElement().satisfies(x -> {
            assertThat(x).containsEntry("OBJECT_ID", "objA").containsEntry("OBJECT_NM", "화면A").containsEntry("BTN_PERM", "save")
                    .containsEntry("REGISTER_YN", "N");
            assertThat(String.valueOf(x.get("FOLDER_PATH"))).contains("권한관리");
            assertNum(x, "ADD_GAIN_USER_CNT", 2); // R_VIEW 를 받는 u1·u_off(사용 안 함 사람도 보고서 수처럼 센다)
            assertNum(x, "DROP_LOSE_USER_CNT", 1);
        });

        Map<String, Object> split = result(ok(call("searchSplitPlan", Map.of("roleId", "R_B", "splitTp", "READEDIT"), Map.of())));
        assertThat(split.keySet()).containsExactly("summary", "parts", "partPerms", "screens", "groups");
        assertThat(rows(split, "summary")).singleElement()
                .satisfies(x -> assertThat(x).containsEntry("SPLIT_TP", "READEDIT").containsEntry("BLOCK_CD", null));
        assertThat(rows(split, "parts")).extracting(r -> r.get("SUGGEST_ID")).containsExactly("R_B_VIEW", "R_B_EDIT");
        assertThat(rows(split, "parts")).extracting(r -> r.get("SUGGEST_NM")).containsExactly("B 역할 조회", "B 역할 편집");
        assertThat(rows(split, "screens")).extracting(r -> r.get("OBJECT_ID")).containsExactly("commPermBench", "objA");

        // 화면별 — screenParts 의 쉼표 글이 DTO 로 그대로 넘어간다
        Map<String, Object> byScreen = result(ok(call("searchSplitPlan",
                Map.of("roleId", "R_B", "splitTp", "SCREEN", "screenParts", "objA:0,commPermBench:1"), Map.of())));
        assertThat(rows(byScreen, "summary").get(0)).containsEntry("BLOCK_CD", null);
        assertThat(rows(byScreen, "partPerms")).extracting(r -> r.get("OBJECT_ID")).containsExactly("objA", "commPermBench");

        assertError(call("searchMergePlan", Map.of("keepRoleId", "R_VIEW", "retireRoleId", "SYSADMIN"), Map.of()), "PERM_FORBIDDEN:");
        assertError(call("searchSplitPlan", Map.of("roleId", "R_NONE", "splitTp", "FOLDER"), Map.of()), "PERM_BAD_VALUE:");
    }

    @Test
    @DisplayName("V32 — 이미 채운 DB 의 오브젝트 허용 값과 searchBench 를 가진 직무 퍼미션 줄에 새 action 2개를 한 번만 붙인다")
    void v32AddsActionTokens() throws IOException {
        jdbc.update("UPDATE TB_MCM_SEC_OBJ SET BTN_PERM = 'apply,searchBench' WHERE OBJECT_ID = 'commPermBench'");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE (ROLE_ID, ROLE_NM, USE_TP) VALUES ('R_NOBENCH', '조회 없음', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM) VALUES ('R_NOBENCH', 'commPermBench', 'apply')");

        runScript("db/migration/oracle/mcmapuser/V32__perm_bench_clean_actions.sql");
        runScript("db/migration/oracle/mcmapuser/V32__perm_bench_clean_actions.sql"); // 다시 돌려도 토큰이 겹치지 않는다

        assertThat(jdbc.queryForObject("SELECT BTN_PERM FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'commPermBench'", String.class))
                .isEqualTo("apply,searchBench,searchMergePlan,searchSplitPlan");
        assertThat(rolePerm("R_VIEW")).isEqualTo("searchBench,explain,searchMergePlan,searchSplitPlan");
        assertThat(rolePerm("R_NOBENCH")).isEqualTo("apply");
    }

    // ── 도우미 ─────────────────────────────────────────────────────────

    private static String rolePerm(String roleId) {
        return jdbc.queryForObject("SELECT BTN_PERM FROM TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = ? AND OBJECT_ID = 'commPermBench'",
                String.class, roleId);
    }

    /** DML 만 있는 V 파일 한 개를 문장 단위로 돌린다(주석 줄·COMMIT 은 뺀다 — 접속은 자동 커밋). */
    private static void runScript(String resource) throws IOException {
        String sql = new ClassPathResource(resource).getContentAsString(StandardCharsets.UTF_8).lines()
                .filter(l -> !l.strip().startsWith("--")).collect(Collectors.joining("\n"));
        for (String statement : sql.split(";")) {
            if (!statement.isBlank() && !statement.strip().equalsIgnoreCase("COMMIT")) {
                jdbc.update(statement);
            }
        }
    }

    // ── 4단계 팀(T4) ──────────────────────────────────────────────────

    @Test
    @DisplayName("searchUserTeams — data.result 에 teams · deptGroups · users, 날짜 yyyy-MM-dd HH:mm:ss, LIVE_YN, 끝난 줄도 준다")
    void searchUserTeams() {
        DEPTS.add(new Depts.Dept("D0", "옛팀", null, null));
        jdbc.update("INSERT INTO TB_MCM_SEC_USER_TEAM (USER_TEAM_ID, USER_ID, DEPT_CD, TEAM_TP, START_ACTIVE_DATE, END_ACTIVE_DATE, RSN)"
                + " VALUES ('UT_P', 'u1', 'D0', 'PREV', TIMESTAMP '2026-01-01 00:00:00', TIMESTAMP '2099-01-31 00:00:00', '발령')");
        jdbc.update("INSERT INTO TB_MCM_SEC_USER_TEAM (USER_TEAM_ID, USER_ID, DEPT_CD, TEAM_TP, START_ACTIVE_DATE, END_ACTIVE_DATE)"
                + " VALUES ('UT_OLD', 'u1', 'D0', 'PREV', TIMESTAMP '2025-01-01 00:00:00', TIMESTAMP '2025-02-01 00:00:00')");
        jdbc.update("INSERT INTO TB_MCM_SEC_USER_TEAM (USER_TEAM_ID, USER_ID, DEPT_CD, TEAM_TP, START_ACTIVE_DATE)"
                + " VALUES ('UT_M', 'u1', 'D1', 'MAIN', TIMESTAMP '2026-01-01 00:00:00')");
        jdbc.update("INSERT INTO TB_MCM_SEC_DEPT_ROLEGROUP (DEPT_CD, ROLE_GROUP_ID) VALUES ('D0', 'G_VIEW')");
        jdbc.update("UPDATE TB_MCM_SEC_USER SET HR_ST = 'ACTIVE' WHERE USER_ID = 'u1'");

        Map<String, Object> result = result(ok(call("searchUserTeams", Map.of("userIds", "u1, admin,"), Map.of())));
        assertThat(result.keySet()).containsExactly("teams", "deptGroups", "users");
        assertThat(rows(result, "teams")).extracting(r -> r.get("USER_TEAM_ID")).containsExactly("UT_OLD", "UT_M", "UT_P");
        assertThat(rowWith(rows(result, "teams"), "USER_TEAM_ID", "UT_P")).containsEntry("DEPT_NM", "옛팀")
                .containsEntry("TEAM_TP", "PREV").containsEntry("START_ACTIVE_DATE", "2026-01-01 00:00:00")
                .containsEntry("END_ACTIVE_DATE", "2099-01-31 00:00:00").containsEntry("RSN", "발령").containsEntry("LIVE_YN", "Y");
        assertThat(rowWith(rows(result, "teams"), "USER_TEAM_ID", "UT_OLD")).containsEntry("LIVE_YN", "N");
        assertThat(rowWith(rows(result, "teams"), "USER_TEAM_ID", "UT_M")).containsEntry("END_ACTIVE_DATE", null);
        assertThat(rows(result, "deptGroups")).containsExactly(Map.of("DEPT_CD", "D0", "ROLE_GROUP_ID", "G_VIEW"));
        assertThat(rowWith(rows(result, "users"), "USER_ID", "u1")).containsEntry("HR_ST", "ACTIVE");
        assertThat(rows(result, "users")).extracting(r -> r.get("USER_ID")).containsExactlyInAnyOrder("u1", "admin");
    }

    private static CactusResponse call(String action, Map<String, Object> params, Map<String, List<Map<String, Object>>> grids) {
        Map<String, GridData> g = new LinkedHashMap<>();
        grids.forEach((k, v) -> g.put(k, new GridData(new ArrayList<>(v))));
        return executor.execute(SVC, action, new CactusRequest(new RequestMeta(TestIdentity.user, "commPermBench"),
                new HashMap<>(params), g));
    }

    private static CactusResponse ok(CactusResponse res) {
        assertThat(res.getMeta().success()).as("응답 %s %s", res.getMeta().code(), res.getMeta().message()).isTrue();
        return res;
    }

    private static void assertError(CactusResponse res, String messagePrefix) {
        assertThat(res.getMeta().success()).as("실패해야 한다: %s", res.getMeta().message()).isFalse();
        assertThat(res.getMeta().message()).startsWith(messagePrefix);
    }

    /** grid 하나인 action — {@code grids.<grid>.rows}. */
    private static List<Map<String, Object>> grid(CactusResponse res, String name) {
        GridResult g = res.getGrids() == null ? null : res.getGrids().get(name);
        assertThat(g).as("grids.%s (grids=%s data=%s)", name, res.getGrids(), res.getData()).isNotNull();
        return g.getRows();
    }

    /** grid 여럿인 action — {@code data.result}. */
    @SuppressWarnings("unchecked")
    private static Map<String, Object> result(CactusResponse res) {
        Object r = res.getData() == null ? null : res.getData().get("result");
        assertThat(r).as("data.result (data=%s grids=%s)", res.getData(), res.getGrids()).isInstanceOf(Map.class);
        return (Map<String, Object>) r;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> rows(Map<String, Object> result, String grid) {
        return (List<Map<String, Object>>) result.get(grid);
    }

    /** 숫자 칸은 출처(엔티티·네이티브 SQL)에 따라 Integer·Long·BigDecimal — 값으로 비교한다. */
    private static void assertNum(Map<String, Object> row, String key, long expected) {
        assertThat(row.get(key)).as("%s (%s)", key, row).isInstanceOf(Number.class);
        assertThat(((Number) row.get(key)).longValue()).as("%s (%s)", key, row).isEqualTo(expected);
    }

    private static Map<String, Object> rowWith(List<Map<String, Object>> rows, String key, String value) {
        return rows.stream().filter(r -> value.equals(r.get(key))).findFirst()
                .orElseThrow(() -> new AssertionError(key + "=" + value + " 행이 없다: " + rows));
    }

    private static Map<String, Object> change(String tp, String key1, String key2, String op, String btn) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("TP", tp);
        m.put("KEY1", key1);
        m.put("KEY2", key2);
        m.put("OP", op);
        m.put("BTN_PERM", btn);
        m.put("POPUP_PERM", null);
        return m;
    }

    private static void user(String id, String nm, String useTp) {
        jdbc.update("INSERT INTO TB_MCM_SEC_USER (USER_ID, USER_NM, DEPT_CD, USE_TP) VALUES (?, ?, 'D1', ?)", id, nm, useTp);
    }

    private static int count(String fromWhere) {
        Integer n = jdbc.queryForObject("SELECT COUNT(1) FROM " + fromWhere, Integer.class);
        return n == null ? 0 : n;
    }

    /** 운영과 같은 조립 — {@link OasisAutoConfiguration#serviceStarter} 의 transactional + multi-tx 분기. */
    private static com.dongkuk.oasis.service.ServiceStarter starter() {
        OasisProperties props = new OasisProperties();
        props.setTransactional(true);
        props.setServicePath("/services");
        CactusTxProperties txProps = new CactusTxProperties();
        txProps.getManagers().put("txBiz", new CactusTxProperties.TxMgrConfig());
        txProps.setDefaultManager("txBiz");
        return new OasisAutoConfiguration().serviceStarter(props, txProps, ctx);
    }

    /** 로그인 사용자 — 시험이 바꾼다. */
    static final class TestIdentity implements SecurityIdentity {
        static volatile String user = "admin";

        @Override public String currentUserId() { return user; }
        @Override public boolean hasAuthority(String authority) { return false; }
    }

    @Configuration
    @EnableTransactionManagement
    @EnableJpaRepositories(
            basePackageClasses = SecPermDraftRepository.class,
            includeFilters = @ComponentScan.Filter(type = FilterType.ASSIGNABLE_TYPE, classes = {
                    SecPermDraftRepository.class, SecPermHisRepository.class, SecPermHisDtlRepository.class,
                    SecRolePermRepository.class, SecUserMappingRepository.class, SecRoleGroupMappingRepository.class,
                    SecObjRepository.class, SecUserRepository.class, SecRoleGroupRepository.class, SecRoleRepository.class}),
            transactionManagerRef = "transactionManager")
    @ComponentScan(
            basePackages = {"com.dongkuk.dmes.mcm.csa.commPermBench", "com.dongkuk.dmes.mcm.csa.commPerm",
                    "com.dongkuk.dmes.mcm.security.perm"},
            excludeFilters = @ComponentScan.Filter(type = FilterType.ANNOTATION, classes = Configuration.class))
    // searchObjRoles(PermObjRolesService)가 rolePermsOfObject 를, searchRoleSimilar(PermSimBenchService)가 폴더·대표 메뉴 조회를 쓴다
    @Import({CommObjMngQuery.class, com.dongkuk.dmes.mcm.repository.CommPermQueryRepository.class,
            com.dongkuk.dmes.mcm.csa.commTeamStdMng.repository.CommTeamStdMngQueryRepository.class})
    static class Config {

        @Bean(destroyMethod = "close")
        DataSource dataSource() {
            return McmOraTestDb.appDataSource("comm-perm-bench-oasis");
        }

        /** 운영 JpaConfig 와 같은 Hibernate 설정, 엔티티는 mcm entity 패키지 전부(저장소 JPQL 검증용). 단위 이름 default. */
        @Bean
        LocalContainerEntityManagerFactoryBean entityManagerFactory(DataSource dataSource) {
            LocalContainerEntityManagerFactoryBean em = new LocalContainerEntityManagerFactoryBean();
            em.setDataSource(dataSource);
            em.setJpaVendorAdapter(new HibernateJpaVendorAdapter());
            em.setJpaProperties(McmOraTestDb.jpaProperties(Map.of()));
            em.setPersistenceUnitName("default");
            em.setPackagesToScan("com.dongkuk.dmes.mcm.entity");
            em.setPersistenceProviderClass(HibernatePersistenceProvider.class);
            return em;
        }

        /** OASIS 기본 매니저 txBiz = 운영의 primary JPA 매니저 별칭. */
        @Bean(name = {"transactionManager", "txBiz"})
        PlatformTransactionManager transactionManager(EntityManagerFactory emf) {
            return new JpaTransactionManager(emf);
        }

        @Bean
        SecurityIdentity securityIdentity() {
            return new TestIdentity();
        }

        /** 부서 = MDM 마스터 코드 DEPT 대역 — 시험마다 {@link #DEPTS} 를 채운다(운영은 mcm/lib MdmDeptLookup). */
        @Bean
        DeptLookup deptLookup() {
            return () -> new Depts(List.copyOf(DEPTS));
        }
    }
}
