package com.dongkuk.dmes.mdm.common.rule;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.cactus.common.ErrorCode;
import com.dongkuk.dmes.mdm.common.dictionary.DomainJson;
import com.dongkuk.dmes.mdm.common.rule.definition.RuleVersionPick;
import com.dongkuk.dmes.mdm.common.rule.definition.StoredDefinitionException;
import com.dongkuk.dmes.mdm.common.rule.definition.StoredDefinitionLookup;
import com.dongkuk.dmes.mdm.common.rule.definition.StoredRuleDefinitions;
import com.dongkuk.dmes.mdm.common.rule.dto.RuleSetRunRequest;
import com.dongkuk.dmes.mdm.common.rule.dto.RuleSetRunResult;
import com.dongkuk.dmes.mdm.common.support.MdmClockConfig;
import com.dongkuk.dmes.mdm.common.support.MdmErrors;
import com.dongkuk.dmes.mdm.contract.common.MdmErrorCode;
import com.dongkuk.dmes.mdm.entity.MdmRule;
import com.dongkuk.dmes.mdm.entity.MdmRuleSetVer;
import com.dongkuk.dmes.mdm.repository.MdmRuleRepository;
import com.dongkuk.dmes.mdm.repository.MdmRuleSetRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import com.dongkuk.dmes.mdm.engine.expr.EngineEvaluationException;
import com.dongkuk.dmes.mdm.engine.expr.EngineEvaluationException.Code;
import com.dongkuk.dmes.mdm.engine.expr.EngineEvaluationException.Stage;
import com.dongkuk.dmes.mdm.engine.expr.EngineEvaluationException.Violation;
import com.dongkuk.dmes.mdm.engine.expr.EngineWarning;
import com.dongkuk.dmes.mdm.engine.expr.MdmEvaluator;
import com.dongkuk.dmes.mdm.engine.flow.FlowParse;
import com.dongkuk.dmes.mdm.engine.flow.FlowParser;
import com.dongkuk.dmes.mdm.engine.rule.MdmRuleEngine;
import com.dongkuk.dmes.mdm.engine.rule.RuleSetResult;
import com.dongkuk.dmes.mdm.engine.rule.RunTrace;
import com.dongkuk.dmes.mdm.engine.spi.DefinitionLookup.FlowDefinition;
import com.dongkuk.dmes.mdm.engine.spi.DefinitionLookup.FlowNode;
import com.dongkuk.dmes.mdm.engine.spi.DefinitionLookup.RuleSetDefinition;
import com.dongkuk.dmes.mdm.engine.spi.DefinitionLookup.SetStatus;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/**
 * 룰 세트 실행(spec §6.2, ADR 0005) — OASIS 업무 서비스와 룰 세트 편집 화면 디버거가 부른다. 호출마다(한 요청에서 여러 번 실행하면
 * {@link #session} 하나에) {@link StoredDefinitionLookup}(빈 아님)과 {@link MdmRuleEngine} 을 만들고 공유 {@link MdmEvaluator} 빈을 넘겨 컴파일
 * 캐시를 같이 쓴다. 판정 시각이 없으면 서비스 시계(KST)로 채운다
 * (엔진은 시계를 읽지 않는다, decisions.md:161).
 *
 * <p>OASIS BPMN 은 {@code camunda:class="ruleSetRunner"} + {@code method=execute} serviceTask 하나로 부른다. 판정 오류는 {@link #run} 에서
 * {@link EngineEvaluationException} 으로 올라가고, {@link #execute} 는 {@link RuleErrorText} 문구(룰이 있으면 앞에 {@code [ruleId] })로 바꾼
 * 업무 예외를 던진다. 저장 데이터 손상(행 조립 실패·FLOW_JSON·AST 읽기 실패, {@link StoredDefinitionException})은 {@link #execute} 에서 MDM026 이다.
 * 받는 노드로 받은 실패는 던지지 않고 {@code RuleSetRunResult.endedBy}·{@code caught} 로 싣는다.
 * {@code @Transactional} 을 붙이지 않는다 — OASIS 파라미터 이름 바인딩이 깨진다(읽기만 한다).
 */
@Service("ruleSetRunner")
public class RuleSetRunner {

    private static final Logger log = LoggerFactory.getLogger(RuleSetRunner.class);

    /** 폐기(DEPRECATED) 룰이 든 세트를 판정할 때 경고 코드. */
    public static final String RULE_DEPRECATED = "RULE_DEPRECATED";

    static final DateTimeFormatter TS = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    /** 저장 전 흐름 기록의 세트 표시 이름(Ruling 10: 호출자가 정한다). */
    static final String UNSAVED = "(저장 전)";

    private final RuleQueries queries;
    private final StoredRuleDefinitions stored;
    private final MdmRuleRepository rules;
    private final MdmRuleSetRepository sets;
    private final RuleSetVersionQueries setVersions;
    private final MdmEvaluator evaluator;
    private final Clock clock;

    public RuleSetRunner(RuleQueries queries, StoredRuleDefinitions stored, MdmRuleRepository rules, MdmRuleSetRepository sets,
                         RuleSetVersionQueries setVersions, MdmEvaluator evaluator, Clock clock) {
        this.queries = queries;
        this.stored = stored;
        this.rules = rules;
        this.sets = sets;
        this.setVersions = setVersions;
        this.evaluator = evaluator;
        this.clock = clock;
    }

    /** 저장된 세트를 판정한다. 판정 오류는 {@link EngineEvaluationException}. */
    public RuleSetResult run(String setId, Map<String, Object> record, Instant evalTs) {
        return engine().evaluateSet(setId, record, ts(evalTs));
    }

    /**
     * 화면이 보낸 흐름 JSON(저장 전 포함)을 기록 실행한다. 흐름·판정 오류로는 던지지 않는다 — 오류는 기록에 담긴다. 흐름 JSON 이 null 이거나 코덱이
     * 읽지 못하면({@link RuleSetFlowJson#parse}) 노드 없는 기록({@code nodes=[]}, {@code finalValues={}})에 {@code SET_CHECK/FLOW_INVALID} 위반 한 건을
     * 담는다. 레코드가 null 이면 {@code REQUIRED_VALUE}. 저장된 룰 정의 자체가 깨진 경우는 기록 대상이 아니라 {@link StoredDefinitionException} 으로
     * 올라간다(P-D9). 판정 시각이 null 이면 서비스 시계.
     */
    public RunTrace trace(String flowJson, Map<String, Object> record, Instant evalTs) {
        return trace(flowJson, record, evalTs, List.of());
    }

    /** 4단계 E4 — 고친 값을 끼워 기록 실행한다. 흐름을 읽지 못한 기록에도 받은 고친 값을 되돌려 준다(비었으면 null). */
    public RunTrace trace(String flowJson, Map<String, Object> record, Instant evalTs, List<RunTrace.TraceEdit> edits) {
        return session().trace(flowJson, record, evalTs, edits);
    }

    /**
     * 한 요청 안에서 기록 실행을 여러 번 하거나(테스트 케이스 일괄 실행) 기록 실행 뒤 폐기 룰 경고를 만들 때 쓰는 실행 묶음. 룰 정의 조회기
     * ({@link StoredDefinitionLookup}) 하나를 같이 써 같은 룰 정의를 다시 읽지 않는다. 판정 시각은 호출마다 따로 정하고, 조회기는 판정 시각마다
     * 그 시각의 버전을 고르므로({@code session()} 은 RELEASED, {@code session(pick)} 은 넘긴 모드를 따른다) 결과는 호출마다 새로 실행한 것과 같다. 요청을 넘겨 들고 있지 않는다(원장을 고치는 요청에서 쓰지 않는다).
     */
    public Session session() {
        return session(RuleVersionPick.RELEASED);
    }

    /** 버전 선택 모드를 정한 실행 묶음(spec 2026-10-06 §4.3) — 디버거·케이스 일괄 실행만 MY_DRAFT 를 넘긴다. 확정 검사·운영은 {@link #session()}. */
    public Session session(RuleVersionPick pick) {
        return new Session(new StoredDefinitionLookup(queries, stored, rules, setVersions, sets, pick));
    }

    /** {@link #session} 이 돌려주는 실행 묶음 — 정의 조회기·엔진과 흐름 JSON 파싱 결과를 같이 쓴다. */
    public final class Session {
        private final StoredDefinitionLookup lookup;
        private final MdmRuleEngine engine;
        private final Map<String, Object> flows = new HashMap<>();             // 흐름 JSON → Parsed 또는 읽지 못한 IllegalArgumentException

        private Session(StoredDefinitionLookup lookup) {
            this.lookup = lookup;
            this.engine = new MdmRuleEngine(evaluator, lookup);
        }

        /** {@link StoredDefinitionLookup#draftRules()}. */
        public Map<String, java.math.BigDecimal> draftRules() {
            return lookup.draftRules();
        }

        /** {@link StoredDefinitionLookup#draftSets()}. */
        public Map<String, MdmRuleSetVer> draftSets() {
            return lookup.draftSets();
        }

        /** {@link RuleSetRunner#trace(String, Map, Instant)} 와 같다. */
        public RunTrace trace(String flowJson, Map<String, Object> record, Instant evalTs) {
            return trace(flowJson, record, evalTs, List.of());
        }

        /** {@link RuleSetRunner#trace(String, Map, Instant, List)} 와 같다. */
        public RunTrace trace(String flowJson, Map<String, Object> record, Instant evalTs, List<RunTrace.TraceEdit> edits) {
            if (record == null) {
                throw new BusinessException(ErrorCode.REQUIRED_VALUE, "레코드는 필수입니다.");
            }
            Instant ts = ts(evalTs);
            List<RunTrace.TraceEdit> echo = edits.isEmpty() ? null : List.copyOf(edits);
            Object known = parsed(flowJson);
            if (known instanceof IllegalArgumentException e) {
                return new RunTrace(UNSAVED, ts, Collections.unmodifiableMap(new LinkedHashMap<>(record)), List.of(), Map.of(),
                        List.of(new Violation(Stage.SET_CHECK, Code.FLOW_INVALID, null, null, null, "흐름을 읽을 수 없다: " + e.getMessage(), List.of())), echo, null);
            }
            Parsed flow = (Parsed) known;
            return run(UNSAVED, flow.def(), flow.parse(), flow.ruleIds(), record, ts, edits);
        }

        /**
         * 정의를 직접 넘기는 기록 실행(D-144 2단계) — 룰 세트 확정 검사가 DRAFT 버전 흐름으로 테스트 케이스를 돌릴 때 쓴다. 룰 버전은 세션 모드를 따른다(확정 검사는 {@link #session()} = RELEASED).
         * {@code label} 은 기록의 세트 표시 이름이다.
         */
        public RunTrace traceDefinition(String label, FlowDefinition def, Map<String, Object> record, Instant evalTs) {
            FlowParse parse = FlowParser.parse(def);
            return run(label, def, parse, RuleSetFlowJson.ruleIds(def, parse), record, ts(evalTs), List.of());
        }

        private RunTrace run(String label, FlowDefinition def, FlowParse parse, List<String> ruleIds, Map<String, Object> record, Instant ts,
                             List<RunTrace.TraceEdit> edits) {
            if (parse.tree() != null) {
                // 엔진은 구조가 올바른 흐름에서만 트리의 룰 정의를 차례로 묻는다 — 그 룰들을 미리 한 번에 읽어 둔다(구조 오류면 묻지 않으니 읽지 않는다).
                lookup.prefetch(parse.tree().ruleIds(), ts);
            }
            return engine.traceSet(new RuleSetDefinition(label, null, null, null, ruleIds, SetStatus.INUSE, def), record, ts, edits);
        }

        /** 흐름의 룰 ID({@link RuleSetFlowJson#ruleIds}). 흐름을 읽지 못하면 {@link IllegalArgumentException}. */
        public List<String> ruleIds(String flowJson) {
            Object known = parsed(flowJson);
            if (known instanceof IllegalArgumentException e) {
                throw e;
            }
            return ((Parsed) known).ruleIds();
        }

        /** {@link RuleSetRunner#deprecatedWarnings(List)} 와 같되 판정 때 읽은 룰 헤더를 다시 읽지 않는다. */
        public List<Map<String, Object>> deprecatedWarnings(List<String> ruleIds) {
            return RuleSetRunner.deprecatedWarnings(ruleIds, lookup.headers(ruleIds));
        }

        /**
         * 흐름 JSON → {@link Parsed}, 코덱이 읽지 못하면 그 {@link IllegalArgumentException}(던지지 않고 돌려준다). 같은 문자열은 한 번만 읽는다.
         * 정의는 불변이다.
         */
        private Object parsed(String flowJson) {
            Object known = flows.get(flowJson);
            if (known == null) {
                FlowDefinition def = null;
                try {
                    def = RuleSetFlowJson.parse(flowJson);
                } catch (IllegalArgumentException e) {
                    known = e;
                }
                if (def != null) {
                    // 구조 파싱은 코덱 바깥 — 예전처럼 여기서 난 예외는 FLOW_INVALID 기록으로 바꾸지 않는다.
                    FlowParse parse = FlowParser.parse(def);
                    known = new Parsed(def, parse, RuleSetFlowJson.ruleIds(def, parse));
                }
                if (flowJson != null) {
                    flows.put(flowJson, known);
                }
            }
            return known;
        }
    }

    /** 읽은 흐름 — 정의, 엔진과 같은 구조 파싱 결과, 룰 ID({@link RuleSetFlowJson#ruleIds}). */
    private record Parsed(FlowDefinition def, FlowParse parse, List<String> ruleIds) {
    }

    /** OASIS serviceTask 입구 — 레코드 JSON·KST 시각 문자열을 받고, 판정 오류를 업무 예외로 바꾼다. */
    public RuleSetRunResult execute(RuleSetRunRequest request) {
        if (request == null || request.getSetId() == null || request.getSetId().isBlank()) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE, "룰 세트 ID 는 필수입니다.");
        }
        Map<String, Object> record = request.getRecordJson() == null || request.getRecordJson().isBlank()
                ? Map.of() : RuleCaseJudge.object(request.getRecordJson());
        if (record == null) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, "레코드 JSON 은 객체여야 합니다: " + request.getRecordJson());
        }
        // 판정 시각을 먼저 정한다 — 위반 문구의 세트 경로도 같은 시각의 세트 버전 흐름으로 읽는다(위반에는 결과가 없다).
        Instant at = ts(request.getEvalTs() == null || request.getEvalTs().isBlank() ? null : parseKst(request.getEvalTs()));
        RuleSetResult r;
        try {
            r = run(request.getSetId(), record, at);
        } catch (EngineEvaluationException e) {
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, e.violations().stream()
                    .map(v -> violationText(pathText(request.getSetId(), v.setPath(), id -> flowAt(id, at)), v, userText(v)))
                    .collect(Collectors.joining("; ")));
        } catch (StoredDefinitionException e) {
            // 저장된 행·FLOW_JSON(코덱)·AST(조립기)를 읽지 못함 — 데이터 손상(P-D9). 엔진 안의 IAE·ISE 는 여기서 잡지 않는다.
            throw MdmErrors.of(MdmErrorCode.STORED_DEFINITION_CORRUPT, "룰 세트 " + request.getSetId() + " 의 저장된 정의를 읽을 수 없어 판정하지 않습니다 — "
                    + e.getMessage(), List.of());
        }
        RuleSetRunResult out = result(r);
        out.setWarnings(warnings(request.getSetId(), r));
        return out;
    }

    /**
     * 엔진 결과 → 응답(경고 빼고). 경로 맵 {@code {nodeId, kind, chosenEdgeId, stepIndex, callIndex}}, 부른 세트 {@code calls}
     * {@code {nodeId, setId, endedBy}}(이 세트의 SET 노드만, 실행 순서 — 손주는 {@code calls} 에 없고 하위 결과 안에 있다), 받은 exception
     * {@code caught} 맵 끝에 {@code setPath}(하위 세트 spec §4.3·§8). 값이 null 인 칸도 키를 둔다.
     */
    static RuleSetRunResult result(RuleSetResult r) {
        RuleSetRunResult out = new RuleSetRunResult();
        out.setSetId(r.setId());
        out.setEvalTs(LocalDateTime.ofInstant(r.evalTs(), MdmClockConfig.KST).format(TS));
        out.setFinalValues(new LinkedHashMap<>(r.finalValues()));
        out.setPath(r.path().stream().map(p -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("nodeId", p.nodeId());
            m.put("kind", p.kind().name());
            m.put("chosenEdgeId", p.chosenEdgeId());
            m.put("stepIndex", p.stepIndex());
            m.put("callIndex", p.callIndex());
            return m;
        }).toList());
        out.setCalls(r.calls().stream().map(c -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("nodeId", c.nodeId());
            m.put("setId", c.setId());
            m.put("endedBy", c.result().endedBy());
            return m;
        }).toList());
        out.setEndedBy(r.endedBy());
        out.setCaught(r.caught().stream().map(c -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("ruleNodeId", c.ruleNodeId());
            m.put("ruleId", c.ruleId());
            m.put("catchNodeId", c.catchNodeId());
            m.put("kind", c.kind().name());
            m.put("code", c.code());
            m.put("message", c.message());
            m.put("setPath", List.copyOf(c.setPath()));
            return m;
        }).toList());
        return out;
    }

    /**
     * 응답 경고 — 폐기 룰 경고(판정에 쓴 세트 버전 흐름에서 룰 ID 가 처음 나온 순서) 다음에 엔진 경고({@link #engineWarnings}).
     * 폐기 룰이라도 판정은 막지 않는다(효력 시각이 없어 과거 시각 재판정까지 깨지므로). 룰 헤더는 한 번에 읽는다. 폐기 룰 경고는 최상위 세트의 룰
     * 다음에 부른 하위 세트({@code calls}, 손주까지 깊이 우선)의 판정 시각 버전 룰을 본다(srv:6 E1 조정 기본안). 같은 룰은 한 번만.
     */
    private List<Map<String, Object>> warnings(String setId, RuleSetResult r) {
        LocalDateTime at = LocalDateTime.ofInstant(r.evalTs(), MdmClockConfig.KST);
        List<String> ids = new ArrayList<>();
        collectRuleIds(setId, r, at, new HashMap<>(), ids);
        List<Map<String, Object>> out = new ArrayList<>(deprecatedWarnings(ids.stream().distinct().toList()));
        if (!out.isEmpty()) {
            log.warn("폐기된 룰이 든 세트를 판정했다 setId={} ruleIds={}", setId, out.stream().map(w -> w.get("ruleId")).toList());
        }
        for (EngineWarning w : engineWarnings(r)) {
            out.add(warning(w.code().name(), w.ruleId(), w.message()));
        }
        return out;
    }

    /** 이 세트의 판정 시각 버전 룰 ID 를 더하고, 부른 하위 세트 결과마다({@code calls} 순서) 재귀한다. 세트 버전 목록은 세트마다 한 번 읽는다. */
    private void collectRuleIds(String setId, RuleSetResult r, LocalDateTime at, Map<String, List<String>> bySet, List<String> out) {
        out.addAll(bySet.computeIfAbsent(setId,
                id -> RuleVersions.currentReleased(setVersions.versions(id), at).map(RuleSetRunner::ruleIdsOf).orElse(List.of())));
        for (RuleSetResult.SetCall c : r.calls()) {
            collectRuleIds(c.setId(), c.result(), at, bySet, out);
        }
    }

    /**
     * 엔진 경고 — 세트 경고, 이어서 실행한 룰의 경고(실행 순서), 이어서 부른 하위 세트 결과마다({@code calls} 순서) 같은 순서를 재귀로(하위 세트 spec §8).
     */
    static List<EngineWarning> engineWarnings(RuleSetResult r) {
        List<EngineWarning> out = new ArrayList<>();
        collectWarnings(r, out);
        return out;
    }

    private static void collectWarnings(RuleSetResult r, List<EngineWarning> out) {
        out.addAll(r.warnings());
        r.steps().forEach(s -> out.addAll(s.warnings()));
        r.calls().forEach(c -> collectWarnings(c.result(), out));
    }

    /** 위반 한 건의 응답 문구 — 세트 경로({@link #pathText}) + 룰이 있으면 {@code [ruleId] } + 사용자 문구. */
    static String violationText(String pathText, Violation v, String userText) {
        return RuleErrorText.withSetPath(pathText, (v.ruleId() == null ? "" : "[" + v.ruleId() + "] ") + userText);
    }

    /**
     * 위반의 {@code setPath} → {@code "세트 {최상위} › {label 또는 세트 ID}({노드 ID}) › …"}(하위 세트 spec §4.1). 경로가 비면 "". 단계마다 그 세트의
     * 흐름({@code flows}: 세트 ID → 흐름, 모르면 null)에서 노드를 찾아 label(비었으면 세트 ID)을 쓰고 그 노드의 세트로 내려간다. 흐름·노드를 못 찾으면
     * 그 단계부터는 노드 ID 만 쓴다.
     */
    static String pathText(String setId, List<String> setPath, Function<String, FlowDefinition> flows) {
        if (setPath == null || setPath.isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder("세트 ").append(setId).append(" › ");
        String cur = setId;
        for (String nodeId : setPath) {
            FlowDefinition flow = cur == null ? null : flowOrNull(flows, cur);
            FlowNode n = flow == null ? null : flow.nodes().stream().filter(x -> nodeId.equals(x.id())).findFirst().orElse(null);
            String label = n == null ? null : n.label() != null && !n.label().isBlank() ? n.label() : n.setId();
            sb.append(label == null ? nodeId : label + "(" + nodeId + ")").append(" › ");
            cur = n == null ? null : n.setId();
        }
        return sb.toString();
    }

    /** 문구 만들기 중 흐름 조회가 어떤 런타임 예외로 실패해도 원래 위반을 가리지 않게 null(그 단계부터 노드 ID 만)로 본다. */
    private static FlowDefinition flowOrNull(Function<String, FlowDefinition> flows, String setId) {
        try {
            return flows.apply(setId);
        } catch (RuntimeException e) {
            log.warn("위반 문구의 세트 경로를 읽지 못했다 setId={}: {}", setId, e.toString());
            return null;
        }
    }

    /**
     * 판정 시각에 적용되는 세트 버전의 흐름(위반 문구의 세트 경로용). 버전이 없거나 저장값을 읽지 못하면 null — 문구만 만들므로 어떤 런타임 예외
     * (DB 접근 실패 포함)도 던지지 않는다. 던지면 원래 판정 위반 대신 그 예외가 응답으로 나간다.
     */
    FlowDefinition flowAt(String setId, Instant at) {
        LocalDateTime t = LocalDateTime.ofInstant(at, MdmClockConfig.KST);
        try {
            return RuleVersions.currentReleased(setVersions.versions(setId), t).map(RuleSetVersionQueries::flow).orElse(null);
        } catch (RuntimeException e) {
            return null;
        }
    }

    /**
     * 위반 한 건의 사용자 문구({@link RuleErrorText}). {@code SET_NOT_FOUND} 는 세트가 아예 없는 경우와 판정 시각에 적용되는 RELEASED 버전이 없는
     * 경우(D-144 2단계)를 세트 원장으로 가른다(스펙 §8).
     */
    private String userText(Violation v) {
        if (v.code() == Code.SET_NOT_FOUND) {
            String id = RuleErrorText.missingSetId(v.message());
            if (id != null && !setExists(id)) {
                return RuleErrorText.setAbsent(id);
            }
        }
        return RuleErrorText.describe(v.stage().name(), v.code().name(), v.rowId(), v.name(), v.message());
    }

    /** 세트 원장에 있는가 — 문구 만들기용이라 조회가 실패하면 있다고 보고(엔진 원문 문구를 쓴다) 던지지 않는다. */
    private boolean setExists(String id) {
        try {
            return sets.existsById(id);
        } catch (RuntimeException e) {
            return true;
        }
    }

    /** 룰 헤더를 한 번에 읽어 {@link #deprecatedWarnings(List, Map)} 를 만든다(저장 세트 {@link #execute}·저장 전 흐름 기록 실행이 같이 쓴다). */
    public List<Map<String, Object>> deprecatedWarnings(List<String> ruleIds) {
        Map<String, MdmRule> byId = new LinkedHashMap<>();
        rules.findAllById(ruleIds).forEach(x -> byId.put(x.getMaruRuleId(), x));
        return deprecatedWarnings(ruleIds, byId);
    }

    /**
     * 폐기 룰 경고(D-110, P5) — 룰 ID 가 흐름에서 처음 나온 순서대로, 상태가 DEPRECATED 인 룰마다 {@code RULE_DEPRECATED} 한 건. 같은 ID 가 두 번
     * 있어도 한 건이다. 탄 갈래와 무관하다.
     */
    public static List<Map<String, Object>> deprecatedWarnings(List<String> ruleIds, Map<String, MdmRule> byId) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (String id : ruleIds.stream().distinct().toList()) {
            MdmRule rule = byId.get(id);
            if (rule != null && "DEPRECATED".equals(rule.getStatus())) {
                out.add(warning(RULE_DEPRECATED, id, id + "는 폐기된 룰이지만 판정 시각에 유효한 RELEASED 버전으로 판정했다"));
            }
        }
        return out;
    }

    /** 응답 경고 한 건 {@code {code, ruleId, message}}(D-110 모양). */
    public static Map<String, Object> warning(String code, String ruleId, String message) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("code", code);
        m.put("ruleId", ruleId);
        m.put("message", message);
        return m;
    }

    private static List<String> ruleIdsOf(MdmRuleSetVer s) {
        if (s.getFlowJson() != null) {
            return RuleSetFlowJson.ruleIds(RuleSetFlowJson.parse(s.getFlowJson()));
        }
        return DomainJson.readList(s.getRuleIds()).stream().map(String::valueOf).distinct().toList();
    }

    private MdmRuleEngine engine() {
        return new MdmRuleEngine(evaluator, new StoredDefinitionLookup(queries, stored, rules, setVersions, sets));
    }

    private Instant ts(Instant evalTs) {
        return (evalTs == null ? clock.instant() : evalTs).truncatedTo(ChronoUnit.SECONDS);
    }

    /** KST {@code yyyy-MM-dd HH:mm:ss} → 시각. 형식 오류는 INVALID_VALUE. */
    public static Instant parseKst(String text) {
        try {
            return LocalDateTime.parse(text, TS).atZone(MdmClockConfig.KST).toInstant();
        } catch (DateTimeParseException e) {
            throw new BusinessException(ErrorCode.INVALID_VALUE, "판정 시각은 yyyy-MM-dd HH:mm:ss 여야 합니다: " + text);
        }
    }
}
