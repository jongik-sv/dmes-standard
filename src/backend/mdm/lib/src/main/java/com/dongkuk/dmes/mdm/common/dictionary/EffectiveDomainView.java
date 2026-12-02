package com.dongkuk.dmes.mdm.common.dictionary;

import com.dongkuk.dmes.mdm.contract.dictionary.MdmEffectiveDomain;
import java.util.List;
import java.util.Map;

/**
 * 상속 체인 조립 결과(TSK-04-03 design.md §3.3) — 저장하지 않는 파생값이다(불변 I1). 계약 {@link MdmEffectiveDomain} 보다
 * 넓다(종류·타입·길이·소수·단위 포함).
 *
 * @param chainStdExpr 조상~자신의 표준식만 AND 로 이은 것(CODE 의 MASTER 식 제외). 엔진 검증기가 CODE 면 MASTER 를 스스로 붙인다
 * @param stdExpr      화면·계약용 유효 표준식 — CODE 면 {@code MASTER("id","cate",value)} 를 뒤에 더한다
 */
public record EffectiveDomainView(
        Long domainId,
        String domainKind,
        String dataType,
        Integer length,
        Integer scale,
        String unitCode,
        String chainStdExpr,
        String stdExpr,
        Map<String, Object> stdAst,
        String bizExpr,
        Map<String, Object> bizAst,
        List<String> bizRequiredVars) {

    public String stdAstJson() {
        return DomainJson.write(stdAst);
    }

    public String bizAstJson() {
        return DomainJson.write(bizAst);
    }

    public MdmEffectiveDomain toContract() {
        // D-162: 도메인에는 코드 참조가 없다. 계약의 effectiveCodeRef 칸은 늘 null.
        return new MdmEffectiveDomain(domainId, stdExpr, stdAstJson(), bizExpr, bizAstJson(), bizRequiredVars, null);
    }
}
