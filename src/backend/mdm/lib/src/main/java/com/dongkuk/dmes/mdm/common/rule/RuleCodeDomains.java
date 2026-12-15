package com.dongkuk.dmes.mdm.common.rule;

import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeLedgerQueries;
import com.dongkuk.dmes.mdm.common.mastercode.MdmCodeLookup;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import com.dongkuk.dmes.mdm.engine.code.CodeResolver;
import com.dongkuk.dmes.mdm.engine.code.DefaultCodeResolver;
import com.dongkuk.dmes.mdm.engine.spi.CodeEffLookup;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup;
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

    private static final String RELEASED = "RELEASED";

    private final MasterCodeLedgerQueries ledger;

    public RuleCodeDomains(MasterCodeLedgerQueries ledger) {
        this.ledger = ledger;
    }

    /** 마루 코드 해석기 — 원장 직접 조회, 적용 시각 보정 없음. */
    public CodeResolver resolver() {
        return new DefaultCodeResolver(lookup(), CodeEffLookup.NONE);
    }

    /** 원장 행 조회(해석 없음). 해석기와 {@link #members} 가 함께 쓴다. */
    protected CodeLookup lookup() {
        return new MdmCodeLookup(ledger);
    }

    /**
     * 코드 변수가 받는 코드 두 집합(D-164).
     *
     * @param now      {@code at} 에 고른 버전의 그 카테고리 코드 — {@code CodeResolver.isMember(id, cate, code, at)} 와 같은 판정
     * @param released RELEASED 버전 어느 하나에서라도 그 카테고리에 든 코드(적용 시각 무관). {@code now} 를 담는다. DRAFT·CANCELLED 버전은 보지 않는다
     */
    public record Members(Set<String> now, Set<String> released) {
    }

    /**
     * 마루 코드 {@code maruCodeId}·카테고리 {@code cateId}(비면 BASE)의 {@link Members}. 원장은 한 번만 읽는다. 마루 코드가 없으면 둘 다 빈 집합이다.
     */
    public Members members(String maruCodeId, String cateId, LocalDateTime at) {
        Optional<CodeLookup.CodeRows> rows = lookup().code(maruCodeId);
        if (rows.isEmpty()) {
            return new Members(Set.of(), Set.of());
        }
        // 해석기가 버전마다 원장을 다시 읽지 않게, 한 번 읽은 행을 돌려주는 조회로 감싼다
        CodeLookup once = id -> maruCodeId.equals(id) ? rows : Optional.empty();
        CodeResolver codes = new DefaultCodeResolver(once, CodeEffLookup.NONE);
        Set<String> now = codes.selectVersion(maruCodeId, at).map(v -> codes.effectiveCodes(maruCodeId, v, cateId)).orElse(Set.of());
        Set<String> released = new LinkedHashSet<>(now);
        for (CodeLookup.CodeVersionRow v : rows.get().versions()) {
            if (RELEASED.equals(v.status())) {
                released.addAll(codes.effectiveCodes(maruCodeId, v.ver(), cateId));
            }
        }
        return new Members(Set.copyOf(now), Set.copyOf(released));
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
