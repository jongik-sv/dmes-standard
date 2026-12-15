package com.dongkuk.dmes.mdm.engine.expr;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.ezylang.evalex.data.EvaluationValue;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import com.dongkuk.dmes.mdm.engine.testsupport.InMemoryLookups;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * {@code IN(v, a, b, ...)} — v 가 뒤 값 가운데 하나와 같으면 참(D-161, 2026-12-02). 같음은 EvalEx {@code ==} 와 같다:
 * NULL 끼리 참, 타입이 다르면 거짓, 숫자는 값으로(1 = 1.0), 문자열은 대소문자를 가린다.
 */
class InFunctionTest {

    private static final MdmEvaluator EVALUATOR = new MdmEvaluator(InMemoryLookups.create().build());
    private static final Instant TS = Instant.parse("2026-12-02T00:00:00Z");

    @ParameterizedTest(name = "{0} → {1}")
    @CsvSource(delimiter = '|', value = {
            "IN(\"A\", \"A\", \"B\")|true",
            "IN(\"B\", \"A\", \"B\")|true",
            "IN(\"C\", \"A\", \"B\")|false",
            "IN(\"a\", \"A\")|false",
            "IN(1, 1.0, 2)|true",
            "IN(3, 1, 2)|false",
            "IN(\"1\", 1)|false",
            "IN(NULL, \"A\")|false",
            "IN(NULL, \"A\", NULL)|true",
            "IN(TRUE, FALSE, TRUE)|true"})
    void IN_결과(String text, boolean expected) {
        EvaluationValue r = EVALUATOR.evaluate(text, Map.of(), TS);
        assertTrue(r.isBooleanValue(), text + " = " + r);
        assertEquals(expected, r.getBooleanValue(), text);
    }

    @Test
    void 변수를_읽는다() {
        Map<String, Object> values = new LinkedHashMap<>();
        values.put("GRADE", "B");
        values.put("QTY", new BigDecimal("2.0"));
        assertTrue(EVALUATOR.evaluate("IN(GRADE, \"A\", \"B\") && IN(QTY, 1, 2)", values, TS).getBooleanValue());
    }

    @Test
    void 값이_하나도_없으면_파싱에서_거부한다() {
        assertThrows(ExpressionFailure.class, () -> EVALUATOR.evaluate("IN(\"A\")", Map.of(), TS));
    }
}
