package com.dongkuk.dmes.mdm.dma.domainRegPop.service;

import static com.dongkuk.dmes.mdm.common.support.MdmErrors.invalid;
import static com.dongkuk.dmes.mdm.common.support.MdmStrings.trimToNull;

import com.dongkuk.dmes.mdm.common.dictionary.DomainChainAssembler;
import com.dongkuk.dmes.mdm.common.dictionary.DomainNode;
import com.dongkuk.dmes.mdm.common.dictionary.DomainTreeReader;
import com.dongkuk.dmes.mdm.common.dictionary.DomainTreeSnapshot;
import com.dongkuk.dmes.mdm.common.dictionary.EffectiveDomainView;
import com.dongkuk.dmes.mdm.dma.domainMng.dto.DomainDraftRequest;
import com.dongkuk.dmes.mdm.dma.domainMng.service.DomainMngService;
import com.dongkuk.dmes.mdm.dma.domainRegPop.dto.DomainRegPopSearchRequest;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * 새 도메인 팝업({@code domainRegPop}) OASIS 진입 서비스(D-168). 컬럼 사전에서 맞는 도메인이 없을 때 연다 — 메뉴 leaf 없음.
 *
 * <p>{@code search} 는 비슷한 도메인(먼저 보여 줘 중복 등록을 줄인다)과 부모 추천을 준다. {@code reg} 는 도메인 관리와 같은 검사로
 * 새 도메인 한 행을 바로 저장한다 — {@link DomainMngService#save} 에 그대로 맡긴다(테스트 케이스·예시 값은 비운다. 필요하면 저장 뒤
 * 도메인 관리에서 채운다).
 *
 * <p>권한은 BFF 가 이 팝업의 OBJECT_ID × 동작으로 본다. 서비스는 역할을 보지 않는다(권한은 나중에 다시 정의, D-168).
 * {@code @Transactional} 을 붙이지 않는다 — 트랜잭션은 OASIS action 이 건다.
 */
@Service("domainRegPopService")
public class DomainRegPopService {

    private static final Logger log = LoggerFactory.getLogger(DomainRegPopService.class);

    /** 비슷한 도메인 최대 행 수. */
    static final int SIMILAR_LIMIT = 10;

    private final DomainTreeReader reader;
    private final DomainChainAssembler assembler;
    private final DomainMngService domainMng;

    public DomainRegPopService(DomainTreeReader reader, DomainChainAssembler assembler, DomainMngService domainMng) {
        this.reader = reader;
        this.assembler = assembler;
        this.domainMng = domainMng;
    }

    /** 근거 — 화면이 순서대로 보인다(앞일수록 가깝다). */
    enum Reason { SAME_STD, SAME_NAME, STD_TAIL, NAME_PARTIAL }

    // ── action: search ────────────────────────────────────────────────────

    /**
     * 비슷한 도메인(최대 {@value #SIMILAR_LIMIT}건)과 부모 추천.
     * <ul>
     *   <li>SAME_STD — 표준명이 같다. SAME_NAME — 도메인명이 같다.</li>
     *   <li>STD_TAIL — 표준명이 입력 표준명의 꼬리(밑줄 단위, 예: {@code DEV_RT} 의 {@code RT})이거나 같은 꼬리로 끝난다.</li>
     *   <li>NAME_PARTIAL — 도메인명이 서로 포함한다.</li>
     * </ul>
     * 부모 추천 = 입력 표준명의 가장 긴 꼬리와 표준명이 같은 도메인(자기 자신 제외). 없으면 null.
     */
    public Map<String, Object> search(DomainRegPopSearchRequest request) {
        String name = request == null ? null : trimToNull(request.getDomainName());
        String std = request == null ? null : upper(trimToNull(request.getStdName()));
        DomainTreeSnapshot snapshot = reader.load();
        List<String> tails = tails(std);

        List<Map<String, Object>> similar = new ArrayList<>();
        snapshot.nodes().stream()
                .map(n -> new Hit(n, reason(n, name, std, tails)))
                .filter(h -> h.reason() != null)
                .sorted(Comparator.comparing(Hit::reason).thenComparing(h -> h.node().stdName(),
                        Comparator.nullsLast(Comparator.naturalOrder())))
                .limit(SIMILAR_LIMIT)
                .forEach(h -> {
                    Map<String, Object> row = row(snapshot, h.node());
                    row.put("reason", h.reason().name());
                    similar.add(row);
                });

        Map<String, Object> parent = suggestParent(snapshot, std, tails).map(n -> row(snapshot, n)).orElse(null);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("similar", similar);
        out.put("parent", parent);
        return out;
    }

    // ── action: reg ───────────────────────────────────────────────────────

    /** 새 도메인 한 행 — 도메인 관리 저장과 같은 검사·쓰기. 응답은 저장한 도메인의 유효 값(컬럼 상세 도메인 칸에 바로 넣는다). */
    public Map<String, Object> reg(DomainDraftRequest request) {
        if (request == null) {
            throw invalid("등록할 값이 없습니다");
        }
        if (request.getDomainId() != null) {
            throw invalid("새 도메인만 등록합니다 — 고치려면 도메인 관리에서 하세요");
        }
        Map<String, Object> saved = domainMng.save(request, List.of(), List.of());
        long domainId = ((Number) saved.get("domainId")).longValue();
        DomainTreeSnapshot snapshot = reader.load();
        DomainNode node = snapshot.find(domainId).orElseThrow(() -> invalid("저장한 도메인을 찾을 수 없습니다: " + domainId));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("domain", row(snapshot, node));
        out.put("warnings", saved.get("warnings"));
        log.info("[domainRegPop] reg — id={} std={}", domainId, node.stdName());
        return out;
    }

    // ── 공통 ──

    private record Hit(DomainNode node, Reason reason) {
    }

    private static Reason reason(DomainNode n, String name, String std, List<String> tails) {
        String nStd = upper(n.stdName());
        if (std != null && std.equals(nStd)) {
            return Reason.SAME_STD;
        }
        if (name != null && name.equals(n.domainName())) {
            return Reason.SAME_NAME;
        }
        if (nStd != null && !tails.isEmpty()) {
            for (String t : tails) {
                if (nStd.equals(t) || nStd.endsWith("_" + t)) {
                    return Reason.STD_TAIL;
                }
            }
        }
        if (name != null && n.domainName() != null && (n.domainName().contains(name) || name.contains(n.domainName()))) {
            return Reason.NAME_PARTIAL;
        }
        return null;
    }

    /** {@code A_B_C} → [{@code B_C}, {@code C}] — 긴 꼬리부터. 자기 자신은 넣지 않는다. */
    static List<String> tails(String std) {
        List<String> out = new ArrayList<>();
        if (std == null) {
            return out;
        }
        int i = std.indexOf('_');
        while (i >= 0 && i + 1 < std.length()) {
            out.add(std.substring(i + 1));
            i = std.indexOf('_', i + 1);
        }
        return out;
    }

    /** 가장 긴 꼬리와 표준명이 같은 도메인. 순환 체인 도메인은 고르지 않는다. */
    private static Optional<DomainNode> suggestParent(DomainTreeSnapshot snapshot, String std, List<String> tails) {
        for (String t : tails) {
            Optional<DomainNode> hit = snapshot.nodes().stream()
                    .filter(n -> t.equals(upper(n.stdName())) && !t.equals(std) && !snapshot.cyclic(n.domainId()))
                    .findFirst();
            if (hit.isPresent()) {
                return hit;
            }
        }
        return Optional.empty();
    }

    /** 도메인 한 행 + 유효 값(부모에서 받은 종류·타입·길이·소수·단위). 순환이면 자기 값만. */
    private Map<String, Object> row(DomainTreeSnapshot snapshot, DomainNode n) {
        EffectiveDomainView eff = null;
        if (!snapshot.cyclic(n.domainId())) {
            eff = assembler.assemble(snapshot.chainRootFirst(n.domainId()));
        }
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("domainId", n.domainId());
        row.put("domainName", n.domainName());
        row.put("stdName", n.stdName());
        row.put("parentDomainId", n.parentDomainId());
        row.put("domainKind", eff == null ? n.domainKind() : eff.domainKind());
        row.put("dataType", eff == null ? n.dataType() : eff.dataType());
        row.put("length", eff == null ? n.length() : eff.length());
        row.put("scale", eff == null ? n.scale() : eff.scale());
        row.put("unitCode", eff == null ? n.unitCode() : eff.unitCode());
        return row;
    }

    private static String upper(String s) {
        return s == null ? null : s.toUpperCase(Locale.ROOT);
    }
}
