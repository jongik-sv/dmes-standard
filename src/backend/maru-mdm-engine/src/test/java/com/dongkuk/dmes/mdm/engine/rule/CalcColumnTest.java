package com.dongkuk.dmes.mdm.engine.rule;

import static com.dongkuk.dmes.mdm.engine.rule.RuleEngineStageTest.FROM;
import static com.dongkuk.dmes.mdm.engine.rule.RuleEngineStageTest.TS;
import static com.dongkuk.dmes.mdm.engine.rule.SampleRuleValueTest.hitRows;
import static com.dongkuk.dmes.mdm.engine.rule.fixture.RuleFixtures.calcVar;
import static com.dongkuk.dmes.mdm.engine.rule.fixture.RuleFixtures.condVar;
import static com.dongkuk.dmes.mdm.engine.rule.fixture.RuleFixtures.contract;
import static com.dongkuk.dmes.mdm.engine.rule.fixture.RuleFixtures.decision;
import static com.dongkuk.dmes.mdm.engine.rule.fixture.RuleFixtures.expr;
import static com.dongkuk.dmes.mdm.engine.rule.fixture.RuleFixtures.op;
import static com.dongkuk.dmes.mdm.engine.rule.fixture.RuleFixtures.range;
import static com.dongkuk.dmes.mdm.engine.rule.fixture.RuleFixtures.rec;
import static com.dongkuk.dmes.mdm.engine.rule.fixture.RuleFixtures.resultVar;
import static com.dongkuk.dmes.mdm.engine.rule.fixture.RuleFixtures.row;
import static com.dongkuk.dmes.mdm.engine.rule.fixture.RuleFixtures.val;
import static com.dongkuk.dmes.mdm.engine.rule.fixture.RuleFixtures.violations;
import static com.dongkuk.dmes.mdm.engine.rule.fixture.RuleFixtures.vts;
import static com.dongkuk.dmes.mdm.engine.spi.DefinitionLookup.DataType.BOOLEAN;
import static com.dongkuk.dmes.mdm.engine.spi.DefinitionLookup.DataType.NUMBER;
import static com.dongkuk.dmes.mdm.engine.spi.DefinitionLookup.DataType.STRING;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import com.dongkuk.dmes.mdm.engine.expr.EngineEvaluationException;
import com.dongkuk.dmes.mdm.engine.expr.MdmEvaluatorFixtures;
import com.dongkuk.dmes.mdm.engine.rule.fixture.InMemoryDefinitionLookup;
import com.dongkuk.dmes.mdm.engine.rule.fixture.TestExpressionConfig;
import com.dongkuk.dmes.mdm.engine.rule.fixture.TestFunctions;
import com.dongkuk.dmes.mdm.engine.spi.DefinitionLookup.DispType;
import com.dongkuk.dmes.mdm.engine.spi.DefinitionLookup.HitPolicy;
import com.dongkuk.dmes.mdm.engine.spi.DefinitionLookup.RuleDefinition;
import com.dongkuk.dmes.mdm.engine.spi.DefinitionLookup.RuleSetDefinition;
import com.dongkuk.dmes.mdm.engine.spi.DefinitionLookup.SetStatus;
import org.junit.jupiter.api.Test;

/**
 * 계산식 조건 열(D-161, 2026-12-02) — 조건 열의 열 조건(grp_cond)이 그 열 값을 계산하는 식이다. 열 seq 순으로 행 고르기 전에 한 번
 * 계산해 변수 이름(var_name)으로 값 맵에 넣고, 행 칸은 그 이름을 일반 입력처럼 읽는다. 읽는 입력이 NULL 이면 값은 NULL(오류 없음).
 * 값은 결과·세트 ctx 에 새지 않는다.
 */
class CalcColumnTest {

    private final TestFunctions.CountingFn counter = new TestFunctions.CountingFn();
    private final InMemoryDefinitionLookup lookup = new InMemoryDefinitionLookup();
    private final MdmRuleEngine engine = new MdmRuleEngine(
            MdmEvaluatorFixtures.of(TestExpressionConfig.create(new TestFunctions(), Map.of("COUNT_CALL", counter))), lookup);

    private RuleDefinition add(RuleDefinition d) {
        RuleDefinition filled = CellTextGenerator.withTexts(d, x -> null);
        lookup.add(filled);
        return filled;
    }

    /** 계산 열 CAT(EQUAL) = 앞 세 글자. 1행 ABC, 2행 IS NULL, 3행 NOT NULL. */
    private void category(String id, String calc) {
        add(decision(id, 1, HitPolicy.FIRST, FROM,
                List.of(calcVar(7, DispType.EQUAL, "CAT", calc, STRING, 1),
                        resultVar(2, DispType.VALUE, "R", STRING, 1)),
                contract(vts("SPEC_NM", STRING)),
                row(1, 1, 7, op("EQ", "ABC"), 2, val("abc")),
                row(2, 2, 7, op("IS_NULL"), 2, val("null")),
                row(3, 3, 7, op("NOT_NULL"), 2, val("other"))));
    }

    @Test
    void 문자_계산_열을_행_칸이_이름으로_읽는다() {
        category("C1", "STR_LEFT(COUNT_CALL(SPEC_NM), 3)");
        assertEquals("abc", engine.evaluate("C1", rec("SPEC_NM", "ABC123"), TS).results().get("R"));
        assertEquals("other", engine.evaluate("C1", rec("SPEC_NM", "XYZ123"), TS).results().get("R"));
        assertEquals(2, counter.calls(), "행 셋을 평가해도 레코드마다 한 번");
    }

    @Test
    void 읽는_입력이_NULL_이면_값은_NULL_이고_식을_평가하지_않는다() {
        category("C2", "STR_LEFT(COUNT_CALL(SPEC_NM), 3)");
        RuleResult r = engine.evaluate("C2", rec("SPEC_NM", null), TS);
        assertEquals("null", r.results().get("R"));
        assertEquals(List.of(2), hitRows(r));
        assertEquals(0, counter.calls());
    }

    @Test
    void 계산식만_읽는_입력은_키가_없어도_NULL_로_계산하고_행을_고른다() {
        category("C10", "STR_LEFT(COUNT_CALL(SPEC_NM), 3)");
        RuleResult r = engine.evaluate("C10", rec(), TS);
        assertEquals("null", r.results().get("R"), "키 없음 = NULL → IS_NULL 행");
        assertEquals(List.of(2), hitRows(r));
        assertEquals(0, counter.calls());
        lookup.addSet(new RuleSetDefinition("CS10", null, null, null, List.of("C10"), SetStatus.INUSE, null));
        assertEquals("null", engine.evaluateSet("CS10", rec(), TS).finalValues().get("R"), "세트 사전 검사도 MISSING_KEY 를 내지 않는다");
    }

    @Test
    void 조건_열도_직접_읽는_이름은_계산식이_읽어도_키가_있어야_한다() {
        add(decision("C11", 1, HitPolicy.FIRST, FROM,
                List.of(condVar(1, DispType.ONE, "QTY", NUMBER, 1),
                        calcVar(7, DispType.ONE, "DBL", "QTY * 2 + COALESCE(EXTRA, 0)", NUMBER, 2),
                        resultVar(2, DispType.VALUE, "R", STRING, 1)),
                contract(vts("QTY", NUMBER, "EXTRA", NUMBER)),
                row(1, 1, 1, op("NA"), 7, op("GT", "5"), 2, val("big"))));
        EngineEvaluationException e = assertThrows(EngineEvaluationException.class, () -> engine.evaluate("C11", rec("EXTRA", 1), TS));
        assertEquals(List.of("INPUT_CHECK/MISSING_KEY/C11/null/QTY"), violations(e));
        lookup.addSet(new RuleSetDefinition("CS11", null, null, null, List.of("C11"), SetStatus.INUSE, null));
        EngineEvaluationException s = assertThrows(EngineEvaluationException.class, () -> engine.evaluateSet("CS11", rec("EXTRA", 1), TS));
        assertEquals(List.of("SET_CHECK/MISSING_KEY/C11/null/QTY"), violations(s), "EXTRA 는 계산식만 읽어 빠진다");
        assertEquals(null, engine.evaluate("C11", rec("QTY", new BigDecimal("3")), TS).results().get("R"), "EXTRA 없음 = NULL → 계산식 NULL(오류 없음)");
        assertEquals("big", engine.evaluate("C11", rec("QTY", new BigDecimal("3"), "EXTRA", 1), TS).results().get("R"));
    }

    @Test
    void 숫자_계산_열은_선언_타입으로_바꿔_구간을_가린다() {
        add(decision("C3", 1, HitPolicy.FIRST, FROM,
                List.of(calcVar(7, DispType.TWO, "THK_UM", "THK * 1000", NUMBER, 1),
                        resultVar(2, DispType.VALUE, "R", STRING, 1)),
                contract(vts("THK", NUMBER)),
                row(1, 1, 7, range("<= 변수 <", "500", "700"), 2, val("mid"))));
        assertEquals("mid", engine.evaluate("C3", rec("THK", new BigDecimal("0.65")), TS).results().get("R"));
        assertEquals(null, engine.evaluate("C3", rec("THK", new BigDecimal("0.8")), TS).results().get("R"));
    }

    @Test
    void BOOLEAN_계산_열은_IN_결과로_행을_고른다() {
        add(decision("C4", 1, HitPolicy.FIRST, FROM,
                List.of(calcVar(7, DispType.EQUAL, "VIP", "IN(GRADE, \"A\", \"B\")", BOOLEAN, 1),
                        resultVar(2, DispType.VALUE, "R", STRING, 1)),
                contract(vts("GRADE", STRING)),
                row(1, 1, 7, op("EQ", "TRUE"), 2, val("vip")),
                row(2, 2, 7, op("EQ", "FALSE"), 2, val("normal"))));
        assertEquals("vip", engine.evaluate("C4", rec("GRADE", "B"), TS).results().get("R"));
        assertEquals("normal", engine.evaluate("C4", rec("GRADE", "C"), TS).results().get("R"));
    }

    @Test
    void 뒤_계산_열은_앞_계산_열을_대소문자가_달라도_읽는다() {
        add(decision("C5", 1, HitPolicy.FIRST, FROM,
                List.of(calcVar(7, DispType.ONE, "spCat", "STR_TRIM(SPEC_NM)", STRING, 1),
                        calcVar(8, DispType.ONE, "CAT_LEN", "STR_LENGTH(SPCAT)", NUMBER, 2),
                        resultVar(2, DispType.VALUE, "R", STRING, 1)),
                contract(vts("SPEC_NM", STRING)),
                row(1, 1, 8, op("EQ", "3"), 2, val("three")),
                row(2, 2, 8, op("IS_NULL"), 2, val("null"))));
        RuleResult r = engine.evaluate("C5", rec("SPEC_NM", " ABC "), TS);
        assertEquals("three", r.results().get("R"));
        assertEquals(List.of(1), hitRows(r));
    }

    @Test
    void 조건_열과_결과_식이_계산_값을_읽는다() {
        add(decision("C6", 1, HitPolicy.FIRST, FROM,
                List.of(condVar(1, DispType.ONE, "QTY", NUMBER, 1),
                        calcVar(7, DispType.ONE, "DBL", "QTY * 2", NUMBER, 2),
                        resultVar(2, DispType.EXPRESSION, "R", NUMBER, 1)),
                contract(vts("QTY", NUMBER)),
                row(1, 1, 1, op("GT", "0"), 7, op("GT", "5"), 2, expr("DBL + 1"))));
        RuleResult r = engine.evaluate("C6", rec("QTY", new BigDecimal("3")), TS);
        assertEquals(0, new BigDecimal("7").compareTo((BigDecimal) r.results().get("R")));
    }

    @Test
    void 계산_값은_결과와_세트_ctx_에_새지_않는다() {
        category("C7", "STR_LEFT(SPEC_NM, 3)");
        RuleResult r = engine.evaluate("C7", rec("SPEC_NM", "ABC123"), TS);
        assertEquals(List.of("R"), List.copyOf(r.results().keySet()));
        lookup.addSet(new RuleSetDefinition("CS", null, null, null, List.of("C7"), SetStatus.INUSE, null));
        RuleSetResult s = engine.evaluateSet("CS", rec("SPEC_NM", "ABC123"), TS);
        assertEquals("abc", s.finalValues().get("R"));
        assertFalse(s.finalValues().containsKey("CAT"));
    }

    @Test
    void 계산_변환_실패는_ROW_SELECT_TYPE_CONVERSION() {
        add(decision("C8", 1, HitPolicy.FIRST, FROM,
                List.of(calcVar(7, DispType.ONE, "N", "SPEC_NM", NUMBER, 1),
                        resultVar(2, DispType.VALUE, "R", STRING, 1)),
                contract(vts("SPEC_NM", STRING)),
                row(1, 1, 7, op("GT", "1"), 2, val("gt"))));
        EngineEvaluationException e = assertThrows(EngineEvaluationException.class,
                () -> engine.evaluate("C8", rec("SPEC_NM", "abc"), TS));
        assertEquals(List.of("ROW_SELECT/TYPE_CONVERSION/C8/null/N"), violations(e));
    }

    @Test
    void 계산_평가_예외는_ROW_SELECT_EVALUATION_ERROR() {
        category("C9", "STR_LENGTH(SPEC_NM) / 0");
        EngineEvaluationException e = assertThrows(EngineEvaluationException.class,
                () -> engine.evaluate("C9", rec("SPEC_NM", "abc"), TS));
        assertEquals(List.of("ROW_SELECT/EVALUATION_ERROR/C9/null/CAT"), violations(e));
    }
}
