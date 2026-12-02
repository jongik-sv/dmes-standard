package com.dongkuk.dmes.mdm.common.rule;

import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeLedgerQueries;
import com.dongkuk.dmes.mdm.common.mastercode.MdmCodeLookup;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import kr.dongkuk.maru.mdm.engine.code.CodeResolver;
import kr.dongkuk.maru.mdm.engine.code.DefaultCodeResolver;
import kr.dongkuk.maru.mdm.engine.spi.CodeEffLookup;
import org.springframework.stereotype.Component;

/**
 * 코드 변수가 보는 마루 코드 — 해석기와 카테고리 목록(2026-12-02). 저장 검사({@code CodeReferenceCheck})와 의사결정표 칸 목록
 * ({@code RuleViewService} 의 {@code codeOptions})이 같은 값을 보도록 한 곳에 둔다.
 *
 * 카테고리 목록({@link #cates})은 {@code CODE_IN} 칸 검사와 칸 고르기 목록이 같이 쓴다.
 *
 * <p>해석기는 부를 때마다 새로 만든다 — 빈으로 등록하지 않는다(D7, D-077). 변수가 보는 카테고리는 {@code ResolvedVar.codeCateId}
 * (변수·컬럼의 코드 참조 카테고리, D-162)이고, 비면 해석기가 BASE 로 본다.
 */
@Component
public class RuleCodeDomains {

    private final MasterCodeLedgerQueries ledger;

    public RuleCodeDomains(MasterCodeLedgerQueries ledger) {
        this.ledger = ledger;
    }

    /** 마루 코드 해석기 — 원장 직접 조회, 적용 시각 보정 없음. */
    public CodeResolver resolver() {
        return new DefaultCodeResolver(new MdmCodeLookup(ledger), CodeEffLookup.NONE);
    }

    /** 카테고리 한 줄 — ID 와 이름(가장 나중 선분의 이름). */
    public record Cate(String cateId, String cateName) {
    }

    /**
     * 마루 코드의 카테고리 — 버전과 무관하게 원장에 있는 카테고리 ID 전부(ID 오름차순, 겹치지 않게). {@code CODE_IN} 값 검사가 받는
     * 집합과 같다. 이름은 같은 ID 의 마지막(from 이 가장 큰) 선분 이름이다.
     */
    public List<Cate> cates(String maruCodeId) {
        Map<String, String> byId = new LinkedHashMap<>();
        for (MasterCodeLedgerQueries.CateRow r : ledger.cates(maruCodeId)) {
            byId.put(r.cateId(), r.cateName()); // 원장 조회가 ID·from 오름차순 — 마지막 선분 이름이 남는다
        }
        return byId.entrySet().stream().map(e -> new Cate(e.getKey(), e.getValue())).toList();
    }
}
