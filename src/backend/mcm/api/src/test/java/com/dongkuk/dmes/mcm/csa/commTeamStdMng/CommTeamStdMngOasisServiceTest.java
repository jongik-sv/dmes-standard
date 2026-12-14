/*
 * 작성자: p4-engine
 * 작성일: 2026-12-01
 * 내용: commTeamStdMng 5 action 끝에서 끝 시험 — OASIS 실제 경로(BPMN → commTeamStdMngService → 적용 엔진 DEPT_GRP) + Oracle 시험 PDB
 */
package com.dongkuk.dmes.mcm.csa.commTeamStdMng;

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
 * 팀 기본 권한(commTeamStdMng) 5 action 을 OASIS 실제 경로로 부르는 시험. 조립은 {@code CommPermBenchOasisServiceTest} 와 같다.
 * 시험 자료: 팀 D1(생산팀, 기준 정보 있음) · D9(기준 정보 없음). u1 = D1 주 팀(개인 소속 G_VIEW), u2 = D1 이전 팀(곧 끝남),
 * u3 = D9 주 팀, u_leave = D1 주 팀 휴직. 팀 표준 = 처음엔 없음.
 */
@Execution(ExecutionMode.SAME_THREAD)
class CommTeamStdMngOasisServiceTest {

    private static final String SVC = "commTeamStdMng";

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
                + " VALUES ('csa', '1', '시스템관리', 'mcm', 'Y', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_MENU_FLD (MENU_ID, MENU_SEQ, MENU_NM, PARENT_MENU_ID, USE_TP, MENU_VIEW_YN)"
                + " VALUES ('cmc', '2', '권한관리', 'mcm', 'Y', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_OBJ (OBJECT_ID, OBJECT_NM, SYSTEM_CODE, USE_TP, BTN_PERM, POPUP_PERM)"
                + " VALUES ('objA', '화면A', 'mcm', 'Y', 'search,save,excelDown', NULL)");
        jdbc.update("INSERT INTO TB_MCM_SEC_MENU (MENU_ID, MENU_SEQ, MENU_NM, MENU_TP, OBJECT_ID, USE_TP, MENU_VIEW_YN, PARENT_MENU_ID)"
                + " VALUES ('M_A', '002', '화면A', 'WEB', 'objA', 'Y', 'Y', 'cmc')");
        // c4 시더 — 권한 작업대 OBJECT(BTN_PERM = 16 action) + 메뉴 leaf(cmc/commPermBench) + 옛 SYSADMIN 매핑
        tx.executeWithoutResult(s -> new McmMenuSeeder(new SeedSupport(
                SharedEntityManagerCreator.createSharedEntityManager(ctx.getBean(EntityManagerFactory.class))))
                .seedPermBenchMenu());
        tx.executeWithoutResult(s -> new McmMenuSeeder(new SeedSupport(
                SharedEntityManagerCreator.createSharedEntityManager(ctx.getBean(EntityManagerFactory.class))))
                .seedTeamStdMenu());
        // 시더는 START_ACTIVE_DATE = SYSTIMESTAMP(DB 시계)이고 계산기는 JVM 시계로 판정한다 — DB 시계가 조금이라도 앞서면
        // 막 넣은 오브젝트가 「아직 시작 전」(OBJ_UNUSED)이 된다. 시험은 지난 날짜로 고정한다.
        jdbc.update("UPDATE TB_MCM_SEC_OBJ SET START_ACTIVE_DATE = TIMESTAMP '2026-01-01 00:00:00' WHERE OBJECT_ID = 'commPermBench'");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM) VALUES ('R_VIEW', 'commPermBench', 'searchBench,explain')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM) VALUES ('R_VIEW', 'objA', 'search')");
        // 메뉴·오브젝트를 JDBC 로 바로 넣어 이벤트가 없다 — 작업대 메뉴 캐시(m25 F2)를 비워 앞 시험의 목록이 남지 않게 한다
        ctx.getBean(PermBenchMenuCache.class).invalidate();
    }

    private void teamData() {
        jdbc.update("INSERT INTO TB_MCM_SEC_USER (USER_ID, USER_NM, DEPT_CD, USE_TP) VALUES ('u2', '김이전', 'D1', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_USER (USER_ID, USER_NM, DEPT_CD, USE_TP) VALUES ('u3', '박없음', 'D9', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_USER (USER_ID, USER_NM, DEPT_CD, USE_TP, HR_ST) VALUES ('u_leave', '최휴직', 'D1', 'Y', 'LEAVE')");
        team("UT1", "u1", "D1", "MAIN", "2026-01-01", null);
        team("UT2", "u2", "D1", "PREV", "2026-01-01", LocalDate.now(java.time.ZoneId.of("Asia/Seoul")).plusDays(3).toString());
        team("UT3", "u3", "D9", "MAIN", "2026-01-01", null);
        team("UT4", "u_leave", "D1", "MAIN", "2026-01-01", null);
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE (ROLE_ID, ROLE_NM, USE_TP) VALUES ('R_DB', 'DB 조회', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLEGROUP (ROLE_GROUP_ID, ROLE_GROUP_NM, USE_TP) VALUES ('G_DB', 'DB 그룹', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLEGROUP_MAPPING (ROLE_GROUP_ID, ROLE_ID) VALUES ('G_DB', 'R_DB')");
        jdbc.update("INSERT INTO TB_MCM_SEC_OBJ (OBJECT_ID, OBJECT_NM, SYSTEM_CODE, USE_TP, BTN_PERM) VALUES ('dbViewer', 'DB', 'mcm', 'Y', 'search')");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM) VALUES ('R_DB', 'dbViewer', 'search')");
    }

    private static void team(String id, String user, String dept, String tp, String start, String end) {
        jdbc.update("INSERT INTO TB_MCM_SEC_USER_TEAM (USER_TEAM_ID, USER_ID, DEPT_CD, TEAM_TP, START_ACTIVE_DATE, END_ACTIVE_DATE)"
                + " VALUES (?, ?, ?, ?, ?, ?)", id, user, dept, tp, java.sql.Timestamp.valueOf(start + " 00:00:00"),
                end == null ? null : java.sql.Timestamp.valueOf(end + " 00:00:00"));
    }

    @Test
    @DisplayName("searchTeams — teams(상태 NOBASE · NOMASTER · 휴직 수 · 이전 수) · summary, ST 거르기")
    void searchTeams() {
        teamData();
        Map<String, Object> result = result(ok(call("searchTeams", Map.of("ST", "all"), Map.of())));
        assertThat(result.keySet()).containsExactly("teams", "summary");
        Map<String, Object> d1 = rowWith(rows(result, "teams"), "DEPT_CD", "D1");
        assertThat(d1).containsEntry("DEPT_NM", "생산팀").containsEntry("ST_CD", "NOBASE").containsEntry("STD_GRP_NMS", null);
        assertNum(d1, "MAIN_CNT", 2);
        assertNum(d1, "PREV_CNT", 1);
        assertNum(d1, "LEAVE_CNT", 1);
        assertThat(rowWith(rows(result, "teams"), "DEPT_CD", "D9")).containsEntry("ST_CD", "NOMASTER");
        Map<String, Object> summary = rows(result, "summary").get(0);
        assertNum(summary, "NOBASE_TEAM_CNT", 1);
        assertNum(summary, "NOBASE_MEMBER_CNT", 3);
        assertNum(summary, "NOMASTER_CNT", 1);
        assertNum(summary, "PREV_SOON_CNT", 1);
        assertThat(rows(result(ok(call("searchTeams", Map.of("ST", "nomaster"), Map.of()))), "teams"))
                .extracting(r -> r.get("DEPT_CD")).containsExactly("D9");
    }

    @Test
    @DisplayName("saveTeamStd — 미리보기는 쓰지 않고 impact, 저장 = DEPT_GRP 이력, 그 뒤 searchTeamStd · searchTeamMembers 가 팀 표준 · 겹침을 본다")
    void saveTeamStdFlow() {
        teamData();
        Map<String, List<Map<String, Object>>> add = groups(List.of("G_VIEW"), List.of());
        Map<String, Object> preview = result(ok(call("saveTeamStd", Map.of("DEPT_CD", "D1", "PREVIEW_YN", "Y"), add)));
        assertThat(rows(preview, "result")).isEmpty();
        assertNum(rows(preview, "impact").get(0), "GAIN_USER_CNT", 1); // u2(이전 팀) — u1 은 개인 소속으로 이미 받음, 휴직 제외
        assertNum(rows(preview, "impact").get(0), "LOSE_USER_CNT", 0);
        assertThat(count("TB_MCM_SEC_DEPT_ROLEGROUP")).isZero();

        assertError(call("saveTeamStd", Map.of("DEPT_CD", "D1", "APPLY_MEMO", "짧음"), add), "VALIDATION_ERROR: ");
        Map<String, Object> saved = result(ok(call("saveTeamStd", Map.of("DEPT_CD", "D1", "APPLY_MEMO", "생산팀 기본 조회"), add)));
        assertNum(rows(saved, "result").get(0), "CHANGE_CNT", 1);
        assertThat(count("TB_MCM_SEC_PERM_HIS_DTL WHERE TARGET_TP = 'DEPT_GRP' AND KEY1 = 'D1' AND KEY2 = 'G_VIEW'")).isEqualTo(1);

        List<Map<String, Object>> std = grid(ok(call("searchTeamStd", Map.of("DEPT_CD", "D1"), Map.of())), "stdGroups");
        assertThat(std.get(0)).containsEntry("ROLE_GROUP_ID", "G_VIEW").containsEntry("SELECTED_YN", "Y");
        assertThat(rowWith(std, "ROLE_GROUP_ID", "G_ADMIN")).containsEntry("DISABLED_RSN", "SYSADMIN");
        assertThat(rowWith(std, "ROLE_GROUP_ID", "G_DB")).containsEntry("DISABLED_RSN", "SENSITIVE");

        List<Map<String, Object>> members = grid(ok(call("searchTeamMembers", Map.of("DEPT_CD", "D1"), Map.of())), "members");
        assertThat(members).extracting(r -> r.get("USER_ID")).containsExactly("u1", "u_leave", "u2");
        assertThat(members.get(0)).containsEntry("ST_CD", "OK").containsEntry("STD_GRP_NMS", "조회 그룹");
        assertNum(members.get(0), "DUP_CNT", 1);
        assertThat((String) members.get(0).get("PERSONAL_GRPS_JSON")).contains("\"groupId\":\"G_VIEW\"").contains("\"overlapYn\":\"Y\"");
        assertThat(members.get(1)).containsEntry("ST_CD", "LEAVE");
        assertThat(members.get(2)).containsEntry("ST_CD", "SOON").containsEntry("TEAM_TP", "PREV");

        assertThat(rowWith(rows(result(ok(call("searchTeams", Map.of(), Map.of()))), "teams"), "DEPT_CD", "D1"))
                .containsEntry("ST_CD", "DUP").containsEntry("STD_GRP_NMS", "조회 그룹");
    }

    @Test
    @DisplayName("saveTeamStd 오류 — 민감 그룹 PERM_TEAM_STD_SENSITIVE, 기준 정보 없는 팀 NOT_FOUND, 넣기 · 빼기 같은 그룹 PERM_BAD_VALUE, 빈 변경 VALIDATION_ERROR")
    void saveTeamStdErrors() {
        teamData();
        assertError(call("saveTeamStd", Map.of("DEPT_CD", "D1", "APPLY_MEMO", "민감 그룹 넣기"),
                groups(List.of("G_DB"), List.of())), "PERM_TEAM_STD_SENSITIVE: ");
        assertError(call("saveTeamStd", Map.of("DEPT_CD", "D1", "APPLY_MEMO", "관리 그룹 넣기"),
                groups(List.of("G_ADMIN"), List.of())), "PERM_TEAM_STD_SENSITIVE: ");
        assertError(call("saveTeamStd", Map.of("DEPT_CD", "D9", "APPLY_MEMO", "없는 팀에 넣기"),
                groups(List.of("G_VIEW"), List.of())), "NOT_FOUND: ");
        assertError(call("saveTeamStd", Map.of("DEPT_CD", "D1", "APPLY_MEMO", "같은 그룹 두 번"),
                groups(List.of("G_VIEW"), List.of("G_VIEW"))),
                "PERM_BAD_VALUE: ");
        assertError(call("saveTeamStd", Map.of("DEPT_CD", "D1", "APPLY_MEMO", "바뀐 것 없음"), groups(List.of(), List.of())), "VALIDATION_ERROR: ");
        assertThat(count("TB_MCM_SEC_DEPT_ROLEGROUP")).isZero();
    }

    @Test
    @DisplayName("searchHrApplyHist — DONE 이벤트만, 이 팀 관련 거르기, MOVE 의 옛 팀 · 반영 글, 새 팀 팀 표준 없음 알림")
    void searchHrApplyHist() {
        teamData();
        String today = LocalDate.now(java.time.ZoneId.of("Asia/Seoul")).format(java.time.format.DateTimeFormatter.BASIC_ISO_DATE);
        jdbc.update("DELETE FROM TB_MCM_SEC_HR_EVT");
        jdbc.update("INSERT INTO TB_MCM_SEC_HR_EVT (EVT_ID, EMP_NO, EVT_TP, EVT_DT, ORDER_NO, USER_NM, DEPT_CD, USER_ID, PROC_ST)"
                + " VALUES ('E1', '1001', 'MOVE', ?, 'HR-1', '김이전', 'D9', 'u2', 'DONE')", today);
        jdbc.update("INSERT INTO TB_MCM_SEC_HR_EVT (EVT_ID, EMP_NO, EVT_TP, EVT_DT, USER_NM, DEPT_CD, USER_ID, PROC_ST)"
                + " VALUES ('E2', '1002', 'LEAVE', ?, '최휴직', 'D1', 'u_leave', 'WAIT')", today);
        List<Map<String, Object>> all = grid(ok(call("searchHrApplyHist", Map.of(), Map.of())), "hrHist");
        assertThat(all).singleElement().satisfies(r -> assertThat(r).containsEntry("EVT_TP", "MOVE")
                .containsEntry("FROM_DEPT_CD", "D1").containsEntry("TO_DEPT_CD", "D9").containsEntry("ALERT_CD", "NOMASTER"));
        assertThat((String) all.get(0).get("APPLY_DESC")).startsWith("주 팀 D9 · 이전 팀 생산팀 ~");
        assertThat(grid(ok(call("searchHrApplyHist", Map.of("DEPT_CD", "D1"), Map.of())), "hrHist")).hasSize(1);
        assertThat(grid(ok(call("searchHrApplyHist", Map.of("DEPT_CD", "D5"), Map.of())), "hrHist")).isEmpty();
        assertError(call("searchHrApplyHist", Map.of("FROM_DT", "2026/01/01"), Map.of()), "PERM_BAD_VALUE: ");
    }

    @Test
    @DisplayName("V35 — 이미 채운 DB(csa 폴더 있음)에 시더와 같은 오브젝트 · 메뉴 · SYSADMIN 매핑을 넣고, 작업대 searchUserTeams 토큰을 한 번만 붙인다")
    void v35OnFilledDb() throws IOException {
        String objSql = "SELECT OBJECT_NM || '|' || OBJECT_TYPE || '|' || FORM_URL || '|' || BTN_PERM FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'commTeamStdMng'";
        String menuSql = "SELECT MENU_SEQ || '|' || MENU_TP || '|' || PARENT_MENU_ID || '|' || OBJECT_ID || '|' || MENU_NM FROM TB_MCM_SEC_MENU WHERE MENU_ID = 'commTeamStdMng'";
        String seededObj = jdbc.queryForObject(objSql, String.class);
        String seededMenu = jdbc.queryForObject(menuSql, String.class);
        jdbc.update("DELETE FROM TB_MCM_SEC_ROLE_MAPPING WHERE OBJECT_ID = 'commTeamStdMng'");
        jdbc.update("DELETE FROM TB_MCM_SEC_MENU WHERE MENU_ID = 'commTeamStdMng'");
        jdbc.update("DELETE FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'commTeamStdMng'");
        jdbc.update("UPDATE TB_MCM_SEC_OBJ SET BTN_PERM = REPLACE(BTN_PERM, ',searchUserTeams', '') WHERE OBJECT_ID = 'commPermBench'");
        String benchBefore = jdbc.queryForObject("SELECT BTN_PERM FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'commPermBench'", String.class);
        assertThat(benchBefore).doesNotContain("searchUserTeams");

        // 2026-12-03 — 시더는 메뉴를 권한관리(cmc)에 두고 FORM_URL 을 csa/<화면> 으로 고정한다. 기존 DB 는 V35 뒤 V38 이 같은 값으로 맞춘다.
        for (int i = 0; i < 2; i++) {
            runScript("db/migration/oracle/mcmapuser/V35__team_std_screen.sql");
            runScript("db/migration/oracle/mcmapuser/V38__perm_menu_folder.sql");
        }

        assertThat(jdbc.queryForObject(objSql, String.class)).isEqualTo(seededObj);
        assertThat(jdbc.queryForObject(menuSql, String.class)).isEqualTo(seededMenu);
        assertThat(count("TB_MCM_SEC_ROLE_MAPPING WHERE ROLE_ID = 'SYSADMIN' AND OBJECT_ID = 'commTeamStdMng' AND PERMISSION_ID = 'PERM_ALL'"))
                .isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT BTN_PERM FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'commPermBench'", String.class))
                .isEqualTo(benchBefore + ",searchUserTeams");
        assertThat(jdbc.queryForObject("SELECT BTN_PERM FROM TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = 'R_VIEW' AND OBJECT_ID = 'commPermBench'",
                String.class)).isEqualTo("searchBench,explain,searchUserTeams");
    }

    @Test
    @DisplayName("V38 — 시스템관리(csa) 아래 메뉴·권한 화면을 권한관리(cmc) 폴더로 옮기고, 화면 코드 경로(FORM_URL)는 csa/<화면> 으로 둔다")
    void v38OnFilledDb() throws IOException {
        // 시더 결과(cmc·FORM_URL 고정)를 V38 전 모양(csa·FORM_URL 없음·폴더 없음)으로 되돌린다
        jdbc.update("DELETE FROM TB_MCM_SEC_MENU_FLD WHERE MENU_ID = 'cmc'");
        jdbc.update("UPDATE TB_MCM_SEC_MENU SET PARENT_MENU_ID = 'csa' WHERE MENU_ID IN ('commPermBench', 'commTeamStdMng', 'M_A')");
        jdbc.update("UPDATE TB_MCM_SEC_OBJ SET FORM_URL = NULL WHERE OBJECT_ID IN ('commPermBench', 'commTeamStdMng')");
        jdbc.update("UPDATE TB_MCM_SEC_OBJ SET FORM_URL = 'custom/commPermBench' WHERE OBJECT_ID = 'commPermBench'");

        for (int i = 0; i < 2; i++) {
            runScript("db/migration/oracle/mcmapuser/V38__perm_menu_folder.sql");
        }

        assertThat(jdbc.queryForObject("SELECT MENU_SEQ || '|' || MENU_NM || '|' || PARENT_MENU_ID || '|' || USE_TP || '|' || MENU_VIEW_YN"
                + " FROM TB_MCM_SEC_MENU_FLD WHERE MENU_ID = 'cmc'", String.class)).isEqualTo("00000300|권한관리|mcm|Y|Y");
        assertThat(jdbc.queryForObject("SELECT PARENT_MENU_ID FROM TB_MCM_SEC_MENU WHERE MENU_ID = 'commTeamStdMng'", String.class)).isEqualTo("cmc");
        assertThat(jdbc.queryForObject("SELECT PARENT_MENU_ID FROM TB_MCM_SEC_MENU WHERE MENU_ID = 'commPermBench'", String.class)).isEqualTo("cmc");
        assertThat(jdbc.queryForObject("SELECT PARENT_MENU_ID FROM TB_MCM_SEC_MENU WHERE MENU_ID = 'M_A'", String.class))
                .as("목록 밖 화면은 시스템관리에 남는다").isEqualTo("csa");
        assertThat(jdbc.queryForObject("SELECT FORM_URL FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'commTeamStdMng'", String.class))
                .isEqualTo("csa/commTeamStdMng");
        assertThat(jdbc.queryForObject("SELECT FORM_URL FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'commPermBench'", String.class))
                .as("이미 경로가 있는 FORM_URL 은 건드리지 않는다").isEqualTo("custom/commPermBench");
    }

    @Test
    @DisplayName("V38 뒤 V39 — 사용자 관리만 시스템관리(csa)로 돌아가고 나머지는 권한관리(cmc)에 남는다, 다시 돌려도 같다")
    void v39OnFilledDb() throws IOException {
        jdbc.update("INSERT INTO TB_MCM_SEC_OBJ (OBJECT_ID, OBJECT_NM, SYSTEM_CODE, USE_TP) VALUES ('commUserMng', '사용자 관리', 'mcm', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_MENU (MENU_ID, MENU_SEQ, MENU_NM, MENU_TP, OBJECT_ID, USE_TP, MENU_VIEW_YN, PARENT_MENU_ID)"
                + " VALUES ('commUserMng', '001', '사용자 관리', 'WEB', 'commUserMng', 'Y', 'Y', 'csa')");
        String parentSql = "SELECT PARENT_MENU_ID FROM TB_MCM_SEC_MENU WHERE MENU_ID = ?";

        runScript("db/migration/oracle/mcmapuser/V38__perm_menu_folder.sql");
        assertThat(jdbc.queryForObject(parentSql, String.class, "commUserMng")).isEqualTo("cmc");
        for (int i = 0; i < 2; i++) {
            runScript("db/migration/oracle/mcmapuser/V39__user_menu_back.sql");
        }

        assertThat(jdbc.queryForObject(parentSql, String.class, "commUserMng")).isEqualTo("csa");
        assertThat(jdbc.queryForObject(parentSql, String.class, "commTeamStdMng")).isEqualTo("cmc");
        assertThat(jdbc.queryForObject("SELECT FORM_URL FROM TB_MCM_SEC_OBJ WHERE OBJECT_ID = 'commUserMng'", String.class))
                .isEqualTo("csa/commUserMng");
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

    /** saveTeamStd 그리드 — add · del 둘 다 늘 보낸다(빈 줄이어도, 이름 객체 serviceTask 는 빠진 그리드를 묶지 못한다). */
    private static Map<String, List<Map<String, Object>>> groups(List<String> add, List<String> del) {
        Map<String, List<Map<String, Object>>> out = new LinkedHashMap<>();
        out.put("add", add.stream().map(g -> Map.<String, Object>of("ROLE_GROUP_ID", g)).toList());
        out.put("del", del.stream().map(g -> Map.<String, Object>of("ROLE_GROUP_ID", g)).toList());
        return out;
    }

    private static CactusResponse call(String action, Map<String, Object> params, Map<String, List<Map<String, Object>>> grids) {
        Map<String, GridData> g = new LinkedHashMap<>();
        grids.forEach((k, v) -> g.put(k, new GridData(new ArrayList<>(v))));
        return executor.execute(SVC, action, new CactusRequest(new RequestMeta(TestIdentity.user, "commTeamStdMng"),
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
            basePackages = {"com.dongkuk.dmes.mcm.csa.commPermBench", "com.dongkuk.dmes.mcm.csa.commTeamStdMng", "com.dongkuk.dmes.mcm.csa.commPerm",
                    "com.dongkuk.dmes.mcm.security.perm"},
            excludeFilters = @ComponentScan.Filter(type = FilterType.ANNOTATION, classes = Configuration.class))
    // searchObjRoles(PermObjRolesService)가 rolePermsOfObject 를, searchRoleSimilar(PermSimBenchService)가 폴더·대표 메뉴 조회를 쓴다
    @Import({CommObjMngQuery.class, com.dongkuk.dmes.mcm.repository.CommPermQueryRepository.class,
            com.dongkuk.dmes.mcm.csa.commTeamStdMng.repository.CommTeamStdMngQueryRepository.class})
    static class Config {

        @Bean(destroyMethod = "close")
        DataSource dataSource() {
            return McmOraTestDb.appDataSource("comm-team-std-oasis");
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
