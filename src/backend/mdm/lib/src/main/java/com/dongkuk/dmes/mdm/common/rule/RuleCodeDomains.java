package com.dongkuk.dmes.mdm.common.rule;

import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeLedgerQueries;
import com.dongkuk.dmes.mdm.common.mastercode.MdmCodeLookup;
import com.dongkuk.dmes.mdm.contract.dictionary.MdmEffectiveDomain;
import com.dongkuk.dmes.mdm.contract.dictionary.MdmEffectiveDomainResolver;
import java.util.Optional;
import kr.dongkuk.maru.mdm.engine.code.CodeResolver;
import kr.dongkuk.maru.mdm.engine.code.DefaultCodeResolver;
import kr.dongkuk.maru.mdm.engine.spi.CodeEffLookup;
import org.springframework.stereotype.Component;

/**
 * 코드 도메인 변수가 보는 마루 코드 — 해석기와 카테고리(2026-12-02). 저장 검사({@code CodeReferenceCheck})와 의사결정표 칸 목록
 * ({@code RuleViewService} 의 {@code codeOptions})이 같은 값을 보도록 한 곳에 둔다.
 *
 * <p>해석기는 부를 때마다 새로 만든다 — 빈으로 등록하지 않는다(D7, D-077). 카테고리는 도메인의 유효 코드 참조 카테고리이고, 없으면
 * 빈 값이다(해석기가 BASE 로 본다). 도메인을 풀지 못해도 빈 값이다.
 */
@Component
public class RuleCodeDomains {

    private final MasterCodeLedgerQueries ledger;
    private final MdmEffectiveDomainResolver domains;

    public RuleCodeDomains(MasterCodeLedgerQueries ledger, MdmEffectiveDomainResolver domains) {
        this.ledger = ledger;
        this.domains = domains;
    }

    /** 마루 코드 해석기 — 원장 직접 조회, 적용 시각 보정 없음. */
    public CodeResolver resolver() {
        return new DefaultCodeResolver(new MdmCodeLookup(ledger), CodeEffLookup.NONE);
    }

    /** 도메인의 유효 코드 참조 카테고리. 도메인이 없거나, 코드 참조·카테고리가 없거나, 풀지 못하면 빈 값. */
    public Optional<String> cateOf(Long domainId) {
        if (domainId == null) {
            return Optional.empty();
        }
        try {
            MdmEffectiveDomain d = domains.resolve(domainId);
            return d == null || d.effectiveCodeRef() == null ? Optional.empty() : Optional.ofNullable(d.effectiveCodeRef().cateId());
        } catch (RuntimeException e) {
            return Optional.empty();
        }
    }
}
