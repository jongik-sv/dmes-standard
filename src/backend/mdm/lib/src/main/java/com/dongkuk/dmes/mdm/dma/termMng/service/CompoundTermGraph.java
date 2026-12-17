package com.dongkuk.dmes.mdm.dma.termMng.service;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.cactus.common.ErrorCode;
import com.dongkuk.dmes.mdm.common.support.MdmJsonLists;
import com.dongkuk.dmes.mdm.entity.MdmTerm;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Deque;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.StringJoiner;

/**
 * 합성어 구성 그래프(D-172) — 합성어 ID → 구성 용어 ID 목록(순서 있음). 저장된 합성어({@code PART_TERM_IDS} 가 있는 용어)만 담는다.
 *
 * <p>순환 판정(결정 12), 구성이 같은 합성어 찾기(결정 17), 약어 연쇄 대상(결정 14), 삭제 거부(결정 15)에 쓴다. DB 에 기대지 않는다 —
 * 호출자가 {@link #of} 에 합성어 행을 넘긴다.
 */
public final class CompoundTermGraph {

    private final Map<Long, List<Long>> partsById;

    private CompoundTermGraph(Map<Long, List<Long>> partsById) {
        this.partsById = partsById;
    }

    /** 합성어 행들로 만든다. 구성 용어가 비어 있는 행은 넣지 않는다. */
    public static CompoundTermGraph of(Collection<MdmTerm> compounds) {
        Map<Long, List<Long>> parts = new LinkedHashMap<>();
        for (MdmTerm t : compounds) {
            List<Long> ids = readIds(t.getPartTermIds());
            if (!ids.isEmpty() && t.getTermId() != null) {
                parts.put(t.getTermId(), ids);
            }
        }
        return new CompoundTermGraph(parts);
    }

    /** DB 의 {@code PART_TERM_IDS}(JSON 숫자 배열) → ID 목록. null 원소는 버린다. */
    public static List<Long> readIds(String json) {
        return MdmJsonLists.readLongs(json).stream().filter(Objects::nonNull).toList();
    }

    /** ID 목록 → {@code PART_TERM_IDS} JSON. 비었으면 null(단일어). */
    public static String writeIds(List<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return null;
        }
        StringJoiner j = new StringJoiner(",", "[", "]");
        ids.forEach(id -> j.add(String.valueOf(id)));
        return j.toString();
    }

    /**
     * 화면이 보낸 쉼표 구분 ID(예 {@code "12,34"}) → 목록. OASIS 파라미터는 배열을 받지 못해 문자열로 온다({@code TermSaveRequest} 참고).
     * 빈 값은 빈 목록(단일어).
     */
    public static List<Long> parseCsv(String csv) {
        List<Long> out = new ArrayList<>();
        if (csv == null || csv.isBlank()) {
            return out;
        }
        for (String part : csv.split(",")) {
            String s = part.trim();
            if (s.isEmpty()) {
                continue;
            }
            try {
                out.add(Long.parseLong(s));
            } catch (NumberFormatException e) {
                throw new BusinessException(ErrorCode.INVALID_VALUE, "구성 용어 ID 형식이 올바르지 않습니다: " + s);
            }
        }
        return out;
    }

    public List<Long> partsOf(Long termId) {
        return partsById.getOrDefault(termId, List.of());
    }

    public boolean isCompound(Long termId) {
        return partsById.containsKey(termId);
    }

    /** {@code from} 에서 구성 용어를 따라 내려가 {@code target} 에 닿는지(자기 자신 포함). 순환 판정(결정 12). */
    public boolean reaches(Long from, Long target) {
        if (from == null || target == null) {
            return false;
        }
        Deque<Long> stack = new ArrayDeque<>();
        Set<Long> seen = new HashSet<>();
        stack.push(from);
        while (!stack.isEmpty()) {
            Long id = stack.pop();
            if (id.equals(target)) {
                return true;
            }
            if (seen.add(id)) {
                partsOf(id).forEach(stack::push);
            }
        }
        return false;
    }

    /** {@code termId} 를 바로 구성 용어로 쓰는 합성어(결정 15 삭제 거부). */
    public List<Long> directUsers(Long termId) {
        List<Long> out = new ArrayList<>();
        partsById.forEach((id, parts) -> {
            if (parts.contains(termId)) {
                out.add(id);
            }
        });
        return out;
    }

    /**
     * {@code termId} 를 바로 또는 다른 합성어를 거쳐 쓰는 합성어 전부를, 약어를 다시 계산할 순서로 돌려준다 — 어떤 합성어도 그것이 쓰는
     * 합성어보다 뒤에 온다(결정 14 연쇄). {@code termId} 자신은 넣지 않는다. 저장된 그래프에 순환이 있으면 그 부분은 한 번만 넣는다.
     */
    public List<Long> dependentsInOrder(Long termId) {
        Set<Long> affected = new LinkedHashSet<>();
        Deque<Long> queue = new ArrayDeque<>();
        queue.add(termId);
        while (!queue.isEmpty()) {
            Long id = queue.poll();
            for (Long user : directUsers(id)) {
                if (!user.equals(termId) && affected.add(user)) {
                    queue.add(user);
                }
            }
        }
        // 위상 정렬 — 영향받는 합성어 가운데 아직 계산하지 않은 구성 용어가 없는 것부터.
        List<Long> ordered = new ArrayList<>();
        Set<Long> done = new HashSet<>();
        Set<Long> remaining = new LinkedHashSet<>(affected);
        while (!remaining.isEmpty()) {
            Long next = null;
            for (Long id : remaining) {
                boolean ready = partsOf(id).stream().noneMatch(p -> remaining.contains(p) && !done.contains(p));
                if (ready) {
                    next = id;
                    break;
                }
            }
            if (next == null) {
                next = remaining.iterator().next(); // 순환(저장 검사가 막지만 옛 데이터 방어)
            }
            remaining.remove(next);
            done.add(next);
            ordered.add(next);
        }
        return ordered;
    }

    /** 구성이 똑같은(순서 포함) 다른 합성어(결정 17). 없으면 null. */
    public Long sameParts(List<Long> parts, Long selfId) {
        for (Map.Entry<Long, List<Long>> e : partsById.entrySet()) {
            if (!e.getKey().equals(selfId) && e.getValue().equals(parts)) {
                return e.getKey();
            }
        }
        return null;
    }

    /** 모든 합성어 ID. */
    public Set<Long> compoundIds() {
        return partsById.keySet();
    }
}
