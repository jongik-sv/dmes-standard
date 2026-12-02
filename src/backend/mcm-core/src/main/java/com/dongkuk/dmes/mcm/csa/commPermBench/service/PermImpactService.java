/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: commPermBench impact action — 저장된 초안을 적용했을 때의 영향(summary·impacts 앞 500줄·similar)
 * 수정: 2026-12-02 @jongik-sv — 변경 목록 미리보기 묶음 preview 공용(역할 관리 applyRoleClean, 5단계 S2)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.csa.commPermBench.dto.PermBenchImpactsRow;
import com.dongkuk.dmes.mcm.csa.commPermBench.dto.PermBenchSummaryRow;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.GroupSimilarity;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleCleanPlan;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity;
import com.dongkuk.dmes.mcm.security.perm.ImpactCalculator;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.PermResolver;
import com.dongkuk.dmes.mcm.security.perm.UserImpact;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.BiFunction;

/**
 * impact action. 응답 = {@code Map} 키 {@code summary}(한 줄)·{@code impacts}(앞 {@value #MAX_ROWS} 줄)·{@code similar}·
 * {@code newAddon}·{@code groupSame}·{@code roleWarn}(뒤 셋 = 계약 phase2-contract.md §3.5)·{@code retire}(phase3 §3.4), BPMN output="result".
 *
 * <p>그래프는 {@code loadAll()} 한 번만 읽는다. 후보 사용자(변경된 그룹·역할을 가진 사람)를 알려면 먼저 사용자→그룹→역할 연결
 * 전체를 봐야 하는데, {@code loadForUsers} 는 후보를 알아야 부를 수 있어 결국 전체를 한 번 읽고 다시 좁혀 읽게 된다(두 번 조회).
 * 오브젝트·메뉴는 어차피 전체이므로 loadAll 한 번이 더 싸다. 대신 비교(diff·visibleObjects)는 후보 사용자만 남긴
 * 그래프로 한다({@link PermImpactCalculator}).
 *
 * <p>구성 요소 빈(PermGraphLoader·PermResolver·ImpactCalculator)은 아직 없을 수 있어 {@link ObjectProvider} 로 받고,
 * 쓰는 순간 없으면 {@code PERM_NOT_READY: …}.
 *
 * <p>{@code similar} = 초안이 바꾼 역할(ROLE_OBJ KEY1)마다 비슷함 판정 한 줄({@link RoleSimilarity#checkDraft}, 같은 그래프 재사용).
 * 무거운 계산이라 잠금 밖인 impact 에서 한다(결정 R3). 칸 = {@link #SIM_COLS}.
 */
@Service
public class PermImpactService {

    /** impacts 최대 줄 수. */
    public static final int MAX_ROWS = 500;

    private final PermDraftService draft;
    private final ObjectProvider<PermGraphLoader> loaders;
    private final ObjectProvider<PermResolver> resolvers;
    private final ObjectProvider<ImpactCalculator> calculators;
    private final PermImpactNames names;
    private final PermRoleWarnings warnings;
    /** 비슷함 판정. 기본 = core. 시험에서만 바꾼다. */
    BiFunction<PermGraph, List<PermChange>, List<RoleSimilarity.Check>> simCheck = RoleSimilarity::checkDraft;

    /** similar 행 칸(계약 §3 BE action impact). */
    static final List<String> SIM_COLS = List.of("ROLE_ID", "VERDICT", "REASON_CD", "SIM_ROLE_ID", "SAME_PCT", "SCREEN_PCT",
            "CONTAIN_PCT", "DIFF_CNT", "PLUS_BASE_ROLE_ID", "PLUS_OBJECT_IDS", "ALT_ROLE_IDS");

    public PermImpactService(PermDraftService draft, ObjectProvider<PermGraphLoader> loaders,
                             ObjectProvider<PermResolver> resolvers, ObjectProvider<ImpactCalculator> calculators,
                             PermImpactNames names, PermRoleWarnings warnings) {
        this.draft = draft;
        this.loaders = loaders;
        this.resolvers = resolvers;
        this.calculators = calculators;
        this.names = names;
        this.warnings = warnings;
    }

    /** 내 저장 초안의 영향. 초안이 없거나 비어 있으면 summary 0, 나머지는 빈 목록. */
    public Map<String, Object> impact() {
        List<PermChange> changes = draft.myChanges();
        if (changes.isEmpty()) {
            Map<String, Object> empty = grids(PermImpactCalculator.Result.empty(), names, List.of());
            empty.put("newAddon", List.of());
            empty.put("groupSame", List.of());
            empty.put("roleWarn", List.of());
            empty.put("retire", List.of());
            return empty;
        }
        return bundle(changes, MAX_ROWS);
    }

    /**
     * 초안 없는 변경 목록의 미리보기 묶음(역할 관리 applyRoleClean previewYn=Y, 5단계 S2). 저장 · 잠금 없음.
     * 칸 = {@link #impact()} 와 같음(summary · impacts 앞 limit 줄 · similar · newAddon · groupSame · roleWarn · retire).
     * 변경 검사(APPLY 모드)는 부르는 쪽이 먼저 한다({@link PermApplyService#checkChanges}). 빈 목록 = summary 0, 나머지 빈 목록.
     */
    public Map<String, Object> preview(List<PermChange> changes, int limit) {
        if (changes == null || changes.isEmpty()) {
            Map<String, Object> empty = grids(PermImpactCalculator.Result.empty(), names, List.of(), limit);
            empty.put("newAddon", List.of());
            empty.put("groupSame", List.of());
            empty.put("roleWarn", List.of());
            empty.put("retire", List.of());
            return empty;
        }
        return bundle(changes, Math.max(0, limit));
    }

    /** 영향 · 비슷함 · 예외 · 없앤 역할 묶음(loadAll 한 번). */
    private Map<String, Object> bundle(List<PermChange> changes, int limit) {
        PermGraph before = require(loaders, "권한 그래프 로더(PermGraphLoader)").loadAll();
        PermImpactCalculator.Result r = new PermImpactCalculator(
                require(resolvers, "권한 계산기(PermResolver)"), require(calculators, "영향 계산기(ImpactCalculator)"))
                .compute(before, changes, limit);
        List<RoleSimilarity.Check> checks = simCheck.apply(before, changes);
        PermGraph after = before.applyChanges(changes);
        Map<String, Object> out = grids(r, names, simRows(checks), limit);
        out.put("newAddon", newAddonRows(checks, after));
        out.put("groupSame", groupSame(after, changes).stream()
                .map(s -> row("ROLE_GROUP_ID", s.groupId(), "SAME_GROUP_ID", s.sameGroupId()))
                .toList());
        out.put("roleWarn", warnings.check(before, after, changes).stream()
                .map(w -> row("ROLE_ID", w.roleId(), "WARN_CD", w.warnCd(), "DETAIL", w.detail()))
                .toList());
        out.put("retire", retireRows(RoleCleanPlan.checkRetire(before, after, changes)));
        return out;
    }

    /** 없앤 역할(ROLE UPD useTp=N) 검사 줄. RETIRE_TP 가 null 이면 FAIL_CD(GROUP_LEFT)는 경고일 뿐 apply 를 막지 않는다. */
    private static List<Map<String, Object>> retireRows(List<RoleCleanPlan.Retire> retired) {
        return retired.stream()
                .map(t -> row("ROLE_ID", t.roleId(), "RETIRE_TP", t.retireTp(),
                        "INTO_ROLE_IDS", joinOrNull(t.intoRoleIds()), "GROUP_CNT", t.groupCnt(),
                        "GAIN_USER_CNT", t.gainUserCnt(), "LOSE_USER_CNT", t.loseUserCnt(), "FAIL_CD", t.failCd()))
                .toList();
    }

    /** 초안이 만든 그룹(ROLEGROUP ADD) 가운데 적용 후 권한이 기존 그룹과 같은 것(D22). */
    static List<GroupSimilarity.Same> groupSame(PermGraph after, List<PermChange> changes) {
        Set<String> created = new LinkedHashSet<>();
        for (PermChange c : changes) {
            if (PermChange.ROLEGROUP.equals(c.tp()) && PermChange.ADD.equals(c.op())) {
                created.add(c.key1());
            }
        }
        return GroupSimilarity.sameGroups(after, created);
    }

    /**
     * PLUS 판정인데 대신 줄 기존 역할이 없는 역할 → 「더한 화면만 가진 추가 역할」 제안(D16 ④).
     * 「기준 역할 + 더한 화면」이 그 역할의 권한과 똑같을 때만 낸다({@link #splitsExactly}).
     */
    private List<Map<String, Object>> newAddonRows(List<RoleSimilarity.Check> checks, PermGraph after) {
        List<RoleSimilarity.Check> targets = checks.stream()
                .filter(c -> "PLUS".equals(c.reasonCd()) && c.plus() != null && c.plus().altRoleIds().isEmpty()
                        && splitsExactly(after, c.roleId(), c.plus()))
                .toList();
        if (targets.isEmpty()) {
            return List.of();
        }
        PermRoleWarnings.Folders folders = warnings.folders(after);
        List<Map<String, Object>> out = new ArrayList<>(targets.size());
        PermGraph taken = after; // 앞 줄에서 제안한 ID 도 「있음」으로 본다
        for (RoleSimilarity.Check c : targets) {
            String base = c.plus().baseRoleId();
            List<String> added = c.plus().addedObjectIds();
            String folder = added.stream().map(folders::nameOf).filter(Objects::nonNull).findFirst().orElse(base);
            List<String> groups = after.groupRoles().entrySet().stream()
                    .filter(e -> e.getValue().contains(c.roleId()))
                    .map(Map.Entry::getKey).sorted().toList();
            String suggested = RoleSimilarity.suggestAddonId(taken, base);
            if (!suggested.isEmpty()) {
                taken = taken.applyChanges(List.of(new PermChange(PermChange.ROLE, suggested, "", PermChange.ADD, null, null)));
            }
            out.add(row("ROLE_ID", c.roleId(), "BASE_ROLE_ID", base, "ADDED_OBJECT_IDS", joinOrNull(added),
                    "SUGGEST_ROLE_ID", suggested, "SUGGEST_ROLE_NM", folder + " 추가",
                    "GROUP_IDS", String.join(",", groups)));
        }
        return out;
    }

    /** 기준 역할의 낱개가 모두 역할 안에 있고, 남는 낱개가 모두 더한 화면의 것인가(낱개 첫 칸 = OBJECT_ID). */
    private static boolean splitsExactly(PermGraph after, String roleId, RoleSimilarity.Plus plus) {
        Set<String> rest = new LinkedHashSet<>(RoleSimilarity.tokens(after.rolePerms().get(roleId)));
        Set<String> base = RoleSimilarity.tokens(after.rolePerms().get(plus.baseRoleId()));
        if (!rest.containsAll(base)) {
            return false;
        }
        rest.removeAll(base);
        return rest.stream().allMatch(t -> plus.addedObjectIds().stream().anyMatch(o -> t.startsWith(o + "|")));
    }

    /** 칸 이름·값 짝을 넣은 순서대로 담은 응답 행. */
    private static Map<String, Object> row(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put((String) kv[i], kv[i + 1]);
        }
        return m;
    }

    /** 결과를 응답 grid 로. 이름은 보여줄 앞 줄의 사용자·오브젝트만 조회한다. */
    static Map<String, Object> grids(PermImpactCalculator.Result r, PermImpactNames names) {
        return grids(r, names, List.of());
    }

    /** summary·impacts·similar. */
    static Map<String, Object> grids(PermImpactCalculator.Result r, PermImpactNames names,
                                     List<Map<String, Object>> similar) {
        return grids(r, names, similar, MAX_ROWS);
    }

    /** summary·impacts(앞 limit 줄)·similar. */
    static Map<String, Object> grids(PermImpactCalculator.Result r, PermImpactNames names,
                                     List<Map<String, Object>> similar, int limit) {
        List<UserImpact> shown = r.impacts().size() > limit ? r.impacts().subList(0, limit) : r.impacts();
        Set<String> userIds = new LinkedHashSet<>();
        Set<String> objectIds = new LinkedHashSet<>();
        for (UserImpact u : shown) {
            userIds.add(u.userId());
            objectIds.add(u.objectId());
        }
        Map<String, String> userNm = userIds.isEmpty() ? Map.of() : names.userNames(userIds);
        Map<String, String> objNm = objectIds.isEmpty() ? Map.of() : names.objectNames(objectIds);

        List<Map<String, Object>> rows = new ArrayList<>(shown.size());
        for (UserImpact u : shown) {
            rows.add(new PermBenchImpactsRow(u.userId(), userNm.get(u.userId()), u.objectId(), objNm.get(u.objectId()),
                    PermImpactCalculator.codes(u.gained()), PermImpactCalculator.codes(u.lost())).toRow());
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("summary", List.of(new PermBenchSummaryRow(r.gainUserCnt(), r.loseUserCnt(), r.screenCnt()).toRow()));
        out.put("impacts", rows);
        out.put("similar", similar);
        return out;
    }

    // ────────────────────────────────────────────────────────────────
    // similar 행 — apply 의 오류·메모도 같은 값을 쓴다
    // ────────────────────────────────────────────────────────────────

    static List<Map<String, Object>> simRows(List<RoleSimilarity.Check> checks) {
        List<Map<String, Object>> out = new ArrayList<>(checks.size());
        for (RoleSimilarity.Check c : checks) {
            out.add(simRow(c));
        }
        return out;
    }

    static Map<String, Object> simRow(RoleSimilarity.Check c) {
        RoleSimilarity.Pair p = c.best();
        RoleSimilarity.Plus plus = c.plus();
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("ROLE_ID", c.roleId());
        m.put("VERDICT", c.verdict().name());
        m.put("REASON_CD", c.reasonCd());
        m.put("SIM_ROLE_ID", simRoleId(c));
        m.put("SAME_PCT", p == null ? null : p.samePct());
        m.put("SCREEN_PCT", p == null ? null : p.screenPct());
        m.put("CONTAIN_PCT", containPct(c));
        m.put("DIFF_CNT", p == null ? null : p.onlyA() + p.onlyB());
        m.put("PLUS_BASE_ROLE_ID", plus == null ? null : plus.baseRoleId());
        m.put("PLUS_OBJECT_IDS", plus == null ? null : joinOrNull(plus.addedObjectIds()));
        m.put("ALT_ROLE_IDS", plus == null ? null : joinOrNull(plus.altRoleIds()));
        return m;
    }

    /** best 쌍에서 검사 역할이 아닌 쪽. PLUS 인데 best 가 없으면 기준 역할. */
    static String simRoleId(RoleSimilarity.Check c) {
        RoleSimilarity.Pair p = c.best();
        if (p != null) {
            return c.roleId().equals(p.roleA()) ? p.roleB() : p.roleA();
        }
        return c.plus() == null ? null : c.plus().baseRoleId();
    }

    /** PLUS = 기존 역할 포함률, 그 밖 = max(aInB, bInA). 쌍도 PLUS 도 없으면 null. */
    static Double containPct(RoleSimilarity.Check c) {
        if ("PLUS".equals(c.reasonCd()) && c.plus() != null) {
            return c.plus().baseInRolePct();
        }
        RoleSimilarity.Pair p = c.best();
        return p == null ? null : Math.max(p.aInBPct(), p.bInAPct());
    }

    private static String joinOrNull(List<String> ids) {
        return ids == null || ids.isEmpty() ? null : String.join(",", ids);
    }

    private static <T> T require(ObjectProvider<T> p, String what) {
        T t = p.getIfAvailable();
        if (t == null) {
            throw new BusinessException(ErrorCode.SERVICE_EXECUTION_ERROR,
                    PermBenchGraphSource.NOT_READY + ": " + what + "가 아직 등록되지 않았습니다");
        }
        return t;
    }
}
