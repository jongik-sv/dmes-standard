package com.dongkuk.dmes.mdm.common.rule;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.cactus.common.ErrorCode;
import com.dongkuk.dmes.mdm.common.rule.definition.StoredDefinitionException;
import com.dongkuk.dmes.mdm.contract.common.MdmErrorCode;
import com.dongkuk.dmes.mdm.common.rule.dto.RuleSetRunRequest;
import com.dongkuk.dmes.mdm.common.rule.dto.RuleSetRunResult;
import com.dongkuk.dmes.mdm.common.testdb.AbstractMdmSharedDbTest;
import com.dongkuk.dmes.mdm.dme.DmeTestSupport;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import com.dongkuk.dmes.mdm.engine.expr.AstExporter;
import com.dongkuk.dmes.mdm.engine.expr.EngineEvaluationException;
import com.dongkuk.dmes.mdm.engine.expr.MdmEvaluator;
import com.dongkuk.dmes.mdm.engine.rule.RuleSetResult;
import com.dongkuk.dmes.mdm.engine.rule.RunTrace;
import com.dongkuk.dmes.mdm.engine.spi.DefinitionLookup.NodeKind;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

/** RuleSetRunner(spec §6.2, 계획 Task 11) — 저장된 세트 실행, 저장 전 흐름 기록 실행, OASIS DTO 입구. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.MOCK)
@ActiveProfiles("local")
@Import(DmeTestSupport.Config.class)
class RuleSetRunnerTest extends AbstractMdmSharedDbTest {

    static final String IF_FLOW = "{\"version\":1,\"nodes\":[{\"id\":\"start\",\"kind\":\"START\"},{\"id\":\"if1\",\"kind\":\"IF\"},"
            + "{\"id\":\"r1\",\"kind\":\"RULE\",\"ruleId\":\"QLTY_GRD_JDG\"},{\"id\":\"m1\",\"kind\":\"MERGE\",\"splitId\":\"if1\"},"
            + "{\"id\":\"end\",\"kind\":\"END\"}],\"edges\":[{\"id\":\"e1\",\"from\":\"start\",\"to\":\"if1\"},"
            + "{\"id\":\"e2\",\"from\":\"if1\",\"to\":\"m1\",\"order\":1,\"cond\":\"COIL_THK >= 3\"},"
            + "{\"id\":\"e3\",\"from\":\"if1\",\"to\":\"r1\",\"otherwise\":true},"
            + "{\"id\":\"e4\",\"from\":\"r1\",\"to\":\"m1\"},{\"id\":\"e5\",\"from\":\"m1\",\"to\":\"end\"}]}";

    /** 새 형식(합류 없음) — if1 [e2 "COIL_THK >= 3" → end](끝내는 갈래) [그 외 e3 → r1] → r1 → end. */
    static final String IF_FLOW_NEW = "{\"version\":1,\"nodes\":[{\"id\":\"start\",\"kind\":\"START\"},{\"id\":\"if1\",\"kind\":\"IF\"},"
            + "{\"id\":\"r1\",\"kind\":\"RULE\",\"ruleId\":\"QLTY_GRD_JDG\"},{\"id\":\"end\",\"kind\":\"END\"}],\"edges\":[{\"id\":\"e1\",\"from\":\"start\",\"to\":\"if1\"},"
            + "{\"id\":\"e2\",\"from\":\"if1\",\"to\":\"end\",\"order\":1,\"cond\":\"COIL_THK >= 3\"},"
            + "{\"id\":\"e3\",\"from\":\"if1\",\"to\":\"r1\",\"otherwise\":true},{\"id\":\"e4\",\"from\":\"r1\",\"to\":\"end\"}]}";

    static final Map<String, Object> RECORD = Map.of("COIL_THK", new BigDecimal("2.0"), "COIL_WID", new BigDecimal("1200"), "SURF_GRD", "A");
    static final Instant TS = Instant.parse("2026-03-01T00:00:00Z");

    @Autowired
    RuleSetRunner runner;
    @Autowired
    JdbcTemplate jdbc;
    @Autowired
    MdmEvaluator evaluator;

    @BeforeEach
    void seed() {
        DmeTestSupport.clear(jdbc);
        DmeTestSupport.clearDictionary(jdbc);
        DmeTestSupport.sampleRule(jdbc);
        DmeTestSupport.ruleSet(jdbc, "RS_LINE", "한 줄", "[\"QLTY_GRD_JDG\"]", "INUSE", 0);
        DmeTestSupport.ruleSet(jdbc, "RS_IF", "흐름", "[\"QLTY_GRD_JDG\"]", "INUSE", 0);
        DmeTestSupport.ruleSetFlow(jdbc, "RS_IF", IF_FLOW);
    }

    @Test
    void 한_줄_세트를_실행하면_결과와_경로를_돌려준다() {
        RuleSetResult r = runner.run("RS_LINE", RECORD, TS);

        assertEquals("A", r.finalValues().get("QLTY_GRD"));
        assertEquals(0, new BigDecimal("1.05").compareTo((BigDecimal) r.finalValues().get("PRC_FCT")));
        assertEquals(List.of("start", "r1", "end"), r.path().stream().map(RuleSetResult.PathStep::nodeId).toList());
    }

    @Test
    void 흐름_세트는_고른_갈래만_실행한다() {
        RuleSetResult r = runner.run("RS_IF", RECORD, TS);

        assertEquals("A", r.finalValues().get("QLTY_GRD"));
        RuleSetResult.PathStep ifStep = r.path().stream().filter(p -> p.kind() == NodeKind.IF).findFirst().orElseThrow();
        assertEquals("e3", ifStep.chosenEdgeId());

        RuleSetResult skipped = runner.run("RS_IF", Map.of("COIL_THK", new BigDecimal("3.5"), "COIL_WID", new BigDecimal("1200"), "SURF_GRD", "A"), TS);
        assertEquals(Map.of(), skipped.finalValues());
    }

    @Test
    void 판정_시각이_없으면_서비스_시계를_쓴다() {
        RuleSetResult r = runner.run("RS_LINE", RECORD, null);
        assertEquals(DmeTestSupport.NOW_INSTANT, r.evalTs());
    }

    @Test
    void 판정_오류는_엔진_예외로_올라간다() {
        assertThrows(EngineEvaluationException.class, () -> runner.run("RS_NONE", RECORD, TS));
    }

    @Test
    void 저장하지_않은_흐름도_기록_실행한다() {
        RunTrace t = runner.trace(IF_FLOW, RECORD, TS);

        assertNull(t.violations());
        assertEquals(List.of("start", "if1", "r1", "m1", "end"), t.nodes().stream().map(RunTrace.NodeTrace::nodeId).toList());
        assertEquals("A", t.finalValues().get("QLTY_GRD"));
    }

    @Test
    void 새_형식_흐름은_합류_기록_없이_실행하고_IF_갈래로_끝내면_정상_완료다() {
        RunTrace t = runner.trace(IF_FLOW_NEW, RECORD, TS);
        assertNull(t.violations());
        assertNull(t.endedBy());
        assertEquals(List.of("start", "if1", "r1", "end"), t.nodes().stream().map(RunTrace.NodeTrace::nodeId).toList());
        assertEquals("A", t.finalValues().get("QLTY_GRD"));
        RunTrace ended = runner.trace(IF_FLOW_NEW, Map.of("COIL_THK", new BigDecimal("3.5"), "COIL_WID", new BigDecimal("1200"), "SURF_GRD", "A"), TS);
        assertNull(ended.violations());
        assertNull(ended.endedBy());
        assertEquals(List.of("start", "if1", "end"), ended.nodes().stream().map(RunTrace.NodeTrace::nodeId).toList());
        assertEquals(Map.of(), ended.finalValues());
    }

    @Test
    void 조립에_실패한_행이_있는_룰은_기본_행으로_넘어가지_않고_던진다() {
        StoredDefinitionLookupTest.badRule(jdbc);
        DmeTestSupport.ruleSet(jdbc, "RS_BAD", "깨진 룰", "[\"R_BAD\"]", "INUSE", 0);

        StoredDefinitionException e = assertThrows(StoredDefinitionException.class, () -> runner.run("RS_BAD", Map.of(), TS));
        assertTrue(e.getMessage().contains("R_BAD") && e.getMessage().contains("var_id 9"), e.getMessage());

        RuleSetRunRequest req = new RuleSetRunRequest();
        req.setSetId("RS_BAD");
        req.setRecordJson("{}");
        BusinessException viaOasis = assertThrows(BusinessException.class, () -> runner.execute(req));
        assertEquals("MDM026", viaOasis.getErrors().get(0).code());
        assertTrue(viaOasis.getMessage().startsWith(MdmErrorCode.STORED_DEFINITION_CORRUPT.defaultMessage()), viaOasis.getMessage());
        assertTrue(viaOasis.getMessage().contains("var_id 9"), viaOasis.getMessage());
    }

    @Test
    void 흐름을_읽을_수_없으면_기록_실행은_던지지_않고_FLOW_INVALID_를_담는다() {
        for (String bad : java.util.Arrays.asList(null, "{\"version\":1}", "{not json")) {
            RunTrace t = runner.trace(bad, RECORD, TS);

            assertEquals(List.of(), t.nodes());
            assertEquals(Map.of(), t.finalValues());
            assertEquals(RECORD, t.input());
            assertEquals(1, t.violations().size(), t.violations().toString());
            EngineEvaluationException.Violation v = t.violations().get(0);
            assertEquals(EngineEvaluationException.Stage.SET_CHECK, v.stage());
            assertEquals(EngineEvaluationException.Code.FLOW_INVALID, v.code());
            assertNull(v.ruleId());
            assertNull(v.rowId());
            assertNull(v.name());
            assertTrue(v.message().startsWith("흐름을 읽을 수 없다: "), v.message());
        }
    }

    @Test
    void 저장된_흐름이_깨졌으면_OASIS_입구는_업무_예외를_던진다() {
        DmeTestSupport.ruleSet(jdbc, "RS_BROKEN", "깨진 흐름", "[\"QLTY_GRD_JDG\"]", "INUSE", 0);
        DmeTestSupport.ruleSetFlow(jdbc, "RS_BROKEN", "{\"version\":1}");
        RuleSetRunRequest req = new RuleSetRunRequest();
        req.setSetId("RS_BROKEN");
        req.setRecordJson("{\"COIL_THK\":2.0,\"COIL_WID\":1200,\"SURF_GRD\":\"A\"}");

        BusinessException e = assertThrows(BusinessException.class, () -> runner.execute(req));
        assertEquals("MDM026", e.getErrors().get(0).code());
        assertTrue(e.getMessage().contains("RS_BROKEN") && e.getMessage().contains("nodes"), e.getMessage());
    }

    @Test
    void 기록_실행은_레코드가_없으면_REQUIRED_VALUE_다() {
        // P5 — 레코드가 null 이면 엔진 requireNonNull 의 NPE 로 새지 않고 REQUIRED_VALUE 로 답한다.
        BusinessException e = assertThrows(BusinessException.class, () -> runner.trace(IF_FLOW, null, TS));
        assertEquals(ErrorCode.REQUIRED_VALUE, e.getErrorCode());
        assertEquals("레코드는 필수입니다.", e.getMessage());
    }

    @Test
    void OASIS_입구는_JSON_레코드와_KST_시각을_받고_오류를_업무_예외로_바꾼다() {
        RuleSetRunRequest req = new RuleSetRunRequest();
        req.setSetId("RS_LINE");
        req.setRecordJson("{\"COIL_THK\":2.0,\"COIL_WID\":1200,\"SURF_GRD\":\"A\"}");
        req.setEvalTs("2026-03-01 09:00:00");

        RuleSetRunResult r = runner.execute(req);

        assertEquals("2026-03-01 09:00:00", r.getEvalTs());
        assertEquals("A", r.getFinalValues().get("QLTY_GRD"));
        assertEquals("r1", r.getPath().get(1).get("nodeId"));

        req.setRecordJson("{\"COIL_THK\":2.0}");
        BusinessException e = assertThrows(BusinessException.class, () -> runner.execute(req));
        assertEquals(true, e.getMessage().contains("COIL_WID"), e.getMessage());
        assertTrue(e.getMessage().startsWith("[QLTY_GRD_JDG] "), e.getMessage());
    }

    private RuleSetRunRequest req(String setId, String recordJson) {
        RuleSetRunRequest req = new RuleSetRunRequest();
        req.setSetId(setId);
        req.setRecordJson(recordJson);
        return req;
    }

    private static final String REC_JSON = "{\"COIL_THK\":2.0,\"COIL_WID\":1200,\"SURF_GRD\":\"A\"}";

    @Test
    void 폐기_룰이_없으면_경고는_빈_목록이다() {
        RuleSetRunResult r = runner.execute(req("RS_LINE", REC_JSON));

        assertEquals(List.of(), r.getWarnings());
    }

    @Test
    void 폐기_룰이_든_세트도_판정하고_룰마다_경고_한_건을_규정_문구로_싣는다() {
        jdbc.update("UPDATE TB_MDM_RULE SET STATUS = 'DEPRECATED' WHERE MARU_RULE_ID = 'QLTY_GRD_JDG'");

        for (String setId : List.of("RS_LINE", "RS_IF")) {
            RuleSetRunResult r = runner.execute(req(setId, REC_JSON));

            assertEquals("A", r.getFinalValues().get("QLTY_GRD"), setId);
            assertEquals(1, r.getWarnings().size(), r.getWarnings().toString());
            assertEquals(Map.of("code", "RULE_DEPRECATED", "ruleId", "QLTY_GRD_JDG",
                    "message", "QLTY_GRD_JDG는 폐기된 룰이지만 판정 시각에 유효한 RELEASED 버전으로 판정했다"), r.getWarnings().get(0));
        }
    }

    @Test
    void 타지_않은_갈래의_폐기_룰도_경고한다() {
        jdbc.update("UPDATE TB_MDM_RULE SET STATUS = 'DEPRECATED' WHERE MARU_RULE_ID = 'QLTY_GRD_JDG'");

        // COIL_THK >= 3 이면 r1(QLTY_GRD_JDG) 갈래를 타지 않는다.
        RuleSetRunResult r = runner.execute(req("RS_IF", "{\"COIL_THK\":3.5,\"COIL_WID\":1200,\"SURF_GRD\":\"A\"}"));

        assertEquals(Map.of(), r.getFinalValues());
        assertEquals(List.of("QLTY_GRD_JDG"), r.getWarnings().stream().map(w -> w.get("ruleId")).toList());
    }

    @Test
    void 엔진_경고는_폐기_룰_경고_뒤에_같은_목록으로_실린다() {
        jdbc.update("UPDATE TB_MDM_RULE SET STATUS = 'DEPRECATED' WHERE MARU_RULE_ID = 'QLTY_GRD_JDG'");
        DmeTestSupport.column(jdbc, "COIL_X", DmeTestSupport.domain(jdbc, "COIL_X_D", "TEXT", "BOOLEAN", null));
        DmeTestSupport.ruleSet(jdbc, "RS_NULL", "널 조건", "[\"QLTY_GRD_JDG\"]", "INUSE", 0);
        DmeTestSupport.ruleSetFlow(jdbc, "RS_NULL", IF_FLOW.replace("COIL_THK >= 3", "COIL_X"));

        RuleSetRunResult r = runner.execute(req("RS_NULL", "{\"COIL_THK\":2.0,\"COIL_WID\":1200,\"SURF_GRD\":\"A\",\"COIL_X\":null}"));

        assertEquals(List.of("RULE_DEPRECATED", "BRANCH_COND_NULL"), r.getWarnings().stream().map(w -> w.get("code")).toList(),
                r.getWarnings().toString());
    }

    @Test
    void 폐기_룰이_둘_이상이면_흐름에서_처음_나온_순서로_경고한다() {
        DmeTestSupport.rule(jdbc, "R_TWO", "둘째 룰", "DECISION", "DEPRECATED");
        jdbc.update("UPDATE TB_MDM_RULE SET LAST_VAR_ID = 5, LAST_ROW_ID = 4 WHERE MARU_RULE_ID = 'R_TWO'");
        DmeTestSupport.released(jdbc, "R_TWO", 1, "FIRST", "2026-01-01 00:00:00", null);
        DmeTestSupport.sampleDefinition(jdbc, "R_TWO", 1);
        jdbc.update("UPDATE TB_MDM_RULE SET STATUS = 'DEPRECATED' WHERE MARU_RULE_ID = 'QLTY_GRD_JDG'");
        // 첫 갈래(e2)의 R_TWO 가 그 외 갈래(e3)의 QLTY_GRD_JDG 보다 먼저 나온다. 입력은 e3 를 타므로 실행 순서와 다르다.
        String flow = "{\"version\":1,\"nodes\":[{\"id\":\"start\",\"kind\":\"START\"},{\"id\":\"if1\",\"kind\":\"IF\"},"
                + "{\"id\":\"r2\",\"kind\":\"RULE\",\"ruleId\":\"R_TWO\"},{\"id\":\"r1\",\"kind\":\"RULE\",\"ruleId\":\"QLTY_GRD_JDG\"},"
                + "{\"id\":\"m1\",\"kind\":\"MERGE\",\"splitId\":\"if1\"},{\"id\":\"end\",\"kind\":\"END\"}],"
                + "\"edges\":[{\"id\":\"e1\",\"from\":\"start\",\"to\":\"if1\"},"
                + "{\"id\":\"e2\",\"from\":\"if1\",\"to\":\"r2\",\"order\":1,\"cond\":\"COIL_THK >= 3\"},"
                + "{\"id\":\"e3\",\"from\":\"if1\",\"to\":\"r1\",\"otherwise\":true},"
                + "{\"id\":\"e4\",\"from\":\"r2\",\"to\":\"m1\"},{\"id\":\"e5\",\"from\":\"r1\",\"to\":\"m1\"},"
                + "{\"id\":\"e6\",\"from\":\"m1\",\"to\":\"end\"}]}";
        DmeTestSupport.ruleSet(jdbc, "RS_TWO", "두 룰", "[\"QLTY_GRD_JDG\",\"R_TWO\"]", "INUSE", 0);
        DmeTestSupport.ruleSetFlow(jdbc, "RS_TWO", flow);

        RuleSetRunResult r = runner.execute(req("RS_TWO", REC_JSON));

        assertEquals("A", r.getFinalValues().get("QLTY_GRD"));
        assertEquals(List.of("R_TWO", "QLTY_GRD_JDG"), r.getWarnings().stream().map(w -> w.get("ruleId")).toList(), r.getWarnings().toString());
    }

    @Test
    void 흐름이_없는_세트의_RULE_IDS_에_같은_룰이_두_번_있어도_경고는_한_건이다() {
        jdbc.update("UPDATE TB_MDM_RULE SET STATUS = 'DEPRECATED' WHERE MARU_RULE_ID = 'QLTY_GRD_JDG'");
        DmeTestSupport.ruleSet(jdbc, "RS_DUP", "중복", "[\"QLTY_GRD_JDG\",\"QLTY_GRD_JDG\"]", "INUSE", 0);

        RuleSetRunResult r = runner.execute(req("RS_DUP", REC_JSON));

        assertEquals(1, r.getWarnings().stream().filter(w -> "RULE_DEPRECATED".equals(w.get("code"))).count(), r.getWarnings().toString());
    }

    @Test
    void 룰_단위_엔진_경고도_warnings_에_실린다() throws Exception {
        DmeTestSupport.column(jdbc, "COIL_X", DmeTestSupport.domain(jdbc, "COIL_X_D", "TEXT", "BOOLEAN", null));
        DmeTestSupport.rule(jdbc, "R_EXPR", "식 조건", "DECISION", "INUSE");
        jdbc.update("UPDATE TB_MDM_RULE SET LAST_VAR_ID = 2, LAST_ROW_ID = 2 WHERE MARU_RULE_ID = 'R_EXPR'");
        DmeTestSupport.released(jdbc, "R_EXPR", 1, "FIRST", "2026-01-01 00:00:00", null);
        DmeTestSupport.var(jdbc, "R_EXPR", 1, 1, "COND", "Expression", "식", 1, null);
        DmeTestSupport.var(jdbc, "R_EXPR", 1, 2, "RESULT", "Value", "R_OUT", 1, "STRING");
        String ast = new com.fasterxml.jackson.databind.ObjectMapper()
                .writeValueAsString(AstExporter.export("COIL_X", evaluator.configuration()));
        DmeTestSupport.row(jdbc, "R_EXPR", 1, 1, 1, "NORMAL", "{\"1\":{\"expr\":\"COIL_X\",\"ast\":" + ast + "},\"2\":{\"val\":\"first\"}}");
        DmeTestSupport.row(jdbc, "R_EXPR", 1, 2, 0, "DEFAULT", "{\"2\":{\"val\":\"second\"}}");
        DmeTestSupport.ruleSet(jdbc, "RS_EXPR", "식", "[\"R_EXPR\"]", "INUSE", 0);

        RuleSetRunResult r = runner.execute(req("RS_EXPR", "{\"COIL_X\":null}"));

        assertEquals("second", r.getFinalValues().get("R_OUT"));
        assertEquals(List.of("EXPR_CELL_NULL"), r.getWarnings().stream().map(w -> w.get("code")).toList(), r.getWarnings().toString());
        assertEquals("R_EXPR", r.getWarnings().get(0).get("ruleId"));
    }

    static final String CATCH_FLOW = "{\"version\":1,\"nodes\":[{\"id\":\"start\",\"kind\":\"START\"},"
            + "{\"id\":\"r1\",\"kind\":\"RULE\",\"ruleId\":\"QLTY_GRD_JDG\"},"
            + "{\"id\":\"c1\",\"kind\":\"CATCH\",\"attachTo\":\"r1\",\"catches\":[\"INPUT_ERROR\"],\"label\":\"입력 부족\"},{\"id\":\"end\",\"kind\":\"END\"}],"
            + "\"edges\":[{\"id\":\"e1\",\"from\":\"start\",\"to\":\"r1\"},{\"id\":\"e2\",\"from\":\"r1\",\"to\":\"end\"},{\"id\":\"e3\",\"from\":\"c1\",\"to\":\"end\"}]}";

    @Test
    void execute_는_받는_노드로_끝난_실행의_endedBy_와_caught_를_싣는다() {
        DmeTestSupport.ruleSet(jdbc, "RS_CATCH", "받는 노드", "[\"QLTY_GRD_JDG\"]", "INUSE", 0);
        DmeTestSupport.ruleSetFlow(jdbc, "RS_CATCH", CATCH_FLOW);
        RuleSetRunRequest req = new RuleSetRunRequest();
        req.setSetId("RS_CATCH");
        req.setRecordJson("{}");
        req.setEvalTs("2026-03-01 09:00:00");

        RuleSetRunResult out = runner.execute(req);

        assertEquals("c1", out.getEndedBy());
        assertEquals(1, out.getCaught().size());
        Map<String, Object> c = out.getCaught().get(0);
        assertEquals(List.of("ruleNodeId", "ruleId", "catchNodeId", "kind", "code", "message", "setPath"), List.copyOf(c.keySet()));
        assertEquals(List.of(), c.get("setPath"), "이 세트에서 받았으면 빈 목록(하위 세트 spec §4.3)");
        assertEquals("r1", c.get("ruleNodeId"));
        assertEquals("QLTY_GRD_JDG", c.get("ruleId"));
        assertEquals("INPUT_ERROR", c.get("kind"));
        assertEquals("MISSING_KEY", c.get("code"));
        assertEquals(List.of("start", "r1", "c1", "end"), out.getPath().stream().map(p -> p.get("nodeId")).toList());
        assertEquals(Map.of(), out.getFinalValues());
    }

    @Test
    void execute_는_받는_노드_없는_세트에서_endedBy_null_caught_빈_목록이다() {
        RuleSetRunRequest req = new RuleSetRunRequest();
        req.setSetId("RS_LINE");
        req.setRecordJson("{\"COIL_THK\":2.0,\"COIL_WID\":1200,\"SURF_GRD\":\"A\"}");
        req.setEvalTs("2026-03-01 09:00:00");

        RuleSetRunResult out = runner.execute(req);

        assertNull(out.getEndedBy());
        assertEquals(List.of(), out.getCaught());
    }

    @Test
    void OASIS_입구는_없는_세트를_세트_ID_와_함께_알린다() {
        RuleSetRunRequest req = req("RS_NONE", REC_JSON);
        req.setEvalTs("2026-03-01 09:00:00");
        BusinessException e = assertThrows(BusinessException.class, () -> runner.execute(req));
        assertEquals("룰 세트 RS_NONE 가 없습니다. 세트 ID 를 확인하세요.", e.getMessage());
    }

    @Test
    void OASIS_입구는_판정_시각에_적용되는_세트_버전이_없으면_세트_ID_와_KST_시각을_알린다() {
        // DRAFT 만 있는 세트(D-144 2단계 등록 직후)
        DmeTestSupport.ruleSet(jdbc, "RS_DRAFT", "초안만", "[\"QLTY_GRD_JDG\"]", "CREATED", 0);
        jdbc.update("DELETE FROM TB_MDM_RULE_SET_VER WHERE MARU_RULE_SET_ID = 'RS_DRAFT'");
        DmeTestSupport.ruleSetVersion(jdbc, "RS_DRAFT", "1.000", "MAJOR", "DRAFT", "kim", "[\"QLTY_GRD_JDG\"]", null, null, 0);
        RuleSetRunRequest draft = req("RS_DRAFT", REC_JSON);
        draft.setEvalTs("2026-03-01 09:00:00");
        BusinessException e = assertThrows(BusinessException.class, () -> runner.execute(draft));
        assertEquals("판정 시각 2026-03-01 09:00:00 에 적용되는 룰 세트 RS_DRAFT 의 버전이 없습니다. "
                + "세트 버전의 확정 여부와 적용 기간(시작·종료), 판정 시각을 확인하세요.", e.getMessage());

        // 첫 APPLY_FROM(2000-01-01 00:00:00) 보다 이른 판정 시각
        RuleSetRunRequest early = req("RS_LINE", REC_JSON);
        early.setEvalTs("1999-12-31 23:59:59");
        BusinessException e2 = assertThrows(BusinessException.class, () -> runner.execute(early));
        assertEquals("판정 시각 1999-12-31 23:59:59 에 적용되는 룰 세트 RS_LINE 의 버전이 없습니다. "
                + "세트 버전의 확정 여부와 적용 기간(시작·종료), 판정 시각을 확인하세요.", e2.getMessage());
    }
}
