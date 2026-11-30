/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: commPermBench 비슷한 역할 조회(searchRoleSimilar 정리 대상 보고서·역할 칸 칩, searchRoleCompare 역할 비교) — 계약 phase1-contract.md §3
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard;
import com.dongkuk.dmes.mcm.csa.commPermBench.dto.CommPermBenchCompareRolesRequest;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity.Pair;
import com.dongkuk.dmes.mcm.entity.SecRole;
import com.dongkuk.dmes.mcm.repository.CommPermQueryRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleRepository;
import com.dongkuk.dmes.mcm.security.perm.MenuNode;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

/**
 * 비슷한 역할 조회(보기 전용). Spring bean {@code commPermBenchSimService} → BPMN {@code camunda:class}.
 *
 * <p>비슷함 계산은 모두 {@link RoleSimilarity}(core)가 한다 — 이 클래스는 그래프를 읽고 결과를 응답 칸으로 옮길 뿐이다.
 * 그래프 = 지금 DB 값({@code loadAll()}, 초안 없음). SYSADMIN 은 어느 목록에도 없다(R4).
 *
 * <p>가이드 §6-B: Service 에 {@code @Transactional} 금지 — 트랜잭션은 BPMN process {@code tx} property 로.
 */
@Service("commPermBenchSimService")
public class PermSimBenchService {

    /** 「사용자 없는 역할」에서 빼는 새 역할 나이(일). 가정값. */
    static final int NO_USER_MIN_AGE_DAYS = 30;

    /** 폴더 경로 여러 개를 잇는 글자. */
    static final String FOLDER_SEP = " · ";

    private static final String BOTH = "BOTH";

    private final ObjectProvider<PermGraphLoader> loaders;
    private final SecRoleRepository roleRepository;
    private final CommPermQueryRepository permQuery;
    private final PermImpactNames names;
    private final Clock clock;

    @Autowired
    public PermSimBenchService(ObjectProvider<PermGraphLoader> loaders, SecRoleRepository roleRepository,
                               CommPermQueryRepository permQuery, PermImpactNames names) {
        this(loaders, roleRepository, permQuery, names, Clock.systemUTC());
    }

    PermSimBenchService(ObjectProvider<PermGraphLoader> loaders, SecRoleRepository roleRepository,
                        CommPermQueryRepository permQuery, PermImpactNames names, Clock clock) {
        this.loaders = loaders;
        this.roleRepository = roleRepository;
        this.permQuery = permQuery;
        this.names = names;
        this.clock = clock;
    }

    // ────────────────────────────────────────────────────────────────
    // searchRoleSimilar — BPMN output="result"
    // ────────────────────────────────────────────────────────────────

    /**
     * 역할 칸 칩(roles)과 정리 대상 보고서(pairs·contains·plus·noUser·multiFolder·groupPlus).
     *
     * <ul>
     *   <li>roles = SYSADMIN 밖 모든 역할. SIM_ROLE_ID·SAME_PCT 는 일치율 {@value RoleSimilarity#WARN_PCT}% 이상인
     *       상대가 있을 때만(가장 비슷한 하나), 없으면 null</li>
     *   <li>pairs = 일치율 {@value RoleSimilarity#WARN_PCT}% 이상 쌍</li>
     *   <li>contains = 포함률 {@value RoleSimilarity#CONTAIN_PCT}% 이상이고 같지 않은 쌍. 표준 「조회 ⊂ 편집」 쌍은 뺀다(R5)</li>
     *   <li>plus = 「기존 역할 + 화면 몇 개」. 역할마다 core 가 첫 번째로 준 기존 역할 하나</li>
     *   <li>noUser = 사용 중 역할 가운데 받은 사람이 없는 것(생성 {@value #NO_USER_MIN_AGE_DAYS}일 미만 제외)</li>
     *   <li>multiFolder = 사용 중 역할 가운데 최하위 메뉴 폴더가 2곳 이상인 것</li>
     * </ul>
     */
    public Map<String, Object> searchRoleSimilar() {
        PermGraph g = loadGraph();
        Counts counts = new Counts(g);
        List<Pair> related = RoleSimilarity.pairsAtLeast(g, Math.min(RoleSimilarity.WARN_PCT, RoleSimilarity.CONTAIN_PCT));
        Folders folders = folders(g);
        Map<String, Integer> folderCnt = RoleSimilarity.folderCnt(g, folders.ofObject());
        List<String> roleIds = g.roles().keySet().stream()
                .filter(r -> !SysadminGuard.isSysadminRoleId(r)).sorted().toList();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("roles", chipRows(roleIds, related, folderCnt));
        out.put("pairs", pairRows(related, counts));
        out.put("contains", containRows(g, related, counts));
        out.put("plus", plusRows(g, counts));
        out.put("noUser", noUserRows(g, roleIds, counts));
        out.put("multiFolder", multiFolderRows(g, roleIds, folderCnt, folders));
        out.put("groupPlus", RoleSimilarity.groupPlus(g).stream()
                .filter(p -> RoleSimilarity.comparable(g, p.addedRoleId())) // 더한 역할이 SYSADMIN·사용 안 함이면 뺀다(R4)
                .map(p -> row("ROLE_GROUP_ID", p.groupId(), "BASE_GROUP_ID", p.baseGroupId(), "ADDED_ROLE_ID", p.addedRoleId()))
                .toList());
        return out;
    }

    private static List<Map<String, Object>> chipRows(List<String> roleIds, List<Pair> related,
                                                      Map<String, Integer> folderCnt) {
        // 역할 → 가장 비슷한 상대(roleB 자리). 순서 = 일치율, 화면 일치율, 상대 ID 작은 것(core nearest 와 같다)
        Comparator<Pair> better = Comparator.comparingDouble(Pair::samePct).thenComparingDouble(Pair::screenPct)
                .thenComparing(Pair::roleB, Comparator.reverseOrder());
        Map<String, Pair> best = new HashMap<>();
        for (Pair p : related) {
            if (!similar(p)) {
                continue;
            }
            for (Pair side : List.of(p, flip(p))) {
                best.merge(side.roleA(), side, (a, b) -> better.compare(a, b) >= 0 ? a : b);
            }
        }
        List<Map<String, Object>> out = new ArrayList<>(roleIds.size());
        for (String roleId : roleIds) {
            Pair p = best.get(roleId);
            out.add(row("ROLE_ID", roleId,
                    "SIM_ROLE_ID", p == null ? null : p.roleB(),
                    "SAME_PCT", p == null ? null : p.samePct(),
                    "SAME_YN", p != null && identical(p) ? "Y" : "N",
                    "FOLDER_CNT", folderCnt.getOrDefault(roleId, 0)));
        }
        return out;
    }

    private static List<Map<String, Object>> pairRows(List<Pair> related, Counts counts) {
        return related.stream()
                .filter(PermSimBenchService::similar)
                .sorted(Comparator.comparingDouble(Pair::samePct).reversed()
                        .thenComparing(Pair::roleA).thenComparing(Pair::roleB))
                .map(p -> row("ROLE_A", p.roleA(), "ROLE_B", p.roleB(),
                        "SAME_PCT", p.samePct(), "SCREEN_PCT", p.screenPct(),
                        "USER_CNT_A", counts.users(p.roleA()).size(), "USER_CNT_B", counts.users(p.roleB()).size(),
                        "GROUP_CNT_A", counts.groups(p.roleA()), "GROUP_CNT_B", counts.groups(p.roleB())))
                .toList();
    }

    /** 포함 관계 한 줄. small = 낱개가 적은 쪽(같으면 roleA). */
    private record Contain(String small, String big, double containPct, double samePct, int outside) {
    }

    private static List<Map<String, Object>> containRows(PermGraph g, List<Pair> related, Counts counts) {
        List<Contain> list = new ArrayList<>();
        for (Pair p : related) {
            Pair s = p.onlyB() < p.onlyA() ? flip(p) : p; // roleA = 작은 쪽
            if (rawPct(s.common(), s.common() + s.onlyA()) < RoleSimilarity.CONTAIN_PCT || identical(s)
                    || RoleSimilarity.readEditSplit(g, p)) {
                continue;
            }
            list.add(new Contain(s.roleA(), s.roleB(), s.aInBPct(), s.samePct(), s.onlyA()));
        }
        list.sort(Comparator.comparingDouble(Contain::containPct).reversed()
                .thenComparingDouble(Contain::samePct)
                .thenComparing(Contain::small).thenComparing(Contain::big));
        List<Map<String, Object>> out = new ArrayList<>(list.size());
        for (Contain c : list) {
            Set<String> smallUsers = counts.users(c.small());
            Set<String> bigUsers = counts.users(c.big());
            out.add(row("SMALL_ROLE_ID", c.small(), "BIG_ROLE_ID", c.big(),
                    "CONTAIN_PCT", c.containPct(), "SAME_PCT", c.samePct(), "OUTSIDE_CNT", c.outside(),
                    "SMALL_USER_CNT", smallUsers.size(),
                    "BOTH_USER_CNT", intersectCount(smallUsers, bigUsers)));
        }
        return out;
    }

    private static List<Map<String, Object>> plusRows(PermGraph g, Counts counts) {
        Map<String, RoleSimilarity.Plus> first = new LinkedHashMap<>();
        for (RoleSimilarity.Plus p : RoleSimilarity.plusAll(g)) {
            first.putIfAbsent(p.roleId(), p);
        }
        return first.values().stream()
                .map(p -> row("ROLE_ID", p.roleId(), "BASE_ROLE_ID", p.baseRoleId(),
                        "CONTAIN_PCT", p.baseInRolePct(),
                        "ADDED_OBJECT_IDS", joinOrNull(p.addedObjectIds()),
                        "ALT_ROLE_IDS", joinOrNull(p.altRoleIds()),
                        "USER_CNT", counts.users(p.roleId()).size(), "GROUP_CNT", counts.groups(p.roleId())))
                .toList();
    }

    private List<Map<String, Object>> noUserRows(PermGraph g, List<String> roleIds, Counts counts) {
        Map<String, SecRole> metas = new HashMap<>();
        for (SecRole r : roleRepository.findAll()) {
            metas.put(r.getRoleId(), r);
        }
        Instant newAfter = clock.instant().minus(Duration.ofDays(NO_USER_MIN_AGE_DAYS));
        List<Map<String, Object>> out = new ArrayList<>();
        for (String roleId : roleIds) {
            if (!RoleSimilarity.comparable(g, roleId) || !counts.users(roleId).isEmpty()) {
                continue;
            }
            SecRole meta = metas.get(roleId);
            Instant created = meta == null ? null : meta.getCreatedAt();
            if (created != null && created.isAfter(newAfter)) {
                continue;
            }
            out.add(row("ROLE_ID", roleId, "ROLE_NM", meta == null ? null : meta.getRoleNm(),
                    "GROUP_CNT", counts.groups(roleId)));
        }
        return out;
    }

    private static List<Map<String, Object>> multiFolderRows(PermGraph g, List<String> roleIds,
                                                             Map<String, Integer> folderCnt, Folders folders) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (String roleId : roleIds) {
            int cnt = folderCnt.getOrDefault(roleId, 0);
            if (cnt < 2 || !RoleSimilarity.comparable(g, roleId)) {
                continue;
            }
            Set<String> paths = new TreeSet<>();
            for (String obj : RoleSimilarity.screens(g.rolePerms().get(roleId))) {
                String folderId = folders.ofObject().get(obj);
                if (folderId != null) {
                    paths.add(folders.paths().getOrDefault(folderId, folderId));
                }
            }
            out.add(row("ROLE_ID", roleId, "FOLDER_CNT", cnt, "FOLDER_PATHS", String.join(FOLDER_SEP, paths)));
        }
        return out;
    }

    /** OBJECT_ID → 최하위 메뉴 폴더, 폴더 ID → 경로. */
    private record Folders(Map<String, String> ofObject, Map<String, String> paths) {
    }

    /**
     * 폴더 = 대표 메뉴 행({@code objMenus()}, WEB 우선)의 상위. 상위가 화면 메뉴면(화면 아래 화면) 폴더가 나올 때까지 올라간다.
     * 폴더에 닿지 않는 오브젝트는 담지 않는다.
     */
    private Folders folders(PermGraph g) {
        Map<String, String> paths = new HashMap<>();
        for (Map<String, Object> f : permQuery.folderLov()) {
            Object path = f.get("MENU_PATH");
            paths.put(String.valueOf(f.get("MENU_ID")), path == null ? null : path.toString());
        }
        Map<String, String> parents = new HashMap<>();
        for (MenuNode m : g.menus()) {
            if (m.objectId() != null && m.parentMenuId() != null) {
                parents.put(m.menuId(), m.parentMenuId());
            }
        }
        Map<String, String> ofObject = new HashMap<>();
        permQuery.objMenus().forEach((obj, menu) -> {
            String id = menu.folderId();
            Set<String> seen = new HashSet<>();
            while (id != null && !paths.containsKey(id) && seen.add(id)) {
                id = parents.get(id);
            }
            if (id != null && paths.containsKey(id)) {
                ofObject.put(obj, id);
            }
        });
        return new Folders(ofObject, paths);
    }

    // ────────────────────────────────────────────────────────────────
    // searchRoleCompare — BPMN output="result"
    // ────────────────────────────────────────────────────────────────

    /**
     * 두 역할 비교. {@code summary}(한 줄) + {@code rows}(낱개마다 SIDE = BOTH|A|B).
     *
     * <ul>
     *   <li>roleB 가 비면 roleA 와 가장 비슷한 역할. 비교할 상대가 없으면 summary·rows 둘 다 빈 목록</li>
     *   <li>없는 역할·SYSADMIN = PERM_BAD_VALUE. 사용 안 함 역할도 직접 고르면 비교한다</li>
     *   <li>KIND = B(버튼) · P(팝업) · -(화면 등록, VALUE = null). 순서 = OBJECT_ID, -·B·P, VALUE</li>
     * </ul>
     */
    public Map<String, Object> searchRoleCompare(CommPermBenchCompareRolesRequest request) {
        String a = request == null ? null : trimToNull(request.getRoleA());
        if (a == null) {
            throw new BusinessException(ErrorCode.REQUIRED_VALUE,
                    CommPermBenchService.REQUIRED + ": roleA 가 필요합니다");
        }
        String requestedB = trimToNull(request.getRoleB());
        PermGraph g = loadGraph();
        requireRole(g, a);
        if (requestedB != null) {
            requireRole(g, requestedB);
        }
        String b = requestedB != null ? requestedB : RoleSimilarity.nearest(g, a).map(Pair::roleB).orElse(null);
        Map<String, Object> out = new LinkedHashMap<>();
        if (b == null) {
            out.put("summary", List.of());
            out.put("rows", List.of());
            return out;
        }

        Pair p = RoleSimilarity.pair(g, a, b);
        Counts counts = new Counts(g);
        out.put("summary", List.of(row("ROLE_A", a, "ROLE_B", b,
                "SAME_PCT", p.samePct(), "SCREEN_PCT", p.screenPct(),
                "A_IN_B_PCT", p.aInBPct(), "B_IN_A_PCT", p.bInAPct(),
                "USER_CNT_A", counts.users(a).size(), "USER_CNT_B", counts.users(b).size(),
                "GROUP_CNT_A", counts.groups(a), "GROUP_CNT_B", counts.groups(b),
                "BOTH_USER_CNT", intersectCount(counts.users(a), counts.users(b)))));
        out.put("rows", lineRows(RoleSimilarity.tokens(g.rolePerms().get(a)), RoleSimilarity.tokens(g.rolePerms().get(b))));
        return out;
    }

    /** core 낱개 글 「OBJ|B|값」 한 개. */
    private record Line(String objectId, String kind, String value, String side) {
        static Line of(String token, String side) {
            int valueAt = token.lastIndexOf('|');
            int kindAt = token.lastIndexOf('|', valueAt - 1);
            String value = token.substring(valueAt + 1);
            return new Line(token.substring(0, kindAt), token.substring(kindAt + 1, valueAt),
                    value.isEmpty() ? null : value, side);
        }
    }

    private List<Map<String, Object>> lineRows(Set<String> ta, Set<String> tb) {
        List<Line> lines = new ArrayList<>();
        for (String t : ta) {
            lines.add(Line.of(t, tb.contains(t) ? BOTH : "A"));
        }
        for (String t : tb) {
            if (!ta.contains(t)) {
                lines.add(Line.of(t, "B"));
            }
        }
        // 종류 순서 = 화면 등록(-), 버튼(B), 팝업(P) — 글자 순서와 같다
        lines.sort(Comparator.comparing(Line::objectId).thenComparing(Line::kind)
                .thenComparing(Line::value, Comparator.nullsFirst(Comparator.naturalOrder())));
        Set<String> objectIds = new TreeSet<>();
        lines.forEach(l -> objectIds.add(l.objectId()));
        Map<String, String> objectNames = objectIds.isEmpty() ? Map.of() : names.objectNames(objectIds);
        return lines.stream()
                .map(l -> row("OBJECT_ID", l.objectId(), "OBJECT_NM", objectNames.get(l.objectId()),
                        "KIND", l.kind(), "VALUE", l.value(), "SIDE", l.side()))
                .toList();
    }

    // ────────────────────────────────────────────────────────────────
    // 도우미
    // ────────────────────────────────────────────────────────────────

    /** 역할별 받은 사람(core {@code usersOf})·든 그룹 수(사용 여부 무관 — 작업대 역할 칸 GROUP_CNT 와 같다). */
    private static final class Counts {
        private final PermGraph g;
        private final Map<String, Set<String>> users = new HashMap<>();
        private final Map<String, Integer> groups = new TreeMap<>();

        Counts(PermGraph g) {
            this.g = g;
            g.groupRoles().values().forEach(roles -> roles.forEach(r -> groups.merge(r, 1, Integer::sum)));
        }

        Set<String> users(String roleId) {
            return users.computeIfAbsent(roleId, r -> RoleSimilarity.usersOf(g, r));
        }

        int groups(String roleId) {
            return groups.getOrDefault(roleId, 0);
        }
    }

    private PermGraph loadGraph() {
        PermGraphLoader loader = loaders.getIfAvailable();
        if (loader == null) {
            throw new BusinessException(ErrorCode.SERVICE_EXECUTION_ERROR,
                    PermBenchGraphSource.NOT_READY + ": 권한 그래프 로더(PermGraphLoader)가 아직 등록되지 않았습니다");
        }
        return loader.loadAll();
    }

    private static void requireRole(PermGraph g, String roleId) {
        if (SysadminGuard.isSysadminRoleId(roleId)) {
            throw new BusinessException(ErrorCode.INVALID_VALUE,
                    CommPermBenchService.BAD_VALUE + ": 시스템관리자 역할은 비교하지 않습니다 (" + roleId + ")");
        }
        if (!g.roles().containsKey(roleId)) {
            throw new BusinessException(ErrorCode.INVALID_VALUE,
                    CommPermBenchService.BAD_VALUE + ": 없는 역할입니다 (" + roleId + ")");
        }
    }

    // 기준값 비교는 core 와 같이 반올림 안 한 값으로 한다(Pair 의 pct 는 표시용 — 99.95 가 100.0 이 된다)

    /** 낱개가 모두 같은 쌍. */
    private static boolean identical(Pair p) {
        return p.onlyA() + p.onlyB() == 0;
    }

    /** 일치율이 경고 기준 이상인 쌍. */
    private static boolean similar(Pair p) {
        return rawPct(p.common(), p.common() + p.onlyA() + p.onlyB()) >= RoleSimilarity.WARN_PCT;
    }

    private static double rawPct(int num, int den) {
        return den <= 0 ? 0.0 : num * 100.0 / den;
    }

    /** roleA ↔ roleB 를 바꾼 같은 쌍. */
    private static Pair flip(Pair p) {
        return new Pair(p.roleB(), p.roleA(), p.samePct(), p.screenPct(), p.bInAPct(), p.aInBPct(),
                p.common(), p.onlyB(), p.onlyA());
    }

    private static int intersectCount(Set<String> a, Set<String> b) {
        int n = 0;
        for (String x : a) {
            if (b.contains(x)) {
                n++;
            }
        }
        return n;
    }

    private static String joinOrNull(Collection<String> values) {
        return values == null || values.isEmpty() ? null : String.join(",", values);
    }

    private static String trimToNull(String s) {
        if (s == null) {
            return null;
        }
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }

    /** 칸 이름·값 짝을 넣은 순서대로 담은 응답 행. */
    private static Map<String, Object> row(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put((String) kv[i], kv[i + 1]);
        }
        return m;
    }
}
