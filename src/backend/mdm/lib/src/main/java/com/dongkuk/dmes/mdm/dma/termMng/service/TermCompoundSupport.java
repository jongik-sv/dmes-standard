package com.dongkuk.dmes.mdm.dma.termMng.service;

import static com.dongkuk.dmes.mdm.common.support.MdmStrings.trimToNull;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.cactus.common.ErrorCode;
import com.dongkuk.dmes.mdm.common.naming.NamingRules;
import com.dongkuk.dmes.mdm.common.support.MdmTextLimits;
import com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer;
import com.dongkuk.dmes.mdm.dma.naming.NameComposition;
import com.dongkuk.dmes.mdm.dma.naming.NameToken;
import com.dongkuk.dmes.mdm.dma.naming.TermCandidate;
import com.dongkuk.dmes.mdm.dma.naming.TermDictionary;
import com.dongkuk.dmes.mdm.dma.naming.TermEntry;
import com.dongkuk.dmes.mdm.dma.naming.TokenStatus;
import com.dongkuk.dmes.mdm.dma.support.TermDictionaryLoader;
import com.dongkuk.dmes.mdm.entity.MdmColumn;
import com.dongkuk.dmes.mdm.entity.MdmTerm;
import com.dongkuk.dmes.mdm.repository.MdmColumnRepository;
import com.dongkuk.dmes.mdm.repository.MdmTermRepository;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 합성어(D-172) 규칙 — 용어 관리 서비스가 쓴다. 합성어는 구성 용어 ID 목록({@code PART_TERM_IDS})을 가진 용어이고, 영문 약어는 구성 용어
 * 약어를 {@code _} 로 이은 값이다(결정 10).
 *
 * <ul>
 *   <li>{@link #check} — 구성 검사: 2개 이상, 있는 용어, 자기 자신·순환 금지(결정 12), 약어 있음, 같은 구성 합성어(결정 17).</li>
 *   <li>{@link #cascade} — 약어가 바뀐 용어를 쓰는 합성어의 새 약어(결정 14, 다른 합성어를 거친 것까지).</li>
 *   <li>{@link #impact} — 확인 목록: 함께 바뀌는 합성어 + 이 용어들을 쓰는 컬럼(물리명은 그대로 둔다).</li>
 *   <li>{@link #info} — 화면 확인(compare): 이름·옛 약어로 찾은 구성 후보(결정 16)와 지금 구성의 자동 약어·문제.</li>
 *   <li>{@link #assertNotPart} — 합성어에 쓰이는 용어는 삭제 거부(결정 15).</li>
 * </ul>
 */
final class TermCompoundSupport {

    /** 영향 목록에 보일 컬럼 최대 건수 — 나머지는 건수만. */
    static final int MAX_IMPACT_COLUMNS = 200;
    /** 삭제 거부 문장에 이름을 보일 합성어 최대 건수. */
    private static final int MAX_NAMES = 5;
    /** Oracle IN 목록 상한. */
    private static final int IN_CHUNK = 1000;

    private final MdmTermRepository termRepository;
    /** 없으면(단위 시험) 컬럼 영향은 비어 있다. */
    private final MdmColumnRepository columnRepository;

    TermCompoundSupport(MdmTermRepository termRepository, MdmColumnRepository columnRepository) {
        this.termRepository = termRepository;
        this.columnRepository = columnRepository;
    }

    /** 구성 검사 결과. {@code problems} 가 비어 있고 {@code sameCompound} 가 없어야 저장할 수 있다. */
    record Check(List<MdmTerm> parts, String derivedAbbr, MdmTerm sameCompound, List<String> problems) {
    }

    /** 약어 연쇄 한 건 — 합성어 {@code term} 의 약어가 {@code oldAbbr} 에서 {@code newAbbr} 로 바뀐다. */
    record Cascade(MdmTerm term, String oldAbbr, String newAbbr) {
    }

    CompoundTermGraph graph() {
        return CompoundTermGraph.of(termRepository.findByPartTermIdsIsNotNull());
    }

    Check check(Long selfId, List<Long> partIds, CompoundTermGraph graph) {
        List<String> problems = new ArrayList<>();
        if (partIds.size() < 2) {
            problems.add("구성 용어는 2개 이상이어야 합니다.");
        }
        if (selfId != null && partIds.contains(selfId)) {
            problems.add("자기 자신을 구성 용어로 넣을 수 없습니다.");
        }
        Map<Long, MdmTerm> byId = findByIds(new LinkedHashSet<>(partIds));
        List<MdmTerm> parts = new ArrayList<>();
        for (Long id : partIds) {
            MdmTerm t = byId.get(id);
            if (t == null) {
                problems.add("구성 용어를 찾을 수 없습니다(ID " + id + ").");
            } else {
                parts.add(t);
            }
        }
        if (selfId != null) {
            Set<Long> reported = new HashSet<>();
            for (MdmTerm p : parts) {
                if (!p.getTermId().equals(selfId) && graph.reaches(p.getTermId(), selfId) && reported.add(p.getTermId())) {
                    problems.add("「" + p.getTermName() + "」은(는) 이미 이 용어를 구성 용어로 사용합니다. 서로를 구성 용어로 넣을 수 없습니다.");
                }
            }
        }
        for (MdmTerm p : parts) {
            if (NamingRules.hasSlot(p.getTermName())) {
                // 2026-12-18 — 숫자 틀 용어는 숫자 자리가 하나뿐이라 합성어 구성 용어로 쓰지 않는다(컬럼 논리명에 바로 쓴다)
                problems.add("숫자 틀 용어 「" + p.getTermName() + "」은(는) 합성어 구성 용어로 쓸 수 없습니다.");
            }
        }
        boolean abbrOk = parts.size() == partIds.size() && !parts.isEmpty();
        List<String> abbrs = new ArrayList<>();
        for (MdmTerm p : parts) {
            String a = upper(p.getEngAbbr());
            if (a == null) {
                problems.add("구성 용어 「" + p.getTermName() + "」에 영문 약어가 없습니다.");
                abbrOk = false;
            } else {
                abbrs.add(a);
            }
        }
        String derived = abbrOk ? String.join("_", abbrs) : null;
        if (derived != null && derived.length() > MdmTextLimits.KEY_CHARS_MAX) {
            problems.add("구성 용어 약어를 이은 " + derived + " 가 " + MdmTextLimits.KEY_CHARS_MAX + "자를 넘습니다.");
        }
        Long same = graph.sameParts(partIds, selfId);
        MdmTerm sameTerm = same == null ? null : termRepository.findById(same).orElse(null);
        return new Check(parts, derived, sameTerm, problems);
    }

    /**
     * 용어 {@code selfId} 의 약어가 {@code newAbbr} 가 될 때 함께 바뀌는 합성어(결정 14). 다른 합성어를 거쳐 쓰는 것까지 계산 순서대로
     * 다시 잇는다. 약어가 그대로인 합성어는 빼고 돌려준다.
     *
     * @throws BusinessException 합성어 약어를 다시 만들 수 없을 때(구성 용어 약어가 비거나 50자를 넘음)
     */
    List<Cascade> cascade(Long selfId, String newAbbr, CompoundTermGraph graph) {
        List<Long> deps = graph.dependentsInOrder(selfId);
        if (deps.isEmpty()) {
            return List.of();
        }
        Set<Long> need = new LinkedHashSet<>(deps);
        deps.forEach(d -> need.addAll(graph.partsOf(d)));
        Map<Long, MdmTerm> byId = findByIds(need);
        Map<Long, String> abbr = new HashMap<>();
        byId.forEach((id, t) -> abbr.put(id, upper(t.getEngAbbr())));
        abbr.put(selfId, upper(newAbbr));
        List<Cascade> out = new ArrayList<>();
        for (Long d : deps) {
            MdmTerm t = byId.get(d);
            if (t == null) {
                continue;
            }
            List<String> pieces = new ArrayList<>();
            for (Long p : graph.partsOf(d)) {
                String a = abbr.get(p);
                if (a == null) {
                    throw new BusinessException(ErrorCode.INVALID_VALUE, p.equals(selfId)
                            ? "합성어 「" + t.getTermName() + "」의 구성 용어라 영문 약어를 비울 수 없습니다."
                            : "합성어 「" + t.getTermName() + "」의 구성 용어 가운데 영문 약어가 없는 용어가 있어 약어를 다시 만들 수 없습니다.");
                }
                pieces.add(a);
            }
            String next = String.join("_", pieces);
            if (next.length() > MdmTextLimits.KEY_CHARS_MAX) {
                throw new BusinessException(ErrorCode.INVALID_VALUE, "합성어 「" + t.getTermName() + "」의 약어 " + next + " 가 "
                        + MdmTextLimits.KEY_CHARS_MAX + "자를 넘습니다.");
            }
            abbr.put(d, next);
            if (!next.equals(upper(t.getEngAbbr()))) {
                out.add(new Cascade(t, t.getEngAbbr(), next));
            }
        }
        return out;
    }

    /** 확인 목록(결정 14) — 함께 바뀌는 합성어와, 이 용어·그 합성어를 쓰는 컬럼. 둘 다 없으면 null. */
    Map<String, Object> impact(Long selfId, List<Cascade> cascades) {
        List<Map<String, Object>> compounds = new ArrayList<>();
        for (Cascade c : cascades) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("termId", c.term().getTermId());
            m.put("termName", c.term().getTermName());
            m.put("senseNo", c.term().getSenseNo());
            m.put("oldAbbr", c.oldAbbr());
            m.put("newAbbr", c.newAbbr());
            compounds.add(m);
        }
        Map<Long, MdmColumn> columns = new LinkedHashMap<>();
        if (columnRepository != null) {
            List<Long> ids = new ArrayList<>();
            ids.add(selfId);
            cascades.forEach(c -> ids.add(c.term().getTermId()));
            for (Long id : ids) {
                columnRepository.findUsingTermId(id).forEach(col -> columns.putIfAbsent(col.getColumnId(), col));
            }
        }
        if (compounds.isEmpty() && columns.isEmpty()) {
            return null;
        }
        List<Map<String, Object>> shown = columns.values().stream()
                .sorted(Comparator.comparing(MdmColumn::getColumnName, Comparator.nullsLast(Comparator.naturalOrder())))
                .limit(MAX_IMPACT_COLUMNS)
                .map(col -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("columnId", col.getColumnId());
                    m.put("columnName", col.getColumnName());
                    m.put("physName", col.getPhysName());
                    return m;
                })
                .toList();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("compounds", compounds);
        out.put("columns", shown);
        out.put("columnTotal", columns.size());
        out.put("columnLimit", MAX_IMPACT_COLUMNS);
        return out;
    }

    /** 합성어에 쓰이는 용어는 삭제를 거부한다(결정 15). */
    void assertNotPart(MdmTerm term) {
        List<Long> users = graph().directUsers(term.getTermId());
        if (users.isEmpty()) {
            return;
        }
        List<String> names = findByIds(users).values().stream()
                .map(MdmTerm::getTermName)
                .sorted()
                .toList();
        String shown = names.stream().limit(MAX_NAMES).map(n -> "「" + n + "」").collect(Collectors.joining("·"));
        String more = names.size() > MAX_NAMES ? " 외 " + (names.size() - MAX_NAMES) + "건" : "";
        throw new BusinessException(ErrorCode.BUSINESS_ERROR, "「" + term.getTermName() + "」은(는) 합성어 " + shown + more
                + "의 구성 용어라 삭제할 수 없습니다. 합성어에서 먼저 빼세요.");
    }

    /** 구성 용어 표시 정보(ID → 정보). 동음이의어면 {@code homonym=true} — 화면이 의미 번호를 함께 보인다(결정 18). */
    Map<Long, Map<String, Object>> partRefs(Collection<Long> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        Map<Long, MdmTerm> byId = findByIds(new LinkedHashSet<>(ids));
        Set<String> homonyms = homonymNames(byId.values().stream().map(MdmTerm::getTermName).collect(Collectors.toSet()));
        Map<Long, Map<String, Object>> out = new HashMap<>();
        byId.forEach((id, t) -> out.put(id, ref(t.getTermId(), t.getTermName(), t.getSenseNo(), t.getEngName(), t.getEngAbbr(),
                !CompoundTermGraph.readIds(t.getPartTermIds()).isEmpty(), homonyms.contains(t.getTermName()))));
        return out;
    }

    /**
     * 화면 확인(compare, D-172) — 이름(정방향 분해)과 옛 약어(역분해) 양쪽에서 찾은 구성 후보(결정 16)와, 지금 고른 구성의 자동 약어·같은 구성
     * 합성어·문제. 사전은 자기 자신을 빼고 만든다(자기 이름이 통째로 맞아 후보가 사라지지 않게).
     */
    Map<String, Object> info(Long selfId, String termName, String engAbbr, List<Long> partIds) {
        TermDictionary full = TermDictionaryLoader.load(termRepository);
        List<TermEntry> others = full.all().stream().filter(e -> !Objects.equals(e.termId(), selfId)).toList();
        ColumnNameComposer composer = new ColumnNameComposer(TermDictionary.of(others));
        Map<String, Long> nameCount = full.all().stream()
                .collect(Collectors.groupingBy(TermEntry::termName, Collectors.counting()));
        String abbrUpper = upper(engAbbr);

        List<Map<String, Object>> suggestions = new ArrayList<>();
        if (termName != null) {
            addSuggestion(suggestions, "NAME", composer.forward(termName), nameCount, abbrUpper);
        }
        if (abbrUpper != null && abbrUpper.contains("_")) {
            addSuggestion(suggestions, "ABBR", composer.reverse(abbrUpper), nameCount, abbrUpper);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("suggestions", suggestions);
        if (partIds.isEmpty()) {
            out.put("derivedAbbr", null);
            out.put("sameCompound", null);
            out.put("problems", List.of());
        } else {
            Check c = check(selfId, partIds, graph());
            out.put("derivedAbbr", c.derivedAbbr());
            MdmTerm same = c.sameCompound();
            out.put("sameCompound", same == null ? null : ref(same.getTermId(), same.getTermName(), same.getSenseNo(),
                    same.getEngName(), same.getEngAbbr(), true, nameCount.getOrDefault(same.getTermName(), 0L) > 1));
            out.put("problems", c.problems());
        }
        return out;
    }

    /** 분해 결과가 조각 2개 이상이고 모두 사전에 있으면 후보 하나로 더한다. 같은 구성이 이미 있으면 출처만 합친다. */
    private static void addSuggestion(List<Map<String, Object>> suggestions, String source, NameComposition comp,
                                      Map<String, Long> nameCount, String abbrUpper) {
        List<NameToken> tokens = comp.tokens();
        if (tokens.size() < 2) {
            return;
        }
        List<Map<String, Object>> parts = new ArrayList<>();
        List<String> abbrs = new ArrayList<>();
        boolean resolved = true;
        for (NameToken token : tokens) {
            if (token.selected() == null || ColumnNameComposer.isPlaceholder(token.status())) {
                return;
            }
            TermEntry sel = token.selected();
            boolean ambiguous = token.status() == TokenStatus.AMBIGUOUS;
            Map<String, Object> part = entryRef(ambiguous ? null : sel, sel, nameCount);
            part.put("surface", token.surface());
            if (ambiguous) {
                resolved = false;
                List<Map<String, Object>> cands = new ArrayList<>();
                for (TermCandidate c : token.candidates()) {
                    cands.add(entryRef(c.term(), c.term(), nameCount));
                }
                part.put("candidates", cands);
            }
            parts.add(part);
            abbrs.add(upper(sel.engAbbr()));
        }
        String abbr = resolved ? String.join("_", abbrs) : null;
        List<Object> ids = parts.stream().map(p -> p.get("termId")).toList();
        for (Map<String, Object> s : suggestions) {
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> other = (List<Map<String, Object>>) s.get("parts");
            if (resolved && other.stream().map(p -> p.get("termId")).toList().equals(ids)) {
                s.put("source", "BOTH");
                return;
            }
        }
        Map<String, Object> s = new LinkedHashMap<>();
        s.put("source", source);
        s.put("parts", parts);
        s.put("abbr", abbr);
        s.put("sameAsAbbr", abbr != null && abbr.equals(abbrUpper));
        suggestions.add(s);
    }

    /** 분해 조각 → 구성 용어 표시 정보. 동음이의어라 아직 고르지 않았으면 {@code termId} 가 null 이고 이름만 있다. */
    private static Map<String, Object> entryRef(TermEntry chosen, TermEntry shown, Map<String, Long> nameCount) {
        return ref(chosen == null ? null : chosen.termId(), shown.termName(), chosen == null ? null : chosen.senseNo(),
                chosen == null ? null : shown.engName(), chosen == null ? null : shown.engAbbr(), shown.compound(), nameCount.getOrDefault(shown.termName(), 0L) > 1);
    }

    private static Map<String, Object> ref(Long termId, String termName, Integer senseNo, String engName, String engAbbr,
                                           boolean compound, boolean homonym) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("termId", termId);
        m.put("termName", termName);
        m.put("senseNo", senseNo);
        m.put("engName", engName);
        m.put("engAbbr", engAbbr);
        m.put("compound", compound);
        m.put("homonym", homonym);
        return m;
    }

    /** 주어진 표기 가운데 동음이의어(같은 표기가 둘 이상)인 것. IN 1,000 개씩 나눠 묻는다. */
    Set<String> homonymNames(Set<String> names) {
        Set<String> out = new HashSet<>();
        List<String> list = new ArrayList<>(names);
        for (int i = 0; i < list.size(); i += IN_CHUNK) {
            out.addAll(termRepository.findHomonymNames(list.subList(i, Math.min(list.size(), i + IN_CHUNK))));
        }
        return out;
    }

    private Map<Long, MdmTerm> findByIds(Collection<Long> ids) {
        List<Long> list = new ArrayList<>(new LinkedHashSet<>(ids));
        Map<Long, MdmTerm> out = new HashMap<>();
        for (int i = 0; i < list.size(); i += IN_CHUNK) {
            termRepository.findAllById(list.subList(i, Math.min(list.size(), i + IN_CHUNK)))
                    .forEach(t -> out.put(t.getTermId(), t));
        }
        return out;
    }

    static String upper(String abbr) {
        String t = trimToNull(abbr);
        return t == null ? null : t.toUpperCase(Locale.ROOT);
    }
}
