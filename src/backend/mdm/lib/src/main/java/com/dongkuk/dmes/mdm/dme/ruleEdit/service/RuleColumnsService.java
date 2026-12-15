package com.dongkuk.dmes.mdm.dme.ruleEdit.service;

import static com.dongkuk.dmes.mdm.common.rule.RuleScreenSupport.ref;
import static com.dongkuk.dmes.mdm.common.rule.RuleScreenSupport.requireMdm;
import static com.dongkuk.dmes.mdm.common.rule.RuleScreenSupport.requireRowVersion;
import static com.dongkuk.dmes.mdm.common.rule.RuleScreenSupport.requireVer;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.cactus.common.ErrorCode;
import com.dongkuk.dmes.mdm.common.dictionary.DomainJson;
import com.dongkuk.dmes.mdm.common.mastercode.MasterCodeRefCheck;
import com.dongkuk.dmes.mdm.common.rule.ResolvedVar;
import com.dongkuk.dmes.mdm.common.rule.RuleAllowLists;
import com.dongkuk.dmes.mdm.common.rule.RuleCellsCodec;
import com.dongkuk.dmes.mdm.common.rule.RuleQueries;
import com.dongkuk.dmes.mdm.common.rule.RuleScreenSupport;
import com.dongkuk.dmes.mdm.common.rule.RuleVarTypeResolver;
import com.dongkuk.dmes.mdm.common.rule.check.RuleCellRules;
import com.dongkuk.dmes.mdm.common.rule.check.RuleCheckInput;
import com.dongkuk.dmes.mdm.common.rule.check.RuleCheckInput.DraftRow;
import com.dongkuk.dmes.mdm.common.rule.check.RuleCheckReport;
import com.dongkuk.dmes.mdm.common.rule.check.RuleSaveRejections;
import com.dongkuk.dmes.mdm.common.rule.check.RuleSaveTarget;
import com.dongkuk.dmes.mdm.common.rule.check.RuleSaveValidator;
import com.dongkuk.dmes.mdm.common.support.MdmTextLimits;
import com.dongkuk.dmes.mdm.common.version.VersionNumbers;
import com.dongkuk.dmes.mdm.contract.rule.MdmRuleIdIssuer;
import com.dongkuk.dmes.mdm.contract.rule.MdmRuleIdKind;
import com.dongkuk.dmes.mdm.contract.rule.MdmRuleIdRange;
import com.dongkuk.dmes.mdm.contract.version.VersionWriteGuard;
import com.dongkuk.dmes.mdm.dme.ruleEdit.dto.RuleColumnsSaveRequest;
import com.dongkuk.dmes.mdm.dme.ruleEdit.dto.RuleEditSaveRequest;
import com.dongkuk.dmes.mdm.dme.ruleEdit.dto.RuleEditSaveResult;
import com.dongkuk.dmes.mdm.entity.MdmRule;
import com.dongkuk.dmes.mdm.entity.MdmRuleRow;
import com.dongkuk.dmes.mdm.entity.MdmRuleVar;
import com.dongkuk.dmes.mdm.repository.MdmRuleRowRepository;
import com.dongkuk.dmes.mdm.repository.MdmRuleVarRepository;
import com.ezylang.evalex.parser.ParseException;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import com.dongkuk.dmes.mdm.engine.expr.AstExporter;
import com.dongkuk.dmes.mdm.engine.expr.ExpressionChecker;
import com.dongkuk.dmes.mdm.engine.expr.ExpressionChecker.Problem;
import com.dongkuk.dmes.mdm.engine.expr.FunctionSets.Slot;
import com.dongkuk.dmes.mdm.engine.expr.MdmEvaluator;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * TSK-08-03 열 설정 저장(part COLUMNS) — 초안 전체를 한 번에 검사해 거부가 하나라도 있으면 아무것도 반영하지 않는다(원자 적용, 불변 2).
 * 적용은 UX_TB_MDM_RULE_VAR_SEQ(조건/결과 각각 seq 유일) 때문에 표 파트와 같은 전체 DELETE → 재 INSERT 관례(I8)를 쓴다.
 * 파사드 규칙(I25)대로 {@code @Transactional} 대신 생성자에서 만든 {@link TransactionTemplate} 이 원자성을 준다.
 *
 * <p>검사 규칙은 시안 06 열 설정 표(colCheck)와 06 문서를 그대로 옮긴 것 — 화면(column-draft.ts)이 같은 목록을 이중으로 검사한다.
 * 변수 타입 판정은 {@link RuleVarTypeResolver} 를 그대로 부른다(화면·서버가 같은 판정, I16). 식 파싱은 서버 EvalEx 가 단일 진원(불변 9):
 * 그룹 열 조건(grp_cond)·산출 결과 식(expr) 전부 {@link ExpressionChecker} 로 검사하고 {@link AstExporter}
 * 로 AST 를 만들어 텍스트와 같은 줄에 저장한다.
 *
 * <p>변수 칸에는 이름만 적는다(2026-09-28 결정 — 열 설정에서 식을 적는 칸은 열 조건 하나). 조건 열 변수 칸의 식(옛 식 변수, 06 2026-09-22)은
 * 새로 저장하지 않는다. 계산한 값으로 행을 나누려면 조건 열에 변수 이름과 값 타입을 적고 열 조건에 그 값을 계산하는 식을 둔다(계산식 조건 열,
 * D-161 — 2026-09-28 「식 변수 금지」를 바꾼 결정. 앞 산출 룰 없이 룰 안에서 임시 입력을 만든다). 계산식은 위쪽 계산식 열·이 룰의 조건 변수·
 * 컬럼 사전·앞 룰 결과만 읽고, 열 이름은 컬럼 사전·앞 룰 결과·다른 열 이름과 겹칠 수 없다. 조건 열에는 그룹(res_grp)을 두지 않는다.
 * Expression 조건 열은 행 칸마다 식을 적는 열이라 변수 칸·열 조건을 비우고 표시명만 둔다(06:1011 "Expression 조건 열은 NULL").
 * 엔진의 옛 식 변수 평가는 이미 저장된 정의를 위해 그대로 둔다.
 */
@Service
public class RuleColumnsService implements RuleEditSavePart {

    static final String PART = "COLUMNS";
    private static final Pattern ALLOW_NUMBER = Pattern.compile("^[+-]?\\d+(\\.\\d+)?$");
    private static final Set<String> VAR_KINDS = Set.of("COND", "RESULT");
    /** 변수 칸에 쓸 수 있는 이름 — 영문자로 시작하는 영문·숫자·_ (식은 받지 않는다). */
    private static final Pattern VAR_NAME = Pattern.compile("[A-Za-z][A-Za-z0-9_]*");
    private static final Set<String> COND_DISPS = Set.of("Equal", "1", "2", "Expression");
    private static final Set<String> RESULT_DISPS = Set.of("Value", "Expression");
    /** TB_MDM_RULE_VAR.COLLECT_AGG·DATA_TYPE 은 {@code VARCHAR2(20 CHAR)}. */
    private static final int COLLECT_AGG_CHARS_MAX = 20;
    private static final int DATA_TYPE_CHARS_MAX = 20;

    private final RuleScreenSupport support;
    private final RuleQueries queries;
    private final VersionWriteGuard writeGuard;
    private final MdmRuleIdIssuer issuer;
    private final RuleVarTypeResolver resolver;
    private final ExpressionChecker checker;
    private final MdmEvaluator evaluator;
    private final MdmRuleVarRepository varRepository;
    private final MdmRuleRowRepository rowRepository;
    private final EntityManager entityManager;
    private final RuleSaveValidator validator;
    private final MasterCodeRefCheck codeRefCheck;
    private final TransactionTemplate tx;

    public RuleColumnsService(RuleScreenSupport support, RuleQueries queries, VersionWriteGuard writeGuard, MdmRuleIdIssuer issuer,
                              RuleVarTypeResolver resolver, ExpressionChecker checker, MdmEvaluator evaluator,
                              MdmRuleVarRepository varRepository, MdmRuleRowRepository rowRepository, EntityManager entityManager,
                              RuleSaveValidator validator, MasterCodeRefCheck codeRefCheck, PlatformTransactionManager transactionManager) {
        this.support = support;
        this.queries = queries;
        this.writeGuard = writeGuard;
        this.issuer = issuer;
        this.resolver = resolver;
        this.checker = checker;
        this.evaluator = evaluator;
        this.varRepository = varRepository;
        this.rowRepository = rowRepository;
        this.entityManager = entityManager;
        this.validator = validator;
        this.codeRefCheck = codeRefCheck;
        this.tx = new TransactionTemplate(transactionManager);
    }

    @Override
    public String part() {
        return PART;
    }

    /** 검사를 마친 줄 — 파싱 결과(AST JSON)까지 함께 든다(불변 9 — 파싱은 검사에서 1회). */
    private static final class Line {
        final RuleColumnsSaveRequest req;
        final int tmpId;
        String grpCondAst;
        Map<String, Object> exprAst;
        ResolvedVar resolved;

        Line(RuleColumnsSaveRequest req, int tmpId) {
            this.req = req;
            this.tmpId = tmpId;
        }

        boolean kept() {
            return !req.isDeleted();
        }
    }

    @Override
    public RuleEditSaveResult save(RuleEditSaveRequest request) {
        MdmRule rule = support.loadRule(request.getMaruRuleId());
        requireMdm(rule);
        String id = rule.getMaruRuleId();
        BigDecimal ver = requireVer(request.getVer());
        long expected = requireRowVersion(request.getRowVersion());
        List<Map<String, Object>> requested = request.getRows() == null ? List.of() : request.getRows();
        boolean derive = "DERIVE".equals(rule.getRuleKind());
        String me = support.me();

        return tx.execute(status -> {
            long rowVersion = writeGuard.beginDraftWrite(ref(id, ver), expected, me);
            List<MdmRuleVar> before = queries.vars(id, ver);
            List<Line> lines = parse(requested);
            String hit = currentHitPolicy(id, ver);
            List<Map<String, Object>> issues = new ArrayList<>();
            check(id, ver, derive, hit, lines, before, issues);
            Map<String, Integer> rowIdMap = apply(id, ver, hit, lines, before, derive);
            issues.addAll(saveChecks(id, ver, rule.getRuleKind(), hit));
            return new RuleEditSaveResult(PART, rowVersion, rowIdMap, issues, null);
        });
    }

    private List<Line> parse(List<Map<String, Object>> requested) {
        List<Line> out = new ArrayList<>(requested.size());
        int next = -1;
        for (Map<String, Object> raw : requested) {
            out.add(new Line(RuleColumnsSaveRequest.of(raw), next));
            next--;
        }
        return out;
    }

    /** 거부 문구의 열 이름 — Expression 조건 열은 변수 칸이 비므로 표시명으로 가리킨다. */
    private static String nameOf(RuleColumnsSaveRequest req) {
        if (req.varName() != null) {
            return req.varName();
        }
        return req.label() != null ? req.label() : "Expression 열";
    }

    /**
     * 저장된 적중 정책 — 열 설정 저장은 {@code hitPolicy} 를 받지 않는다. 정책은 표 저장(part TABLE, D-133)이 표와 함께 저장하고,
     * 여기는 저장된 값을 읽어 검사 입력으로만 쓴다(표의 저장 안 한 정책 변경은 열 설정 검사에 쓰지 않는다 — 열 설정 초안이 있으면
     * 표 저장이 막히므로 둘이 섞여 저장되지 않는다).
     */
    private String currentHitPolicy(String id, BigDecimal ver) {
        List<String> hits = entityManager
                .createQuery("SELECT v.hitPolicy FROM MdmRuleVer v WHERE v.maruRuleId = :id AND v.ver = :ver", String.class)
                .setParameter("id", id).setParameter("ver", VersionNumbers.scaled(ver)).getResultList();
        return hits.isEmpty() ? null : hits.get(0);
    }

    // ── 검사 — 거부가 하나라도 있으면 예외로 전체를 되돌린다(불변 2). ──

    private void check(String id, BigDecimal ver, boolean derive, String hit, List<Line> lines, List<MdmRuleVar> before,
                       List<Map<String, Object>> issues) {
        Map<Integer, MdmRuleVar> current = new HashMap<>();
        for (MdmRuleVar v : before) {
            current.put(v.getVarId(), v);
        }
        Set<Integer> seen = new HashSet<>();
        for (Line line : lines) {
            RuleColumnsSaveRequest req = line.req;
            boolean cond = "COND".equals(req.varKind());
            if (req.varKind() == null || !VAR_KINDS.contains(req.varKind())) {
                throw reject("구분은 COND·RESULT 중 하나여야 합니다: " + req.varKind());
            }
            if (!req.isNew()) {
                if (!current.containsKey(req.varId())) {
                    throw reject("이 초안에 없는 var_id 입니다: " + req.varId());
                }
                if (!seen.add(req.varId())) {
                    throw reject("var_id 가 중복됩니다: " + req.varId());
                }
            }
            boolean exprColumn = cond && "Expression".equals(req.dispType());
            if (req.varName() == null && !exprColumn) {
                throw reject((cond ? "조건 변수" : "결과 변수명") + "은(는) 필수입니다.");
            }
            String name = nameOf(req);
            Set<String> disps = cond ? COND_DISPS : RESULT_DISPS;
            if (req.dispType() == null || !disps.contains(req.dispType())) {
                throw reject("표시 타입은 " + String.join("·", disps) + " 중 하나여야 합니다: " + req.dispType());
            }
            if (derive && cond) {
                throw reject("산출 룰에는 조건 열을 둘 수 없습니다: " + name);
            }
            if (derive && !"Expression".equals(req.dispType())) {
                throw reject("산출 룰의 결과 열은 식(Expression)이어야 합니다: " + name);
            }
            if (cond && req.resGrp() != null) {
                throw reject("그룹은 결과 열에만 둡니다: " + name);
            }
            if (exprColumn && req.grpCond() != null) {
                throw reject("Expression 조건 열에는 계산식(열 조건)을 둘 수 없습니다: " + name);
            }
            if (cond && !exprColumn && req.grpCond() != null && req.domainId() == null && req.dataType() == null && req.refCodeId() == null) {
                throw reject("계산식 조건 열은 값 타입(도메인 또는 기본 타입)을 선언해야 합니다: " + name);
            }
            if (req.expr() != null && !derive) {
                throw reject("결과 식은 산출 룰의 결과 열에만 둡니다: " + name);
            }
            if (!cond && req.domainId() == null && req.dataType() == null && req.refCodeId() == null) {
                throw reject("결과 열은 값 타입(도메인 또는 기본 타입)을 선언해야 합니다: " + name);
            }
            if (exprColumn && req.label() == null) {
                throw reject("Expression 조건 열은 표시명이 필수입니다: " + name);
            }
            if (exprColumn && req.varName() != null) {
                throw reject("Expression 조건 열은 변수 칸을 비웁니다(식은 행 칸마다 적습니다): " + name);
            }
            if (!exprColumn && !VAR_NAME.matcher(req.varName()).matches()) {
                throw reject("변수 칸에는 이름만 적습니다(영문자로 시작하는 영문·숫자·_): " + name);
            }
            if (req.collectAgg() != null && !"COLLECT".equals(hit)) {
                throw reject("집계는 COLLECT 적중 정책의 결과 열에만 둡니다: " + name);
            }
            if (req.prioList() != null && !req.prioList().isEmpty() && !"PRIORITY".equals(hit)) {
                throw reject("순위는 PRIORITY 적중 정책의 결과 열에만 둡니다: " + name);
            }
            if (cond && !exprColumn && !ExpressionChecker.checkVariableName(req.varName()).isEmpty()) {
                throw reject("쓸 수 없는 변수명입니다(EvalEx 상수·예약어): " + name);
            }
            checkCodeRefShape(req, exprColumn, name);
            checkLengths(req, name);
        }

        List<Line> kept = lines.stream().filter(Line::kept).toList();
        resolveTypes(id, ver, kept);
        checkCodeRefs(kept);
        checkAllowLists(kept);
        checkResultNames(kept);
        checkGroups(id, ver, hit, kept);
        checkCalcColumns(id, ver, kept);
        checkDeriveExprs(id, ver, derive, kept);
    }

    /** ORA-12899 예방 — VAR_NAME·LABEL·DESCRIPTION·GRP_COND·PRIO_LIST·ALLOW_LIST 는 4000 BYTE, RES_GRP 50·COLLECT_AGG·DATA_TYPE 20 CHAR 칸이다. */
    private static void checkLengths(RuleColumnsSaveRequest req, String fullName) {
        // 표시명이 열 이름을 대신하는 Expression 열은 이 값이 길 수 있어 문구에는 앞부분만 싣는다
        String name = fullName.length() > MdmTextLimits.KEY_CHARS_MAX ? fullName.substring(0, MdmTextLimits.KEY_CHARS_MAX) + "…" : fullName;
        maxBytes(req.varName(), "변수명", name);
        maxBytes(req.label(), "표시명", name);
        maxBytes(req.description(), "설명", name);
        maxBytes(req.grpCond(), "열 조건", name);
        if (req.prioList() != null && !req.prioList().isEmpty()) {
            maxBytes(DomainJson.write(req.prioList()), "순위", name);
        }
        if (req.allowList() != null && !req.allowList().isEmpty()) {
            maxBytes(DomainJson.write(req.allowList()), "허용 값", name);
        }
        maxChars(req.resGrp(), MdmTextLimits.KEY_CHARS_MAX, "그룹 이름", name);
        maxChars(req.collectAgg(), COLLECT_AGG_CHARS_MAX, "집계", name);
        maxChars(req.dataType(), DATA_TYPE_CHARS_MAX, "값 타입", name);
        maxChars(req.refCodeId(), MdmTextLimits.KEY_CHARS_MAX, "마스터 코드", name);
        maxChars(req.refCateId(), MdmTextLimits.KEY_CHARS_MAX, "카테고리", name);
    }

    /**
     * 코드 참조 모양(D-162) — 마스터 코드는 도메인과 함께 둘 수 없고(허용 값과의 배타는 {@link #checkAllowLists}), 값 타입은 비우거나 STRING 이다. 카테고리만 두지 않는다.
     * Expression 조건 열은 값을 칸마다 식으로 적으므로 코드 참조를 두지 않는다.
     */
    private static void checkCodeRefShape(RuleColumnsSaveRequest req, boolean exprColumn, String name) {
        if (req.refCodeId() == null) {
            if (req.refCateId() != null) {
                throw reject("카테고리는 마스터 코드와 함께 둡니다: " + name);
            }
            return;
        }
        if (exprColumn) {
            throw reject("Expression 조건 열에는 마스터 코드를 둘 수 없습니다: " + name);
        }
        if (req.domainId() != null) {
            throw reject("마스터 코드와 도메인은 함께 둘 수 없습니다: " + name);
        }
        if (req.dataType() != null && !"STRING".equals(req.dataType())) {
            throw reject("마스터 코드가 있는 열의 값 타입은 STRING 입니다: " + name);
        }
    }

    /**
     * 코드 참조 원장 검사(D-162) — 컬럼 관리와 같은 판정({@link MasterCodeRefCheck}): 마스터 코드가 있고 RELEASED 버전이 있어야 하며,
     * 카테고리를 적었으면 RELEASED 버전에서 유효해야 한다(BASE·빈 값은 RELEASED 버전만 있으면 된다). 원장을 직접 읽는다.
     */
    private void checkCodeRefs(List<Line> kept) {
        for (Line line : kept) {
            RuleColumnsSaveRequest req = line.req;
            if (req.refCodeId() == null) {
                continue;
            }
            switch (codeRefCheck.check(req.refCodeId(), req.refCateId())) {
                case INVALID_CODE -> throw reject("RELEASED 버전이 없거나 없는 마스터 코드입니다: " + nameOf(req) + " — " + req.refCodeId());
                case INVALID_CATEGORY -> throw reject("마스터 코드 " + req.refCodeId() + " 의 RELEASED 버전에 없는 카테고리입니다: " + nameOf(req)
                        + " — " + req.refCateId());
                default -> { }
            }
        }
    }

    private static void maxBytes(String value, String label, String name) {
        if (MdmTextLimits.overBytes(value)) {
            throw reject(label + "은(는) " + MdmTextLimits.TEXT_BYTES_MAX + "바이트(한글 약 1,333자)를 넘을 수 없습니다: " + name);
        }
    }

    private static void maxChars(String value, int max, String label, String name) {
        if (MdmTextLimits.overChars(value, max)) {
            throw reject(label + "은(는) " + max + "자를 넘을 수 없습니다: " + name);
        }
    }

    /** 식 파싱(불변 9)·타입 해석 — Line.resolved 를 채운다. 타입 판정은 RuleVarTypeResolver 를 그대로(I16). */
    private void resolveTypes(String id, BigDecimal ver, List<Line> kept) {
        List<MdmRuleVar> tmp = new ArrayList<>(kept.size());
        for (Line line : kept) {
            RuleColumnsSaveRequest req = line.req;
            boolean cond = "COND".equals(req.varKind());
            MdmRuleVar v = new MdmRuleVar(id, ver, line.tmpId, req.varKind(), 0);
            v.setDispType(req.dispType());
            v.setVarName(req.varName());
            v.setDomainId(req.domainId());
            v.setDataType(req.dataType());
            v.setRefCodeId(req.refCodeId());
            v.setRefCateId(req.refCateId());
            v.setLabel(req.label());
            tmp.add(v);
        }
        List<ResolvedVar> resolved = resolver.resolve(id, ver, tmp);
        for (int i = 0; i < kept.size(); i++) {
            Line line = kept.get(i);
            line.resolved = resolved.get(i);
            RuleColumnsSaveRequest req = line.req;
            boolean cond = "COND".equals(req.varKind());
            if (cond && !"Expression".equals(req.dispType()) && "UNRESOLVED".equals(line.resolved.typeSource())) {
                throw reject("프로그램 변수는 값 타입을 선언해야 합니다(사전 물리명이 아니면 도메인·기본 타입 필수): " + req.varName());
            }
            if (req.domainId() != null && line.resolved.domainId() == null) {
                throw reject("없는 도메인입니다: " + req.domainId());
            }
            if (!cond && "UNRESOLVED".equals(line.resolved.typeSource())) {
                throw reject("결과 열의 값 타입을 확인할 수 없습니다: " + req.varName());
            }
        }
    }

    /**
     * 허용 값(2026-12-02) — 도메인 없이 열마다 고를 값 목록. 값 칸이 하나인 열(조건 Equal·1·2, 결과 Value)에만 두고, 도메인이 있는 열은
     * 도메인 목록을, 마스터 코드가 있는 열은 코드 목록을 쓰므로 둘 수 없다(D-162). BOOLEAN 은 이미 TRUE·FALSE 뿐이라 두지 않는다. 값은 값 타입에 맞아야 하고 겹치면 안 된다.
     * {@code %}·{@code _} 는 = · <> 칸에서 패턴 글자라 허용 값에 쓰지 않는다.
     */
    private static void checkAllowLists(List<Line> kept) {
        for (Line line : kept) {
            RuleColumnsSaveRequest req = line.req;
            List<String> allow = req.allowList();
            if (allow == null || allow.isEmpty()) {
                continue;
            }
            String name = nameOf(req);
            if ("Expression".equals(req.dispType())) {
                throw reject("Expression 열에는 허용 값을 둘 수 없습니다: " + name);
            }
            if (line.resolved.domainId() != null) {
                throw reject("도메인이 있는 열에는 허용 값을 둘 수 없습니다(도메인 값을 씁니다): " + name);
            }
            if (line.resolved.maruCodeId() != null) {
                // 변수 자신의 코드 참조와, 컬럼 사전의 코드 참조(REF_KIND='CODE')로 풀린 변수 모두(D-162)
                throw reject("마스터 코드가 있는 열에는 허용 값을 둘 수 없습니다(코드 목록을 씁니다): " + name);
            }
            String dataType = line.resolved.dataType() == null ? "STRING" : line.resolved.dataType();
            if ("BOOLEAN".equals(dataType)) {
                throw reject("BOOLEAN 열은 TRUE·FALSE 만 고르므로 허용 값을 두지 않습니다: " + name);
            }
            List<String> seen = new ArrayList<>();
            for (String value : allow) {
                if ("NUMBER".equals(dataType) && !ALLOW_NUMBER.matcher(value).matches()) {
                    throw reject("허용 값이 숫자가 아닙니다: " + name + " — " + value);
                }
                if (!"NUMBER".equals(dataType) && (value.contains("%") || value.contains("_"))) {
                    throw reject("허용 값에는 % · _ 를 쓸 수 없습니다(= · <> 칸의 패턴 글자): " + name + " — " + value);
                }
                if (RuleAllowLists.contains(seen, value, dataType)) {
                    throw reject("허용 값이 겹칩니다: " + name + " — " + value);
                }
                seen.add(value);
            }
        }
    }

    private void checkResultNames(List<Line> kept) {
        Set<String> names = new HashSet<>();
        for (Line line : kept) {
            if ("RESULT".equals(line.req.varKind()) && !names.add(line.req.varName())) {
                throw reject("결과 변수명이 버전 안에서 중복됩니다: " + line.req.varName());
            }
        }
    }

    /** 결과 열 그룹(불변 5)·그룹 열 조건(grp_cond) 검사. */
    private void checkGroups(String id, BigDecimal ver, String hit, List<Line> kept) {
        boolean grouped = kept.stream().anyMatch(l -> l.req.resGrp() != null);
        if (grouped && !"FIRST".equals(hit) && !"UNIQUE".equals(hit)) {
            throw reject("결과 열 그룹은 FIRST·UNIQUE 적중 정책에서만 둘 수 있습니다: " + hit);
        }
        Map<String, List<Line>> groups = new LinkedHashMap<>();
        for (Line line : kept) {
            if (!"RESULT".equals(line.req.varKind())) {
                continue;
            }
            if (line.req.resGrp() == null) {
                if (line.req.grpCond() != null) {
                    throw reject("그룹에 든 결과 열에만 열 조건을 둘 수 있습니다: " + line.req.varName());
                }
                continue;
            }
            if (line.req.grpCond() != null) {
                line.grpCondAst = DomainJson.write(parseOrReject(line.req.grpCond(), Slot.RULE_GRP_COND, "열 조건"));
            }
            groups.computeIfAbsent(line.req.resGrp(), k -> new ArrayList<>()).add(line);
        }
        for (Map.Entry<String, List<Line>> entry : groups.entrySet()) {
            List<Line> cols = entry.getValue();
            if (cols.size() < 2) {
                throw reject("결과 열 그룹 '" + entry.getKey() + "' 은(는) 열이 2개 이상이어야 합니다.");
            }
            String type = null;
            int defaults = 0;
            boolean defaultLast = false;
            for (int i = 0; i < cols.size(); i++) {
                Line line = cols.get(i);
                if (type == null) {
                    type = line.resolved.dataType();
                } else if (!type.equals(line.resolved.dataType())) {
                    throw reject("결과 열 그룹 '" + entry.getKey() + "' 의 데이터 타입이 서로 다릅니다: "
                            + type + " vs " + line.resolved.dataType());
                }
                if (line.req.grpCond() == null) {
                    defaults++;
                    defaultLast = i == cols.size() - 1;
                }
            }
            if (defaults > 1) {
                throw reject("결과 열 그룹 '" + entry.getKey() + "' 의 기본 열(열 조건 없음)은 하나여야 합니다.");
            }
            if (defaults == 1 && !defaultLast) {
                throw reject("결과 열 그룹 '" + entry.getKey() + "' 의 기본 열은 그룹의 마지막 순서여야 합니다.");
            }
            boolean sameAsOutside = kept.stream().anyMatch(
                    l -> l.req.resGrp() == null && "RESULT".equals(l.req.varKind()) && entry.getKey().equals(l.req.varName()));
            if (sameAsOutside) {
                throw reject("그룹 이름 '" + entry.getKey() + "' 과(와) 같은 그룹 밖 결과 변수명이 있습니다.");
            }
        }
        for (Line line : kept) {
            if (!"RESULT".equals(line.req.varKind()) || line.req.grpCond() == null) {
                continue;
            }
            for (String name : evaluator.usedVariables(line.req.grpCond())) {
                String source = typeSourceOf(id, ver, name);
                if (!"COLUMN".equals(source) && !"RULE_RESULT".equals(source)) {
                    throw reject("열 조건의 참조 변수가 컬럼 사전·앞 룰 결과에 없습니다: " + name);
                }
            }
        }
    }

    /** 계산식 조건 열인가(D-161) — Expression 이 아닌 조건 열에 열 조건이 있다. */
    private static boolean calcColumn(RuleColumnsSaveRequest req) {
        return "COND".equals(req.varKind()) && !"Expression".equals(req.dispType()) && req.grpCond() != null;
    }

    /**
     * 계산식 조건 열(D-161) — 열 이름은 컬럼 사전·앞 룰 결과·이 룰의 다른 열 이름과 겹칠 수 없다(대소문자 무시, 입력과 섞이지 않게).
     * 식은 파싱해 AST 를 만들고(결과 타입은 묻지 않는다 — 값 타입 선언이 정한다), 참조는 위쪽 계산식 열·이 룰의 이름 조건 열·컬럼 사전·
     * 앞 룰 결과만 허용한다. 자기 자신·뒤 순서 계산식 열(엔진은 열 seq 순으로 계산한다)과 이 룰의 결과 변수(행을 고른 뒤에 나온다)는 거부한다.
     */
    private void checkCalcColumns(String id, BigDecimal ver, List<Line> kept) {
        List<Line> conds = kept.stream().filter(l -> "COND".equals(l.req.varKind())).toList();
        Set<String> inputs = new HashSet<>();
        for (Line l : conds) {
            if (!calcColumn(l.req) && l.req.varName() != null) {
                inputs.add(l.req.varName().toUpperCase(Locale.ROOT));
            }
        }
        Set<String> results = new HashSet<>();
        for (Line l : kept) {
            if ("RESULT".equals(l.req.varKind())) {
                results.add(l.req.varName().toUpperCase(Locale.ROOT));
                if (l.req.resGrp() != null) {
                    results.add(l.req.resGrp().toUpperCase(Locale.ROOT));
                }
            }
        }
        for (int i = 0; i < conds.size(); i++) {
            Line line = conds.get(i);
            if (!calcColumn(line.req)) {
                continue;
            }
            String name = line.req.varName();
            if (isDictionaryOrRuleResult(id, ver, name)) {
                throw reject("계산식 조건 열의 변수명이 컬럼 사전·앞 룰 결과의 이름과 겹칩니다: " + name);
            }
            for (Line other : kept) {
                if (other != line && other.req.varName() != null && other.req.varName().equalsIgnoreCase(name)) {
                    throw reject("계산식 조건 열의 변수명이 다른 열의 변수명과 겹칩니다: " + name);
                }
            }
            line.grpCondAst = DomainJson.write(parseOrReject(line.req.grpCond(), Slot.RULE_GRP_COND, "계산식"));
            for (String ref : evaluator.usedVariables(line.req.grpCond())) {
                String upper = ref.toUpperCase(Locale.ROOT);
                boolean earlierCalc = false;
                for (int j = 0; j < conds.size(); j++) {
                    Line c = conds.get(j);
                    if (calcColumn(c.req) && c.req.varName().equalsIgnoreCase(ref)) {
                        if (j >= i) {
                            throw reject("계산식은 자기 자신·뒤 순서의 계산식 열을 참조할 수 없습니다: " + ref + " in " + name);
                        }
                        earlierCalc = true;
                    }
                }
                if (earlierCalc || inputs.contains(upper)) {
                    continue;
                }
                if (results.contains(upper)) {
                    throw reject("계산식은 이 룰의 결과 변수를 참조할 수 없습니다: " + ref + " in " + name);
                }
                if (!isDictionaryOrRuleResult(id, ver, ref)) {
                    throw reject("계산식의 참조 변수가 컬럼 사전·앞 룰 결과·이 룰의 조건 변수에 없습니다: " + ref);
                }
            }
        }
    }

    /** 컬럼 사전 물리명·앞 룰 결과 이름인가 — 적은 대로와 대문자 둘 다 본다(사전 물리명은 대문자). */
    private boolean isDictionaryOrRuleResult(String id, BigDecimal ver, String name) {
        for (String n : new LinkedHashSet<>(List.of(name, name.toUpperCase(Locale.ROOT)))) {
            String source = typeSourceOf(id, ver, n);
            if ("COLUMN".equals(source) || "RULE_RESULT".equals(source)) {
                return true;
            }
        }
        return false;
    }

    /** 산출 룰 결과 식(불변 4) — 앞 seq 결과 참조만 허용. */
    private void checkDeriveExprs(String id, BigDecimal ver, boolean derive, List<Line> kept) {
        if (!derive) {
            return;
        }
        List<Line> results = kept.stream().filter(l -> "RESULT".equals(l.req.varKind())).toList();
        boolean anyExpr = results.stream().anyMatch(l -> l.req.expr() != null);
        if (!anyExpr) {
            return;
        }
        if (queries.rows(id, ver).stream().noneMatch(r -> "NORMAL".equals(r.getRowKind()))) {
            throw reject("산출 룰에는 결과 식을 둘 NORMAL 행이 없습니다.");
        }
        for (int i = 0; i < results.size(); i++) {
            Line line = results.get(i);
            if (line.req.expr() == null) {
                continue;
            }
            line.exprAst = parseOrReject(line.req.expr(), Slot.RULE_RESULT_EXPR, "결과 식");
            for (String name : evaluator.usedVariables(line.req.expr())) {
                for (int j = i; j < results.size(); j++) {
                    if (results.get(j).req.varName().equals(name)) {
                        throw reject("결과 식은 자기 자신·뒤 순서의 결과 변수를 참조할 수 없습니다: " + name + " in " + line.req.varName());
                    }
                }
            }
        }
    }

    /**
     * 적용 뒤 정의로 저장 시 검사(TSK-08-04 design §6.1 COLUMNS 열) — 커밋 전이라 ERROR 면 거부해 적용 전체를 되돌린다. COLUMNS 는 셀·미완성·
     * 생성·분석을 돌리지 않으므로(I18, 열 추가가 가능해야 한다) 세트 순서·MDM 참조가 거부하고 계약 변경·케이스 결과 타입이 경고한다.
     */
    private List<Map<String, Object>> saveChecks(String id, BigDecimal ver, String ruleKind, String hit) {
        List<MdmRuleVar> rawVars = queries.vars(id, ver);
        List<DraftRow> rows = queries.rows(id, ver).stream()
                .map(r -> new DraftRow(r.getRowId(), r.getSeq(), r.getRowKind(), RuleCellsCodec.parse(r.getCells()))).toList();
        RuleCheckReport report = validator.validate(new RuleCheckInput(id, ver, ruleKind, hit, rawVars, resolver.resolve(id, ver, rawVars), rows,
                RuleSaveTarget.COLUMNS));
        if (report.hasErrors()) {
            throw RuleSaveRejections.reject(report.issues());
        }
        return report.issues();
    }

    // ── 적용 — 전체 DELETE → 재 INSERT + 셀 비움·삭제·산출 식 반영. ──

    private Map<String, Integer> apply(String id, BigDecimal ver, String hit, List<Line> lines, List<MdmRuleVar> before, boolean derive) {
        Map<Integer, MdmRuleVar> current = new HashMap<>();
        for (MdmRuleVar v : before) {
            current.put(v.getVarId(), v);
        }
        List<Line> kept = lines.stream().filter(Line::kept).toList();
        Map<String, Integer> rowIdMap = new LinkedHashMap<>();
        int fresh = (int) kept.stream().filter(l -> l.req.isNew()).count();
        MdmRuleIdRange range = fresh > 0 ? issuer.issue(id, MdmRuleIdKind.VAR, fresh) : null;
        int issued = range != null ? range.first() - 1 : 0;

        Map<Line, Integer> finalIds = new LinkedHashMap<>();
        for (Line line : kept) {
            RuleColumnsSaveRequest req = line.req;
            if (req.isNew()) {
                issued++;
                if (req.varId() != null) {
                    rowIdMap.put(String.valueOf(req.varId()), issued);
                }
                finalIds.put(line, issued);
            } else {
                finalIds.put(line, req.varId());
            }
        }

        int condSeq = 0;
        int resultSeq = 0;
        List<MdmRuleVar> insert = new ArrayList<>(kept.size());
        for (Line line : kept) {
            RuleColumnsSaveRequest req = line.req;
            boolean cond = "COND".equals(req.varKind());
            boolean result = "RESULT".equals(req.varKind());
            MdmRuleVar v = new MdmRuleVar(id, ver, finalIds.get(line), req.varKind(), cond ? ++condSeq : ++resultSeq);
            v.setDispType(req.dispType());
            v.setVarName(req.varName());
            v.setDomainId(req.domainId());
            v.setDataType(req.dataType());
            v.setRefCodeId(req.refCodeId());
            v.setRefCateId(req.refCateId());
            // JPA 가 DB 기본값을 덮으므로(불변 10) COLLECT 결과 열의 기본 집계를 여기서 정한다(06: collect_agg 는 COLLECT 결과열만, 기본 'LIST').
            v.setCollectAgg(req.collectAgg() != null ? req.collectAgg() : ("COLLECT".equals(hit) && result ? "LIST" : null));
            v.setPrioList(req.prioList() == null || req.prioList().isEmpty() ? null : DomainJson.write(req.prioList()));
            v.setAllowList(req.allowList() == null || req.allowList().isEmpty() ? null : DomainJson.write(req.allowList()));
            v.setResGrp(result ? req.resGrp() : null);
            // 결과 열 그룹의 열 조건, 또는 계산식 조건 열의 식(D-161)
            boolean withCond = result || calcColumn(req);
            v.setGrpCond(withCond ? req.grpCond() : null);
            v.setGrpCondAst(withCond && req.grpCond() != null ? line.grpCondAst : null);
            v.setLabel(req.label());
            v.setDescription(req.description());
            insert.add(v);
        }

        entityManager.createQuery("DELETE FROM MdmRuleVar v WHERE v.maruRuleId = :id AND v.ver = :ver")
                .setParameter("id", id).setParameter("ver", VersionNumbers.scaled(ver)).executeUpdate();
        // 검사에서 로드한 기존 줄 엔티티가 영속 컨텍스트에 남아 있으면 재 INSERT 가 merge → UPDATE(0행) 로 간다 — 표 파트가
        // before 를 로드하지 않아 이 문제를 모르는 것과 같은 효과를 낸다. bulk DELETE 는 컨텍스트를 못 치우므로 여기서 치운다.
        entityManager.clear();
        varRepository.saveAll(insert);
        updateCells(id, ver, lines, kept, finalIds, current, derive);
        return rowIdMap;
    }

    /**
     * 표시 타입·조건 변수 변경 열의 셀 비움(불변 8)·삭제 열 제거·산출 식 셀 반영. 새로 생기거나 셀을 비운 조건 열은 NORMAL 행을
     * 무관({@code {"op":"NA"}})으로 채운다(2026-09-28 Expression 열, D-163 2026-12-02 모든 조건 열 — 빈 칸 = 무관).
     * 변수는 그대로 두고 op 칸 표시 타입끼리(Equal · 1 · 2) 바꾸면 새 타입에 맞는 칸은 남기고 맞지 않는 칸만 비운다(2026-12-02 — 1 → Equal
     * 로 바꿔 = 칸까지 모두 지워지던 일).
     */
    private void updateCells(String id, BigDecimal ver, List<Line> lines, List<Line> kept, Map<Line, Integer> finalIds,
                             Map<Integer, MdmRuleVar> current, boolean derive) {
        Set<Integer> clear = new HashSet<>();
        Map<Integer, String> convert = new LinkedHashMap<>();
        for (Line line : lines) {
            RuleColumnsSaveRequest req = line.req;
            if (req.isNew()) {
                continue;
            }
            if (req.isDeleted()) {
                clear.add(req.varId());
                continue;
            }
            MdmRuleVar old = current.get(req.varId());
            boolean cond = "COND".equals(req.varKind());
            if (old == null) {
                continue;
            }
            boolean renamed = cond && !Objects.equals(old.getVarName(), req.varName());
            if (renamed) {
                clear.add(req.varId());
            } else if (!old.getDispType().equals(req.dispType())) {
                if (cond && RuleCellRules.opDispTypes(old.getDispType(), req.dispType())) {
                    convert.put(req.varId(), req.dispType());
                } else {
                    clear.add(req.varId());
                }
            }
        }
        Set<Integer> naFill = new HashSet<>();
        for (Line line : kept) {
            RuleColumnsSaveRequest req = line.req;
            if ("COND".equals(req.varKind()) && (req.isNew() || clear.contains(req.varId()))) {
                naFill.add(finalIds.get(line));
            }
        }
        Map<Integer, Map<String, Object>> exprs = new LinkedHashMap<>();
        if (derive) {
            for (Line line : kept) {
                if (line.req.expr() != null) {
                    exprs.put(finalIds.get(line), Map.of("expr", line.req.expr(), "ast", line.exprAst));
                }
            }
        }
        if (clear.isEmpty() && convert.isEmpty() && exprs.isEmpty() && naFill.isEmpty()) {
            return;
        }
        List<MdmRuleRow> changed = new ArrayList<>();
        for (MdmRuleRow row : queries.rows(id, ver)) {
            if (!"NORMAL".equals(row.getRowKind())) {
                continue;
            }
            Map<Integer, Map<String, Object>> cells = RuleCellsCodec.parse(row.getCells());
            boolean dirty = false;
            for (Integer varId : clear) {
                if (cells.remove(varId) != null) {
                    dirty = true;
                }
            }
            for (Map.Entry<Integer, String> e : convert.entrySet()) {
                Map<String, Object> cell = cells.get(e.getKey());
                if (cell != null && !RuleCellRules.fitsDispType(e.getValue(), cell)) {
                    // 새 타입에 맞지 않는 칸은 무관으로 둔다(D-163 — 빈 칸 = 무관).
                    cells.put(e.getKey(), RuleCellRules.naCell());
                    dirty = true;
                }
            }
            for (Integer varId : naFill) {
                if (cells.putIfAbsent(varId, new LinkedHashMap<>(Map.of("op", "NA"))) == null) {
                    dirty = true;
                }
            }
            for (Map.Entry<Integer, Map<String, Object>> e : exprs.entrySet()) {
                cells.put(e.getKey(), new LinkedHashMap<>(e.getValue()));
                dirty = true;
            }
            if (dirty) {
                row.setCells(RuleCellsCodec.write(cells));
                changed.add(row);
            }
        }
        rowRepository.saveAll(changed);
    }

    // ── 파싱 헬퍼(불변 9 — 서버 EvalEx 단일 진원). ──

    /** 검사를 통과하면 AST 를 돌려준다(TSK-08-04 반려 재작업 D13 — 객체로) — 파싱은 여기서 1회, apply 는 이 값을 그대로 저장한다. */
    private Map<String, Object> parseOrReject(String text, Slot slot, String field) {
        for (Problem p : checker.check(text, slot)) {
            if (!ExpressionChecker.VARIABLE.equals(p.kind())) {
                throw reject(field + " 검사 실패(" + p.kind() + "): " + p.detail());
            }
        }
        return ast(text);
    }

    private Map<String, Object> ast(String text) {
        try {
            return AstExporter.export(text, evaluator.configuration());
        } catch (ParseException e) {
            throw reject("식을 파싱할 수 없습니다: " + text);
        }
    }

    /** 이름 하나의 타입 소스 — RuleVarTypeResolver 의 판정을 그대로(컬럼 사전·앞 룰 결과인지). */
    private String typeSourceOf(String id, BigDecimal ver, String name) {
        MdmRuleVar tmp = new MdmRuleVar(id, ver, 0, "COND", 1);
        tmp.setDispType("Equal");
        tmp.setVarName(name);
        return resolver.resolve(id, ver, List.of(tmp)).get(0).typeSource();
    }

    private static BusinessException reject(String message) {
        return new BusinessException(ErrorCode.INVALID_VALUE, message);
    }
}
