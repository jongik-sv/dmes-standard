/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-02
 * 내용: commRoleMng 비슷함 · 정리 action(읽기 4 · 쓰기 2 · 별칭 4) 끝에서 끝 시험 — OASIS 실제 경로(BPMN → commRoleMngCleanService · 작업대 별칭) + Oracle 시험 PDB (5단계 계약 §3.8)
 */
package com.dongkuk.dmes.mcm.csa.commRoleMng;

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
import com.dongkuk.dmes.mcm.csa.commRoleMng.query.CommRoleMngQuery;
import com.dongkuk.dmes.mcm.csa.commRoleMng.service.CommRoleMngCleanService;
import com.dongkuk.dmes.mcm.csa.commRoleMng.service.CommRoleMngService;
import com.dongkuk.dmes.mcm.repository.SecObjRepository;
import com.dongkuk.dmes.mcm.repository.SecPermDraftRepository;
import com.dongkuk.dmes.mcm.repository.SecPermHisDtlRepository;
import com.dongkuk.dmes.mcm.repository.SecPermHisRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleCleanRepository;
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
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.EnableTransactionManagement;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 역할 관리(commRoleMng) 비슷함 · 정리 action 을 OASIS 실제 경로로 부르는 시험. 조립은 {@code CommTeamStdMngOasisServiceTest} 와 같다.
 *
 * <p>시험 자료(폴더 fa · fb, 그룹 G_A = u1):
 * <ul>
 *   <li>R_A = objA(search,save) + objB(search), G_A — R_B 와 같음</li>
 *   <li>R_B = R_A 와 같음, 그룹 없음(받은 사람 0) · 만든 지 오래</li>
 *   <li>R_C = R_A + objC(폴더 fb), G_A — 화면만 추가 · 폴더 2곳</li>
 *   <li>R_D = objD 만, G_A — 같이 가진 낱개 없음</li>
 *   <li>R_OFF = 사용 안 함, 정리 상태 DONE(이번 분기)</li>
 * </ul>
 */
@Execution(ExecutionMode.SAME_THREAD)
class CommRoleMngOasisServiceTest {

    private static final String SVC = "commRoleMng";
    private static final ZoneId KST = ZoneId.of("Asia/Seoul");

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
        for (String t : List.of("TB_MCM_SEC_ROLE_CLEAN", "TB_MCM_SEC_PERM_HIS_DTL", "TB_MCM_SEC_PERM_HIS", "TB_MCM_SEC_PERM_DRAFT",
                "TB_MCM_SEC_ROLE_PERM", "TB_MCM_SEC_ROLE_MAPPING", "TB_MCM_SEC_USER_MAPPING", "TB_MCM_SEC_ROLEGROUP_MAPPING",
                "TB_MCM_SEC_USER_TEAM", "TB_MCM_SEC_DEPT_ROLEGROUP",
                "TB_MCM_SEC_MENU", "TB_MCM_SEC_MENU_FLD", "TB_MCM_SEC_OBJ", "TB_MCM_SEC_ROLE", "TB_MCM_SEC_ROLEGROUP",
                "TB_MCM_SEC_USER")) {
            jdbc.update("DELETE FROM " + t);
        }
        jdbc.update("INSERT INTO TB_MCM_SEC_USER (USER_ID, USER_NM, USE_TP) VALUES ('admin', '관리자', 'Y')");
        jdbc.update("INSERT INTO TB_MCM_SEC_USER (USER_ID, USER_NM, USE_TP) VALUES ('u1', '홍길동', 'Y')");
        role("SYSADMIN", "Y");
        role("R_A", "Y");
        role("R_B", "Y");
        role("R_C", "Y");
        role("R_D", "Y");
        role("R_OFF", "N");
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLEGROUP (ROLE_GROUP_ID, ROLE_GROUP_NM, USE_TP) VALUES ('G_A', '가 그룹', 'Y')");
        for (String r : List.of("R_A", "R_C", "R_D")) {
            jdbc.update("INSERT INTO TB_MCM_SEC_ROLEGROUP_MAPPING (ROLE_GROUP_ID, ROLE_ID) VALUES ('G_A', ?)", r);
        }
        jdbc.update("INSERT INTO TB_MCM_SEC_USER_MAPPING (USER_ID, ROLE_GROUP_ID) VALUES ('u1', 'G_A')");
        folder("mcm", "공통관리", null);
        folder("fa", "가 폴더", "mcm");
        folder("fb", "나 폴더", "mcm");
        screen("objA", "fa", "search,save");
        screen("objB", "fa", "search");
        screen("objC", "fb", "search,save");
        screen("objD", "fa", "search");
        perm("R_A", "objA", "search,save");
        perm("R_A", "objB", "search");
        perm("R_B", "objA", "search,save");
        perm("R_B", "objB", "search");
        perm("R_C", "objA", "search,save");
        perm("R_C", "objB", "search");
        perm("R_C", "objC", "search");
        perm("R_D", "objD", "search");
        perm("R_OFF", "objA", "search");
    }

    // ── searchRoleCheck ───────────────────────────────────────────────

    @Test
    @DisplayName("searchRoleCheck — checks(SYSADMIN 빼고 ROLE_ID 순, 칩 · 정리 상태) · summary(할 일 · 분기 진도 · 기준 값)")
    void searchRoleCheck() {
        // R_A = 그대로 둠 했지만 지문이 달라짐 → TODO + STALE
        clean("R_A", "KEEP", "옛지문", "옛 사유입니다", LocalDateTime.now(KST).minusDays(1));
        clean("R_OFF", "DONE", "x", "합쳐서 끔", LocalDateTime.now(KST));

        Map<String, Object> result = result(ok(call("searchRoleCheck", Map.of(), Map.of())));
        assertThat(result.keySet()).containsExactly("checks", "summary");
        List<Map<String, Object>> checks = rows(result, "checks");
        assertThat(checks).extracting(r -> r.get("ROLE_ID")).containsExactly("R_A", "R_B", "R_C", "R_D", "R_OFF");
        assertThat(checks.get(0).keySet()).containsExactly("ROLE_ID", "SIM_ROLE_ID", "SAME_PCT", "SCREEN_PCT", "IN_PCT", "CHIPS",
                "PLUS_BASE_ROLE_ID", "PLUS_OBJECT_IDS", "INC_ROLE_ID", "INC_PCT", "FOLDER_CNT", "FOLDER_NMS", "USER_CNT", "GROUP_CNT",
                "CLEAN_ST", "STALE_YN", "CLEAN_RSN", "CLEAN_USER_ID", "CLEAN_AT");

        Map<String, Object> a = rowWith(checks, "ROLE_ID", "R_A");
        assertThat(a).containsEntry("SIM_ROLE_ID", "R_B").containsEntry("CHIPS", "SAME")
                .containsEntry("CLEAN_ST", "TODO").containsEntry("STALE_YN", "Y").containsEntry("CLEAN_RSN", "옛 사유입니다")
                .containsEntry("CLEAN_USER_ID", "admin").containsEntry("FOLDER_NMS", "공통관리 › 가 폴더");
        assertThat(String.valueOf(a.get("CLEAN_AT"))).matches("\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}:\\d{2}");
        assertNum(a, "USER_CNT", 1);
        assertNum(a, "GROUP_CNT", 1);
        assertNum(a, "FOLDER_CNT", 1);
        assertThat(((Number) a.get("SAME_PCT")).doubleValue()).isEqualTo(100.0);

        Map<String, Object> b = rowWith(checks, "ROLE_ID", "R_B");
        assertThat(b).containsEntry("SIM_ROLE_ID", "R_A").containsEntry("CHIPS", "SAME,NOUSE")
                .containsEntry("CLEAN_ST", "TODO").containsEntry("STALE_YN", "N").containsEntry("CLEAN_AT", null);
        assertNum(b, "USER_CNT", 0);

        Map<String, Object> c = rowWith(checks, "ROLE_ID", "R_C");
        assertThat(c).containsEntry("CHIPS", "PLUS,FOLD").containsEntry("PLUS_BASE_ROLE_ID", "R_A")
                .containsEntry("PLUS_OBJECT_IDS", "objC").containsEntry("FOLDER_NMS", "공통관리 › 가 폴더,공통관리 › 나 폴더");
        assertNum(c, "FOLDER_CNT", 2);

        Map<String, Object> d = rowWith(checks, "ROLE_ID", "R_D");
        assertThat(d).containsEntry("SIM_ROLE_ID", null).containsEntry("SAME_PCT", null).containsEntry("CHIPS", "")
                .containsEntry("CLEAN_ST", "NONE");

        // 비교 대상 아님(사용 안 함) → DONE 행이면 DONE, 칩 없음
        assertThat(rowWith(checks, "ROLE_ID", "R_OFF")).containsEntry("CHIPS", "").containsEntry("CLEAN_ST", "DONE");

        Map<String, Object> s = rows(result, "summary").get(0);
        assertThat(s.keySet()).containsExactly("TODO_CNT", "QTR", "QTR_DONE_CNT", "QTR_PCT", "WARN_PCT", "PLUS_SCREEN_MAX",
                "NO_USER_MIN_AGE_DAYS");
        assertNum(s, "TODO_CNT", 3);
        assertNum(s, "QTR_DONE_CNT", 1);
        assertNum(s, "QTR_PCT", 25);
        assertNum(s, "WARN_PCT", 90);
        assertNum(s, "PLUS_SCREEN_MAX", 3);
        assertNum(s, "NO_USER_MIN_AGE_DAYS", 30);
        assertThat(String.valueOf(s.get("QTR"))).matches("\\d{4}-Q[1-4]");
    }

    @Test
    @DisplayName("searchRoleCheck — 새로 만든 역할(30일 안)은 사용자 없음 칩이 없다")
    void searchRoleCheck_newRoleNotNoUse() {
        jdbc.update("UPDATE TB_MCM_SEC_ROLE SET C_AT = ? WHERE ROLE_ID = 'R_B'", Timestamp.valueOf(LocalDateTime.now().minusDays(3)));
        List<Map<String, Object>> checks = rows(result(ok(call("searchRoleCheck", Map.of(), Map.of()))), "checks");
        assertThat(rowWith(checks, "ROLE_ID", "R_B")).containsEntry("CHIPS", "SAME");
    }

    // ── searchRoleRank ────────────────────────────────────────────────

    @Test
    @DisplayName("searchRoleRank — rank(일치율 큰 순, 같이 가진 낱개 없는 역할 없음) · summary, limit · 오류 · SYSADMIN 빈 결과")
    void searchRoleRank() {
        Map<String, Object> result = result(ok(call("searchRoleRank", Map.of("roleId", "R_A"), Map.of())));
        assertThat(result.keySet()).containsExactly("rank", "summary");
        List<Map<String, Object>> rank = rows(result, "rank");
        assertThat(rank).extracting(r -> r.get("ROLE_ID")).containsExactly("R_B", "R_C");
        assertThat(rank.get(0).keySet()).containsExactly("ROLE_ID", "SAME_PCT", "SCREEN_PCT", "IN_PCT", "OTHER_IN_PCT",
                "COMMON_CNT", "ONLY_A_CNT", "ONLY_B_CNT", "USER_CNT", "GROUP_CNT");
        Map<String, Object> c = rank.get(1);
        assertNum(c, "COMMON_CNT", 5);
        assertNum(c, "ONLY_A_CNT", 0);
        assertNum(c, "ONLY_B_CNT", 2);
        assertNum(c, "USER_CNT", 1);
        assertThat(((Number) c.get("IN_PCT")).doubleValue()).isEqualTo(100.0);
        assertThat(((Number) c.get("SAME_PCT")).doubleValue()).isEqualTo(71.4);
        Map<String, Object> s = rows(result, "summary").get(0);
        assertThat(s).containsEntry("ROLE_ID", "R_A");
        assertNum(s, "TOTAL_CNT", 2);
        assertNum(s, "SHOWN_CNT", 2);

        Map<String, Object> one = result(ok(call("searchRoleRank", Map.of("roleId", "R_A", "limit", 1), Map.of())));
        assertThat(rows(one, "rank")).hasSize(1);
        assertNum(rows(one, "summary").get(0), "TOTAL_CNT", 2);
        assertNum(rows(one, "summary").get(0), "SHOWN_CNT", 1);

        Map<String, Object> admin = result(ok(call("searchRoleRank", Map.of("roleId", "SYSADMIN"), Map.of())));
        assertThat(rows(admin, "rank")).isEmpty();

        assertError(call("searchRoleRank", Map.of("roleId", " "), Map.of()), "PERM_BAD_ROW:");
        assertError(call("searchRoleRank", Map.of("roleId", "R_NONE"), Map.of()), "PERM_NO_ROLE:");
    }

    // ── searchRoleMap ─────────────────────────────────────────────────

    @Test
    @DisplayName("searchRoleMap — roles(ROLE_ID 순 ORD) · cells(아래 삼각형, 0 초과만) · summary, limit 자르기 · 폴더 거르기")
    void searchRoleMap() {
        Map<String, Object> all = result(ok(call("searchRoleMap", Map.of(), Map.of())));
        assertThat(all.keySet()).containsExactly("roles", "cells", "summary");
        assertThat(rows(all, "roles")).extracting(r -> r.get("ROLE_ID")).containsExactly("R_A", "R_B", "R_C", "R_D");
        assertThat(rows(all, "roles").get(0).keySet()).containsExactly("ROLE_ID", "ORD", "MAX_PCT");
        assertNum(rowWith(rows(all, "roles"), "ROLE_ID", "R_C"), "ORD", 2);
        assertThat(rows(all, "cells")).extracting(r -> r.get("ROLE_A") + ">" + r.get("ROLE_B"))
                .containsExactly("R_B>R_A", "R_C>R_A", "R_C>R_B");
        assertThat(rows(all, "cells").get(0).keySet()).containsExactly("ROLE_A", "ROLE_B", "SAME_PCT");
        assertThat(rows(all, "summary").get(0)).containsEntry("CUT_YN", "N");
        assertNum(rows(all, "summary").get(0), "TOTAL_CNT", 4);

        // 2개로 자름 → 가장 비슷한 상대 일치율 큰 R_A · R_B
        Map<String, Object> cut = result(ok(call("searchRoleMap", Map.of("limit", 1), Map.of())));
        assertThat(rows(cut, "roles")).extracting(r -> r.get("ROLE_ID")).containsExactly("R_A", "R_B");
        assertThat(rows(cut, "cells")).hasSize(1);
        assertThat(rows(cut, "summary").get(0)).containsEntry("CUT_YN", "Y");
        assertNum(rows(cut, "summary").get(0), "SHOWN_CNT", 2);

        Map<String, Object> fb = result(ok(call("searchRoleMap", Map.of("folderId", "fb"), Map.of())));
        assertThat(rows(fb, "roles")).extracting(r -> r.get("ROLE_ID")).containsExactly("R_C");
        assertThat(rows(fb, "cells")).isEmpty();

        Map<String, Object> none = result(ok(call("searchRoleMap", Map.of("folderId", "NO_FOLDER"), Map.of())));
        assertThat(rows(none, "roles")).isEmpty();
        assertNum(rows(none, "summary").get(0), "TOTAL_CNT", 0);
    }

    // ── checkRolePerms ────────────────────────────────────────────────

    @Test
    @DisplayName("checkRolePerms — grids.perms 로 저장 전 판정(SAME 막음 · PLUS · 자기 제외) · rank 5줄 · 오류 4가지")
    void checkRolePerms() {
        Map<String, Object> same = result(ok(call("checkRolePerms", Map.of(),
                Map.of("perms", List.of(p("objA", "search,save"), p("objB", "search"))))));
        assertThat(same.keySet()).containsExactly("summary", "rank");
        Map<String, Object> s = rows(same, "summary").get(0);
        assertThat(s.keySet()).containsExactly("VERDICT", "REASON_CD", "NEED_REASON_YN", "BEST_ROLE_ID", "BEST_PCT",
                "SUBSET_ROLE_ID", "DIFF_CNT", "PLUS_BASE_ROLE_ID", "PLUS_OBJECT_IDS", "FOLDER_CNT");
        assertThat(s).containsEntry("VERDICT", "BLOCK").containsEntry("REASON_CD", "SAME").containsEntry("BEST_ROLE_ID", "R_A")
                .containsEntry("NEED_REASON_YN", "N");
        assertNum(s, "FOLDER_CNT", 1);
        assertThat(rows(same, "rank")).extracting(r -> r.get("ROLE_ID")).containsExactly("R_A", "R_B", "R_C");

        // R_C 를 고치는 중 — 자기 자신과 견주지 않는다. R_A + objC(낱개 3 = 차이 3) → PLUS(차이 2 이하면 DIFF_SMALL 이 먼저)
        Map<String, Object> plus = rows(result(ok(call("checkRolePerms", Map.of("roleId", "R_C"),
                Map.of("perms", List.of(p("objA", "search,save"), p("objB", "search"), p("objC", "search,save")))))), "summary").get(0);
        assertThat(plus).containsEntry("REASON_CD", "PLUS").containsEntry("PLUS_BASE_ROLE_ID", "R_A")
                .containsEntry("PLUS_OBJECT_IDS", "objC").containsEntry("NEED_REASON_YN", "N");
        assertNum(plus, "FOLDER_CNT", 2);

        Map<String, Object> empty = rows(result(ok(call("checkRolePerms", Map.of(), Map.of("perms", List.of())))), "summary").get(0);
        assertThat(empty).containsEntry("VERDICT", "OK").containsEntry("REASON_CD", "EMPTY");

        assertError(call("checkRolePerms", Map.of(), Map.of("perms", List.of(p("objA", "search"), p("objA", "save")))), "PERM_BAD_ROW:");
        assertError(call("checkRolePerms", Map.of(), Map.of("perms", List.of(p(" ", "search")))), "PERM_BAD_ROW:");
        List<Map<String, Object>> many = new ArrayList<>();
        for (int i = 0; i < 201; i++) {
            many.add(p("o" + i, "search"));
        }
        assertError(call("checkRolePerms", Map.of(), Map.of("perms", many)), "PERM_BAD_ROW:");
        assertError(call("checkRolePerms", Map.of(), Map.of("perms", List.of(p("objZ", "search")))), "PERM_NO_OBJ:");
        assertError(call("checkRolePerms", Map.of("roleId", "SYSADMIN"), Map.of("perms", List.of(p("objA", "search")))), "PERM_SYSADMIN:");
    }

    // ── saveCmRoleMap 비슷함 검사(S1) ───────────────────────────────────

    @Test
    @DisplayName("saveCmRoleMap — 다른 역할과 같으면 PERM_SIM_SAME(안 씀), 포함이면 사유 없을 때 PERM_SIM_REASON · 있으면 쓰고 이력")
    void saveCmRoleMap_similarity() {
        // R_D 를 R_A 와 같게 → 막음
        assertError(call("saveCmRoleMap", Map.of("roleId", "R_D"), Map.of("perms", List.of(
                mapRow("R_D", "objA", "search,save", "MERGE"), mapRow("R_D", "objB", "search", "MERGE"),
                mapRow("R_D", "objD", null, "DEL")))), "PERM_SIM_SAME: R_D=R_A");
        assertThat(count("TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = 'R_D'")).isEqualTo(1);

        // R_B 에서 objB 를 빼면 R_A 안에 모두 들어감(SUBSET) → 사유 필요
        List<Map<String, Object>> drop = List.of(mapRow("R_B", "objB", null, "DEL"));
        assertError(call("saveCmRoleMap", Map.of("roleId", "R_B"), Map.of("perms", drop)), "PERM_SIM_REASON: R_B");
        assertThat(count("TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = 'R_B'")).isEqualTo(2);
        assertThat(count("TB_MCM_SEC_PERM_HIS")).isZero();

        Map<String, Object> saved = result(ok(call("saveCmRoleMap", Map.of("roleId", "R_B", "simReason", "조회 전용으로 따로 둠"),
                Map.of("perms", drop))));
        assertThat(saved).containsEntry("SIM_VERDICT", "WARN").containsEntry("SIM_REASON_CD", "SUBSET").containsEntry("SIM_ROLE_ID", "R_A");
        String applyId = String.valueOf(saved.get("APPLY_ID"));
        assertThat(applyId).startsWith("PA");
        assertThat(count("TB_MCM_SEC_ROLE_PERM WHERE ROLE_ID = 'R_B'")).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT APPLY_MEMO FROM TB_MCM_SEC_PERM_HIS WHERE APPLY_ID = ?", String.class, applyId))
                .isEqualTo("[포함] R_B⊂R_A · 사유: 조회 전용으로 따로 둠");
        assertThat(count("TB_MCM_SEC_PERM_HIS_DTL WHERE APPLY_ID = '" + applyId + "'")).isEqualTo(1);
    }

    // ── saveCleanState ────────────────────────────────────────────────

    @Test
    @DisplayName("saveCleanState — KEEP(할 일만, 지금 지문) → 권한 바뀌면 TODO · STALE → UNDO, 오류 6가지")
    void saveCleanState() {
        Map<String, Object> keep = result(ok(call("saveCleanState",
                Map.of("roleId", "R_A", "state", "KEEP", "reason", "부서 요청으로 그대로 둡니다"), Map.of())));
        assertThat(keep.keySet()).containsExactly("checks", "summary");
        assertThat(rows(keep, "checks")).singleElement().satisfies(r -> assertThat(r).containsEntry("ROLE_ID", "R_A")
                .containsEntry("CLEAN_ST", "KEEP").containsEntry("STALE_YN", "N").containsEntry("CLEAN_RSN", "부서 요청으로 그대로 둡니다")
                .containsEntry("CLEAN_USER_ID", "admin"));
        Map<String, Object> s = rows(keep, "summary").get(0);
        assertNum(s, "TODO_CNT", 2);
        assertNum(s, "QTR_DONE_CNT", 1);
        assertNum(s, "QTR_PCT", 33);
        assertThat(count("TB_MCM_SEC_ROLE_CLEAN WHERE TARGET_ID = 'R_A' AND CLEAN_ST = 'KEEP' AND PERM_FP IS NOT NULL")).isEqualTo(1);

        // R_D 는 칩 없음(NONE) — 할 일 아님. 아래에서 R_A 가 objD 를 가지면 R_D 는 「대부분 포함」 할 일이 되므로 먼저 본다
        assertError(call("saveCleanState", Map.of("roleId", "R_D", "state", "KEEP", "reason", "할 일 아님 시험"), Map.of()),
                "PERM_CLEAN_NOT_TODO:");

        // 권한이 바뀌면 다시 할 일(STALE)
        perm("R_A", "objD", "search");
        Map<String, Object> a = rowWith(rows(result(ok(call("searchRoleCheck", Map.of(), Map.of()))), "checks"), "ROLE_ID", "R_A");
        assertThat(a).containsEntry("CLEAN_ST", "TODO").containsEntry("STALE_YN", "Y");

        Map<String, Object> undo = result(ok(call("saveCleanState", Map.of("roleId", "R_A", "state", "UNDO"), Map.of())));
        assertThat(rows(undo, "checks").get(0)).containsEntry("CLEAN_ST", "TODO").containsEntry("STALE_YN", "N")
                .containsEntry("CLEAN_RSN", null);
        assertThat(count("TB_MCM_SEC_ROLE_CLEAN")).isZero();

        assertError(call("saveCleanState", Map.of("roleId", "R_A", "state", "UNDO"), Map.of()), "PERM_CLEAN_BAD_ST:");
        assertError(call("saveCleanState", Map.of("roleId", "R_B", "state", "KEEP", "reason", "짧음"), Map.of()), "PERM_CLEAN_REASON:");
        assertError(call("saveCleanState", Map.of("roleId", "R_B", "state", "DONE"), Map.of()), "PERM_BAD_ROW:");
        assertError(call("saveCleanState", Map.of("roleId", "SYSADMIN", "state", "UNDO"), Map.of()), "PERM_SYSADMIN:");
        assertError(call("saveCleanState", Map.of("roleId", "R_NONE", "state", "UNDO"), Map.of()), "PERM_NO_ROLE:");
    }

    // ── applyRoleClean ────────────────────────────────────────────────

    @Test
    @DisplayName("applyRoleClean OFF — 미리보기(저장 없음, impact 칸) → 적용(이력 · DONE 행), 잃는 사람 있으면 PERM_NEED_CONFIRM")
    void applyRoleClean_off() {
        Map<String, Object> off = Map.of("kind", "OFF", "targetRoleId", "R_B", "reason", "받는 사람 없는 같은 역할", "previewYn", "Y");
        Map<String, Object> preview = result(ok(call("applyRoleClean", off,
                Map.of("changes", List.of(row("TP", "ROLE", "OP", "UPD", "KEY1", "R_B", "USE_TP", "N"))))));
        assertThat(preview).containsKeys("summary", "impacts", "similar", "retire");
        assertThat(rows(preview, "summary").get(0)).containsKeys("GAIN_USER_CNT", "LOSE_USER_CNT", "SCREEN_CNT");
        assertThat(jdbc.queryForObject("SELECT USE_TP FROM TB_MCM_SEC_ROLE WHERE ROLE_ID = 'R_B'", String.class)).isEqualTo("Y");
        assertThat(count("TB_MCM_SEC_ROLE_CLEAN")).isZero();

        Map<String, Object> applied = result(ok(call("applyRoleClean", Map.of("kind", "OFF", "targetRoleId", "R_B",
                "reason", "받는 사람 없는 같은 역할"), Map.of("changes", List.of(row("TP", "ROLE", "OP", "UPD", "KEY1", "R_B", "USE_TP", "N"))))));
        Map<String, Object> res = rows(applied, "result").get(0);
        String applyId = String.valueOf(res.get("APPLY_ID"));
        assertThat(applyId).startsWith("PA");
        assertThat(jdbc.queryForObject("SELECT USE_TP FROM TB_MCM_SEC_ROLE WHERE ROLE_ID = 'R_B'", String.class)).isEqualTo("N");
        assertThat(jdbc.queryForMap("SELECT CLEAN_ST, APPLY_ID, CLEAN_RSN, PROC_USER_ID FROM TB_MCM_SEC_ROLE_CLEAN WHERE TARGET_ID = 'R_B'"))
                .containsEntry("CLEAN_ST", "DONE").containsEntry("APPLY_ID", applyId)
                .containsEntry("CLEAN_RSN", "받는 사람 없는 같은 역할").containsEntry("PROC_USER_ID", "admin");
        assertThat(count("TB_MCM_SEC_PERM_HIS WHERE APPLY_ID = '" + applyId + "' AND APPLY_MEMO = '받는 사람 없는 같은 역할'")).isEqualTo(1);
        assertThat(rowWith(rows(result(ok(call("searchRoleCheck", Map.of(), Map.of()))), "checks"), "ROLE_ID", "R_B"))
                .containsEntry("CLEAN_ST", "DONE");

        // R_D 를 끄면 u1 이 objD 를 잃는다 → 확인 필요, 확인하면 적용
        Map<String, List<Map<String, Object>>> offD = Map.of("changes", List.of(row("TP", "ROLE", "OP", "UPD", "KEY1", "R_D", "USE_TP", "N")));
        assertError(call("applyRoleClean", Map.of("kind", "OFF", "targetRoleId", "R_D", "reason", "안 쓰는 화면 역할"), offD),
                "PERM_NEED_CONFIRM:");
        assertThat(count("TB_MCM_SEC_ROLE_CLEAN WHERE TARGET_ID = 'R_D'")).isZero();
        ok(call("applyRoleClean", Map.of("kind", "OFF", "targetRoleId", "R_D", "reason", "안 쓰는 화면 역할", "confirmLoss", "Y"), offD));
        assertThat(count("TB_MCM_SEC_ROLE_CLEAN WHERE TARGET_ID = 'R_D' AND CLEAN_ST = 'DONE'")).isEqualTo(1);
    }

    @Test
    @DisplayName("applyRoleClean MERGE · SPLIT — 작업대 초안 줄 그대로 적용, 끈 역할마다 DONE 행")
    void applyRoleClean_mergeSplit() {
        Map<String, List<Map<String, Object>>> merge = Map.of("changes", List.of(
                row("TP", "GRP_ROLE", "OP", "ADD", "KEY1", "G_A", "KEY2", "R_B"),
                row("TP", "GRP_ROLE", "OP", "DEL", "KEY1", "G_A", "KEY2", "R_A"),
                row("TP", "ROLE", "OP", "UPD", "KEY1", "R_A", "USE_TP", "N", "RETIRE_TP", "MERGE", "INTO_ROLE_IDS", "R_B")));
        assertPreviewOnly(Map.of("kind", "MERGE", "targetRoleId", "R_A", "reason", "R_B 와 권한이 같음", "previewYn", "Y"), merge);
        ok(call("applyRoleClean", Map.of("kind", "MERGE", "targetRoleId", "R_A", "reason", "R_B 와 권한이 같음"), merge));
        assertThat(count("TB_MCM_SEC_ROLE_CLEAN WHERE TARGET_ID = 'R_A' AND CLEAN_ST = 'DONE'")).isEqualTo(1);
        assertThat(count("TB_MCM_SEC_ROLEGROUP_MAPPING WHERE ROLE_GROUP_ID = 'G_A' AND ROLE_ID = 'R_B'")).isEqualTo(1);

        Map<String, List<Map<String, Object>>> split = Map.of("changes", List.of(
                row("TP", "ROLE", "OP", "ADD", "KEY1", "R_C2", "ROLE_NM", "C 조각", "ROLE_DESC", "나누기 시험으로 만든 작은 역할"),
                row("TP", "ROLE_OBJ", "OP", "ADD", "KEY1", "R_C2", "KEY2", "objC", "BTN_PERM", "search"),
                row("TP", "GRP_ROLE", "OP", "ADD", "KEY1", "G_A", "KEY2", "R_C2"),
                row("TP", "GRP_ROLE", "OP", "DEL", "KEY1", "G_A", "KEY2", "R_C"),
                row("TP", "ROLE", "OP", "UPD", "KEY1", "R_C", "USE_TP", "N", "RETIRE_TP", "SPLIT", "INTO_ROLE_IDS", "R_B,R_C2")));
        int hisBefore = count("TB_MCM_SEC_PERM_HIS");
        assertPreviewOnly(Map.of("kind", "SPLIT", "targetRoleId", "R_C", "reason", "기존 역할 + 작은 역할로", "previewYn", "Y"), split);
        assertThat(count("TB_MCM_SEC_PERM_HIS")).isEqualTo(hisBefore);
        assertThat(count("TB_MCM_SEC_ROLE WHERE ROLE_ID = 'R_C2'")).isZero();
        ok(call("applyRoleClean", Map.of("kind", "SPLIT", "targetRoleId", "R_C", "reason", "기존 역할 + 작은 역할로"), split));
        assertThat(count("TB_MCM_SEC_ROLE_CLEAN WHERE TARGET_ID = 'R_C' AND CLEAN_ST = 'DONE'")).isEqualTo(1);
        assertThat(count("TB_MCM_SEC_ROLE WHERE ROLE_ID = 'R_C2' AND USE_TP = 'Y'")).isEqualTo(1);
    }

    @Test
    @DisplayName("applyRoleClean 거절 — 엉뚱한 변경 종류 · kind 모양 · kind 값 · 사유 · SYSADMIN, 아무것도 안 씀")
    void applyRoleClean_rejects() {
        Map<String, Object> off = Map.of("kind", "OFF", "targetRoleId", "R_B", "reason", "받는 사람 없는 같은 역할");
        List<Map<String, Object>> offRow = List.of(row("TP", "ROLE", "OP", "UPD", "KEY1", "R_B", "USE_TP", "N"));
        assertError(call("applyRoleClean", off, Map.of("changes", List.of(row("TP", "USER_GRP", "OP", "ADD", "KEY1", "u1", "KEY2", "G_A")))),
                "PERM_BAD_VALUE: changes");
        assertError(call("applyRoleClean", off, Map.of("changes", List.of(offRow.get(0),
                row("TP", "ROLE_OBJ", "OP", "DEL", "KEY1", "R_B", "KEY2", "objA")))), "PERM_BAD_VALUE: changes");
        assertError(call("applyRoleClean", off, Map.of("changes", List.of(offRow.get(0),
                row("TP", "ROLE", "OP", "ADD", "KEY1", "R_X", "ROLE_NM", "X", "ROLE_DESC", "OFF 에 새 역할은 안 됨")))), "PERM_BAD_VALUE: changes");
        assertError(call("applyRoleClean", Map.of("kind", "MERGE", "targetRoleId", "R_B", "reason", "받는 사람 없는 같은 역할"),
                Map.of("changes", offRow)), "PERM_BAD_VALUE: kind");
        assertError(call("applyRoleClean", Map.of("kind", "OFF", "targetRoleId", "R_A", "reason", "받는 사람 없는 같은 역할"),
                Map.of("changes", offRow)), "PERM_BAD_VALUE: kind");
        assertError(call("applyRoleClean", Map.of("kind", "DROP", "targetRoleId", "R_B", "reason", "받는 사람 없는 같은 역할"),
                Map.of("changes", offRow)), "PERM_BAD_VALUE: kind");
        assertError(call("applyRoleClean", Map.of("kind", "OFF", "targetRoleId", "R_B", "reason", "짧음"),
                Map.of("changes", offRow)), "PERM_CLEAN_REASON:");
        assertError(call("applyRoleClean", Map.of("kind", "OFF", "targetRoleId", "SYSADMIN", "reason", "받는 사람 없는 같은 역할"),
                Map.of("changes", offRow)), "PERM_SYSADMIN:");
        assertThat(count("TB_MCM_SEC_ROLE_CLEAN")).isZero();
        assertThat(count("TB_MCM_SEC_PERM_HIS")).isZero();
    }

    // ── 작업대 별칭 4개 ────────────────────────────────────────────────

    @Test
    @DisplayName("별칭 — searchRoleCompare · searchMergePlan · searchSplitPlan · searchRolePerm 이 역할 관리 BPMN 에서 작업대와 같은 칸을 낸다(그룹 이름 칸 포함)")
    void benchAliases() {
        // 같은 params 를 작업대(commPermBench) 같은 이름 분기에도 보내 응답 전체가 같은지 본다
        sameAsBench("searchRoleCompare", Map.of("roleA", "R_A", "roleB", "R_C"));
        sameAsBench("searchMergePlan", Map.of("keepRoleId", "R_B", "retireRoleId", "R_A"));
        sameAsBench("searchSplitPlan", Map.of("roleId", "R_C", "splitTp", "FOLDER"));
        sameAsBench("searchRolePerm", Map.of("roleId", "R_C"));


        Map<String, Object> merge = result(ok(call("searchMergePlan", Map.of("keepRoleId", "R_B", "retireRoleId", "R_A"), Map.of())));
        assertThat(merge.keySet()).containsExactly("summary", "groups", "onlyRetire");
        assertThat(rows(merge, "groups")).singleElement().satisfies(g -> assertThat(g)
                .containsEntry("ROLE_GROUP_ID", "G_A").containsEntry("HAS_KEEP_YN", "N").containsEntry("ROLE_GROUP_NM", "가 그룹"));

        Map<String, Object> split = result(ok(call("searchSplitPlan", Map.of("roleId", "R_C", "splitTp", "FOLDER"), Map.of())));
        assertThat(split.keySet()).containsExactly("summary", "parts", "partPerms", "screens", "groups");
        assertThat(rows(split, "groups")).singleElement().satisfies(g -> assertThat(g)
                .containsEntry("ROLE_GROUP_ID", "G_A").containsEntry("ROLE_GROUP_NM", "가 그룹"));

        List<Map<String, Object>> perms = grid(ok(call("searchRolePerm", Map.of("roleId", "R_C"), Map.of())), "perms");
        assertThat(perms).extracting(r -> r.get("OBJECT_ID")).contains("objA", "objB", "objC");
    }

    /** 역할 관리 별칭 응답 = 작업대 응답(data · grids 전부). */
    private static void sameAsBench(String action, Map<String, Object> params) {
        CactusResponse mine = ok(call(action, params, Map.of()));
        CactusResponse bench = ok(executor.execute("commPermBench", action, new CactusRequest(
                new RequestMeta(TestIdentity.user, "commPermBench"), new HashMap<>(params), new LinkedHashMap<>())));
        assertThat(mine.getData()).as("%s data", action).isEqualTo(bench.getData());
        // GridResult 는 equals 가 없다 — 그리드 이름과 줄로 견준다
        Map<String, GridResult> mg = mine.getGrids() == null ? Map.of() : mine.getGrids();
        Map<String, GridResult> bg = bench.getGrids() == null ? Map.of() : bench.getGrids();
        assertThat(mg.keySet()).as("%s grids", action).isEqualTo(bg.keySet());
        mg.forEach((k, v) -> assertThat(v.getRows()).as("%s grids.%s", action, k).isEqualTo(bg.get(k).getRows()));
    }

    // ── 자료 도우미 ────────────────────────────────────────────────────

    private static void role(String id, String useTp) {
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE (ROLE_ID, ROLE_NM, USE_TP, C_AT) VALUES (?, ?, ?, TIMESTAMP '2026-01-01 00:00:00')",
                id, id + " 역할", useTp);
    }

    private static void folder(String id, String nm, String parent) {
        jdbc.update("INSERT INTO TB_MCM_SEC_MENU_FLD (MENU_ID, MENU_SEQ, MENU_NM, PARENT_MENU_ID, USE_TP, MENU_VIEW_YN)"
                + " VALUES (?, '1', ?, ?, 'Y', 'Y')", id, nm, parent);
    }

    /** 오브젝트 + 그 폴더의 화면 메뉴. 시작일은 지난 날(DB · JVM 시계 차이로 「시작 전」이 되지 않게). */
    private static void screen(String obj, String folderId, String btn) {
        jdbc.update("INSERT INTO TB_MCM_SEC_OBJ (OBJECT_ID, OBJECT_NM, SYSTEM_CODE, USE_TP, BTN_PERM, START_ACTIVE_DATE)"
                + " VALUES (?, ?, 'mcm', 'Y', ?, TIMESTAMP '2026-01-01 00:00:00')", obj, obj + " 화면", btn);
        jdbc.update("INSERT INTO TB_MCM_SEC_MENU (MENU_ID, MENU_SEQ, MENU_NM, MENU_TP, OBJECT_ID, USE_TP, MENU_VIEW_YN, PARENT_MENU_ID)"
                + " VALUES (?, '001', ?, 'WEB', ?, 'Y', 'Y', ?)", "M_" + obj, obj + " 화면", obj, folderId);
    }

    private static void perm(String role, String obj, String btn) {
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE_PERM (ROLE_ID, OBJECT_ID, BTN_PERM) VALUES (?, ?, ?)", role, obj, btn);
    }

    private static void clean(String role, String st, String fp, String rsn, LocalDateTime at) {
        jdbc.update("INSERT INTO TB_MCM_SEC_ROLE_CLEAN (TARGET_TP, TARGET_ID, CLEAN_ST, PERM_FP, CLEAN_RSN, PROC_USER_ID, PROC_AT)"
                + " VALUES ('ROLE', ?, ?, ?, ?, 'admin', ?)", role, st, fp, rsn, Timestamp.valueOf(at));
    }

    /** 미리보기 = 작업대 impact 묶음 칸, 정리 상태 · 대상 역할 그대로. */
    private static void assertPreviewOnly(Map<String, Object> params, Map<String, List<Map<String, Object>>> grids) {
        int cleans = count("TB_MCM_SEC_ROLE_CLEAN");
        Map<String, Object> preview = result(ok(call("applyRoleClean", params, grids)));
        assertThat(preview).containsKeys("summary", "impacts", "similar", "retire");
        assertThat(rows(preview, "retire")).allSatisfy(r -> assertThat(r).containsKey("ROLE_ID"));
        assertThat(count("TB_MCM_SEC_ROLE_CLEAN")).isEqualTo(cleans);
        assertThat(jdbc.queryForObject("SELECT USE_TP FROM TB_MCM_SEC_ROLE WHERE ROLE_ID = ?", String.class, params.get("targetRoleId")))
                .isEqualTo("Y");
    }

    /** saveCmRoleMap grids.perms 한 줄. */
    private static Map<String, Object> mapRow(String roleId, String obj, String btn, String opTp) {
        return row("ROLE_ID", roleId, "OBJECT_ID", obj, "BTN_PERM", btn, "POPUP_PERM", null, "DATA_PERM", null, "OP_TP", opTp);
    }

    private static Map<String, Object> row(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put((String) kv[i], kv[i + 1]);
        }
        return m;
    }

    private static Map<String, Object> p(String obj, String btn) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("OBJECT_ID", obj);
        m.put("BTN_PERM", btn);
        m.put("POPUP_PERM", null);
        return m;
    }

    private static CactusResponse call(String action, Map<String, Object> params, Map<String, List<Map<String, Object>>> grids) {
        Map<String, GridData> g = new LinkedHashMap<>();
        grids.forEach((k, v) -> g.put(k, new GridData(new ArrayList<>(v))));
        return executor.execute(SVC, action, new CactusRequest(new RequestMeta(TestIdentity.user, "commRoleMng"),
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
                    SecObjRepository.class, SecUserRepository.class, SecRoleCleanRepository.class, SecRoleGroupRepository.class, SecRoleRepository.class}),
            transactionManagerRef = "transactionManager")
    @ComponentScan(
            basePackages = {"com.dongkuk.dmes.mcm.csa.commPermBench", "com.dongkuk.dmes.mcm.csa.commTeamStdMng", "com.dongkuk.dmes.mcm.csa.commPerm",
                    "com.dongkuk.dmes.mcm.security.perm"},
            excludeFilters = @ComponentScan.Filter(type = FilterType.ANNOTATION, classes = Configuration.class))
    // 역할 관리 bean = commRoleMngCleanService · commRoleMngService(saveCmRoleMap) — 별칭은 작업대 bean(commPermBench 스캔)이 받는다
    @Import({CommObjMngQuery.class, com.dongkuk.dmes.mcm.repository.CommPermQueryRepository.class,
            com.dongkuk.dmes.mcm.csa.commTeamStdMng.repository.CommTeamStdMngQueryRepository.class,
            CommRoleMngQuery.class, CommRoleMngCleanService.class, CommRoleMngService.class,
            com.dongkuk.dmes.mcm.repository.SecRoleMappingNativeRepository.class})
    static class Config {

        @Bean(destroyMethod = "close")
        DataSource dataSource() {
            return McmOraTestDb.appDataSource("comm-role-mng-oasis");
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
    }
}
