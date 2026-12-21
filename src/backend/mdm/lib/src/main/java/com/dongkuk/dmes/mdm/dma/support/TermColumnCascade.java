package com.dongkuk.dmes.mdm.dma.support;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.cactus.common.ErrorCode;
import com.dongkuk.dmes.mdm.common.dictionary.ColumnPhysUsers;
import com.dongkuk.dmes.mdm.common.metarev.MetaRevisionRecorder;
import com.dongkuk.dmes.mdm.common.naming.NamingRules;
import com.dongkuk.dmes.mdm.common.support.MdmJsonLists;
import com.dongkuk.dmes.mdm.common.support.MdmTextLimits;
import com.dongkuk.dmes.mdm.dma.naming.ColumnRenamePlanner;
import com.dongkuk.dmes.mdm.dma.naming.ColumnRenamePlanner.NewTerm;
import com.dongkuk.dmes.mdm.dma.naming.TermDictionary;
import com.dongkuk.dmes.mdm.entity.MdmColumn;
import com.dongkuk.dmes.mdm.entity.MdmColumnSystem;
import com.dongkuk.dmes.mdm.repository.MdmColumnRepository;
import com.dongkuk.dmes.mdm.repository.MdmColumnSystemRepository;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * 용어를 저장하면 그 용어를 쓰는 사전 컬럼 이름도 함께 바꾸기(D-174, D-172 결정 14 변경).
 *
 * <ol>
 *   <li>{@link #plan} — 용어를 쓰기 전에 부른다. 바뀐 용어(와 약어 연쇄로 바뀐 합성어)를 {@code TERM_IDS} 에 가진 컬럼을 모아 바뀌기 전 사전으로
 *       새 이름을 계산하고({@link ColumnRenamePlanner}), 겹침·길이를 검사한다. 막을 것이 있으면 여기서 예외를 던진다(미리 보기·확인 저장 모두).</li>
 *   <li>{@link #impact} — 저장 전 확인 창에 실을 목록(옛 이름 → 새 이름, 자동 변경 불가, 후속 조치).</li>
 *   <li>{@link #apply} — 용어를 쓴 뒤 같은 트랜잭션에서 컬럼 행을 고치고 메타 변경 기록을 남긴다. 사전을 다시 읽지 않고 {@link #plan} 결과를 쓴다.</li>
 * </ol>
 *
 * <p>용어 관리 저장({@code termMng})이 쓰고, 용어를 바꾸는 다른 화면도 같은 순서로 부른다. 트랜잭션은 부르는 쪽(OASIS 프로세스)을 따른다.
 */
@Component
public class TermColumnCascade {

    private static final Logger log = LoggerFactory.getLogger(TermColumnCascade.class);
    /** 확인 창에 보일 컬럼·자동 변경 불가 최대 건수 — 나머지는 건수만. */
    public static final int MAX_IMPACT_COLUMNS = 200;
    /** 저장을 막는 문장에 보일 문제 최대 건수. */
    static final int MAX_PROBLEMS = 10;
    /** IN 목록 한 번에 넣는 최대 수(Oracle IN 1,000 개 제한 안). */
    private static final int IN_CHUNK = 500;

    private final MdmColumnRepository columnRepository;
    private final MdmColumnSystemRepository columnSystemRepository;
    private final MetaRevisionRecorder recorder;
    /** 후속 조치 찾기 — 옛 물리명을 쓰는 확정 전문·ERD(구현은 전문·ERD 쪽, 화면 패키지 경계 C5). */
    private final List<ColumnPhysUsers> physUsers;

    public TermColumnCascade(MdmColumnRepository columnRepository, MdmColumnSystemRepository columnSystemRepository,
                             MetaRevisionRecorder recorder, List<ColumnPhysUsers> physUsers) {
        this.columnRepository = columnRepository;
        this.columnSystemRepository = columnSystemRepository;
        this.recorder = recorder;
        this.physUsers = physUsers == null ? List.of() : List.copyOf(physUsers);
    }

    /** 이름이 바뀌는 컬럼 한 건 — 엔티티와 옛·새 이름. */
    public record Rename(MdmColumn column, String oldName, String oldPhys, String newName, String newPhys) {
    }

    /** 계산 결과. {@code renamed}·{@code failed} 모두 논리명 순이다. */
    public record Plan(List<Rename> renamed, List<ColumnRenamePlanner.Result> failed) {

        public static final Plan EMPTY = new Plan(List.of(), List.of());

        public boolean isEmpty() {
            return renamed.isEmpty() && failed.isEmpty();
        }
    }

    /**
     * 새 이름 계산(쓰기 전). {@code changes} = 용어 ID → 새 용어명·약어(저장하는 용어 + 약어 연쇄로 바뀐 합성어). {@code oldDict} 는 바뀌기 전
     * 사전이다 — 쓰는 컬럼이 있을 때만 읽는다.
     *
     * @throws BusinessException 새 물리명·논리명이 다른 컬럼과 겹치거나(바뀌는 컬럼끼리 포함) 너무 길거나 형식에 맞지 않을 때
     */
    public Plan plan(Map<Long, NewTerm> changes, Supplier<TermDictionary> oldDict) {
        if (changes.isEmpty()) {
            return Plan.EMPTY;
        }
        Map<Long, MdmColumn> columns = new LinkedHashMap<>();
        for (Long termId : changes.keySet()) {
            columnRepository.findUsingTermId(termId).forEach(c -> columns.putIfAbsent(c.getColumnId(), c));
        }
        if (columns.isEmpty()) {
            return Plan.EMPTY;
        }
        ColumnRenamePlanner planner = new ColumnRenamePlanner(oldDict.get());
        List<Rename> renamed = new ArrayList<>();
        List<ColumnRenamePlanner.Result> failed = new ArrayList<>();
        for (MdmColumn c : columns.values()) {
            ColumnRenamePlanner.Result r = planner.plan(new ColumnRenamePlanner.ColumnRow(c.getColumnId(), c.getColumnName(),
                    c.getPhysName(), MdmJsonLists.readLongs(c.getTermIds())), changes);
            switch (r.outcome()) {
                case RENAMED -> renamed.add(new Rename(c, c.getColumnName(), c.getPhysName(), r.newColumnName(), r.newPhysName()));
                case FAILED -> failed.add(r);
                default -> { }
            }
        }
        renamed.sort(Comparator.comparing(Rename::oldName, Comparator.nullsLast(Comparator.naturalOrder())));
        failed.sort(Comparator.comparing((ColumnRenamePlanner.Result r) -> r.column().columnName(),
                Comparator.nullsLast(Comparator.naturalOrder())));
        assertNoClash(renamed);
        return new Plan(List.copyOf(renamed), List.copyOf(failed));
    }

    /** 새 이름 검사 — 길이·형식, 바뀌는 컬럼끼리 같은 새 이름, 다른 컬럼(바뀌는 컬럼의 지금 이름 포함)과 같은 이름. 하나라도 있으면 막는다. */
    private void assertNoClash(List<Rename> renamed) {
        if (renamed.isEmpty()) {
            return;
        }
        List<String> problems = new ArrayList<>();
        for (Rename r : renamed) {
            if (MdmTextLimits.overChars(r.newPhys(), MdmTextLimits.KEY_CHARS_MAX)) {
                problems.add(label(r) + " 새 물리명 " + r.newPhys() + " 이(가) " + MdmTextLimits.KEY_CHARS_MAX + "자를 넘습니다");
            } else if (!NamingRules.COLUMN_PHYS_NAME.matcher(r.newPhys()).matches()) {
                problems.add(label(r) + " 새 물리명 " + r.newPhys() + " 이(가) 물리명 형식(영문 대문자·숫자를 밑줄로 이음)에 맞지 않습니다");
            }
            if (NamingRules.length(r.newName()) > NamingRules.COLUMN_NAME_MAX) {
                problems.add(label(r) + " 새 논리명이 " + NamingRules.COLUMN_NAME_MAX + "자를 넘습니다");
            }
        }
        sameWithin(renamed, Rename::newPhys, "물리명", problems);
        sameWithin(renamed, Rename::newName, "논리명", problems);
        Map<Long, Rename> byId = new HashMap<>();
        renamed.forEach(r -> byId.put(r.column().getColumnId(), r));
        clashInDb(renamed, Rename::newPhys, Rename::oldPhys, columnRepository::findByPhysNameIn, MdmColumn::getPhysName, "물리명",
                problems);
        clashInDb(renamed, Rename::newName, Rename::oldName, columnRepository::findByColumnNameIn, MdmColumn::getColumnName, "논리명",
                problems);
        if (problems.isEmpty()) {
            return;
        }
        List<String> shown = problems.subList(0, Math.min(problems.size(), MAX_PROBLEMS));
        StringBuilder msg = new StringBuilder("용어를 바꾸면 이 용어를 쓰는 컬럼 이름이 겹치거나 너무 길어져 저장할 수 없습니다.");
        shown.forEach(p -> msg.append("\n- ").append(p));
        if (problems.size() > shown.size()) {
            msg.append("\n- 그 밖에 ").append(problems.size() - shown.size()).append("건");
        }
        log.info("[termColumnCascade] 저장 막음 — problems={}", problems.size());
        throw new BusinessException(ErrorCode.DUPLICATE_DATA, msg.toString());
    }

    private static void sameWithin(List<Rename> renamed, Function<Rename, String> newValue, String what, List<String> problems) {
        Map<String, Rename> first = new HashMap<>();
        for (Rename r : renamed) {
            Rename other = first.putIfAbsent(newValue.apply(r), r);
            if (other != null) {
                problems.add(label(other) + "·" + label(r) + " 새 " + what + "이 " + newValue.apply(r) + " (으)로 같아집니다");
            }
        }
    }

    /** 새 이름이 DB 의 다른 컬럼 이름과 같은지. 이름만 바뀌고 물리명은 그대로인 자기 자신은 뺀다. */
    private static void clashInDb(List<Rename> renamed, Function<Rename, String> newValue, Function<Rename, String> oldValue,
                                  Function<List<String>, List<MdmColumn>> finder, Function<MdmColumn, String> current,
                                  String what, List<String> problems) {
        Map<String, List<Rename>> wanted = new LinkedHashMap<>();
        for (Rename r : renamed) {
            if (!Objects.equals(newValue.apply(r), oldValue.apply(r))) {
                wanted.computeIfAbsent(newValue.apply(r), k -> new ArrayList<>()).add(r);
            }
        }
        List<String> names = new ArrayList<>(wanted.keySet());
        for (int i = 0; i < names.size(); i += IN_CHUNK) {
            for (MdmColumn hit : finder.apply(names.subList(i, Math.min(names.size(), i + IN_CHUNK)))) {
                for (Rename r : wanted.getOrDefault(current.apply(hit), List.of())) {
                    if (!hit.getColumnId().equals(r.column().getColumnId())) {
                        problems.add(label(r) + " 새 " + what + " " + newValue.apply(r) + " 이(가) 컬럼 「" + hit.getColumnName() + "」("
                                + hit.getPhysName() + ")와 겹칩니다");
                    }
                }
            }
        }
    }

    private static String label(Rename r) {
        return "「" + r.oldName() + "」(" + r.oldPhys() + ")";
    }

    /**
     * 확인 창 목록(D-174 ④). 바뀌는 컬럼 {@code columns}({@code columnId, columnName, physName} = 옛 이름, {@code newColumnName, newPhysName}),
     * 자동 변경 불가 {@code autoFail}({@code columnId, columnName, physName, reason}), 후속 조치 {@code followUps}(옛 물리명을 쓰는 확정 전문·ERD,
     * 전문 → ERD 순).
     * 목록은 {@link #MAX_IMPACT_COLUMNS} 건까지, 전체 건수는 {@code columnTotal}·{@code autoFailTotal}·{@code followUpTotal}.
     */
    public Map<String, Object> impact(Plan plan) {
        List<Map<String, Object>> columns = plan.renamed().stream().limit(MAX_IMPACT_COLUMNS).map(r -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("columnId", r.column().getColumnId());
            m.put("columnName", r.oldName());
            m.put("physName", r.oldPhys());
            m.put("newColumnName", r.newName());
            m.put("newPhysName", r.newPhys());
            return m;
        }).toList();
        List<Map<String, Object>> autoFail = plan.failed().stream().limit(MAX_IMPACT_COLUMNS).map(r -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("columnId", r.column().columnId());
            m.put("columnName", r.column().columnName());
            m.put("physName", r.column().physName());
            m.put("reason", r.reason());
            return m;
        }).toList();
        Set<String> oldPhys = new LinkedHashSet<>();
        plan.renamed().stream().filter(r -> !Objects.equals(r.oldPhys(), r.newPhys())).forEach(r -> oldPhys.add(r.oldPhys()));
        List<ColumnPhysUsers.PhysUser> users = new ArrayList<>();
        if (!oldPhys.isEmpty()) {
            physUsers.forEach(u -> users.addAll(u.usersOf(oldPhys)));
        }
        users.sort(Comparator.comparing(ColumnPhysUsers.PhysUser::kind).reversed()
                .thenComparing(ColumnPhysUsers.PhysUser::targetName, Comparator.nullsLast(Comparator.naturalOrder())));
        List<Map<String, Object>> follow = users.stream().map(ColumnPhysUsers.PhysUser::toMap).toList();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("columns", columns);
        out.put("columnTotal", plan.renamed().size());
        out.put("columnLimit", MAX_IMPACT_COLUMNS);
        out.put("autoFail", autoFail);
        out.put("autoFailTotal", plan.failed().size());
        out.put("followUps", follow);
        out.put("followUpTotal", follow.size());
        return out;
    }

    /** 컬럼 행을 새 이름으로 고치고, 컬럼마다 메타 변경 기록(옛·새 물리명과 시스템 별칭)을 남긴다. 용어를 쓴 뒤 같은 트랜잭션에서 부른다. */
    public void apply(Plan plan) {
        if (plan.renamed().isEmpty()) {
            return;
        }
        List<Long> ids = plan.renamed().stream().map(r -> r.column().getColumnId()).toList();
        Map<Long, Set<String>> aliases = new HashMap<>();
        for (int i = 0; i < ids.size(); i += IN_CHUNK) {
            for (MdmColumnSystem m : columnSystemRepository.findByColumnIdIn(ids.subList(i, Math.min(ids.size(), i + IN_CHUNK)))) {
                aliases.computeIfAbsent(m.getColumnId(), k -> new LinkedHashSet<>()).add(m.getPhysName());
            }
        }
        for (Rename r : plan.renamed()) {
            MdmColumn c = r.column();
            c.setColumnName(r.newName());
            c.setPhysName(r.newPhys());
            columnRepository.save(c);
            recorder.column(r.oldPhys(), r.newPhys(), true, aliases.getOrDefault(c.getColumnId(), Set.of()));
        }
        log.info("[termColumnCascade] 컬럼 이름 변경 — renamed={} autoFail={}", plan.renamed().size(), plan.failed().size());
    }
}
