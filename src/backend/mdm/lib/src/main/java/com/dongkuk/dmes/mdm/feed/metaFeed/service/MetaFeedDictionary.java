package com.dongkuk.dmes.mdm.feed.metaFeed.service;

import com.dongkuk.dmes.mdm.common.dictionary.ColumnDescriptionFormat;
import com.dongkuk.dmes.mdm.common.dictionary.ColumnDescriptionSanitizer;
import com.dongkuk.dmes.mdm.common.dictionary.ColumnEffectiveType;
import com.dongkuk.dmes.mdm.common.dictionary.DomainChainAssembler;
import com.dongkuk.dmes.mdm.common.dictionary.DomainNode;
import com.dongkuk.dmes.mdm.common.dictionary.DomainTreeReader;
import com.dongkuk.dmes.mdm.common.dictionary.DomainTreeSnapshot;
import com.dongkuk.dmes.mdm.common.dictionary.EffectiveDomainView;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeRefCheck;
import com.dongkuk.dmes.mdm.entity.MdmCode;
import com.dongkuk.dmes.mdm.entity.MdmColumn;
import com.dongkuk.dmes.mdm.entity.MdmColumnSystem;
import com.dongkuk.dmes.mdm.feed.metaFeed.service.MetaFeedPayloads.BizExpr;
import com.dongkuk.dmes.mdm.feed.metaFeed.service.MetaFeedPayloads.CodeRefMeta;
import com.dongkuk.dmes.mdm.feed.metaFeed.service.MetaFeedPayloads.ColumnMeta;
import com.dongkuk.dmes.mdm.feed.metaFeed.service.MetaFeedPayloads.DomainMeta;
import com.dongkuk.dmes.mdm.feed.metaFeed.service.MetaFeedPayloads.DomainRef;
import com.dongkuk.dmes.mdm.feed.metaFeed.service.MetaFeedPayloads.Expr;
import com.dongkuk.dmes.mdm.repository.MdmCodeRepository;
import com.dongkuk.dmes.mdm.repository.MdmColumnRepository;
import com.dongkuk.dmes.mdm.repository.MdmColumnSystemRepository;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import com.dongkuk.dmes.mdm.engine.domain.EffectiveExpressions;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * 컬럼·도메인 메타 조립(spec 2026-10-02-mdm-meta-cache-design §3.4·§4.2·§4.3) — 컬럼 하나의 운영 조립은 이것이 처음이다.
 * 규칙은 {@code DomainTestCaseRunner.definition} 을 따른다: 표준식은 {@code chainStdExpr}(CODE 의 MASTER 식은 엔진 검증기가 스스로 붙인다),
 * 비즈니스식·요구 변수·코드 참조·타입·소수 자리는 {@link EffectiveDomainView}. 테이블 칼럼(REQUIRED·DEFAULT_VALUE·REF_*·표시명·설명)을 더한다.
 * 도메인이 없거나(V16 이후 nullable) 체인이 순환이면 도메인 칸을 비운다(Ruling R3, {@code LayoutDictionary.derive} 선례).
 */
@Component
public class MetaFeedDictionary {

    private static final Logger log = LoggerFactory.getLogger(MetaFeedDictionary.class);

    private final MdmColumnRepository columns;
    private final MdmColumnSystemRepository columnSystems;
    private final DomainTreeReader reader;
    private final DomainChainAssembler assembler;
    private final MdmCodeRepository codes;
    private final MasterCodeRefCheck codeRef;

    public MetaFeedDictionary(MdmColumnRepository columns, MdmColumnSystemRepository columnSystems, DomainTreeReader reader,
                              DomainChainAssembler assembler, MdmCodeRepository codes, MasterCodeRefCheck codeRef) {
        this.codes = codes;
        this.codeRef = codeRef;
        this.columns = columns;
        this.columnSystems = columnSystems;
        this.reader = reader;
        this.assembler = assembler;
    }

    /** 키 = 대문자 물리명. 없는 컬럼은 빠진다. 별칭 매칭은 하지 않는다. */
    public MetaFeedResult columns(Collection<String> physNames) {
        return columns(physNames, null);
    }

    /**
     * 키 = 대문자 이름(spec 2026-10-03-mdm-column-system-alias-design L1·L3·L4). 표준 물리명이 먼저다. 표준으로 못 찾은 키는 {@code systemCode}
     * 가 있을 때만 그 시스템의 별칭({@code TB_MDM_COLUMN_SYSTEM.PHYS_NAME}, 대소문자 무시)으로 찾는다. {@code systemCode} 는 쉼표로 이은 목록일 수
     * 있다({@code "MES,MDM"}, 2026-10-05) — 앞 코드부터 보고, 앞 코드에서 맞거나 모호했던 키는 뒤 코드에서 다시 찾지 않는다(모호한 이름을 다른 시스템
     * 뜻으로 바꿔 답하지 않는다). 한 별칭이 같은 시스템 안에서 서로 다른 컬럼을 가리키면 모호해서 빠지고(없음) WARN 을 남긴다. 키 수와 무관하게
     * 표준 1 + 코드마다 별칭 1·컬럼 1 문장이다(도메인 트리 읽기 별도).
     */
    public MetaFeedResult columns(Collection<String> physNames, String systemCode) {
        if (physNames.isEmpty()) {
            return MetaFeedResult.empty();
        }
        DomainTreeSnapshot snapshot = reader.load();
        Map<String, Object> found = new LinkedHashMap<>();
        List<MdmColumn> standard = withoutPendingCode(columns.findByPhysNameIn(physNames));
        Map<String, Integer> codeLens = codeLens(standard);
        for (MdmColumn c : standard) {
            found.put(c.getPhysName().toUpperCase(Locale.ROOT),
                    MetaFeedJson.plain(columnMeta(c, chain(snapshot, c.getDomainId()), null, null, codeLens)));
        }
        List<String> rest = new ArrayList<>(physNames.stream().filter(k -> !found.containsKey(k)).distinct().toList());
        // 시스템 코드 목록(쉼표 구분)을 앞에서부터 본다 — 앞 코드에서 맞거나 모호했던 키는 뒤 코드에서 다시 찾지 않는다
        for (String system : systemCodes(systemCode)) {
            if (rest.isEmpty()) {
                break;
            }
            Set<String> ambiguous = new HashSet<>();
            Map<String, MdmColumnSystem> byKey = aliasMatches(system, rest, ambiguous);
            Map<Long, MdmColumn> byId = new HashMap<>();
            if (!byKey.isEmpty()) {
                withoutPendingCode(columns.findAllById(byKey.values().stream().map(MdmColumnSystem::getColumnId).distinct().toList()))
                        .forEach(c -> byId.put(c.getColumnId(), c));
            }
            Map<String, Integer> aliasCodeLens = codeLens(byId.values());
            for (String key : rest) {
                MdmColumnSystem alias = byKey.get(key);
                MdmColumn c = alias == null ? null : byId.get(alias.getColumnId());
                if (c != null) {
                    found.put(key, MetaFeedJson.plain(
                            columnMeta(c, chain(snapshot, c.getDomainId()), alias.getSystemCode(), alias.getPhysName(), aliasCodeLens)));
                }
            }
            rest.removeIf(k -> found.containsKey(k) || ambiguous.contains(k));
        }
        // 응답은 요청 키 순서로(표준·별칭이 섞여도)
        Map<String, Object> ordered = new LinkedHashMap<>();
        for (String key : physNames) {
            Object v = found.get(key);
            if (v != null) {
                ordered.put(key, v);
            }
        }
        return new MetaFeedResult(ordered, Map.of());
    }

    /** 코드 컬럼(REF_KIND='CODE', D-162)이 가리키는 마스터 코드의 CODE_LEN — 한 문장으로 모아 읽는다. CODE_LEN 이 없는 코드는 빠진다. */
    private Map<String, Integer> codeLens(Collection<MdmColumn> cols) {
        List<String> ids = cols.stream().filter(MetaFeedDictionary::isCodeRef).map(c -> c.getRefTarget().trim()).distinct().toList();
        Map<String, Integer> out = new HashMap<>();
        if (!ids.isEmpty()) {
            for (MdmCode code : codes.findAllById(ids)) {
                if (code.getCodeLen() != null) {
                    out.put(code.getMaruCodeId(), code.getCodeLen());
                }
            }
        }
        return out;
    }

    /**
     * 확정 대기 마스터 코드(RELEASED 버전 없음, D-168)를 가리키는 코드 컬럼을 뺀다 — 코드가 확정된 뒤에만 내보낸다. 확정은 그 코드를 가리키는
     * 컬럼까지 메타 변경으로 기록하므로({@code MetaRevisionRecorder} 마스터코드) 확정 뒤 캐시가 새로 읽는다. 빠진 컬럼은 없는 컬럼과 같다.
     */
    private List<MdmColumn> withoutPendingCode(Iterable<MdmColumn> found) {
        List<MdmColumn> all = new ArrayList<>();
        found.forEach(all::add);
        Set<String> pending = codeRef.pendingCodes(all.stream().filter(MetaFeedDictionary::isCodeRef)
                .map(c -> c.getRefTarget().trim()).toList());
        if (pending.isEmpty()) {
            return all;
        }
        log.info("[metaFeed] 확정 대기 마스터 코드 {} 를 가리키는 컬럼은 내보내지 않는다", pending);
        return all.stream().filter(c -> !isCodeRef(c) || !pending.contains(c.getRefTarget().trim())).toList();
    }

    private static boolean isCodeRef(MdmColumn c) {
        return "CODE".equals(c.getRefKind()) && c.getRefTarget() != null && !c.getRefTarget().isBlank();
    }

    /** 쉼표로 이은 시스템 코드 목록 → 앞뒤 공백을 떼고 빈 항목·중복을 뺀 순서 그대로의 코드들. null·빈 값이면 빈 목록. */
    static List<String> systemCodes(String systemCode) {
        if (systemCode == null) {
            return List.of();
        }
        Set<String> codes = new LinkedHashSet<>();
        for (String part : systemCode.split(",")) {
            String code = part.trim();
            if (!code.isEmpty()) {
                codes.add(code);
            }
        }
        return List.copyOf(codes);
    }

    /**
     * 키별로 맞은 별칭 행 하나. 서로 다른 COLUMN_ID 를 가리키는 키는 빠지고 {@code ambiguous} 에 담긴다(모호, WARN). 한 컬럼에 대소문자만 다른 별칭이 여럿이면 키와 글자까지
     * 같은 원문을, 없으면 원문 사전순 첫 값을 고른다(응답이 늘 같게).
     */
    private Map<String, MdmColumnSystem> aliasMatches(String system, List<String> keys, Set<String> ambiguous) {
        Map<String, List<MdmColumnSystem>> grouped = new LinkedHashMap<>();
        for (MdmColumnSystem row : columnSystems.findBySystemCodeAndUpperPhysNameIn(system, keys)) {
            grouped.computeIfAbsent(row.getPhysName().toUpperCase(Locale.ROOT), k -> new ArrayList<>()).add(row);
        }
        Map<String, MdmColumnSystem> out = new LinkedHashMap<>();
        grouped.forEach((key, rows) -> {
            List<Long> ids = rows.stream().map(MdmColumnSystem::getColumnId).distinct().sorted().toList();
            if (ids.size() > 1) {
                log.warn("MDM 컬럼 별칭이 모호해서 찾지 않습니다: system={}, key={}, columnIds={}", system, key, ids);
                ambiguous.add(key);
                return;
            }
            out.put(key, rows.stream()
                    .min(Comparator.comparing((MdmColumnSystem r) -> !r.getPhysName().equals(key))
                            .thenComparing(MdmColumnSystem::getPhysName))
                    .orElseThrow());
        });
        return out;
    }

    /** 키 = DOMAIN_ID 문자열. 숫자가 아니거나 없는 키는 빠지고, 상속이 순환이면 failed 다. */
    public MetaFeedResult domains(Collection<String> domainIds) {
        if (domainIds.isEmpty()) {
            return MetaFeedResult.empty();
        }
        DomainTreeSnapshot snapshot = reader.load();
        Map<String, Object> found = new LinkedHashMap<>();
        Map<String, String> failed = new LinkedHashMap<>();
        for (String key : domainIds) {
            Long id = parseId(key);
            if (id == null || snapshot.find(id).isEmpty()) {
                continue;
            }
            Chain chain = chain(snapshot, id);
            if (chain == null) {
                failed.put(key, "도메인 상속이 순환합니다: " + key);
                continue;
            }
            found.put(key, MetaFeedJson.plain(domainMeta(chain)));
        }
        return new MetaFeedResult(found, failed);
    }

    /** 최상위 조상부터 자신까지와 그 조립 결과. */
    record Chain(List<DomainNode> nodes, EffectiveDomainView view) {

        DomainNode self() {
            return nodes.get(nodes.size() - 1);
        }

        /** {@code chainStdExpr} 의 AST — 조상~자신의 자기 AST 를 왼쪽 중첩 AND 로(엔진 조립과 같다, 다시 파싱하지 않는다). */
        Map<String, Object> chainStdAst() {
            return EffectiveExpressions.ast(nodes.stream().map(n -> n.stdRule() == null ? null : n.stdAst()).toList());
        }
    }

    private Chain chain(DomainTreeSnapshot snapshot, Long domainId) {
        if (domainId == null || snapshot.find(domainId).isEmpty()) {
            return null;
        }
        try {
            List<DomainNode> nodes = snapshot.chainRootFirst(domainId);
            return new Chain(nodes, assembler.assemble(nodes));
        } catch (DomainTreeSnapshot.CycleException | IllegalArgumentException e) {
            return null;
        }
    }

    /**
     * 컬럼 값 하나. 설명이 HTML 이면 저장된 값을 한 번 더 소독해 {@code descriptionHtml} 에, 그 글자만 {@code description} 에 싣는다(옛 데이터
     * 방어, D-150). 소독은 한 번만 하고 두 칸을 같은 정규화 값에서 만든다. 활용처 메모도 HTML 이면 글자만 싣는다({@code usageNoteHtml} 칸은
     * 없다). 소독 뒤 알려진 태그가 남지 않는 옛 데이터는 {@code <p>} 로 감싼 HTML 로 싣는다({@link ColumnDescriptionSanitizer#normalize}).
     * {@code description}·{@code usageNote} 는 늘 글자로 그리는 칸이다 — 소비자가 형식을 다시 판별하지 않는다(백엔드 가이드 §11).
     */
    static ColumnMeta columnMeta(MdmColumn c, Chain chain, String matchedSystem, String systemPhysName) {
        return columnMeta(c, chain, matchedSystem, systemPhysName, Map.of());
    }

    /**
     * 코드 컬럼(D-162)은 코드 참조({@code codeRef})가 컬럼의 참조 칸에서 온다 — 마스터 코드 = REF_TARGET, 카테고리 = REF_CATE_ID(비면 BASE).
     * 길이는 마스터 코드의 CODE_LEN({@code codeLens})이 있으면 그 값이다(저장 때의 길이가 낡았을 수 있다). 도메인 칸은 비어 있다.
     */
    static ColumnMeta columnMeta(MdmColumn c, Chain chain, String matchedSystem, String systemPhysName, Map<String, Integer> codeLens) {
        EffectiveDomainView v = chain == null ? null : chain.view();
        String normalized = ColumnDescriptionSanitizer.normalize(c.getDescription());
        String descriptionHtml = ColumnDescriptionFormat.isHtml(normalized) ? normalized : null;
        // 유효 타입: 도메인 체인에 타입이 있으면 그 값, 아니면 컬럼 기본 타입(단위·도메인 파생 칸은 없다)
        // (ColumnEffectiveType 과 같은 규칙: 도메인 체인에 타입이 없으면 기본 타입으로 넘어간다)
        boolean domainTyped = v != null && v.dataType() != null && !v.dataType().isBlank();
        ColumnEffectiveType eff = domainTyped
                ? new ColumnEffectiveType(v.dataType(), v.length(), v.scale(), ColumnEffectiveType.Source.DOMAIN)
                : ColumnEffectiveType.ofBase(c.getDataType(), c.getLength(), c.getScale());
        String effType = eff.dataType();
        Integer effLength = eff.length();
        CodeRefMeta codeRef = null;
        if (isCodeRef(c)) {
            String target = c.getRefTarget().trim();
            codeRef = new CodeRefMeta(target, c.getRefCateId() == null || c.getRefCateId().isBlank() ? "BASE" : c.getRefCateId().trim());
            effLength = codeLens.getOrDefault(target, effLength);
        }
        Integer effScale = eff.scale();
        return new ColumnMeta(
                c.getPhysName().toUpperCase(Locale.ROOT),
                c.getColumnName(),
                c.getLabelLong(),
                c.getLabelMid(),
                c.getLabelShort(),
                ColumnDescriptionSanitizer.plainTextOfNormalized(normalized),
                ColumnDescriptionSanitizer.plainText(c.getUsageNote()),
                effType,
                effLength,
                effScale,
                c.isRequired(),
                c.getDefaultValue(),
                c.getRefKind(),
                c.getRefTarget(),
                c.getRefCateId(),
                chain == null ? null : new DomainRef(String.valueOf(chain.self().domainId()), chain.self().domainName(), v.domainKind()),
                v == null || v.chainStdExpr() == null ? null : new Expr(v.chainStdExpr(), chain.chainStdAst()),
                v == null || v.bizExpr() == null ? null : new BizExpr(v.bizExpr()),
                v == null || v.bizRequiredVars() == null ? List.of() : v.bizRequiredVars(),
                codeRef,
                matchedSystem,
                systemPhysName,
                descriptionHtml);
    }

    static DomainMeta domainMeta(Chain chain) {
        EffectiveDomainView v = chain.view();
        DomainNode self = chain.self();
        return new DomainMeta(
                String.valueOf(self.domainId()),
                self.domainName(),
                self.stdName(),
                v.domainKind(),
                v.dataType(),
                v.length(),
                v.scale(),
                v.unitCode(),
                self.description(),
                v.chainStdExpr() == null ? null : new Expr(v.chainStdExpr(), chain.chainStdAst()),
                v.bizExpr() != null,
                null); // CODE 종류 도메인 폐지(D-162) — 코드 참조는 컬럼의 참조 칸이다
    }

    private static Long parseId(String key) {
        try {
            return key == null ? null : Long.valueOf(key.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
