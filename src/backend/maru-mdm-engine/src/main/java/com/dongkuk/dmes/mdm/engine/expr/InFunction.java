package com.dongkuk.dmes.mdm.engine.expr;

import com.ezylang.evalex.EvaluationException;
import com.ezylang.evalex.Expression;
import com.ezylang.evalex.data.EvaluationValue;
import com.ezylang.evalex.functions.AbstractFunction;
import com.ezylang.evalex.functions.FunctionParameter;
import com.ezylang.evalex.operators.booleans.InfixEqualsOperator;
import com.ezylang.evalex.parser.Token;

/**
 * {@code IN(v, a, b, ...)} — v 가 뒤 값 가운데 하나와 같으면 참(D-161). 같음은 EvalEx {@code ==} 그대로다(NULL 끼리 참, 타입이 다르면
 * 거짓, 숫자는 값으로, 문자열은 대소문자 구분). 값은 하나 이상이어야 한다(파싱 거부). 상태가 없어 사전마다 새로 만들어도 된다.
 */
@FunctionParameter(name = "v")
@FunctionParameter(name = "value")
@FunctionParameter(name = "values", isVarArg = true)
public final class InFunction extends AbstractFunction {

    private static final InfixEqualsOperator EQUALS = new InfixEqualsOperator();

    @Override
    public EvaluationValue evaluate(Expression expression, Token functionToken, EvaluationValue... parameters)
            throws EvaluationException {
        EvaluationValue v = parameters[0];
        for (int i = 1; i < parameters.length; i++) {
            if (EQUALS.evaluate(expression, functionToken, v, parameters[i]).getBooleanValue()) {
                return EvaluationValue.TRUE;
            }
        }
        return EvaluationValue.FALSE;
    }
}
