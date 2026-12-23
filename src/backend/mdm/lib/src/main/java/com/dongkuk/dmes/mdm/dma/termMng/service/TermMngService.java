package com.dongkuk.dmes.mdm.dma.termMng.service;

import java.util.UUID;
import java.nio.charset.StandardCharsets;
import com.dongkuk.dmes.mdm.common.support.MdmErrors;
import com.dongkuk.dmes.mdm.contract.common.MdmErrorCode;
import static com.dongkuk.dmes.mdm.common.support.MdmStrings.trimToNull;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.cactus.common.ErrorCode;
import com.dongkuk.dmes.mdm.common.embedding.ScoreGuide;
import com.dongkuk.dmes.mdm.common.embedding.TermEmbeddingEncoder;
import com.dongkuk.dmes.mdm.common.embedding.TermEmbeddingRepository;
import com.dongkuk.dmes.mdm.common.naming.NamingRules;
import com.dongkuk.dmes.mdm.common.support.MdmJsonLists;
import com.dongkuk.dmes.mdm.common.support.MdmTextLimits;
import com.dongkuk.dmes.mdm.dma.naming.ColumnRenamePlanner.NewTerm;
import com.dongkuk.dmes.mdm.dma.support.TermColumnCascade;
import com.dongkuk.dmes.mdm.dma.support.TermDictionaryLoader;
import com.dongkuk.dmes.mdm.dma.support.TermRecommendationCache;
import com.dongkuk.dmes.mdm.dma.support.TermRecommendationCache.CachedTerm;
import com.dongkuk.dmes.mdm.dma.support.TermSurfaces;
import com.dongkuk.dmes.mdm.dma.support.TermWriter;
import com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendCandidate;
import com.dongkuk.dmes.mdm.dma.termMng.dto.RecommendRequest;
import com.dongkuk.dmes.mdm.dma.termMng.dto.ReencodeBatchRequest;
import com.dongkuk.dmes.mdm.dma.termMng.dto.ReencodeBatchResult;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermDeleteRequest;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermRow;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSaveRequest;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSaveResult;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSearchRequest;
import com.dongkuk.dmes.mdm.dma.termMng.dto.TermSearchResult;
import com.dongkuk.dmes.mdm.entity.MdmTerm;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;

/**
 * 용어 관리({@code termMng}) OASIS 진입 서비스 — TSK-04-02 design.md §2.
 *
 * <p>정본: {@code docs/mdm/screens/termMng/termMng_기능설계서.md}. BPMN
 * {@code services/dma/termMng.bpmn} 의 5 분기와 1:1: {@code search}/{@code save}/{@code delete}/
 * {@code compare}(method={@link #recommend})/{@code execute}(method={@link #reencodeBatch}).
 *
 * <p><b>{@code @Transactional} 을 붙이지 않는다(MUST)</b> — mls {@code NoticeMgmtService} 선례와 같은
 * 이유(OASIS 파라미터 바인딩).
 */
@Service("termMngService")
public class TermMngService {

    /** 조회한 뒤 다른 화면·사용자가 바꾼 용어를 저장하려 할 때. */
    private static final String STALE_TERM_MESSAGE =
            "조회한 뒤 이 용어가 변경되거나 삭제되었습니다. 저장하지 않았습니다. [조회]를 다시 누른 뒤 수정하세요. 입력한 값은 사라지니 필요하면 먼저 복사하세요.";
    private static final Logger log = LoggerFactory.getLogger(TermMngService.class);
    /** JSON 목록 파싱 실패 경고 로그 앞머리. */
    private static final String LOG_LABEL = "termMng";
    /** 동의어 표기의 "명칭(시스템)" 접미사를 잘라내는 패턴(I18). */
    private static final Pattern TRAILING_PAREN = Pattern.compile("\\s*\\([^)]*\\)\\s*$");
    private static final double MIN_STAGE1_SCORE = 0.5d;
    /** 부분 일치 가점·편집 거리 점수는 짧은 쪽이 이 길이 이상일 때만 준다 — 한 글자 용어("명"·"량")는 정확 일치만 후보다. */
    private static final int MIN_CONTAIN_LENGTH = 2;
    /** 부분 일치 점수 = CONTAIN_BASE + CONTAIN_SPAN × 짧은쪽 길이 ÷ 긴쪽 길이 (0.7 초과 ~ 0.9 미만). */
    private static final double CONTAIN_BASE = 0.7d;
    private static final double CONTAIN_SPAN = 0.2d;
    /** 1차·2차 추천 개수를 지정하지 않았을 때의 값(단계마다 이 건수까지). */
    public static final int DEFAULT_TOP_N = 5;
    /** 추천 개수 상한 — 화면 그리드와 응답 크기를 지킨다. */
    public static final int MAX_TOP_N = 100;
    private static final int DEFAULT_CHUNK_SIZE = 500;
    /** 동의어·별칭 겹침 경고(결정 4)를 이 건수까지만 문장으로 보이고 나머지는 건수만 알린다 — 흔한 말이 수십 용어에 걸려도 화면이 넘치지 않게. */
    static final int MAX_SYNONYM_WARNINGS = 10;
    /** 저장 경고 코드 — 동의어·별칭이 다른 용어의 표기·동의어·별칭과 같다(결정 4). 문장은 {@code synonymWarnings}. */
    public static final String WARN_SYNONYM_CLASH = "SYNONYM_CLASH";
    /** 저장 경고 코드 — [별칭으로 등록]한 말이 이미 그 용어의 별칭이다(결정 8). 쓰지 않았다. */
    public static final String WARN_ALIAS_EXISTS = "ALIAS_EXISTS";
    /** 저장 경고 코드 — 동의어로 더하려는 말이 이미 그 용어의 동의어다(기존 컬럼 이관 설계 §8.3). 쓰지 않았다. */
    public static final String WARN_SYNONYM_EXISTS = "SYNONYM_EXISTS";
    /** 저장 경고 코드 — 빼려는 별칭이 그 용어에 없다(기존 컬럼 이관 설계 §8.3). 아무것도 바꾸지 않았다. */
    public static final String WARN_ALIAS_ABSENT = "ALIAS_ABSENT";
    /** 저장 경고 코드 — 약어가 바뀌어 이 용어를 쓰는 합성어 약어도 함께 바꿨다(D-172 결정 14). */
    public static final String WARN_COMPOUND_ABBR_CHANGED = "COMPOUND_ABBR_CHANGED";
    /** 저장 경고 코드 — 이 용어(와 연쇄로 바뀐 합성어)를 쓰는 사전 컬럼 이름도 함께 바꿨다(D-174). */
    public static final String WARN_COLUMNS_RENAMED = "COLUMNS_RENAMED";

    private final MdmTermRepository termRepository;
    private final TermEmbeddingRepository embeddingRepository;
    private final TermRecommendationCache cache;
    private final TermEmbeddingEncoder encoder;
    private final TermWriter writer;
    /** 합성어 규칙(D-172). */
    private final TermCompoundSupport compound;
    /** 용어를 쓰는 사전 컬럼 이름 함께 바꾸기(D-174). 없으면(단위 시험) 컬럼은 바꾸지 않는다. */
    private final TermColumnCascade columnCascade;
    /**
     * 2차(임베딩) 후보의 최소 코사인 유사도. 이 값보다 낮은 후보는 버린다. 설정 키 {@code mdm.embedding.min-score}.
     * 코사인 범위가 -1~1 이라 기본값 {@link #NO_MIN_STAGE2_SCORE}(-1)은 거르지 않는다(상위 {@link #stage2TopN} 건만 남긴다).
     */
    private final double minStage2Score;
    /** 1차(이름) 추천 최대 건수. 설정 키 {@code mdm.recommend.stage1-top-n}. */
    private final int stage1TopN;
    /** 2차(의미) 추천 최대 건수. 설정 키 {@code mdm.recommend.stage2-top-n}. */
    private final int stage2TopN;

    /** 2차 최소 유사도를 지정하지 않았을 때의 값 — 코사인 하한이라 모든 후보가 통과한다. */
    public static final double NO_MIN_STAGE2_SCORE = -1.0d;

    public TermMngService(MdmTermRepository termRepository, TermEmbeddingRepository embeddingRepository,
            TermRecommendationCache cache, TermEmbeddingEncoder encoder, TermWriter writer) {
        this(termRepository, embeddingRepository, cache, encoder, writer,
                NO_MIN_STAGE2_SCORE, DEFAULT_TOP_N, DEFAULT_TOP_N);
    }

    /** 컬럼 연쇄 없이(단위 시험) — 영향 목록에 컬럼이 빠지고 컬럼 이름도 바꾸지 않는다. */
    public TermMngService(MdmTermRepository termRepository, TermEmbeddingRepository embeddingRepository,
            TermRecommendationCache cache, TermEmbeddingEncoder encoder, TermWriter writer,
            double minStage2Score, int stage1TopN, int stage2TopN) {
        this(termRepository, embeddingRepository, cache, encoder, writer, null, minStage2Score, stage1TopN, stage2TopN);
    }

    @Autowired
    public TermMngService(MdmTermRepository termRepository, TermEmbeddingRepository embeddingRepository,
            TermRecommendationCache cache, TermEmbeddingEncoder encoder, TermWriter writer,
            TermColumnCascade columnCascade,
            @Value("${mdm.embedding.min-score:-1}") double minStage2Score,
            @Value("${mdm.recommend.stage1-top-n:5}") int stage1TopN,
            @Value("${mdm.recommend.stage2-top-n:5}") int stage2TopN) {
        if (Double.isNaN(minStage2Score) || minStage2Score < -1.0d || minStage2Score > 1.0d) {
            throw new IllegalStateException(
                    "mdm.embedding.min-score 는 -1 이상 1 이하여야 한다(코사인 유사도) — 현재 값: " + minStage2Score);
        }
        requireTopN("mdm.recommend.stage1-top-n", stage1TopN);
        requireTopN("mdm.recommend.stage2-top-n", stage2TopN);
        this.termRepository = termRepository;
        this.embeddingRepository = embeddingRepository;
        this.cache = cache;
        this.encoder = encoder;
        this.writer = writer;
        this.compound = new TermCompoundSupport(termRepository);
        this.columnCascade = columnCascade;
        this.minStage2Score = minStage2Score;
        this.stage1TopN = stage1TopN;
        this.stage2TopN = stage2TopN;
    }

    private static void requireTopN(String key, int value) {
        if (value < 1 || value > MAX_TOP_N) {
            throw new IllegalStateException(key + " 는 1 이상 " + MAX_TOP_N + " 이하여야 한다 — 현재 값: " + value);
        }
    }

    // ────────────────────────────────────────────────────────────────
    // action: search
    // ────────────────────────────────────────────────────────────────

    /**
     * 키워드·상황 조건은 DB 에서 {@link TermSearchPrefilter} 로 먼저 줄이고(필요조건만), 아래 Java 비교가 최종 판정한다. 비교 순서
     * (키워드 → 시스템 → 상황)는 예전 그대로다. JSON 목록 해석은 {@link MdmJsonLists#readStrings} 를 따른다(D1·D2 수정 뒤 null
     * 리터럴은 빈 목록, 원소 null 은 버림). 행마다 JSON 칸은 한 번만 파싱한다.
     *
     * <p>조건이 하나도 없고 {@code limit} 이 오면 앞쪽 {@code limit} 건만 돌려주고 {@code totalCount}·{@code truncated} 로 알린다
     * (화면 성능 가이드 R1).
     */
    public TermSearchResult search(TermSearchRequest request) {
        String keyword = trimToNull(request != null ? request.getKeyword() : null);
        String keywordUpper = keyword == null ? null : keyword.toUpperCase(Locale.ROOT);
        String systemsFilter = trimToNull(request != null ? request.getSystems() : null);
        String contextFilter = trimToNull(request != null ? request.getContext() : null);
        String contextUpper = contextFilter == null ? null : contextFilter.toUpperCase(Locale.ROOT);

        int limit = request == null || request.getLimit() == null ? 0 : request.getLimit();
        if (keyword == null && systemsFilter == null && contextFilter == null && limit > 0) {
            // 조건 없음 + 상한(R1) — 정렬이 TERM_ID 숫자 순이라 DB 가 앞쪽 limit 건만 읽고 전체 건수는 COUNT 로 센다.
            Page<MdmTerm> page = termRepository.findAll(PageRequest.of(0, limit, TermSearchPrefilter.ORDER));
            List<TermRow> rows = page.stream().map(ParsedTerm::of).map(TermMngService::toRow).toList();
            fillParts(rows);
            return new TermSearchResult(rows, Math.toIntExact(page.getTotalElements()));
        }
        Specification<MdmTerm> prefilter = TermSearchPrefilter.of(keywordUpper, contextUpper);
        List<TermRow> rows = termRepository.findAll(prefilter, TermSearchPrefilter.ORDER).stream()
                .map(ParsedTerm::of)
                .filter(p -> keywordUpper == null || matchesKeyword(p, keywordUpper))
                .filter(p -> systemsFilter == null || p.systems().stream()
                        .anyMatch(s -> s.equalsIgnoreCase(systemsFilter)))
                .filter(p -> contextUpper == null || (p.term().getContext() != null
                        && p.term().getContext().toUpperCase(Locale.ROOT).contains(contextUpper)))
                .map(TermMngService::toRow)
                .toList();
        fillParts(rows);
        return new TermSearchResult(rows);
    }

    /**
     * 합성어 행에 구성 용어 표시 정보를 채우고, 행마다 동음이의어 여부를 단다(D-172). 구성 용어 ID·표기를 모아 한 번에 읽는다.
     */
    private void fillParts(List<TermRow> rows) {
        java.util.Set<String> homonyms = compound.homonymNames(
                rows.stream().map(TermRow::getTermName).filter(Objects::nonNull).collect(java.util.stream.Collectors.toSet()));
        rows.forEach(r -> r.setHomonym(homonyms.contains(r.getTermName())));
        List<Long> ids = rows.stream().flatMap(r -> r.getPartIds().stream()).distinct().toList();
        if (ids.isEmpty()) {
            return;
        }
        Map<Long, Map<String, Object>> refs = compound.partRefs(ids);
        for (TermRow row : rows) {
            if (!row.getPartIds().isEmpty()) {
                row.setParts(row.getPartIds().stream().map(refs::get).filter(Objects::nonNull).toList());
            }
        }
    }

    /**
     * 검색 한 행 — JSON 목록 세 칸을 한 번만 파싱해 둔다. 목록은 null 이 아니다(JSON null 리터럴도 빈 목록, D1 수정). 원소도 null 이
     * 아니다(원소 null 은 파서가 버린다, D2 수정).
     */
    private record ParsedTerm(MdmTerm term, List<String> synonyms, List<String> aliases, List<String> systems) {
        static ParsedTerm of(MdmTerm t) {
            return new ParsedTerm(t, readStrings(t.getSynonyms()), readStrings(t.getAliases()),
                    readStrings(t.getSystems()));
        }
    }

    private static boolean matchesKeyword(ParsedTerm p, String keywordUpper) {
        if (contains(p.term().getTermName(), keywordUpper) || contains(p.term().getEngAbbr(), keywordUpper)) {
            return true;
        }
        return p.synonyms().stream().anyMatch(s -> contains(s, keywordUpper))
                || p.aliases().stream().anyMatch(s -> contains(s, keywordUpper));
    }

    private static boolean contains(String value, String keywordUpper) {
        return value != null && value.toUpperCase(Locale.ROOT).contains(keywordUpper);
    }

    // ────────────────────────────────────────────────────────────────
    // action: save
    // ────────────────────────────────────────────────────────────────

    /**
     * 용어 저장. {@code aliasOf} 가 오면 새 용어를 만들지 않고 {@link #addAlias} 로 그 용어의 별칭만 더한다(결정 8).
     * 동의어·별칭이 다른 용어의 표기·동의어·별칭과 같으면 저장은 하고 {@code synonymWarnings} 로 알린다(결정 4).
     */
    public TermSaveResult save(TermSaveRequest request) {
        if (request == null) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, "저장할 값이 없습니다.");
        }
        if (request.getAliasOf() != null) {
            return addAlias(request.getAliasOf(), request.getTermName());
        }
        String termName = trimToNull(request.getTermName());
        if (termName == null) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, "표기(한글)는 필수입니다."); // V-001
        }
        if (request.getSenseNo() == null) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, "의미 번호는 숫자여야 합니다."); // V-002
        }
        int senseNo = request.getSenseNo();
        String definition = trimToNull(request.getDefinition());
        if (definition == null) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, "정의는 필수입니다."); // V-003, I7
        }

        MdmTerm existing = request.getTermId() != null ? termRepository.findById(request.getTermId()).orElse(null) : null;
        String baseRev = trimToNull(request.getBaseRev());
        if (request.getTermId() != null && baseRev != null && (existing == null || !baseRev.equals(revOf(existing)))) {
            throw MdmErrors.of(MdmErrorCode.ROW_VERSION_CONFLICT, STALE_TERM_MESSAGE, List.of());
        }

        // I6 — (표기, 의미 번호) 중복 저장 거부(자기 자신 제외).
        termRepository.findByTermNameAndSenseNo(termName, senseNo).ifPresent(dup -> {
            if (existing == null || !dup.getTermId().equals(existing.getTermId())) {
                throw new BusinessException(ErrorCode.DUPLICATE_DATA, "같은 표기·의미 번호의 용어가 이미 있습니다.");
            }
        });

        String engName = trimToNull(request.getEngName());
        String engAbbr = trimToNull(request.getEngAbbr());

        // D-172 합성어 — 구성 용어가 오면 약어는 구성 용어 약어를 _ 로 이어 서버가 채운다(결정 10, 요청 약어는 쓰지 않는다).
        List<Long> partIds = CompoundTermGraph.parseCsv(request.getPartIds());
        Long selfId = existing == null ? null : existing.getTermId();
        CompoundTermGraph graph = partIds.isEmpty() && existing == null ? null : compound.graph();
        if (!partIds.isEmpty()) {
            TermCompoundSupport.Check check = compound.check(selfId, partIds, graph);
            if (!check.problems().isEmpty()) {
                throw new BusinessException(ErrorCode.INVALID_VALUE, check.problems().get(0));
            }
            MdmTerm same = check.sameCompound();
            if (same != null) {
                // 결정 17 — 구성이 같은 합성어는 하나만. 두 번째 이름은 그 합성어의 동의어로 등록한다.
                throw new BusinessException(ErrorCode.DUPLICATE_DATA, "구성이 같은 합성어 「" + same.getTermName() + "」("
                        + same.getEngAbbr() + ")이(가) 이미 있습니다. 「" + termName + "」은(는) 그 용어의 별칭으로 등록하세요.");
            }
            engAbbr = check.derivedAbbr();
        } else if (engAbbr != null && engAbbr.contains("_")) {
            // 결정 11 — 단일어 약어에는 _ 를 넣지 않는다. 옛 사전에서 올린 단일어가 약어를 그대로 두고 다른 칸만 고치는 것은 받는다
            // (개편 용어집을 다시 올리기 전까지 옛 행을 고칠 수 있게).
            boolean legacyUnchanged = existing != null && existing.getPartTermIds() == null
                    && engAbbr.equalsIgnoreCase(trimToNull(existing.getEngAbbr()));
            if (!legacyUnchanged) {
                throw new BusinessException(ErrorCode.INVALID_VALUE,
                        "단일어 약어에는 _ 를 넣을 수 없습니다. 여러 말을 이은 약어는 구성 용어를 지정해 합성어로 등록하세요.");
            }
        }

        // I8 — 영문 약어 중복은 저장을 막지 않고 warnings 로만 경고한다(V11, D1). 대소문자는 무시한다(팝업 판정과 같게, 2026-10 F3).
        List<String> warnings = new ArrayList<>();
        if (engAbbr != null) {
            boolean dupAbbr = termRepository.findByEngAbbrIgnoreCase(engAbbr).stream()
                    .anyMatch(t -> existing == null || !t.getTermId().equals(existing.getTermId()));
            if (dupAbbr) {
                warnings.add("ENG_ABBR_DUP");
            }
        }

        // ORA-12899 예방 — 기존 검사가 모두 끝난 뒤 엔티티에 값을 넣기 전에 칸 상한만 검사한다(동작을 바꾸는 상한은 걸지 않는다).
        String context = trimToNull(request.getContext());
        String stdBasis = trimToNull(request.getStdBasis());
        List<String> synonyms = parseCommaList(request.getSynonyms());
        List<String> aliases = parseCommaList(request.getAliases());
        // 숫자 자리 {N} 은 용어 사전에 두지 않는다(2026-12-21) — 컬럼 논리명에서 용어 뒤에 붙인다
        String slotProblem = NamingRules.numberSlotProblem(termName, engAbbr, synonyms, aliases);
        if (slotProblem != null) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, slotProblem);
        }
        String synonymsJson = MdmJsonLists.writeStrings(synonyms);
        String aliasesJson = MdmJsonLists.writeStrings(aliases);
        String systemsJson = MdmJsonLists.writeStrings(parseCommaList(request.getSystems()));
        maxBytes(termName, "표기");
        maxBytes(context, "맥락");
        maxBytes(engName, "영문명");
        maxChars(engAbbr, MdmTextLimits.KEY_CHARS_MAX, "영문 약어"); // ENG_ABBR 만 VARCHAR2(50 CHAR)
        maxBytes(definition, "정의");
        maxBytes(stdBasis, "표준 근거");
        maxBytes(synonymsJson, "동의어");
        maxBytes(aliasesJson, "별칭");
        maxBytes(systemsJson, "사용 시스템");

        boolean isNew = existing == null;
        // I12 — 인코딩 입력을 구성하는 두 필드(term_name/eng_name) 중 하나라도 바뀌면 재인코딩 대상. 정의는 인코딩 입력이 아니다
        // (결정 7, 2026-12-17 — 정의만 고쳐서는 다시 인코딩하지 않는다).
        boolean inputChanged = isNew
                || !Objects.equals(existing.getTermName(), termName)
                || !Objects.equals(existing.getEngName(), engName);

        // 결정 4 — 동의어·별칭 겹침은 저장을 막지 않고 경고만 한다. 캐시에 이 저장분이 들어가기 전에 본다(자기 자신은 뺀다).
        List<String> clashWords = new ArrayList<>(synonyms);
        clashWords.addAll(aliases);
        List<String> synonymWarnings = synonymClashWarnings(isNew ? null : existing.getTermId(), clashWords);
        if (!synonymWarnings.isEmpty()) {
            warnings.add(WARN_SYNONYM_CLASH);
        }

        // 결정 14 — 약어가 바뀌면 이 용어를 쓰는 합성어 약어도 함께 바뀐다. D-174 — 용어명·약어가 바뀌면 이 용어(와 약어가 바뀐 합성어)를
        // 쓰는 사전 컬럼 이름도 같은 트랜잭션에서 바뀐다. 새 이름은 쓰기 전에 바뀌기 전 사전으로 한 번 계산해 미리 보기·실제 변경에 함께 쓴다.
        // 겹치거나 너무 긴 새 이름은 여기서 저장을 막는다. 바뀌는 것이 있으면 사람이 목록을 확인한 뒤(impactConfirmed) 저장한다.
        List<TermCompoundSupport.Cascade> cascades = List.of();
        TermColumnCascade.Plan columnPlan = TermColumnCascade.Plan.EMPTY;
        boolean abbrChanged = !isNew
                && !Objects.equals(TermCompoundSupport.upper(existing.getEngAbbr()), TermCompoundSupport.upper(engAbbr));
        boolean nameChanged = !isNew && !Objects.equals(existing.getTermName(), termName);
        if (abbrChanged) {
            cascades = compound.cascade(selfId, engAbbr, graph);
        }
        if ((abbrChanged || nameChanged) && columnCascade != null) {
            Map<Long, NewTerm> changes = new LinkedHashMap<>();
            changes.put(selfId, new NewTerm(termName, engAbbr));
            cascades.forEach(c -> changes.put(c.term().getTermId(), new NewTerm(c.term().getTermName(), c.newAbbr())));
            columnPlan = columnCascade.plan(changes, () -> TermDictionaryLoader.load(termRepository));
        }
        if (!Boolean.TRUE.equals(request.getImpactConfirmed()) && (!cascades.isEmpty() || !columnPlan.isEmpty())) {
            Map<String, Object> impact = new LinkedHashMap<>();
            impact.put("compounds", TermCompoundSupport.compoundRows(cascades));
            if (columnCascade != null) {
                impact.putAll(columnCascade.impact(columnPlan));
            }
            log.info("[termMng] save — 영향 확인 필요 termId={} compounds={} columns={} autoFail={}", selfId, cascades.size(),
                    columnPlan.renamed().size(), columnPlan.failed().size());
            return TermSaveResult.needsImpactConfirm(selfId, impact);
        }

        MdmTerm entity = isNew ? new MdmTerm(termName, senseNo, definition) : existing;
        entity.setTermName(termName);
        entity.setSenseNo(senseNo);
        entity.setDefinition(definition);
        entity.setContext(context);
        entity.setEngName(engName);
        entity.setEngAbbr(engAbbr);
        entity.setSynonyms(synonymsJson);
        entity.setAliases(aliasesJson);
        entity.setSystems(systemsJson);
        entity.setStdBasis(stdBasis);
        entity.setPartTermIds(CompoundTermGraph.writeIds(partIds));

        Long termId = writer.save(entity, inputChanged).getTermId();
        for (TermCompoundSupport.Cascade c : cascades) {
            c.term().setEngAbbr(c.newAbbr());
            writer.save(c.term(), false); // 약어는 임베딩 입력이 아니다
        }
        if (!cascades.isEmpty()) {
            warnings.add(WARN_COMPOUND_ABBR_CHANGED);
        }
        if (columnCascade != null) {
            columnCascade.apply(columnPlan);
        }
        if (!columnPlan.renamed().isEmpty()) {
            warnings.add(WARN_COLUMNS_RENAMED);
        }

        log.info("[termMng] save — termId={} termName={} senseNo={} warnings={}", termId, termName, senseNo, warnings);
        return new TermSaveResult(termId, warnings, synonymWarnings);
    }

    /**
     * 결정 8 [별칭으로 등록] — 새 용어를 만들지 않고 {@code word} 를 용어 {@code targetId} 의 별칭 끝에 더한다(2026-12-21 —
     * 별칭 = MES 안 같은 단어의 다른 말, 동의어 = 다른 시스템의 말. 전에는 동의어 칸에 더했다). 화면이 대상 용어를
     * 다시 읽어 전체 저장하지 않고 서버가 한 트랜잭션 안에서 읽고 더한다 — 용어 저장에는 낙관적 잠금이 없어({@code VER} 은
     * {@code @Version} 이 아니다) 그 사이 다른 저장을 덮을 틈을 없앤다. 정의 없는 표준 용어에도 더할 수 있다(전체 저장은 정의 필수).
     * 별칭은 인코딩 입력이 아니므로 다시 인코딩하지 않는다.
     */
    private TermSaveResult addAlias(Long targetId, String rawWord) {
        String word = trimToNull(rawWord);
        if (word == null) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, "별칭으로 더할 표기가 없습니다.");
        }
        if (word.contains(",")) {
            // 화면 별칭 칸은 쉼표로 나눠 저장하므로, 쉼표가 든 말은 다음 저장 때 두 말로 갈라진다.
            throw new BusinessException(ErrorCode.INVALID_VALUE, "쉼표(,)가 든 말은 별칭으로 더할 수 없습니다.");
        }
        MdmTerm target = termRepository.findById(targetId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INVALID_VALUE, "별칭을 더할 용어를 찾을 수 없습니다."));
        // 별칭에도 숫자 자리 {N} 을 넣지 않는다(2026-12-21)
        String slotProblem = NamingRules.numberSlotProblem(target.getTermName(), target.getEngAbbr(), List.of(), List.of(word));
        if (slotProblem != null) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, slotProblem);
        }
        String wordKey = TermSurfaces.key(word);
        if (wordKey.equals(TermSurfaces.key(target.getTermName()))) {
            throw new BusinessException(ErrorCode.INVALID_VALUE,
                    "「" + word + "」은(는) 용어 「" + target.getTermName() + "」의 표기와 같아 별칭으로 더하지 않습니다.");
        }
        List<String> current = readStrings(target.getAliases());
        if (current.stream().anyMatch(s -> TermSurfaces.key(s).equals(wordKey))) {
            log.info("[termMng] addAlias — 이미 있음 termId={} word={}", targetId, word);
            return new TermSaveResult(targetId, List.of(WARN_ALIAS_EXISTS));
        }
        List<String> next = new ArrayList<>(current);
        next.add(word);
        String aliasesJson = MdmJsonLists.writeStrings(next);
        maxBytes(aliasesJson, "별칭");

        List<String> synonymWarnings = synonymClashWarnings(targetId, List.of(word));
        target.setAliases(aliasesJson);
        writer.save(target, false);

        List<String> warnings = synonymWarnings.isEmpty() ? List.of() : List.of(WARN_SYNONYM_CLASH);
        log.info("[termMng] addAlias — termId={} word={} warnings={}", targetId, word, warnings);
        return new TermSaveResult(targetId, warnings, synonymWarnings);
    }

    /**
     * 기존 컬럼 관리 [별칭으로 등록]·용어 대상 등록(조치 별칭) — {@link #save} 의 {@code aliasOf} 경로와 같다(결정 8). BPMN 동작이 아니고
     * {@code lgcTermCandService} 가 부르는 안쪽 호출이다. 역할 검사는 부르는 쪽이 한다.
     */
    public TermSaveResult aliasOf(Long termId, String word) {
        if (termId == null) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, "별칭을 더할 용어가 없습니다.");
        }
        return addAlias(termId, word);
    }

    /**
     * 기존 컬럼 이관 설계 §8.3 동의어 더하기 — 영문 낱말 등 다른 시스템의 말 {@code word} 를 용어 {@code termId} 의 동의어 끝에 더한다.
     * {@link #addAlias} 와 같은 규칙이다: 한 트랜잭션 안에서 읽고 더하며(전체 저장으로 덮지 않음), 쉼표가 든 말·표기와 같은 말은 거부하고,
     * 이미 그 용어의 동의어면 쓰지 않고 {@link #WARN_SYNONYM_EXISTS} 로 알린다. 다른 용어와 겹치면 저장하고 {@link #WARN_SYNONYM_CLASH}.
     * 동의어는 인코딩 입력이 아니므로 다시 인코딩하지 않는다. BPMN 동작이 아니고 {@code lgcTermCandService} 가 부른다.
     */
    public TermSaveResult synonymOf(Long termId, String rawWord) {
        String word = trimToNull(rawWord);
        if (word == null) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, "동의어로 더할 말이 없습니다.");
        }
        if (word.contains(",")) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, "쉼표(,)가 든 말은 동의어로 더할 수 없습니다.");
        }
        if (termId == null) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, "동의어를 더할 용어가 없습니다.");
        }
        MdmTerm target = termRepository.findById(termId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INVALID_VALUE, "동의어를 더할 용어를 찾을 수 없습니다."));
        String slotProblem = NamingRules.numberSlotProblem(target.getTermName(), target.getEngAbbr(), List.of(word), List.of());
        if (slotProblem != null) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, slotProblem);
        }
        String wordKey = TermSurfaces.key(word);
        if (wordKey.equals(TermSurfaces.key(target.getTermName()))) {
            throw new BusinessException(ErrorCode.INVALID_VALUE,
                    "「" + word + "」은(는) 용어 「" + target.getTermName() + "」의 표기와 같아 동의어로 더하지 않습니다.");
        }
        List<String> current = readStrings(target.getSynonyms());
        if (current.stream().anyMatch(s -> TermSurfaces.key(s).equals(wordKey))) {
            log.info("[termMng] synonymOf — 이미 있음 termId={} word={}", termId, word);
            return new TermSaveResult(termId, List.of(WARN_SYNONYM_EXISTS));
        }
        List<String> next = new ArrayList<>(current);
        next.add(word);
        String synonymsJson = MdmJsonLists.writeStrings(next);
        maxBytes(synonymsJson, "동의어");

        List<String> synonymWarnings = synonymClashWarnings(termId, List.of(word));
        target.setSynonyms(synonymsJson);
        writer.save(target, false);

        List<String> warnings = synonymWarnings.isEmpty() ? List.of() : List.of(WARN_SYNONYM_CLASH);
        log.info("[termMng] synonymOf — termId={} word={} warnings={}", termId, word, warnings);
        return new TermSaveResult(termId, warnings, synonymWarnings);
    }

    /**
     * 기존 컬럼 이관 설계 §8.3 별칭 빼기 — [등록 취소]. 용어 {@code termId} 의 별칭에서 {@code word} 만 뺀다(끝의 {@code (시스템)} 을 떼고
     * 대소문자 무시로 비교). 그 별칭이 없으면 아무것도 바꾸지 않고 {@link #WARN_ALIAS_ABSENT} 로 알린다. BPMN 동작이 아니고
     * {@code lgcTermCandService} 가 부른다.
     */
    public TermSaveResult removeAlias(Long termId, String rawWord) {
        String word = trimToNull(rawWord);
        if (word == null) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, "뺄 별칭이 없습니다.");
        }
        if (termId == null) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, "별칭을 뺄 용어가 없습니다.");
        }
        MdmTerm target = termRepository.findById(termId)
                .orElseThrow(() -> new BusinessException(ErrorCode.INVALID_VALUE, "별칭을 뺄 용어를 찾을 수 없습니다."));
        String wordKey = TermSurfaces.key(word);
        List<String> current = readStrings(target.getAliases());
        List<String> next = current.stream().filter(s -> !TermSurfaces.key(s).equals(wordKey)).toList();
        if (next.size() == current.size()) {
            log.info("[termMng] removeAlias — 없음 termId={} word={}", termId, word);
            return new TermSaveResult(termId, List.of(WARN_ALIAS_ABSENT));
        }
        target.setAliases(MdmJsonLists.writeStrings(next));
        writer.save(target, false);
        log.info("[termMng] removeAlias — termId={} word={}", termId, word);
        return new TermSaveResult(termId, List.of());
    }

    /**
     * 결정 4 — {@code words}(저장할 동의어·별칭) 가운데 다른 용어의 표기·동의어·별칭과 같은 말을 찾아 경고 문장으로 돌려준다. 비교는
     * {@link TermSurfaces#key}(끝의 {@code (시스템)} 을 떼고 대소문자 무시)로 하고, 추천 캐시(전체 용어)를 훑는다. 자기 자신
     * ({@code selfId})은 뺀다. 한 말이 한 용어의 표기·동의어에 함께 걸리면 표기 쪽 한 줄만 낸다.
     */
    private List<String> synonymClashWarnings(Long selfId, List<String> words) {
        Map<String, String> wanted = new LinkedHashMap<>(); // 비교 열쇠 → 처음 적힌 말
        for (String w : words) {
            String k = TermSurfaces.key(w);
            if (!k.isEmpty()) {
                wanted.putIfAbsent(k, w.trim());
            }
        }
        if (wanted.isEmpty()) {
            return List.of();
        }
        record Clash(String word, CachedTerm term, boolean byName) {
        }
        Map<String, List<Clash>> byWord = new LinkedHashMap<>();
        wanted.keySet().forEach(k -> byWord.put(k, new ArrayList<>()));
        for (CachedTerm c : cache.values()) {
            if (c.termId().equals(selfId)) {
                continue;
            }
            String nameKey = TermSurfaces.key(c.termName());
            List<String> synonymKeys = Stream.concat(c.synonyms().stream(), c.aliases().stream())
                    .map(TermSurfaces::key).toList();
            for (Map.Entry<String, String> e : wanted.entrySet()) {
                if (e.getKey().equals(nameKey)) {
                    byWord.get(e.getKey()).add(new Clash(e.getValue(), c, true));
                } else if (synonymKeys.contains(e.getKey())) {
                    byWord.get(e.getKey()).add(new Clash(e.getValue(), c, false));
                }
            }
        }
        List<Clash> clashes = byWord.values().stream()
                .flatMap(list -> list.stream().sorted(Comparator.comparing((Clash x) -> x.term().termId())))
                .toList();
        if (clashes.isEmpty()) {
            return List.of();
        }
        List<Clash> shown = clashes.subList(0, Math.min(clashes.size(), MAX_SYNONYM_WARNINGS));
        Map<Long, String> abbrs = new HashMap<>();
        termRepository.findAllById(shown.stream().map(x -> x.term().termId()).distinct().toList())
                .forEach(t -> abbrs.put(t.getTermId(), trimToNull(t.getEngAbbr())));
        List<String> out = new ArrayList<>();
        for (Clash x : shown) {
            String abbr = abbrs.get(x.term().termId());
            String termLabel = "용어 「" + x.term().termName() + "」" + (abbr == null ? "" : "(" + abbr + ")");
            out.add("「" + x.word() + "」은(는) " + termLabel + (x.byName() ? "에도" : "의 동의어·별칭에도")
                    + " 등록되어 있습니다. 같은 뜻이면 한쪽을 삭제하세요.");
        }
        if (clashes.size() > shown.size()) {
            out.add("그 밖에 겹치는 용어가 " + (clashes.size() - shown.size()) + "건 더 있습니다.");
        }
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // action: delete
    // ────────────────────────────────────────────────────────────────

    public Map<String, Object> delete(TermDeleteRequest request) {
        if (request == null || request.getTermId() == null) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, "삭제할 용어가 없습니다.");
        }
        MdmTerm entity = termRepository.findById(request.getTermId())
                .orElseThrow(() -> new BusinessException(ErrorCode.INVALID_VALUE, "삭제 대상 용어를 찾을 수 없습니다."));
        // D13 — TB_MDM_COLUMN.TERM_IDS 참조 검사는 이 작업 범위 밖(TSK-04-04 인계).
        compound.assertNotPart(entity); // D-172 결정 15 — 합성어에 쓰이는 용어는 삭제하지 않는다
        writer.delete(entity);
        Long termId = entity.getTermId();
        log.info("[termMng] delete — termId={}", termId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("cntMerge", 1);
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // action: compare (method=recommend)
    // ────────────────────────────────────────────────────────────────

    /**
     * 1차(문자열)+2차(임베딩) 유사어 추천을 한 응답으로 결합한다(D4). 측정 대상(AC7)은 이 메서드 자체다.
     *
     * <p>2차 질의는 저장 벡터와 같은 {@code "{표기} ({영문명})"} 형식으로 만든다(결정 7) — 요청의 정의는 쓰지 않는다.
     */
    public Map<String, Object> recommend(RecommendRequest request) {
        String termName = request != null ? trimToNull(request.getTermName()) : null;
        String engName = request != null ? trimToNull(request.getEngName()) : null;
        Long selfId = request != null ? request.getTermId() : null;
        // 요청에 값이 오면 그 값을, 비면 서버 설정을 쓴다.
        int topN1 = requestTopN(request != null ? request.getStage1TopN() : null, stage1TopN, "1차(이름) 추천 개수");
        int topN2 = requestTopN(request != null ? request.getStage2TopN() : null, stage2TopN, "2차(의미) 추천 개수");
        double minScore = requestMinScore(request != null ? request.getMinScore() : null);

        List<RecommendCandidate> stage1 = termName != null && termName.length() >= 2
                ? recommendStage1(termName, selfId, topN1)
                : List.of();

        boolean stage2Enabled = encoder.isEnabled();
        List<RecommendCandidate> stage2 = stage2Enabled
                ? recommendStage2(TermWriter.buildEncodingInput(termName, engName), selfId, topN2, minScore)
                : List.of();

        List<RecommendCandidate> combined = new ArrayList<>(stage1.size() + stage2.size());
        combined.addAll(stage1);
        combined.addAll(stage2);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("candidates", combined);
        out.put("stage2Enabled", stage2Enabled);
        out.put("scoreGuide", ScoreGuide.of(encoder));
        if (request != null && Boolean.TRUE.equals(request.getWithCompound())) {
            // D-172 — 구성 후보(결정 16)·자동 약어(결정 10)·같은 구성 합성어(결정 17)·문제(결정 12). 화면이 상세 칸 옆에 보인다.
            out.put("compound", compound.info(selfId, termName, trimToNull(request.getEngAbbr()),
                    CompoundTermGraph.parseCsv(request.getPartIds())));
        }
        return out;
    }

    private static int requestTopN(Integer requested, int serverDefault, String label) {
        if (requested == null) {
            return serverDefault;
        }
        if (requested < 1 || requested > MAX_TOP_N) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, label + "는 1~" + MAX_TOP_N + " 사이여야 합니다.");
        }
        return requested;
    }

    private double requestMinScore(Double requested) {
        if (requested == null) {
            return minStage2Score;
        }
        if (requested.isNaN() || requested < -1.0d || requested > 1.0d) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, "최소 유사도는 -1~1 사이여야 합니다.");
        }
        return requested;
    }

    private List<RecommendCandidate> recommendStage1(String query, Long selfId, int limit) {
        String queryUpper = query.toUpperCase(Locale.ROOT);
        List<RecommendCandidate> scored = new ArrayList<>();
        for (CachedTerm c : cache.values()) {
            if (c.termId().equals(selfId)) {
                continue;
            }
            double best = scoreText(c.termName(), queryUpper, query);
            String bestText = c.termName();
            for (String syn : c.synonyms()) {
                String bare = TRAILING_PAREN.matcher(syn).replaceAll("");
                double s = scoreText(bare, queryUpper, query);
                if (s > best) {
                    best = s;
                    bestText = syn;
                }
            }
            for (String alias : c.aliases()) {
                double s = scoreText(alias, queryUpper, query);
                if (s > best) {
                    best = s;
                    bestText = alias;
                }
            }
            if (c.engName() != null) {
                double s = scoreText(c.engName(), queryUpper, query);
                if (s > best) {
                    best = s;
                    bestText = c.engName();
                }
            }
            if (best >= MIN_STAGE1_SCORE) {
                scored.add(new RecommendCandidate(c.termId(), c.termName(), c.senseNo(), c.engName(), c.systems(),
                        bestText, best, "1"));
            }
        }
        return topN(scored, limit);
    }

    private static double scoreText(String candidateText, String queryUpper, String query) {
        if (candidateText == null || candidateText.isBlank()) {
            return -1d;
        }
        String candidateUpper = candidateText.toUpperCase(Locale.ROOT);
        if (candidateUpper.equals(queryUpper)) {
            return 1.0d;
        }
        if (candidateUpper.contains(queryUpper) || queryUpper.contains(candidateUpper)) {
            int shorter = Math.min(candidateUpper.length(), queryUpper.length());
            int longer = Math.max(candidateUpper.length(), queryUpper.length());
            if (shorter >= MIN_CONTAIN_LENGTH) {
                return CONTAIN_BASE + CONTAIN_SPAN * shorter / longer;
            }
        }
        if (Math.min(candidateUpper.length(), queryUpper.length()) < MIN_CONTAIN_LENGTH) {
            return -1d; // 한 글자 쪽은 정확 일치만 인정한다(편집 거리 0.5 로 컷오프에 걸리는 것을 막는다)
        }
        int distance = levenshtein(query, candidateText);
        int maxLen = Math.max(query.length(), candidateText.length());
        if (maxLen == 0) {
            return 0d;
        }
        return 1.0d - ((double) distance / maxLen);
    }

    private List<RecommendCandidate> recommendStage2(String queryInput, Long selfId, int limit, double minScore) {
        float[] queryVector = encoder.encode(queryInput);
        List<RecommendCandidate> scored = new ArrayList<>();
        for (CachedTerm c : cache.values()) {
            if (c.termId().equals(selfId) || c.embedding() == null) {
                continue;
            }
            double cosine = dot(queryVector, c.embedding());
            if (cosine < minScore) {
                continue;
            }
            scored.add(new RecommendCandidate(c.termId(), c.termName(), c.senseNo(), c.engName(), c.systems(),
                    c.termName(), cosine, "2"));
        }
        return topN(scored, limit);
    }

    private static List<RecommendCandidate> topN(List<RecommendCandidate> scored, int limit) {
        return scored.stream()
                .sorted(Comparator.comparingDouble(RecommendCandidate::getScore).reversed()
                        .thenComparing(RecommendCandidate::getTermId))
                .limit(limit)
                .toList();
    }

    private static double dot(float[] a, float[] b) {
        double s = 0;
        int n = Math.min(a.length, b.length);
        for (int i = 0; i < n; i++) {
            s += (double) a[i] * b[i];
        }
        return s;
    }

    // ────────────────────────────────────────────────────────────────
    // action: execute (method=reencodeBatch)
    // ────────────────────────────────────────────────────────────────

    /** 최초 일괄 구축·모델 교체 재인코딩 공통 배치(D6) — 청크(기본 500건) 단위. */
    public Map<String, Object> reencodeBatch(ReencodeBatchRequest request) {
        if (!encoder.isEnabled()) {
            // I12 — 인코더가 비활성이면 즉시 반환하고 아무 것도 건드리지 않는다.
            return toMap(new ReencodeBatchResult(false, 0, 0, true));
        }
        int chunkSize = request != null && request.getChunkSize() != null ? request.getChunkSize() : DEFAULT_CHUNK_SIZE;
        List<Long> stale = embeddingRepository.findStaleTermIds(encoder.modelId());
        int total = stale.size();
        int take = Math.min(chunkSize, total);
        int processed = 0;
        for (int i = 0; i < take; i++) {
            Long termId = stale.get(i);
            MdmTerm term = termRepository.findById(termId).orElse(null);
            if (term == null) {
                continue; // 배치 중 삭제된 행 — 다음 대상으로 넘어간다.
            }
            if (writer.reencode(term)) {
                processed++;
            }
        }
        int remaining = total - processed;
        boolean done = remaining <= 0;
        log.info("[termMng] reencodeBatch — processed={} remaining={} done={}", processed, remaining, done);
        return toMap(new ReencodeBatchResult(true, processed, remaining, done));
    }

    private static Map<String, Object> toMap(ReencodeBatchResult r) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("enabled", r.isEnabled());
        out.put("processed", r.getProcessed());
        out.put("remaining", r.getRemaining());
        out.put("done", r.isDone());
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // 내부 구현
    // ────────────────────────────────────────────────────────────────

    private static TermRow toRow(ParsedTerm p) {
        MdmTerm t = p.term();
        TermRow row = new TermRow();
        row.setTermId(t.getTermId());
        row.setTermName(t.getTermName());
        row.setSenseNo(t.getSenseNo());
        row.setDefinition(t.getDefinition());
        row.setContext(t.getContext());
        row.setEngName(t.getEngName());
        row.setEngAbbr(t.getEngAbbr());
        row.setSynonyms(p.synonyms());
        row.setAliases(p.aliases());
        row.setSystems(p.systems());
        row.setStdBasis(t.getStdBasis());
        row.setPartIds(CompoundTermGraph.readIds(t.getPartTermIds()));
        row.setRev(revOf(t));
        return row;
    }

    /** 화면에서 고칠 수 있는 값의 지문. {@code VER} 는 저장마다 늘지 않아 쓰지 않는다. 재인코딩처럼 화면 값이 그대로인 변경은 지문도 그대로다. */
    static String revOf(MdmTerm t) {
        StringBuilder sb = new StringBuilder();
        for (Object v : new Object[] {t.getTermName(), t.getSenseNo(), t.getDefinition(), t.getContext(), t.getEngName(), t.getEngAbbr(),
                t.getSynonyms(), t.getAliases(), t.getSystems(), t.getStdBasis(), t.getPartTermIds()}) {
            String s = v == null ? "" : v.toString();
            sb.append(s.length()).append(':').append(s);
        }
        return UUID.nameUUIDFromBytes(sb.toString().getBytes(StandardCharsets.UTF_8)).toString();
    }

    /**
     * D-006·D-009·D-010 — 콤마 구분 원본 텍스트를 배열로 나눈다. 각 항목은 trim 하고 빈 항목은 버린다.
     * OASIS 바인딩 제약(위 클래스 주석)때문에 화면은 배열이 아니라 이 형식의 문자열을 보낸다.
     */
    private static List<String> parseCommaList(String commaSeparated) {
        if (commaSeparated == null || commaSeparated.isBlank()) {
            return List.of();
        }
        return Arrays.stream(commaSeparated.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
    }

    /** {@code VARCHAR2(n CHAR)} 칸 검사 — 코드 포인트 수 기준. */
    private static void maxChars(String value, int max, String label) {
        if (MdmTextLimits.overChars(value, max)) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, label + "은(는) " + max + "자 이하여야 합니다.");
        }
    }

    /** {@code VARCHAR2(4000 BYTE)} 칸 검사 — UTF-8 바이트 수 기준. */
    private static void maxBytes(String value, String label) {
        if (MdmTextLimits.overBytes(value)) {
            throw new BusinessException(ErrorCode.INVALID_VALUE,
                    label + "은(는) " + MdmTextLimits.TEXT_BYTES_MAX + "바이트(한글 약 1,333자)를 넘을 수 없습니다.");
        }
    }

    private static List<String> readStrings(String json) {
        return MdmJsonLists.readStrings(json, LOG_LABEL);
    }

    /** 자바 문자 단위 편집 거리(Levenshtein) — D9(외부 라이브러리·DB 네이티브 미사용). */
    private static int levenshtein(String a, String b) {
        int[] prev = new int[b.length() + 1];
        int[] curr = new int[b.length() + 1];
        for (int j = 0; j <= b.length(); j++) {
            prev[j] = j;
        }
        for (int i = 1; i <= a.length(); i++) {
            curr[0] = i;
            for (int j = 1; j <= b.length(); j++) {
                int cost = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
                curr[j] = Math.min(Math.min(curr[j - 1] + 1, prev[j] + 1), prev[j - 1] + cost);
            }
            int[] tmp = prev;
            prev = curr;
            curr = tmp;
        }
        return prev[b.length()];
    }
}
