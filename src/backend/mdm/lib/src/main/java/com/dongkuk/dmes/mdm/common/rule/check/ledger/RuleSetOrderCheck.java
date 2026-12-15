package com.dongkuk.dmes.mdm.common.rule.check.ledger;

import com.dongkuk.dmes.mdm.common.rule.RuleCellsCodec;
import com.dongkuk.dmes.mdm.common.rule.RuleQueries;
import com.dongkuk.dmes.mdm.common.rule.RuleSetPathState;
import com.dongkuk.dmes.mdm.common.rule.RuleSetPathState.At;
import com.dongkuk.dmes.mdm.common.rule.RuleSetPathState.SetOut;
import com.dongkuk.dmes.mdm.common.rule.RuleSetVersionQueries;
import com.dongkuk.dmes.mdm.common.rule.RuleVersions;
import com.dongkuk.dmes.mdm.common.rule.SetCallIo;
import com.dongkuk.dmes.mdm.common.rule.SetCallIoReader;
import com.dongkuk.dmes.mdm.common.rule.check.RuleCheckReport;
import com.dongkuk.dmes.mdm.common.rule.check.RuleDefinitionReads;
import com.dongkuk.dmes.mdm.common.rule.check.RuleDefinitionReads.Names;
import com.dongkuk.dmes.mdm.common.rule.check.RuleSaveCheck;
import com.dongkuk.dmes.mdm.common.rule.check.RuleSaveContext;
import com.dongkuk.dmes.mdm.common.rule.check.RuleSaveIssueCode;
import com.dongkuk.dmes.mdm.common.rule.check.RuleSaveTarget;
import com.dongkuk.dmes.mdm.common.version.VersionNumbers;
import com.dongkuk.dmes.mdm.entity.MdmRuleSet;
import com.dongkuk.dmes.mdm.entity.MdmRuleSetVer;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import com.dongkuk.dmes.mdm.engine.flow.Block;
import com.dongkuk.dmes.mdm.engine.flow.FlowParse;
import com.dongkuk.dmes.mdm.engine.flow.FlowParser;
import com.dongkuk.dmes.mdm.engine.flow.FlowTree;
import com.dongkuk.dmes.mdm.engine.flow.FlowTree.Relation;
import com.dongkuk.dmes.mdm.engine.flow.Guarded;
import com.dongkuk.dmes.mdm.engine.flow.RuleStep;
import com.dongkuk.dmes.mdm.engine.flow.Seq;
import com.dongkuk.dmes.mdm.engine.flow.Split;
import com.dongkuk.dmes.mdm.engine.spi.DefinitionLookup.FlowDefinition;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/**
 * 룰 세트 순서(06:327, TSK-08-04 design §6.4, D-144 2단계). 이 룰을 담은 세트(폐기 아님)의 RELEASED 버전 가운데 기준 시각(룰 확정의
 * apply_from, 저장이면 지금 — {@link RuleSaveContext#referenceTime()}) 이후 유효한 것마다 흐름(FLOW_JSON, 없으면 RULE_IDS 한 줄 흐름)을 만들고,
 * 이 룰과 다른 룰의 노드 관계({@code FlowTree.relation})로 판정한다. 세트 DRAFT 는 세트 확정 때 검사한다(세트 확정 검사 3). 이슈 문구 머리는
 * {@code "세트 {세트ID} v1.000: "} 이고, 같은 (세트, 버전)의 같은 이슈는 한 번만 낸다. 이 룰은 저장하려는 정의, 나머지 룰은 최신 RELEASED
 * 버전으로 읽는 이름·만드는 이름({@link RuleDefinitionReads})을 견준다. RELEASED 가 없는 룰은 건너뛴다. 구조 오류가 있는 흐름도 건너뛴다
 * (세트 저장 검사가 막는다). 규칙표는 계획 Task 9: SET_CYCLE·SET_ORDER·SET_PAR_SIBLING·SET_IF_SIBLING(ERROR), SET_DUP_RESULT(WARNING).
 *
 * <p>형제 읽기(SET_IF_SIBLING·SET_PAR_SIBLING 의 읽기 판정)는 2단계 계획 P4 로 노드 쌍 단위다 — 세트 저장 검사와 같은 경로 상태
 * ({@link RuleSetPathState#before})로, 읽는 노드 직전 경로에서 이미 정의됐을 수 있는 이름(defined·maybe)은 형제가 만들어도 문제 삼지 않는다. 하위
 * 세트를 부르는 SET 노드는 기준 시각의 그 세트 겉모양({@link SetCallIoReader#read}) 출력을 경로 상태에 더한다(srv:6).
 *
 * <p>받는 룰과 그 처리 갈래 안(중첩 포함) 룰은 EXCLUSIVE 로 본다(받는 노드 spec §5 — 실패한 룰의 결과는 정의되지 않은 것으로 보고, 처리 갈래가 같은
 * 결과 변수를 쓰는 것은 정상이다). {@code FlowTree.relation} 은 이 쌍을 BEFORE·AFTER 로 내므로 {@link #guardedPairs} 로 덮는다.
 */
@Component
@Order(1)
public class RuleSetOrderCheck implements RuleSaveCheck {

    private final RuleQueries queries;
    private final RuleSetVersionQueries setVersions;
    private final Clock clock;
    private final SetCallIoReader callReader;

    public RuleSetOrderCheck(RuleQueries queries, RuleSetVersionQueries setVersions, Clock clock, SetCallIoReader callReader) {
        this.queries = queries;
        this.setVersions = setVersions;
        this.clock = clock;
        this.callReader = callReader;
    }

    @Override
    public Set<RuleSaveTarget> targets() {
        return EnumSet.of(RuleSaveTarget.TABLE, RuleSaveTarget.COLUMNS, RuleSaveTarget.STORED);
    }

    /**
     * P4 대조용 — 형제 읽기 판정 한 건(세트의 me 노드·other 노드 쌍, 관계는 EXCLUSIVE 또는 PARALLEL). {@code meReads} = me 노드가 읽고 other 가 만들며
     * {@code before(meNode)} 의 defined·maybe 에 없는 이름, {@code otherReads} = other 노드가 읽고 me 가 만들며 {@code before(otherNode)} 에 없는 이름.
     * 둘 다 비면 적지 않는다. {@link #check} 의 SET_IF_SIBLING·SET_PAR_SIBLING(읽기)은 이 쌍들을 룰 쌍마다 합친 것이다.
     */
    public record SiblingRead(String setId, Relation relation, String meNode, String otherRuleId, String otherNode, Set<String> meReads,
                              Set<String> otherReads) {
    }

    @Override
    public List<Map<String, Object>> check(RuleSaveContext ctx) {
        return run(ctx).issues();
    }

    /** P4 대조용 — {@link #check} 와 같은 경로로 계산한 노드 쌍 형제 읽기 판정(세트 ID 순, 세트 안에서는 룰 목록·깊이 우선 순). */
    public List<SiblingRead> siblingReads(RuleSaveContext ctx) {
        return run(ctx).siblings();
    }

    private record Run(List<Map<String, Object>> issues, List<SiblingRead> siblings) {
    }

    private Run run(RuleSaveContext ctx) {
        List<Map<String, Object>> out = new ArrayList<>();
        List<SiblingRead> siblings = new ArrayList<>();
        Names self = RuleDefinitionReads.of(ctx.rawVars(), LedgerCells.rowCells(ctx.rows()));
        String me = ctx.ruleId();
        LocalDateTime at = ctx.referenceTime() != null ? ctx.referenceTime() : LocalDateTime.now(clock).truncatedTo(ChronoUnit.SECONDS);
        // 첫 확정 뒤 저장 CREATED 로 남은 세트도 운영에 쓰이므로 "폐기 아님" 이면 본다(이전의 INUSE 조건을 넓힌다).
        List<MdmRuleSet> parents = queries.allSets().stream().filter(set -> !"DEPRECATED".equals(set.getStatus())).toList();
        Map<String, List<MdmRuleSetVer>> byId = setVersions.versionsOf(parents.stream().map(MdmRuleSet::getMaruRuleSetId).toList());
        Set<Map<String, Object>> seen = new LinkedHashSet<>();
        for (MdmRuleSet set : parents) {
            for (MdmRuleSetVer v : RuleVersions.releasedValidFrom(byId.get(set.getMaruRuleSetId()), at)) {
                List<String> members = RuleSetVersionQueries.members(v);
                if (members.contains(me)) {
                    checkVersion(set.getMaruRuleSetId(), v, members, me, self, at, out, seen, siblings);
                }
            }
        }
        return new Run(out, siblings);
    }

    /** 세트 버전 하나의 흐름으로 판정한다. 문구 머리는 세트 ID·버전, 형제 읽기 쌍에는 세트 ID 만 적는다. */
    private void checkVersion(String setId, MdmRuleSetVer v, List<String> members, String me, Names self, LocalDateTime at,
            List<Map<String, Object>> out, Set<Map<String, Object>> seen, List<SiblingRead> siblings) {
        FlowTree tree = tree(v);
        if (tree == null) {
            return;
        }
        String s = setId + " " + VersionNumbers.label(v.getVer());
        Map<String, BigDecimal> released = queries.latestReleasedVers(members);
        Map<String, Names> others = new LinkedHashMap<>();
        for (String other : members) {
            if (other.equals(me) || !released.containsKey(other)) {
                continue;
            }
            BigDecimal ver = released.get(other);
            others.put(other, RuleDefinitionReads.of(queries.vars(other, ver),
                    queries.rows(other, ver).stream().map(r -> RuleCellsCodec.parse(r.getCells())).toList()));
        }
        // P4 — 노드마다 직전 경로 상태. me 는 저장하려는 정의, 다른 룰은 최신 RELEASED(없으면 만드는 이름 없음). SET 노드는 기준 시각의 하위 세트
        // 겉모양 출력(always 는 defined, always=false 는 maybe — 하위 세트 spec §2, srv:5 넘김 1). SET 노드가 없으면 원장을 읽지 않는다.
        Map<String, SetCallIo> calls = callReader.read(tree.setIds(), at);
        Map<String, At> before = RuleSetPathState.before(tree, id -> id.equals(me) ? self.produces()
                : others.containsKey(id) ? others.get(id).produces() : Set.of(), id -> SetOut.of(calls.get(id)));
        Set<NodePair> guarded = guardedPairs(tree);
        for (Map.Entry<String, Names> e : others.entrySet()) {
            String other = e.getKey();
            Names o = e.getValue();
            Set<String> readsOther = common(self.reads(), o.produces());
            Set<String> readByOther = common(self.produces(), o.reads());
            Set<String> dup = common(self.produces(), o.produces());
            Set<Relation> rels = relations(tree, guarded, me, other);
            boolean seq = rels.contains(Relation.BEFORE) || rels.contains(Relation.AFTER);
            if (!readsOther.isEmpty() && !readByOther.isEmpty() && seq) {
                emit(out, seen, error(RuleSaveIssueCode.SET_CYCLE, "세트 " + s + ": " + me + "와(과) " + other + "가 서로의 결과를 읽는다(" + me + " ← "
                        + readsOther + ", " + other + " ← " + readByOther + ") — 순서로 풀리지 않는 순환이다"));
            } else if (!readsOther.isEmpty() && rels.contains(Relation.BEFORE)) {
                emit(out, seen, error(RuleSaveIssueCode.SET_ORDER, "세트 " + s + ": " + me + "이(가) 뒤에 있는 " + other + "의 결과 " + readsOther
                        + "를 읽는다. " + other + "를 앞으로 옮긴다"));
            } else if (!readByOther.isEmpty() && rels.contains(Relation.AFTER)) {
                emit(out, seen, error(RuleSaveIssueCode.SET_ORDER, "세트 " + s + ": 앞에 있는 " + other + "이(가) 이 룰의 결과 " + readByOther
                        + "를 읽는다. 이 룰을 " + other + " 앞으로 옮긴다"));
            }
            // P4 — 형제 읽기는 노드 쌍 단위로, 읽는 노드 직전 경로에서 이미 정의됐을 수 있는 이름을 뺀다.
            List<SiblingRead> pairs = siblingPairs(setId, tree, guarded, before, me, other, readsOther, readByOther);
            siblings.addAll(pairs);
            Set<String> parMe = filtered(readsOther, pairs, Relation.PARALLEL, true);
            Set<String> parOther = filtered(readByOther, pairs, Relation.PARALLEL, false);
            if (!parMe.isEmpty() || !parOther.isEmpty()) {
                emit(out, seen, error(RuleSaveIssueCode.SET_PAR_SIBLING, "세트 " + s + ": " + me + "와(과) " + other
                        + "가 병렬 형제 갈래에서 서로의 결과를 읽는다(" + me + " ← " + parMe + ", " + other + " ← " + parOther
                        + ") — 병렬 갈래끼리는 결과를 읽을 수 없다"));
            }
            Set<String> ifMe = filtered(readsOther, pairs, Relation.EXCLUSIVE, true);
            Set<String> ifOther = filtered(readByOther, pairs, Relation.EXCLUSIVE, false);
            if (!ifMe.isEmpty() || !ifOther.isEmpty()) {
                emit(out, seen, error(RuleSaveIssueCode.SET_IF_SIBLING, "세트 " + s + ": " + me + "와(과) " + other
                        + "가 같은 IF 의 다른 갈래에 있는데 한쪽이 다른 쪽 결과를 읽는다(" + me + " ← " + ifMe + ", " + other + " ← "
                        + ifOther + ") — 그 갈래를 타면 값이 없다"));
            }
            if (!dup.isEmpty() && rels.contains(Relation.PARALLEL)) {
                emit(out, seen, error(RuleSaveIssueCode.SET_PAR_SIBLING, "세트 " + s + ": 병렬 형제 갈래의 " + other + "도 결과 " + dup + "를 대입한다"));
            } else if (!dup.isEmpty() && seq) {
                emit(out, seen, RuleCheckReport.issue(RuleSaveIssueCode.SET_DUP_RESULT.name(), RuleCheckReport.WARNING, List.of(), null,
                        "세트 " + s + ": " + other + "도 결과 " + dup + "를 대입한다"));
            }
        }
    }

    /**
     * P4 — me 노드 a·other 노드 b 가 EXCLUSIVE·PARALLEL 인 쌍마다: a 가 읽는 이름(readsOther) 가운데 {@code before(a)} 에 없는 것, b 가 읽는 이름
     * (readByOther) 가운데 {@code before(b)} 에 없는 것.
     */
    private static List<SiblingRead> siblingPairs(String setId, FlowTree tree, Set<NodePair> guarded, Map<String, At> before, String me,
            String other, Set<String> readsOther, Set<String> readByOther) {
        List<SiblingRead> out = new ArrayList<>();
        if (readsOther.isEmpty() && readByOther.isEmpty()) {
            return out;
        }
        for (RuleStep a : tree.ruleSteps()) {
            if (!a.ruleId().equals(me)) {
                continue;
            }
            for (RuleStep b : tree.ruleSteps()) {
                if (!b.ruleId().equals(other)) {
                    continue;
                }
                Relation rel = relation(tree, guarded, a.nodeId(), b.nodeId());
                if (rel != Relation.EXCLUSIVE && rel != Relation.PARALLEL) {
                    continue;
                }
                Set<String> meReads = unseen(readsOther, before.get(a.nodeId()));
                Set<String> otherReads = unseen(readByOther, before.get(b.nodeId()));
                if (!meReads.isEmpty() || !otherReads.isEmpty()) {
                    out.add(new SiblingRead(setId, rel, a.nodeId(), other, b.nodeId(), meReads, otherReads));
                }
            }
        }
        return out;
    }

    /** 같은 (세트, 버전)의 같은 이슈는 한 번 — 문구 머리에 세트 ID·버전이 들어 있어 맵이 같으면 같은 이슈다. */
    private static void emit(List<Map<String, Object>> out, Set<Map<String, Object>> seen, Map<String, Object> issue) {
        if (seen.add(issue)) {
            out.add(issue);
        }
    }

    /** names 가운데 그 지점 경로에서 아직 정의되지 않은(defined·maybe 어디에도 없는) 이름(순서 유지). */
    private static Set<String> unseen(Set<String> names, At at) {
        Set<String> out = new LinkedHashSet<>();
        for (String n : names) {
            if (!at.seen(n)) {
                out.add(n);
            }
        }
        return Collections.unmodifiableSet(out);
    }

    /** names(순서 유지) 가운데 관계가 rel 인 쌍 어느 하나에서 걸러지고 남은 이름 — mine 이면 meReads, 아니면 otherReads 기준. */
    private static Set<String> filtered(Set<String> names, List<SiblingRead> pairs, Relation rel, boolean mine) {
        Set<String> out = new LinkedHashSet<>();
        for (String n : names) {
            if (pairs.stream().anyMatch(p -> p.relation() == rel && (mine ? p.meReads() : p.otherReads()).contains(n))) {
                out.add(n);
            }
        }
        return out;
    }

    /** 버전의 흐름 트리({@link RuleSetVersionQueries#flow} — FLOW_JSON 이 없으면 RULE_IDS 한 줄 흐름). 형식·구조 오류면 null(건너뛴다). */
    private static FlowTree tree(MdmRuleSetVer v) {
        FlowDefinition flow;
        try {
            flow = RuleSetVersionQueries.flow(v);
        } catch (IllegalArgumentException e) {
            return null;
        }
        FlowParse p = FlowParser.parse(flow);
        return p.issues().isEmpty() ? p.tree() : null;
    }

    /** me 의 모든 노드 × other 의 모든 노드 관계(relation(meNode, otherNode)). */
    private static Set<Relation> relations(FlowTree tree, Set<NodePair> guarded, String me, String other) {
        Set<Relation> out = EnumSet.noneOf(Relation.class);
        for (RuleStep a : tree.ruleSteps()) {
            if (!a.ruleId().equals(me)) {
                continue;
            }
            for (RuleStep b : tree.ruleSteps()) {
                if (b.ruleId().equals(other)) {
                    out.add(relation(tree, guarded, a.nodeId(), b.nodeId()));
                }
            }
        }
        return out;
    }

    /** 받는 룰 노드와 그 처리 갈래 안 룰 노드 한 쌍(순서 없음). */
    private record NodePair(String guarded, String handler) {
    }

    /** 두 노드 관계 — 받는 룰과 그 처리 갈래 안 룰이면 EXCLUSIVE, 그 밖은 {@code FlowTree.relation}. */
    private static Relation relation(FlowTree tree, Set<NodePair> guarded, String a, String b) {
        if (guarded.contains(new NodePair(a, b)) || guarded.contains(new NodePair(b, a))) {
            return Relation.EXCLUSIVE;
        }
        return tree.relation(a, b);
    }

    /** 흐름의 모든 받는 룰마다 (받는 룰 노드, 처리 갈래 안 룰 노드 — 처리 갈래 안의 IF·병렬·중첩 받는 룰 포함) 쌍. 끝내는 처리 갈래도 넣는다. */
    private static Set<NodePair> guardedPairs(FlowTree tree) {
        Set<NodePair> out = new LinkedHashSet<>();
        collectPairs(tree.root(), out);
        return out;
    }

    private static void collectPairs(Block b, Set<NodePair> out) {
        if (b instanceof Seq q) {
            q.items().forEach(i -> collectPairs(i, out));
        } else if (b instanceof Split sp) {
            sp.branches().forEach(br -> collectPairs(br.body(), out));
        } else if (b instanceof Guarded g) {
            collectPairs(g.normal(), out);
            for (Guarded.Handler h : g.handlers()) {
                if (g.step() instanceof RuleStep) {
                    List<String> inside = new ArrayList<>();
                    ruleNodes(h.body(), inside);
                    inside.forEach(id -> out.add(new NodePair(g.nodeId(), id)));
                }
                collectPairs(h.body(), out);
            }
        }
    }

    /** 블록 안의 모든 RULE 노드 ID(받는 룰·그 정상·처리 갈래 포함). */
    private static void ruleNodes(Block b, List<String> out) {
        if (b instanceof RuleStep r) {
            out.add(r.nodeId());
        } else if (b instanceof Seq q) {
            q.items().forEach(i -> ruleNodes(i, out));
        } else if (b instanceof Split sp) {
            sp.branches().forEach(br -> ruleNodes(br.body(), out));
        } else if (b instanceof Guarded g) {
            if (g.step() instanceof RuleStep) {
                out.add(g.nodeId());
            }
            ruleNodes(g.normal(), out);
            g.handlers().forEach(h -> ruleNodes(h.body(), out));
        }
    }

    private static Map<String, Object> error(RuleSaveIssueCode code, String message) {
        return RuleCheckReport.issue(code.name(), RuleCheckReport.ERROR, List.of(), null, message);
    }

    private static Set<String> common(Set<String> a, Set<String> b) {
        Set<String> out = new LinkedHashSet<>(a);
        out.retainAll(b);
        return out;
    }
}
