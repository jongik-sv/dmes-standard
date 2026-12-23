package com.dongkuk.dmes.mdm.dma.columnMng.service;

import static com.dongkuk.dmes.mdm.common.support.MdmStrings.trimToNull;
import static com.dongkuk.dmes.mdm.common.support.MdmErrors.invalid;

import com.dongkuk.dmes.mdm.common.dictionary.ColumnDescriptionSanitizer;
import com.dongkuk.dmes.mdm.common.dictionary.ColumnEffectiveType;
import com.dongkuk.dmes.mdm.common.dictionary.ColumnEffectiveTypes;
import com.dongkuk.dmes.mdm.common.dictionary.DomainTreeSnapshot;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodePicker;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeRefCheck;
import com.dongkuk.dmes.mdm.common.metarev.MetaRevisionRecorder;
import com.dongkuk.dmes.mdm.common.naming.NamingRules;
import com.dongkuk.dmes.mdm.common.security.MdmStdAdminGuard;
import com.dongkuk.dmes.mdm.common.support.MdmErrors;
import com.dongkuk.dmes.mdm.common.support.MdmJsonLists;
import com.dongkuk.dmes.mdm.common.support.MdmTextLimits;
import com.dongkuk.dmes.mdm.contract.category.MaruIdKind;
import com.dongkuk.dmes.mdm.contract.category.MaruIdNamespace;
import com.dongkuk.dmes.mdm.contract.common.MdmCheckIssue;
import com.dongkuk.dmes.mdm.contract.common.MdmErrorCode;
import com.dongkuk.dmes.mdm.contract.dictionary.MdmDataType;
import com.dongkuk.dmes.mdm.dma.columnMng.dto.ColumnMngCompareRequest;
import com.dongkuk.dmes.mdm.dma.columnMng.dto.ColumnMngSaveRequest;
import com.dongkuk.dmes.mdm.dma.columnMng.dto.ColumnMngSearchRequest;
import com.dongkuk.dmes.mdm.dma.columnMng.dto.ColumnMngViewRequest;
import com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer;
import com.dongkuk.dmes.mdm.dma.naming.Direction;
import com.dongkuk.dmes.mdm.dma.naming.DomainEntry;
import com.dongkuk.dmes.mdm.dma.naming.DomainMatch;
import com.dongkuk.dmes.mdm.dma.naming.DomainSuggester;
import com.dongkuk.dmes.mdm.dma.naming.LabelSuggester;
import com.dongkuk.dmes.mdm.dma.naming.LabelSuggestion;
import com.dongkuk.dmes.mdm.dma.naming.NameComposition;
import com.dongkuk.dmes.mdm.dma.naming.NameToken;
import com.dongkuk.dmes.mdm.dma.naming.TermCandidate;
import com.dongkuk.dmes.mdm.dma.naming.TermDictionary;
import com.dongkuk.dmes.mdm.dma.naming.TermEntry;
import com.dongkuk.dmes.mdm.dma.support.TermDictionaryLoader;
import com.dongkuk.dmes.mdm.entity.MdmColumn;
import com.dongkuk.dmes.mdm.entity.MdmColumnSystem;
import com.dongkuk.dmes.mdm.entity.MdmDomain;
import com.dongkuk.dmes.mdm.entity.MdmTerm;
import com.dongkuk.dmes.mdm.repository.MdmColumnRepository;
import com.dongkuk.dmes.mdm.repository.MdmColumnSystemRepository;
import com.dongkuk.dmes.mdm.repository.MdmDomainRepository;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * 컬럼 사전({@code columnMng}) OASIS 진입 서비스(TSK-04-04 design.md §6.1·§6.12).
 *
 * <p>BPMN {@code services/dma/columnMng.bpmn} 의 {@code actionGateway} 4 분기와 1:1 이다: {@code search}·{@code view}·
 * {@code compare}(READ, 서버 역할 검사 없음, I15)와 {@code save}(표준 관리자만, D1·I14).
 *
 * <p><b>{@code @Transactional} 을 붙이지 않는다.</b> 붙이면 CGLIB 프록시가 파라미터 이름을 지워 OASIS 이름 바인딩이
 * {@code ParameterName must not be null} 로 죽는다(F11). 트랜잭션은 OASIS 가 프로세스 단위로 건다 — 저장 중 예외가
 * 나면 앞선 쓰기까지 모두 롤백된다(P8 실측). 그래서 수정한 엔티티도 {@code save} 를 명시적으로 부른다.
 *
 * <p>업무 오류는 화면에 {@code meta.message} 만 도달하므로(F12) {@link MdmErrors#of(MdmErrorCode, String, List)} 로
 * 기본 문구 뒤에 상세를 붙인다(I25).
 */
@Service("columnMngService")
public class ColumnMngService {

    private static final String REF_KIND_MASTER = "MASTER";
    /** 상세 마스터 코드 칸 찾기 최대 행 수(D-168). */
    static final int CODE_PICK_LIMIT = 20;
    /** 컬럼 기본 타입 값 — 룰 엔진 DataType 4종({@code MdmDataType}, V11 CHECK {@code CK_TB_MDM_COLUMN_DTYPE}). */
    private static final List<String> BASE_TYPES = Arrays.stream(MdmDataType.values()).map(Enum::name).toList();
    /** IN 목록 한 번에 넣는 최대 수 — Oracle 의 IN 1,000 개 제한 안으로 나눠 읽는다. */
    private static final int IN_CHUNK = 500;

    private final MdmColumnRepository columnRepository;
    private final MdmColumnSystemRepository columnSystemRepository;
    private final MdmDomainRepository domainRepository;
    private final MdmTermRepository termRepository;
    private final JdbcTemplate jdbc;
    private final MdmStdAdminGuard guard;
    private final ObjectProvider<MaruIdNamespace> maruIdNamespaces;
    private final ColumnDomainDetailReader domainDetailReader;
    private final MetaRevisionRecorder recorder;
    private final ColumnEffectiveTypes effectiveTypes;
    private final MasterCodeRefCheck codeRef;
    private final MasterCodePicker codePicker;

    public ColumnMngService(MdmColumnRepository columnRepository, MdmColumnSystemRepository columnSystemRepository,
                            MdmDomainRepository domainRepository, MdmTermRepository termRepository, JdbcTemplate jdbc,
                            MdmStdAdminGuard guard, ObjectProvider<MaruIdNamespace> maruIdNamespaces,
                            ColumnDomainDetailReader domainDetailReader, MetaRevisionRecorder recorder,
                            ColumnEffectiveTypes effectiveTypes, MasterCodeRefCheck codeRef, MasterCodePicker codePicker) {
        this.codePicker = codePicker;
        this.effectiveTypes = effectiveTypes;
        this.codeRef = codeRef;
        this.columnRepository = columnRepository;
        this.columnSystemRepository = columnSystemRepository;
        this.domainRepository = domainRepository;
        this.termRepository = termRepository;
        this.jdbc = jdbc;
        this.guard = guard;
        this.maruIdNamespaces = maruIdNamespaces;
        this.domainDetailReader = domainDetailReader;
        this.recorder = recorder;
    }

    // ── action: search ────────────────────────────────────────────────────

    /**
     * 목록·시스템 목록(도메인은 콤보가 아니라 키워드 조건). 검색어는 논리명·표준 물리명·시스템별 실제 필드명에 대소문자 무시 부분 일치한다(I30).
     * 도메인 조건({@code domainKeyword})은 도메인 ID·도메인명·표준명에 대소문자 무시 부분 일치한다 — 도메인 전체 목록을 응답에 싣지 않는다.
     *
     * <p>조건이 있으면 {@link ColumnSearchPrefilter} 가 DB {@code LIKE} 로 후보 컬럼과 그 매핑만 먼저 읽고(필요조건만), 최종 판정은
     * 아래 Java 비교가 한다 — 방언별 대소문자 접기 차이와 {@code %}·{@code _} 를 글자 그대로 보는 규칙을 Java 가 지킨다. 도메인은 후보
     * 컬럼이 가리키는 것만, 용어는 남은 컬럼의 TERM_IDS 에 든 것만 IN 으로 읽는다. 정렬도 Java({@code String.compareTo})가 한다.
     *
     * <p>조건이 없고 {@code limit} 이 오면 앞쪽 {@code limit} 건만 돌려준다(화면 성능 가이드 R1). 이때는 DB 가 {@code ORDER BY
     * 논리명, ID} 로 앞쪽 ID 만 고르고 행 순서도 그 DB 순서를 따른다 — DB 콜레이션 순서라 방언(SQLite·Oracle·PostgreSQL)마다
     * 한글·영문 대소문자 순서가 Java 비교와 다를 수 있다(2026-10-05 사용자 결정으로 받아들임). {@code limit} 이 오면 조건 유무와
     * 상관없이 {@code totalCount}(조건에 맞는 전체 건수)와 {@code truncated}(목록이 잘렸는지)를 더 싣는다. {@code limit} 을 보내지
     * 않는 기존 호출자의 응답은 그대로다({@code ColumnMngSearchCharacterizationTest}).
     */
    public Map<String, Object> search(ColumnMngSearchRequest request) {
        String keyword = request == null || request.getKeyword() == null ? "" : request.getKeyword().trim();
        String needle = keyword.toLowerCase(Locale.ROOT);
        String domainNeedle = request == null || request.getDomainKeyword() == null ? ""
                : request.getDomainKeyword().trim().toLowerCase(Locale.ROOT);

        // 상세 마스터 코드 칸(D-168) — 코드 찾기·카테고리 콤보. 컬럼 목록 조회를 하지 않는다
        String target = request == null ? null : trimToNull(request.getTarget());
        if ("CODE".equals(target)) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("rows", codePicker.find(List.of(keyword), CODE_PICK_LIMIT));
            return out;
        }
        if ("CODE_CATE".equals(target)) {
            String id = trimToNull(request.getMaruCodeId());
            if (id == null) {
                throw invalid("마스터 코드를 고르세요");
            }
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("rows", codePicker.categories(id));
            return out;
        }
        if (target != null) {
            throw invalid("찾는 대상은 비우거나 CODE·CODE_CATE 여야 합니다: " + target);
        }

        if (request != null && request.isOptionsOnly()) {
            // 진입 때 시스템 콤보 값만 — 도메인·컬럼·용어·시스템 매핑 전체 조회를 하지 않는다.
            Map<String, Object> options = new LinkedHashMap<>();
            options.put("list", new ArrayList<Map<String, Object>>());
            options.put("systems", systems());
            return options;
        }
        int limit = request == null || request.getLimit() == null ? 0 : request.getLimit();
        List<MdmColumn> candidates;
        List<MdmColumnSystem> candidateMappings;
        Map<Long, MdmDomain> domainById;
        Integer totalCount = null;
        Map<Long, Integer> dbOrder = null; // 상한 조회일 때 DB 가 정한 행 순서(ID→자리)
        if (needle.isEmpty() && domainNeedle.isEmpty() && limit > 0) {
            // 조건 없음 + 상한(R1) — DB 가 논리명→ID 순서로 앞쪽 limit 개 ID 만 골라 주고(유일 인덱스 순서 읽기), 그 컬럼과
            // 매핑·도메인만 IN 으로 읽는다. 전체 건수는 COUNT 로 따로 센다(조건이 없어 싸다).
            List<Long> pageIds = columnRepository.findIdsOrderByColumnName(PageRequest.of(0, limit));
            totalCount = Math.toIntExact(columnRepository.count());
            dbOrder = new HashMap<>();
            for (int i = 0; i < pageIds.size(); i++) {
                dbOrder.put(pageIds.get(i), i);
            }
            candidates = findAllInChunks(pageIds, columnRepository::findAllById);
            candidateMappings = findAllInChunks(pageIds, columnSystemRepository::findByColumnIdIn);
            domainById = findAllInChunks(candidates.stream().map(MdmColumn::getDomainId).toList(),
                    domainRepository::findAllById).stream()
                    .collect(Collectors.toMap(MdmDomain::getDomainId, Function.identity()));
        } else if (needle.isEmpty() && domainNeedle.isEmpty()) {
            // 조건 없음 — 모든 컬럼이 나가므로 매핑·도메인도 전부 읽는다
            candidates = columnRepository.findAll();
            candidateMappings = columnSystemRepository.findAll();
            domainById = domainRepository.findAll().stream()
                    .collect(Collectors.toMap(MdmDomain::getDomainId, Function.identity()));
        } else {
            candidates = columnRepository.findAll(ColumnSearchPrefilter.columns(needle, domainNeedle));
            candidateMappings = candidates.isEmpty() ? List.of()
                    : columnSystemRepository.findAll(ColumnSearchPrefilter.mappingsOfColumns(needle, domainNeedle));
            domainById = findAllInChunks(candidates.stream().map(MdmColumn::getDomainId).toList(),
                    domainRepository::findAllById).stream()
                    .collect(Collectors.toMap(MdmDomain::getDomainId, Function.identity()));
        }
        Map<Long, List<MdmColumnSystem>> mappingsByColumn = candidateMappings.stream()
                .sorted(MAPPING_ORDER)
                .collect(Collectors.groupingBy(MdmColumnSystem::getColumnId, LinkedHashMap::new, Collectors.toList()));

        // Java 최종 판정 — DB 조건은 필요조건일 뿐이다
        Map<Long, Integer> pageOrder = dbOrder;
        Comparator<MdmColumn> rowOrder = pageOrder == null
                ? Comparator.comparing(MdmColumn::getColumnName).thenComparing(MdmColumn::getColumnId)
                : Comparator.comparing(column -> pageOrder.get(column.getColumnId()));
        List<MdmColumn> hits = candidates.stream()
                .sorted(rowOrder)
                .filter(column -> domainNeedle.isEmpty() || domainMatches(column.getDomainId(), domainById, domainNeedle))
                .filter(column -> needle.isEmpty() || matches(column,
                        mappingsByColumn.getOrDefault(column.getColumnId(), List.of()), needle))
                .toList();
        Map<MdmColumn, List<Long>> termIdsByColumn = new IdentityHashMap<>();
        hits.forEach(column -> termIdsByColumn.put(column, parseTermIds(column.getTermIds())));
        Map<Long, MdmTerm> termById = findAllInChunks(
                termIdsByColumn.values().stream().flatMap(List::stream).toList(), termRepository::findAllById).stream()
                .collect(Collectors.toMap(MdmTerm::getTermId, Function.identity()));
        // 유효 타입 — 읽은 도메인에 빠진 조상만 더 읽는다(조건 없는 전체 조회는 이미 전부 있어 SQL 이 늘지 않는다)
        DomainTreeSnapshot domainTree = hits.stream().anyMatch(c -> c.getDomainId() != null)
                ? effectiveTypes.snapshotWithAncestors(domainById.values()) : null;

        List<Map<String, Object>> list = new ArrayList<>();
        for (MdmColumn column : hits) {
            list.add(listRow(column, domainById.get(column.getDomainId()), ColumnEffectiveType.of(column, domainTree),
                    mappingsByColumn.getOrDefault(column.getColumnId(), List.of()), termIdsByColumn.get(column), termById));
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("list", list);
        out.put("systems", systems());
        if (limit > 0) {
            // limit 을 보낸 호출자에게만 싣는다 — 보내지 않는 기존 호출자의 응답 모양(list·systems 두 키)은 그대로다
            int total = totalCount != null ? totalCount : list.size();
            out.put("totalCount", total);
            out.put("truncated", list.size() < total);
        }
        return out;
    }

    // ── action: view ──────────────────────────────────────────────────────

    /**
     * 컬럼 상세. {@code columnId} 또는 표준 물리명 {@code physName} 으로 찾는다(둘 다 오면 columnId). 물리명은 그대로 찾고 없으면
     * 대문자로 한 번 더 찾는다. {@code withDomain}(비우면 물리명 조회일 때만)이면 {@code domain} 에 도메인 상세를 싣는다 —
     * columnId 조회의 응답 모양은 그대로다. 유효 타입(effective*·typeSource)을 위해 도메인 있는 컬럼은 {@code withDomain} 과
     * 무관하게 도메인 상세를 읽는다(SQL +2, {@code ColumnMngQueryCountTest} 상한 5).
     */
    public Map<String, Object> view(ColumnMngViewRequest request) {
        Long columnId = request == null ? null : request.getColumnId();
        String physName = request == null || request.getPhysName() == null ? "" : request.getPhysName().trim();
        MdmColumn column = (columnId != null ? columnRepository.findById(columnId) : findByPhysName(physName))
                .orElseThrow(() -> invalid("컬럼을 찾을 수 없습니다"));
        boolean withDomain = request != null && request.getWithDomain() != null
                ? request.getWithDomain()
                : columnId == null;

        Map<String, Object> detail = new LinkedHashMap<>();
        detail.put("columnId", column.getColumnId());
        detail.put("columnName", column.getColumnName());
        detail.put("physName", column.getPhysName());
        detail.put("labelLong", column.getLabelLong());
        detail.put("labelMid", column.getLabelMid());
        detail.put("labelShort", column.getLabelShort());
        // 설명·활용처 메모(D-150): 저장값을 다시 정규화한다 — 소독 없이 들어간 옛 HTML 도 소독본으로 준다(새 저장값은 그대로). 일반 글은 그대로다
        detail.put("description", ColumnDescriptionSanitizer.normalize(column.getDescription()));
        detail.put("domainId", column.getDomainId());
        // 컬럼 기본 타입(저장값, 도메인이 있으면 null) + 유효 타입(도메인 → 기본 타입 순)과 출처(DOMAIN·BASE, 없으면 null)
        detail.put("dataType", column.getDataType());
        detail.put("length", column.getLength());
        detail.put("scale", column.getScale());
        Map<String, Object> domain = column.getDomainId() == null ? null : domainDetailReader.read(column.getDomainId());
        ColumnEffectiveType effective = effectiveOf(column, domain);
        detail.put("effectiveDataType", effective.dataType());
        detail.put("effectiveLength", effective.length());
        detail.put("effectiveScale", effective.scale());
        detail.put("typeSource", effective.sourceName());
        detail.put("required", column.isRequired());
        detail.put("defaultValue", column.getDefaultValue());
        detail.put("refKind", column.getRefKind());
        detail.put("refTarget", column.getRefTarget());
        detail.put("refCateId", column.getRefCateId());
        // 확정 대기(D-168) — 코드 컬럼이 가리키는 마스터 코드에 RELEASED 버전이 아직 없다. 읽을 때 판정해 확정되면 저절로 풀린다
        detail.put("refCodePending", MasterCodeRefCheck.KIND.equals(column.getRefKind()) && column.getRefTarget() != null
                && !codeRef.pendingCodes(List.of(column.getRefTarget())).isEmpty());
        detail.put("usageNote", ColumnDescriptionSanitizer.normalize(column.getUsageNote()));

        List<Map<String, Object>> systems = new ArrayList<>();
        columnSystemRepository.findByColumnId(column.getColumnId()).stream().sorted(MAPPING_ORDER).forEach(m -> {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("systemCode", m.getSystemCode());
            row.put("physName", m.getPhysName());
            row.put("transform", m.getTransform());
            row.put("note", m.getNote());
            systems.add(row);
        });

        // 용어는 IN 으로 한 번에 읽고 TERM_IDS 순서(중복·없는 용어 포함)대로 다시 늘어놓는다.
        List<Long> termIds = parseTermIds(column.getTermIds());
        Map<Long, MdmTerm> termById = new HashMap<>();
        findAllInChunks(termIds, termRepository::findAllById).forEach(t -> termById.put(t.getTermId(), t));
        List<Map<String, Object>> terms = new ArrayList<>();
        for (Long termId : termIds) {
            Optional<MdmTerm> term = Optional.ofNullable(termId == null ? null : termById.get(termId));
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("termId", termId);
            row.put("termName", term.map(MdmTerm::getTermName).orElse(termId == null ? NamingRules.PLACEHOLDER : null));
            row.put("senseNo", term.map(MdmTerm::getSenseNo).orElse(null));
            row.put("engAbbr", term.map(MdmTerm::getEngAbbr).orElse(null));
            row.put("missing", term.isEmpty());
            terms.add(row);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("column", detail);
        out.put("systems", systems);
        out.put("terms", terms);
        if (withDomain) {
            out.put("domain", domain);
        }
        return out;
    }

    /**
     * 상세의 유효 타입 — {@link ColumnDomainDetailReader} 가 조립한 도메인 값(체인이 깨져 타입이 null 이면 없는 것으로 본다)을 먼저,
     * 없으면 컬럼 기본 타입. {@link ColumnEffectiveType#of} 와 같은 규칙이다(도메인 체인을 두 번 읽지 않으려고 읽은 결과를 쓴다).
     */
    private static ColumnEffectiveType effectiveOf(MdmColumn column, Map<String, Object> domain) {
        Object dataType = domain == null ? null : domain.get("dataType");
        if (dataType instanceof String type && !type.isBlank()) {
            return new ColumnEffectiveType(type, (Integer) domain.get("length"), (Integer) domain.get("scale"),
                    ColumnEffectiveType.Source.DOMAIN);
        }
        return ColumnEffectiveType.ofBase(column.getDataType(), column.getLength(), column.getScale());
    }

    /** 빈 물리명은 찾지 않는다. 그대로 없으면 대문자로 한 번 더(표준 물리명은 대문자다). */
    private Optional<MdmColumn> findByPhysName(String physName) {
        if (physName.isEmpty()) {
            return Optional.empty();
        }
        Optional<MdmColumn> exact = columnRepository.findByPhysName(physName);
        String upper = physName.toUpperCase(Locale.ROOT);
        return exact.isPresent() || upper.equals(physName) ? exact : columnRepository.findByPhysName(upper);
    }

    // ── action: compare ───────────────────────────────────────────────────

    /**
     * 분해(FORWARD)·역분해(REVERSE)·도메인 추천·중복 검사(D6 — READ 등급). 용어 사전은 요청마다 새로 읽는다(I26).
     */
    public Map<String, Object> compare(ColumnMngCompareRequest request) {
        String input = request == null || request.getInput() == null ? "" : request.getInput().trim();
        if (input.isEmpty()) {
            throw invalid("분해할 이름을 입력하세요");
        }
        Direction direction = direction(request.getDirection());
        ColumnNameComposer composer = new ColumnNameComposer(TermDictionaryLoader.load(termRepository));
        NameComposition composition = direction == Direction.FORWARD ? composer.forward(input) : composer.reverse(input);

        List<DomainEntry> domainEntries = new ArrayList<>();
        Map<Long, MdmDomain> domainById = new HashMap<>();
        for (MdmDomain d : domainRepository.findAll()) {
            domainEntries.add(new DomainEntry(d.getDomainId(), d.getDomainName(), d.getStdName()));
            domainById.put(d.getDomainId(), d);
        }
        List<DomainMatch> matches = DomainSuggester.suggest(composition.physName(), domainEntries);
        DomainEntry recommended = DomainSuggester.recommended(matches);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("direction", direction.name());
        out.put("input", input);
        out.put("tokens", composition.tokens().stream().map(ColumnMngService::tokenMap).toList());
        out.put("logicalName", composition.logicalName());
        out.put("physName", composition.physName());
        out.put("placeholder", composition.placeholder());
        if (direction == Direction.FORWARD) {
            LabelSuggestion labels = LabelSuggester.suggest(composition.logicalName());
            Map<String, Object> labelMap = new LinkedHashMap<>();
            labelMap.put("labelLong", labels.labelLong());
            labelMap.put("labelMid", labels.labelMid());
            labelMap.put("labelShort", labels.labelShort());
            out.put("labels", labelMap);
        }
        List<Map<String, Object>> domains = new ArrayList<>();
        for (DomainMatch match : matches) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("domainId", match.domain().domainId());
            row.put("domainName", match.domain().domainName());
            row.put("stdName", match.domain().stdName());
            row.put("matchLength", match.matchLength());
            domains.add(row);
        }
        out.put("domains", domains);
        out.put("recommendedDomainId", recommended == null ? null : recommended.domainId());
        out.put("duplicates", duplicates(direction, input, composition, domainById));
        return out;
    }

    // ── action: save ──────────────────────────────────────────────────────

    /**
     * 컬럼 저장(design.md §6.12, 처리 순서 고정). 그리드 {@code systems}·{@code terms} 는 요청 봉투 {@code grids.<이름>.rows}
     * 와 파라미터 이름이 글자 단위로 같아야 바인딩된다. 그리드를 빼고 보내면 바인딩이 실패하므로 화면은 두 그리드를 항상
     * 보낸다(I16, Build 이탈 B1). 시스템 매핑은 차분으로 저장한다(I21).
     */
    public Map<String, Object> save(ColumnMngSaveRequest request, List<Map<String, Object>> systems,
                                    List<Map<String, Object>> terms) {
        // 1. 역할 — 아무 읽기·쓰기 전에(I14)
        guard.requireStdAdmin();
        ColumnMngSaveRequest req = request == null ? new ColumnMngSaveRequest() : request;

        // 2. 필수 — 도메인은 필수가 아니다(D-141). 비우면 DOMAIN_ID 는 NULL 이다.
        String columnName = NamingRules.normalizeLogicalName(req.getColumnName());
        String physName = req.getPhysName() == null ? "" : req.getPhysName().trim();
        if (columnName.isEmpty() || physName.isEmpty()) {
            throw invalid("논리명·표준 물리명은 필수입니다");
        }

        // 3. 자리 표시자(I12) — 형식·길이 검사보다 먼저
        NameComposition composition = new ColumnNameComposer(TermDictionaryLoader.load(termRepository)).forward(columnName);
        List<String> unresolved = composition.tokens().stream()
                .filter(t -> ColumnNameComposer.isPlaceholder(t.status()))
                .map(NameToken::surface).toList();
        if (physName.contains("*") || columnName.contains("*") || !unresolved.isEmpty()) {
            throw MdmErrors.of(MdmErrorCode.NAME_PLACEHOLDER_REMAINS, String.join(", ", unresolved), List.of());
        }
        List<Long> termIds = resolveTermIds(terms, composition);

        // 4. 형식·길이·존재
        validateFields(req, columnName, physName);
        // TERM_IDS 는 VARCHAR2(4000 BYTE) 칸이라 직렬화한 JSON 바이트로 잰다(ORA-12899 예방)
        if (MdmTextLimits.overBytes(termIdsJson(termIds))) {
            throw invalid("용어 목록이 너무 깁니다. 직렬화한 값이 " + MdmTextLimits.TEXT_BYTES_MAX + "바이트를 넘을 수 없습니다");
        }

        // 5. 컬럼 유일성
        Long selfId = req.getColumnId();
        Optional<MdmColumn> sameName = columnRepository.findByColumnName(columnName);
        Optional<MdmColumn> samePhys = columnRepository.findByPhysName(physName);
        List<String> clashes = new ArrayList<>();
        sameName.filter(c -> !c.getColumnId().equals(selfId)).ifPresent(c -> clashes.add("논리명 '" + columnName + "'"));
        samePhys.filter(c -> !c.getColumnId().equals(selfId)).ifPresent(c -> clashes.add("물리명 " + physName));
        if (!clashes.isEmpty()) {
            throw MdmErrors.of(MdmErrorCode.COLUMN_DUPLICATED, String.join(", ", clashes), List.of());
        }

        // 6. 시스템 매핑 행
        List<MdmColumnSystem> requested = validateMappings(systems, selfId);

        // 7. 컬럼 저장
        // 기본 타입 — 도메인을 고른 컬럼은 도메인 값만 쓴다(기본 칸은 저장하지 않는다, NULL). 검사는 4 에서 끝났다
        boolean hasDomain = req.getDomainId() != null;
        boolean codeColumn = MasterCodeRefCheck.KIND.equals(trimToNull(req.getRefKind()));
        // 코드 컬럼(D-162) — 도메인 대신 마스터 코드를 가리킨다. 물리 타입은 문자, 길이는 마스터 코드의 CODE_LEN
        String baseType = hasDomain ? null : codeColumn ? MdmDataType.STRING.name() : trimToNull(req.getDataType());
        Integer baseLength = hasDomain ? null : codeColumn
                ? codeRef.codeLen(trimToNull(req.getRefTarget())).orElse(req.getLength()) : req.getLength();
        Integer baseScale = hasDomain || codeColumn ? null : req.getScale();
        MdmColumn column;
        String oldPhysName = null;
        Long oldDomainId = null;
        String oldType = null;
        Integer oldLength = null;
        Integer oldScale = null;
        if (selfId == null) {
            column = new MdmColumn(columnName, physName, req.getDomainId());
        } else {
            column = columnRepository.findById(selfId).orElseThrow(() -> invalid("컬럼을 찾을 수 없습니다"));
            oldPhysName = column.getPhysName(); // 메타 캐시 무효화 — 물리명 변경 전 이름(spec 2026-10-02 §3.3)
            oldDomainId = column.getDomainId();
            oldType = column.getDataType();
            oldLength = column.getLength();
            oldScale = column.getScale();
            column.setColumnName(columnName);
            column.setPhysName(physName);
            column.setDomainId(req.getDomainId());
        }
        column.setDataType(baseType);
        column.setLength(baseLength);
        column.setScale(baseScale);
        column.setLabelLong(trimToNull(req.getLabelLong()));
        column.setLabelMid(trimToNull(req.getLabelMid()));
        column.setLabelShort(trimToNull(req.getLabelShort()));
        column.setDescription(richText(req.getDescription()));
        column.setRequired(Boolean.TRUE.equals(req.getRequired()));
        column.setDefaultValue(trimToNull(req.getDefaultValue()));
        column.setRefKind(trimToNull(req.getRefKind()));
        column.setRefTarget(trimToNull(req.getRefTarget()));
        column.setRefCateId(trimToNull(req.getRefCateId()));
        column.setTermIds(termIdsJson(termIds));
        column.setUsageNote(richText(req.getUsageNote()));
        column = columnRepository.save(column);
        Long columnId = column.getColumnId();
        // 바뀌기 전 시스템 매핑 — 신규면 없다. 메타 기록(별칭 전·후)과 8 의 차분이 함께 쓴다
        List<MdmColumnSystem> before = selfId == null ? List.of() : columnSystemRepository.findByColumnId(columnId);
        // 전문 합성은 항목의 타입·단위·소수를 컬럼 → 도메인에서 읽는다 — 신규·물리명 변경·도메인 교체면 그 물리명을 쓰는 RELEASED 전문까지
        // LAYOUT 키로 펼친다(검토 I1). 기본 타입·길이·소수 변경도 도메인 없는 컬럼의 유효 타입을 바꾸므로 같다.
        // 이름·라벨·설명만 바뀐 저장은 전문 피드 값과 무관하다
        boolean layoutFeedMayChange = selfId == null || !Objects.equals(oldPhysName, physName)
                || !Objects.equals(oldDomainId, req.getDomainId()) || !Objects.equals(oldType, baseType)
                || !Objects.equals(oldLength, baseLength) || !Objects.equals(oldScale, baseScale);
        // 업무 모듈 캐시는 시스템 별칭 이름으로도 키를 둔다 — 바뀌기 전·뒤 별칭을 모두 남긴다(별칭이 그대로여도, spec 2026-10-03 L6)
        Set<String> aliases = new LinkedHashSet<>();
        before.forEach(m -> aliases.add(m.getPhysName()));
        requested.forEach(m -> aliases.add(m.getPhysName()));
        recorder.column(oldPhysName, physName, layoutFeedMayChange, aliases);

        // 8. 매핑 차분 — 같은 키는 UPDATE, 새 키는 INSERT, 빠진 키는 DELETE(같은 키를 지웠다 다시 넣지 않는다)
        Map<String, MdmColumnSystem> existing = new LinkedHashMap<>();
        for (MdmColumnSystem m : before) {
            existing.put(key(m.getSystemCode(), m.getPhysName()), m);
        }
        for (MdmColumnSystem want : requested) {
            MdmColumnSystem have = existing.remove(key(want.getSystemCode(), want.getPhysName()));
            if (have == null) {
                MdmColumnSystem row = new MdmColumnSystem(columnId, want.getSystemCode(), want.getPhysName());
                row.setTransform(want.getTransform());
                row.setNote(want.getNote());
                columnSystemRepository.save(row);
            } else if (!Objects.equals(have.getTransform(), want.getTransform())
                    || !Objects.equals(have.getNote(), want.getNote())) {
                have.setTransform(want.getTransform());
                have.setNote(want.getNote());
                columnSystemRepository.save(have);
            }
        }
        existing.values().forEach(columnSystemRepository::delete);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("columnId", columnId);
        return out;
    }

    // ── save 보조 ─────────────────────────────────────────────────────────

    /** terms 그리드가 비면 재분해 기본 선택을 쓰고, 있으면 모든 termId 가 DB 에 있어야 한다(없으면 MDM017). */
    private List<Long> resolveTermIds(List<Map<String, Object>> terms, NameComposition composition) {
        if (terms == null || terms.isEmpty()) {
            return composition.tokens().stream().map(t -> t.selected().termId()).toList();
        }
        List<Long> requested = new ArrayList<>(terms.size());
        for (Map<String, Object> row : terms) {
            requested.add(row == null ? null : toLong(row.get("termId")));
        }
        // 행마다 existsById 하던 것을 IN 한 번으로 — 판정·메시지는 요청 행 순서 그대로다
        Set<Long> existing = new HashSet<>(findAllInChunks(requested, termRepository::findExistingTermIds));
        List<Long> ids = new ArrayList<>(terms.size());
        List<String> missing = new ArrayList<>();
        for (Long id : requested) {
            if (id == null || !existing.contains(id)) {
                missing.add(id == null ? "***" : "용어 ID " + id);
            } else {
                ids.add(id);
            }
        }
        if (!missing.isEmpty()) {
            throw MdmErrors.of(MdmErrorCode.NAME_PLACEHOLDER_REMAINS, String.join(", ", missing), List.of());
        }
        return ids;
    }

    /** TERM_IDS 칸에 쓰는 JSON 숫자 배열 문자열. */
    private static String termIdsJson(List<Long> termIds) {
        return termIds.stream().map(String::valueOf).collect(Collectors.joining(",", "[", "]"));
    }

    private void validateFields(ColumnMngSaveRequest req, String columnName, String physName) {
        if (!NamingRules.COLUMN_PHYS_NAME.matcher(physName).matches()) {
            throw invalid("표준 물리명은 영문 대문자·숫자(숫자 자리는 {N})를 밑줄로 이은 형식이어야 합니다");
        }
        if (NamingRules.slotCount(columnName) != NamingRules.slotCount(physName)) {
            throw invalid("논리명과 표준 물리명의 숫자 자리 {N} 개수가 다릅니다");
        }
        maxLength(columnName, NamingRules.COLUMN_NAME_MAX, "논리명");
        maxLength(physName, NamingRules.CODE_MAX, "표준 물리명");
        maxLength(trimToNull(req.getLabelLong()), NamingRules.LABEL_LONG_MAX, "표시명(긴)");
        maxLength(trimToNull(req.getLabelMid()), NamingRules.LABEL_MID_MAX, "표시명(중간)");
        maxLength(trimToNull(req.getLabelShort()), NamingRules.LABEL_SHORT_MAX, "표시명(짧은)");
        maxLength(trimToNull(req.getDefaultValue()), NamingRules.CODE_MAX, "기본값");
        maxLength(trimToNull(req.getRefTarget()), NamingRules.CODE_MAX, "참조 대상");
        maxLength(trimToNull(req.getRefCateId()), NamingRules.CODE_MAX, "참조 카테고리");
        maxLength(trimToNull(req.getDescription()), NamingRules.DESCRIPTION_MAX, "설명");
        maxLength(trimToNull(req.getUsageNote()), NamingRules.DESCRIPTION_MAX, "활용처 메모");
        if (req.getDomainId() != null && !domainRepository.existsById(req.getDomainId())) {
            throw invalid("도메인을 찾을 수 없습니다");
        }
        boolean codeColumn = MasterCodeRefCheck.KIND.equals(trimToNull(req.getRefKind()));
        if (codeColumn && req.getDomainId() != null) {
            throw invalid("마스터 코드를 참조하는 컬럼은 도메인을 함께 고를 수 없습니다");
        }
        if (codeColumn) {
            // 길이는 마스터 코드의 CODE_LEN 이 정한다 — 그 값이 없을 때만 쓰는 요청 길이도 음수는 안 된다
            validateBaseType(MdmDataType.STRING.name(), req.getLength(), null);
        }
        if (req.getDomainId() == null && !codeColumn) {
            validateBaseType(trimToNull(req.getDataType()), req.getLength(), req.getScale());
        }
        String refKind = trimToNull(req.getRefKind());
        String refTarget = trimToNull(req.getRefTarget());
        if (refKind != null && !REF_KIND_MASTER.equals(refKind) && !MasterCodeRefCheck.KIND.equals(refKind)) {
            throw invalid("참조 종류는 비우거나 MASTER·CODE 여야 합니다");
        }
        if (MasterCodeRefCheck.KIND.equals(refKind)) {
            if (refTarget == null) {
                throw invalid("참조 대상(마스터 코드)은 참조 종류가 CODE 일 때 필수입니다");
            }
            // 확정 대기(DRAFT 만 있는 코드, D-168)는 BASE 로만 연결된다 — 메타 피드·레이아웃·ERD 확정은 코드가 확정된 뒤에 내보낸다
            switch (codeRef.checkForColumn(refTarget, trimToNull(req.getRefCateId()))) {
                case INVALID_CODE -> throw invalid("마스터 코드 '" + refTarget + "' 가 없거나 확정·작성 중인 버전이 없습니다");
                case INVALID_CATEGORY -> throw invalid("카테고리 '" + trimToNull(req.getRefCateId())
                        + "' 는 마스터 코드 '" + refTarget + "' 의 RELEASED 버전에서 유효하지 않습니다"
                        + " (확정 대기 코드는 BASE 로만 연결합니다)");
                default -> { }
            }
        }
        if (refKind == null && (refTarget != null || trimToNull(req.getRefCateId()) != null)) {
            throw invalid("참조 종류가 비면 참조 대상·참조 카테고리도 비워야 합니다");
        }
        if (REF_KIND_MASTER.equals(refKind)) {
            if (refTarget == null) {
                throw invalid("참조 대상은 참조 종류가 MASTER 일 때 필수입니다");
            }
            List<MaruIdNamespace> masterData = maruIdNamespaces.orderedStream()
                    .filter(ns -> ns.kind() == MaruIdKind.MASTER_DATA).toList();
            if (!masterData.isEmpty() && masterData.stream().noneMatch(ns -> ns.contains(refTarget))) {
                throw invalid("참조 대상 '" + refTarget + "' 가 마스터 데이터에 없습니다");
            }
        }
    }

    /**
     * 도메인 없는 컬럼의 기본 타입 — 룰 엔진 DataType 4종, 길이·소수는 0 이상, 소수 ≤ 길이(도메인 검사 S06 과 같은 범위).
     * 타입이 비면 길이·소수도 비어야 한다. 타입 자체는 아직 필수가 아니다(빈 컬럼 채우기 뒤 켠다).
     */
    private static void validateBaseType(String dataType, Integer length, Integer scale) {
        if (dataType == null) {
            if (length != null || scale != null) {
                throw invalid("기본 타입이 비면 길이·소수 자릿수도 비워야 합니다");
            }
            return;
        }
        if (!BASE_TYPES.contains(dataType)) {
            throw invalid("기본 타입은 " + String.join("·", BASE_TYPES) + " 중 하나여야 합니다: " + dataType);
        }
        if (length != null && length < 0) {
            throw invalid("길이는 음수일 수 없습니다");
        }
        if (scale != null && scale < 0) {
            throw invalid("소수 자릿수는 음수일 수 없습니다");
        }
        if (scale != null && length != null && scale > length) {
            throw invalid("소수 자릿수 " + scale + " 이(가) 길이 " + length + " 보다 클 수 없습니다");
        }
    }

    private List<MdmColumnSystem> validateMappings(List<Map<String, Object>> systems, Long selfId) {
        Set<String> allowed = new LinkedHashSet<>();
        for (Map<String, Object> s : systems()) {
            allowed.add((String) s.get("systemCode"));
        }
        List<MdmColumnSystem> requested = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        List<String> repeated = new ArrayList<>();
        for (Map<String, Object> row : systems == null ? List.<Map<String, Object>>of() : systems) {
            if (row == null) {
                continue;
            }
            String system = trimToEmpty(row.get("systemCode"));
            String phys = trimToEmpty(row.get("physName"));
            if (system.isEmpty() && phys.isEmpty()) {
                continue;
            }
            if (system.isEmpty() || phys.isEmpty()) {
                throw invalid("시스템별 실제 필드명 행에는 시스템과 필드명이 모두 있어야 합니다");
            }
            if (!allowed.contains(system)) {
                throw invalid("시스템 '" + system + "' 는 쓸 수 없습니다");
            }
            String transform = trimToNull(trimToEmpty(row.get("transform")));
            maxLength(phys, NamingRules.CODE_MAX, "실제 필드명");
            maxLength(transform, NamingRules.CODE_MAX, "변환 규칙");
            if (!seen.add(key(system, phys))) {
                repeated.add(system + "·" + phys);
            }
            MdmColumnSystem want = new MdmColumnSystem(selfId, system, phys);
            want.setTransform(transform);
            String note = trimToNull(trimToEmpty(row.get("note")));
            if (MdmTextLimits.overBytes(note)) {
                throw invalid("시스템 메모는 " + MdmTextLimits.TEXT_BYTES_MAX + "바이트(한글 약 1,333자)를 넘을 수 없습니다");
            }
            want.setNote(note);
            requested.add(want);
        }
        if (!repeated.isEmpty()) {
            throw MdmErrors.of(MdmErrorCode.SYSTEM_FIELD_ALREADY_MAPPED,
                    String.join(", ", repeated) + " 이(가) 요청 안에서 두 번 나옵니다", List.of());
        }
        // 별칭 매칭(metaFeed, spec 2026-10-03-mdm-column-system-alias-design L3)이 대소문자를 무시하므로 충돌도 대소문자 무시로 본다.
        // 같은 시스템 안에서 UPPER(PHYS_NAME) 이 같고 COLUMN_ID 가 다른 행이 있으면 그 별칭이 모호해져 '없음'이 되므로 막는다.
        Map<String, Set<String>> upperBySystem = new LinkedHashMap<>();
        for (MdmColumnSystem want : requested) {
            upperBySystem.computeIfAbsent(want.getSystemCode(), k -> new LinkedHashSet<>())
                    .add(want.getPhysName().toUpperCase(Locale.ROOT));
        }
        Map<String, List<MdmColumnSystem>> othersByKey = new LinkedHashMap<>();
        upperBySystem.forEach((system, upperNames) -> {
            for (MdmColumnSystem other : columnSystemRepository.findBySystemCodeAndUpperPhysNameIn(system, upperNames)) {
                if (!other.getColumnId().equals(selfId)) {
                    othersByKey.computeIfAbsent(key(system, other.getPhysName().toUpperCase(Locale.ROOT)),
                            k -> new ArrayList<>()).add(other);
                }
            }
        });
        // 충돌 행마다 소유 컬럼을 findById 하던 것을 IN 한 번으로(충돌이 없으면 읽지 않는다)
        Map<Long, MdmColumn> ownerById = columnsById(othersByKey.values().stream().flatMap(List::stream)
                .map(MdmColumnSystem::getColumnId).toList());
        List<String> conflicts = new ArrayList<>();
        List<MdmCheckIssue> issues = new ArrayList<>();
        for (MdmColumnSystem want : requested) {
            List<MdmColumnSystem> others = othersByKey.getOrDefault(
                    key(want.getSystemCode(), want.getPhysName().toUpperCase(Locale.ROOT)), List.of());
            for (MdmColumnSystem other : others) {
                String owner = Optional.ofNullable(ownerById.get(other.getColumnId()))
                        .map(MdmColumn::getColumnName).orElse(String.valueOf(other.getColumnId()));
                String text = want.getSystemCode() + "·" + want.getPhysName() + " → 컬럼 '" + owner + "'"
                        + (other.getPhysName().equals(want.getPhysName()) ? "" : "(" + other.getPhysName() + ")");
                conflicts.add(text);
                issues.add(new MdmCheckIssue(MdmErrorCode.SYSTEM_FIELD_ALREADY_MAPPED.code(), text,
                        "physName", want.getSystemCode()));
            }
        }
        if (!conflicts.isEmpty()) {
            throw MdmErrors.of(MdmErrorCode.SYSTEM_FIELD_ALREADY_MAPPED, String.join(", ", conflicts), issues);
        }
        return requested;
    }

    // ── 공통 보조 ─────────────────────────────────────────────────────────

    private static final Comparator<MdmColumnSystem> MAPPING_ORDER = Comparator
            .comparing(MdmColumnSystem::getSystemCode).thenComparing(MdmColumnSystem::getPhysName);

    /** ID 목록(null·중복 무시)을 {@link #IN_CHUNK} 개씩 나눠 IN 으로 읽는다. 빈 목록이면 읽지 않는다. */
    private static <T> List<T> findAllInChunks(List<Long> ids, Function<List<Long>, ? extends Iterable<T>> finder) {
        List<Long> distinct = ids.stream().filter(Objects::nonNull).distinct().toList();
        List<T> out = new ArrayList<>();
        for (int from = 0; from < distinct.size(); from += IN_CHUNK) {
            finder.apply(distinct.subList(from, Math.min(distinct.size(), from + IN_CHUNK))).forEach(out::add);
        }
        return out;
    }

    private Map<Long, MdmColumn> columnsById(List<Long> columnIds) {
        Map<Long, MdmColumn> byId = new HashMap<>();
        findAllInChunks(columnIds, columnRepository::findAllById).forEach(c -> byId.put(c.getColumnId(), c));
        return byId;
    }

    private List<Map<String, Object>> systems() {
        return jdbc.queryForList(
                "SELECT SYSTEM_CODE, SYSTEM_NAME FROM TB_MDM_SYSTEM WHERE SELF_YN = 'N' ORDER BY SYSTEM_CODE")
                .stream().map(r -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("systemCode", r.get("SYSTEM_CODE"));
                    row.put("systemName", r.get("SYSTEM_NAME"));
                    return row;
                }).toList();
    }

    /** 도메인 ID(숫자 문자열)·도메인명·표준명에 needle(소문자)이 부분 일치하는지. 도메인이 없는 컬럼은 맞지 않는다. */
    private static boolean domainMatches(Long domainId, Map<Long, MdmDomain> domainById, String needle) {
        MdmDomain domain = domainId == null ? null : domainById.get(domainId);
        if (domain == null) {
            return false;
        }
        return String.valueOf(domain.getDomainId()).contains(needle)
                || lower(domain.getDomainName()).contains(needle)
                || lower(domain.getStdName()).contains(needle);
    }

    private static boolean matches(MdmColumn column, List<MdmColumnSystem> mappings, String needle) {
        if (lower(column.getColumnName()).contains(needle) || lower(column.getPhysName()).contains(needle)) {
            return true;
        }
        return mappings.stream().anyMatch(m -> lower(m.getPhysName()).contains(needle));
    }

    private static Map<String, Object> listRow(MdmColumn column, MdmDomain domain, ColumnEffectiveType effective,
                                               List<MdmColumnSystem> mappings, List<Long> termIds,
                                               Map<Long, MdmTerm> termById) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("columnId", column.getColumnId());
        row.put("columnName", column.getColumnName());
        row.put("physName", column.getPhysName());
        row.put("labelLong", column.getLabelLong());
        row.put("labelMid", column.getLabelMid());
        row.put("labelShort", column.getLabelShort());
        row.put("domainId", column.getDomainId());
        row.put("domainName", domain == null ? null : domain.getDomainName());
        row.put("domainStdName", domain == null ? null : domain.getStdName());
        // 유효 타입(도메인 → 컬럼 기본 타입 순)과 출처(DOMAIN·BASE, 없으면 null)
        row.put("effectiveDataType", effective.dataType());
        row.put("effectiveLength", effective.length());
        row.put("effectiveScale", effective.scale());
        row.put("typeSource", effective.sourceName());
        row.put("required", column.isRequired() ? "Y" : "N");
        row.put("termNames", termIds.stream()
                .map(id -> id == null ? NamingRules.PLACEHOLDER
                        : termById.containsKey(id) ? termById.get(id).getTermName() : "?")
                .collect(Collectors.joining(" + ")));
        row.put("systemFields", mappings.stream().map(m -> m.getSystemCode() + ":" + m.getPhysName())
                .collect(Collectors.joining(", ")));
        // 활용처 메모는 목록에 싣지 않는다(그리드에 없는 칸, 최대 20,000자) — 상세는 view (Screen-Performance-Guide R1)
        return row;
    }

    private List<Map<String, Object>> duplicates(Direction direction, String input, NameComposition composition,
                                                 Map<Long, MdmDomain> domainById) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (direction == Direction.FORWARD) {
            columnRepository.findByColumnName(composition.logicalName())
                    .ifPresent(c -> out.add(duplicate(c, "COLUMN_NAME", null, domainById)));
            if (!composition.placeholder()) {
                columnRepository.findByPhysName(composition.physName())
                        .ifPresent(c -> out.add(duplicate(c, "PHYS_NAME", null, domainById)));
            }
            return out;
        }
        columnRepository.findByPhysName(composition.physName())
                .ifPresent(c -> out.add(duplicate(c, "PHYS_NAME", null, domainById)));
        Set<String> names = new LinkedHashSet<>(List.of(input, input.toUpperCase(Locale.ROOT)));
        List<MdmColumnSystem> hits = columnSystemRepository.findByPhysNameIn(names).stream().sorted(MAPPING_ORDER).toList();
        // 매핑마다 findById 하던 것을 IN 한 번으로 — 가리키는 컬럼 행이 없는 매핑은 예전처럼 건너뛴다
        Map<Long, MdmColumn> columnById = columnsById(hits.stream().map(MdmColumnSystem::getColumnId).toList());
        hits.forEach(m -> Optional.ofNullable(columnById.get(m.getColumnId()))
                .ifPresent(c -> out.add(duplicate(c, "SYSTEM_FIELD", m.getSystemCode(), domainById))));
        return out;
    }

    private static Map<String, Object> duplicate(MdmColumn column, String matchedBy, String systemCode,
                                                 Map<Long, MdmDomain> domainById) {
        MdmDomain domain = domainById.get(column.getDomainId());
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("columnId", column.getColumnId());
        row.put("columnName", column.getColumnName());
        row.put("physName", column.getPhysName());
        row.put("usageNote", ColumnDescriptionSanitizer.plainText(column.getUsageNote())); // 중복 행도 글자만(D-150)
        row.put("domainId", column.getDomainId());
        row.put("domainName", domain == null ? null : domain.getDomainName());
        row.put("matchedBy", matchedBy);
        row.put("systemCode", systemCode);
        return row;
    }

    private static Map<String, Object> tokenMap(NameToken token) {
        Map<String, Object> row = new LinkedHashMap<>();
        row.put("seq", token.seq());
        row.put("surface", token.surface());
        row.put("status", token.status().name());
        TermEntry selected = token.selected();
        row.put("termId", selected == null ? null : selected.termId());
        row.put("termName", selected == null ? null : selected.termName());
        row.put("senseNo", selected == null ? null : selected.senseNo());
        row.put("engAbbr", selected == null ? null : selected.engAbbr());
        row.put("abbr", token.abbr());
        // 용어 뒤에 붙은 숫자·{N} — surface·termName·engAbbr·abbr·word 와 후보에 이미 들어 있다. 화면이 용어만 필요할 때 뗀다
        row.put("number", token.number());
        // 논리명에 쓰인 낱말 — 동의어로 찾았으면 입력한 말, 아니면 대표 용어 이름(D-170)
        row.put("word", ColumnNameComposer.wordOf(token));
        List<Map<String, Object>> candidates = new ArrayList<>();
        for (TermCandidate c : token.candidates()) {
            Map<String, Object> cand = new LinkedHashMap<>();
            cand.put("termId", c.term().termId());
            cand.put("termName", c.term().termName());
            cand.put("senseNo", c.term().senseNo());
            cand.put("definition", c.term().definition());
            cand.put("context", c.term().context());
            cand.put("engAbbr", c.term().engAbbr());
            cand.put("via", c.via().name());
            // 화면 「사용할 말」 후보 — 대표 용어 이름 + 이 동의어들(D-170)
            cand.put("synonyms", TermDictionary.aliasWords(c.term())); // 키 이름은 화면 계약 그대로 — 값은 별칭(2026-12-21)
            candidates.add(cand);
        }
        row.put("candidates", candidates);
        return row;
    }

    private static Direction direction(String value) {
        if (value == null || value.isBlank()) {
            return Direction.FORWARD;
        }
        try {
            return Direction.valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw invalid("분해 방향은 FORWARD 또는 REVERSE 여야 합니다");
        }
    }

    /** TERM_IDS JSON 숫자 배열 → ID 목록. JSON {@code null} 은 매칭 안 된 자리({@code ***})라 null 로 남긴다. 그 밖의 잘못된 값은 건너뛴다. */
    static List<Long> parseTermIds(String json) {
        return MdmJsonLists.readLongs(json);
    }

    private static void maxLength(String value, int max, String label) {
        if (value != null && NamingRules.length(value) > max) {
            throw invalid(label + "은(는) " + max + "자 이하여야 합니다");
        }
    }

    private static String key(String system, String phys) {
        return system + "\u0000" + phys;
    }

    private static String lower(String s) {
        return s == null ? "" : s.toLowerCase(Locale.ROOT);
    }

    private static String trimToEmpty(Object value) {
        return value == null ? "" : value.toString().trim();
    }

    /**
     * 설명·활용처 메모(D-150) — 알려진 HTML 태그가 있으면 소독한 HTML, 일반 글이면 그대로 둔다({@link ColumnDescriptionSanitizer#normalize}).
     * 소독으로 바뀌었는지는 따로 알리지 않는다(view 가 저장된 값을 다시 정규화해 돌려준다 — 새 저장값은 그대로다).
     */
    private static String richText(String value) {
        return trimToNull(ColumnDescriptionSanitizer.normalize(trimToNull(value)));
    }

    private static Long toLong(Object value) {
        if (value instanceof Number n) {
            return n.longValue();
        }
        if (value instanceof String s && !s.isBlank()) {
            try {
                return Long.parseLong(s.trim());
            } catch (NumberFormatException e) {
                return null;
            }
        }
        return null;
    }
}
