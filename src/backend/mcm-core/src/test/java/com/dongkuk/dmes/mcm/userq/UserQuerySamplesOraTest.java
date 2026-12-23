package com.dongkuk.dmes.mcm.userq;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.dongkuk.dmes.mcm.ai.agent.report.DispatchSampleReport;
import com.dongkuk.dmes.mcm.ai.agent.report.Fact;
import com.dongkuk.dmes.mcm.ai.agent.report.ReportRows;
import com.dongkuk.dmes.mcm.dept.DeptLookup;
import com.dongkuk.dmes.mcm.dept.Depts;
import com.dongkuk.dmes.mcm.userq.dto.UserQueryMngRequest;
import com.dongkuk.dmes.mcm.userq.dto.UserQueryRequest;
import com.dongkuk.dmes.mcm.userq.entity.UserQueryDef;
import com.dongkuk.dmes.mcm.userq.repository.UserQueryAssignRepository;
import com.dongkuk.dmes.mcm.userq.repository.UserQueryDefRepository;
import com.dongkuk.dmes.mcm.userq.repository.UserQueryStore;
import com.dongkuk.dmes.mcm.userq.service.UserQueryMngService;
import com.dongkuk.dmes.mcm.userq.service.UserQueryService;
import com.dongkuk.dmes.mcm.widget.common.WidgetUserContext;
import com.dongkuk.dmes.mcm.widget.common.WidgetUserContextResolver;
import com.dongkuk.dmes.mcm.widget.def.repository.WidgetDefRepository;
import com.dongkuk.dmes.mcm.common.code.FakeMasterCodeLookup;
import com.dongkuk.dmes.mcm.widget.query.QueryCodeLookup;
import com.dongkuk.dmes.mcm.widget.query.WidgetQueryDataSource;
import com.dongkuk.dmes.mcm.widget.query.WidgetQueryExecutor;
import com.dongkuk.dmes.mcm.widget.query.WidgetQueryResult;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 견본 정의 9개(Flyway V15·V63, 스펙 2026-10-10-custom-report-v2-design §6) — 각각 저장 검사(SqlGuard·입력·출력 정의·queryId 형식)를 지나고
 * 기본값으로 실행되며, SQL 본문을 고르는 견본이 없다. 시험 공용 PDB 는 행만 지우므로 V15 문장을 읽어 직접 다시 넣는다.
 */
@SpringJUnitConfig(UserQueryOraConfig.class)
class UserQuerySamplesOraTest {

    private static final WidgetUserContext ADMIN = new WidgetUserContext("admin", "관리자", "IT", "IT", List.of("IT"));
    private static final List<String> IDS = List.of("SAMPLE_USER_FIND", "SAMPLE_JOB_RUN_HIST", "SAMPLE_WIDGET_BY_CTG",
            "SAMPLE_SCREEN_USAGE", "SAMPLE_MENU_ACTIVE", "SAMPLE_USRQ_LIST", "SAMPLE_ROW_LIMIT", "SAMPLE_MY_INFO", "SAMPLE_DISPATCH_INQ");

    @Autowired DataSource dataSource;
    @Autowired JdbcTemplate jdbc;
    @Autowired TransactionTemplate tx;
    @Autowired UserQueryDefRepository defRepository;
    @Autowired UserQueryAssignRepository assignRepository;
    @Autowired UserQueryStore store;
    private UserQueryMngService mng;
    private UserQueryService user;

    @BeforeEach
    void setUp() {
        clean();
        jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_SEC_USER (USER_ID, USER_NM, DEPT_CD, USE_TP) VALUES ('admin', '관리자', 'IT', 'Y')");
        WidgetUserContextResolver resolver = mock(WidgetUserContextResolver.class);
        when(resolver.current()).thenReturn(ADMIN);
        WidgetQueryExecutor executor = new WidgetQueryExecutor(mock(WidgetDefRepository.class), resolver, WidgetQueryDataSource.shared(dataSource));
        QueryCodeLookup lookup = new QueryCodeLookup() {
            public Set<String> items(String groupCd) { return Set.of(); }
            public boolean groupExists(String groupCd) { return true; } // 견본이 쓰는 그룹은 시더가 넣는다 — 여기서는 있다고 본다
        };
        executor.setCodeLookup(lookup);
        mng = new UserQueryMngService(defRepository, assignRepository, store, executor, DeptLookup.of(Depts.EMPTY));
        mng.setCodeLookup(lookup);
        mng.setMasterCodeLookup(new FakeMasterCodeLookup().with("USRQ_CTG", "SAMPLE")); // 견본 분류(MDM V15)
        user = new UserQueryService(defRepository, assignRepository, store, executor, resolver);
        insertSamples();
    }

    @AfterEach
    void clean() {
        jdbc.update("DELETE FROM MCMAPUSER.TB_MCM_USRQ_ASSIGN");
        jdbc.update("DELETE FROM MCMAPUSER.TB_MCM_USRQ_DEF");
        jdbc.update("DELETE FROM MCMAPUSER.TB_MCM_SEC_USER WHERE USER_ID = 'admin'");
    }

    /**
     * V15 문장(주석 제외, 「;」 줄바꿈으로 나눔)을 실행한다. 두 번 실행해도 중복이 없는지(멱등)도 함께 본다.
     * 이어서 뒤 V 파일이 견본을 고친 문장(V23 — 견본 SQL 의 ORDER BY FULL_SEQ 를 MENU_SEQ 로,
     * V47 — 화면 사용 표 이름을 TB_MCM_SEC_ 로, V48 — SAMPLE_USER_FIND 의 부서 표 조인을 뺀다)도 같은 순서로 두 번 실행한다.
     * 칸을 지우는 PL/SQL 블록 등 견본 표가 아닌 문장은 건너뛴다(시험 PDB 는 Flyway 가 이미 적용했다).
     */
    private void insertSamples() {
        for (int pass = 0; pass < 2; pass++) {
            for (String statement : statementsOf("V15__user_query_samples.sql")) jdbc.execute(statement);
            for (String statement : statementsOf("V23__drop_menu_full_seq.sql")) {
                if (statement.stripLeading().startsWith("UPDATE TB_MCM_USRQ_DEF")) jdbc.execute(statement);
            }
            for (String statement : statementsOf("V47__rename_sec_tables_to_mcm.sql")) {
                if (statement.stripLeading().startsWith("UPDATE TB_MCM_USRQ_DEF")) jdbc.execute(statement);
            }
            for (String statement : statementsOf("V48__drop_dept_info.sql")) {
                if (statement.stripLeading().startsWith("UPDATE TB_MCM_USRQ_DEF")) jdbc.execute(statement);
            }
            for (String statement : statementsOf("V63__sample_dispatch_report.sql")) {
                if (statement.stripLeading().startsWith("insert into TB_MCM_USRQ_DEF")) jdbc.execute(statement);
            }
        }
    }

    private static List<String> statementsOf(String file) {
        String script;
        try {
            script = new String(new ClassPathResource("db/migration/oracle/mcmapuser/" + file).getInputStream().readAllBytes(),
                    StandardCharsets.UTF_8);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
        String body = Arrays.stream(script.split("\r?\n")).filter(l -> !l.startsWith("--")).reduce("", (a, b) -> a + b + "\n");
        return Arrays.stream(body.split(";\\s*\n")).filter(s -> !s.isBlank()).toList();
    }

    @Test
    @DisplayName("견본 9개가 들어가고 이름·분류·모듈 규칙을 지키며 SQL 본문을 응답에 싣지 않는다")
    void sampleRows() {
        List<UserQueryDef> defs = defRepository.findAll();
        assertThat(defs).extracting(UserQueryDef::getQueryId).containsExactlyInAnyOrderElementsOf(IDS);
        Pattern id = Pattern.compile("^[A-Z][A-Z0-9_]{2,39}$");
        for (UserQueryDef d : defs) {
            assertThat(id.matcher(d.getQueryId()).matches()).as(d.getQueryId()).isTrue();
            assertThat(d.getQueryNm()).startsWith("[견본] ");
            assertThat(d.getCategoryCd()).isEqualTo("SAMPLE");
            assertThat(d.getModuleCd()).isEqualTo("MCM");
            assertThat(d.getSqlText()).doesNotContain("SQL_TEXT"); // 견본이 SQL 본문 열을 고르지 않는다
            assertThat(d.getSqlText()).doesNotContain("TB_MCM_DEPT_INFO"); // V48 — 부서는 MDM 마스터 코드 DEPT
        }
    }

    @Test
    @DisplayName("견본마다 저장 검사(validateSql·조건·출력 정의)를 지난다 — 관리자 저장 경로로 같은 값을 다시 저장")
    void everySampleSavesAgain() {
        for (String queryId : IDS) {
            UserQueryDef d = defRepository.findById(queryId).orElseThrow();
            UserQueryMngRequest r = new UserQueryMngRequest();
            r.setQueryId(d.getQueryId());
            r.setQueryNm(d.getQueryNm());
            r.setCategoryCd(d.getCategoryCd());
            r.setModuleCd(d.getModuleCd());
            r.setQueryDesc(d.getQueryDesc());
            r.setSqlText(d.getSqlText());
            r.setParamsJson(d.getParamsJson());
            r.setColumnsJson(d.getColumnsJson());
            r.setMaxRowCnt(d.getMaxRowCnt());
            r.setUseYn(d.getUseYn());
            r.setVer(d.getVersion());
            Map<String, Object> saved = tx.execute(t -> mng.save(r));
            assertThat(saved).as(queryId).containsEntry("queryId", queryId);
        }
    }

    @Test
    @DisplayName("견본마다 기본값만으로 실행되고, 행 잘림 견본은 20행에서 잘린다")
    void everySampleRunsWithDefaults() {
        for (String queryId : IDS) jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_USRQ_ASSIGN (QUERY_ID, USER_ID) VALUES (?, 'admin')", queryId);
        for (String queryId : IDS) {
            UserQueryRequest req = new UserQueryRequest();
            req.setQueryId(queryId);
            Map<String, Object> out = user.run(req);
            assertThat(out).as(queryId).containsKeys("columns", "rows", "truncated");
        }
        UserQueryRequest limit = new UserQueryRequest();
        limit.setQueryId("SAMPLE_ROW_LIMIT");
        Map<String, Object> out = user.run(limit);
        assertThat((List<?>) out.get("rows")).hasSize(20);
        assertThat(out).containsEntry("truncated", true).containsEntry("maxRowCnt", 20);
        UserQueryRequest mine = new UserQueryRequest();
        mine.setQueryId("SAMPLE_MY_INFO");
        @SuppressWarnings("unchecked")
        Map<String, Object> row = ((List<Map<String, Object>>) user.run(mine).get("rows")).get(0);
        assertThat(row).containsEntry("USER_ID", "admin");
        // 값을 준 실행: 다중 선택·기간
        UserQueryRequest hist = new UserQueryRequest();
        hist.setQueryId("SAMPLE_JOB_RUN_HIST");
        hist.setParamsJson("{\"fromDt\":\"2026-10-01\",\"toDt\":\"2026-10-31\",\"status\":[\"OK\",\"FAIL\"]}");
        assertThat(user.run(hist)).containsKey("rows");
    }

    @Test
    @DisplayName("[견본] 배차정보 조회 — 기본 기간으로 화면 견본 82건이 모두 나오고, 보고서 집계가 화면과 같다")
    void dispatchSample() throws Exception {
        jdbc.update("INSERT INTO MCMAPUSER.TB_MCM_USRQ_ASSIGN (QUERY_ID, USER_ID) VALUES ('SAMPLE_DISPATCH_INQ', 'admin')");
        DispatchSampleReport report = new DispatchSampleReport();
        LocalDate day = LocalDate.of(2026, 12, 22);
        UserQueryRequest req = new UserQueryRequest();
        req.setQueryId(report.queryId());
        assertThat((List<?>) user.run(req).get("rows")).hasSize(82);
        req.setParamsJson(new ObjectMapper().writeValueAsString(report.params(day)));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) user.run(req).get("rows");
        assertThat(rows).hasSize(82);
        assertThat(rows.get(0)).containsEntry("ALC_CAR_NO", "20261102A0002").containsEntry("SMTL_SLP_NM", "100352(대성자원개발)");
        Map<String, String> facts = report.facts(day, new ReportRows(Map.of(day, new WidgetQueryResult(List.of(), rows, false)))).stream()
                .collect(Collectors.toMap(Fact::key, Fact::text));
        assertThat(facts).containsEntry("car_cnt", "82건").containsEntry("confirm_cnt", "81건").containsEntry("done_cnt", "1건").containsEntry("vendor_cnt", "21곳")
                .containsEntry("general_cnt", "75건").containsEntry("summary_cnt", "6건").containsEntry("out_cnt", "1건").containsEntry("sample_cnt", "3건")
                .containsEntry("top_vendor", "100352(대성자원개발)").containsEntry("top_vendor_cnt", "31건");
    }
}
