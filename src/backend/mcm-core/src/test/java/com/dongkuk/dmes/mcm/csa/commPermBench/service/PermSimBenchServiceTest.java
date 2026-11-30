/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: PermSimBenchService 단위 시험(가짜 그래프·저장소, 실제 core 계산, Oracle 없음) — searchRoleSimilar·searchRoleCompare 응답 조립
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.csa.commPermBench.dto.CommPermBenchCompareRolesRequest;
import com.dongkuk.dmes.mcm.entity.SecRole;
import com.dongkuk.dmes.mcm.repository.CommPermQueryRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleRepository;
import com.dongkuk.dmes.mcm.security.perm.GroupMeta;
import com.dongkuk.dmes.mcm.security.perm.MenuNode;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.PermTokens;
import com.dongkuk.dmes.mcm.security.perm.RoleMeta;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class PermSimBenchServiceTest {

    private static final Instant NOW = Instant.parse("2026-11-30T03:00:00Z");

    private PermSimBenchService service;

    /**
     * R_A = R_A2(완전히 같음) ⊂ R_BIG = R_A + O3, R_C = O3 만, R_RD ⊂ R_ED(조회 ⊂ 편집, 화면 O4),
     * R_OLD·R_NEW = 퍼미션 없음, SYSADMIN = R_A 와 같은 퍼미션(어디에도 안 나와야 한다).
     * O1·O2 는 폴더 F1, O3 는 화면 M1 아래 메뉴라 M1 의 폴더 F2.
     */
    private static PermGraph graph() {
        Map<String, Set<String>> userGroups = Map.of("u1", Set.of("G1"), "u2", Set.of("G1", "G2"));
        Map<String, Set<String>> groupRoles = new LinkedHashMap<>();
        groupRoles.put("G1", Set.of("R_A", "R_BIG"));
        groupRoles.put("G2", Set.of("R_A2"));
        groupRoles.put("G3", Set.of("R_OLD"));
        groupRoles.put("G4", Set.of("R_A", "R_C"));
        groupRoles.put("G5", Set.of("R_A"));
        groupRoles.put("G6", Set.of("R_A", "SYSADMIN")); // G5 + SYSADMIN — groupPlus 에 나오면 안 된다

        Map<String, RoleMeta> roles = new LinkedHashMap<>();
        for (String r : List.of("SYSADMIN", "R_A", "R_A2", "R_BIG", "R_C", "R_ED", "R_NEW", "R_OLD", "R_RD")) {
            roles.put(r, new RoleMeta(r, "Y", null, null));
        }
        Map<String, GroupMeta> groups = new LinkedHashMap<>();
        groupRoles.keySet().forEach(g -> groups.put(g, new GroupMeta(g, "Y", null, null)));

        Map<String, Map<String, RolePerm>> perms = new LinkedHashMap<>();
        for (String r : List.of("SYSADMIN", "R_A", "R_A2", "R_BIG")) {
            put(perms, r, "O1", "search,save");
            put(perms, r, "O2", "search");
        }
        put(perms, "R_BIG", "O3", "search");
        put(perms, "R_C", "O3", "search");
        put(perms, "R_RD", "O4", "search");
        put(perms, "R_ED", "O4", "search,save,delete");

        List<MenuNode> menus = List.of(
                new MenuNode("F1", null, null, true, "Y"),
                new MenuNode("F2", null, null, true, "Y"),
                new MenuNode("M1", "F2", "O1", true, "Y"),
                new MenuNode("M3", "M1", "O3", true, "Y"));
        return new PermGraph(userGroups, groupRoles, roles, groups, Map.of(), perms, menus);
    }

    private static void put(Map<String, Map<String, RolePerm>> perms, String role, String obj, String btn) {
        perms.computeIfAbsent(role, k -> new LinkedHashMap<>())
                .put(obj, new RolePerm(role, obj, PermTokens.parse(btn), PermTokens.parse(""), null));
    }

    private static SecRole meta(String roleId, String roleNm, long ageDays) {
        SecRole r = mock(SecRole.class);
        when(r.getRoleId()).thenReturn(roleId);
        when(r.getRoleNm()).thenReturn(roleNm);
        when(r.getCreatedAt()).thenReturn(NOW.minus(Duration.ofDays(ageDays)));
        return r;
    }

    @BeforeEach
    void setUp() {
        service = serviceFor(graph());
    }

    @SuppressWarnings("unchecked")
    private static PermSimBenchService serviceFor(PermGraph graph) {
        PermGraphLoader loader = mock(PermGraphLoader.class);
        when(loader.loadAll()).thenReturn(graph);
        ObjectProvider<PermGraphLoader> loaders = mock(ObjectProvider.class);
        when(loaders.getIfAvailable()).thenReturn(loader);

        List<SecRole> metas = List.of(meta("R_OLD", "옛 역할", 31), meta("R_NEW", "새 역할", 29));
        SecRoleRepository roleRepository = mock(SecRoleRepository.class);
        when(roleRepository.findAll()).thenReturn(metas);

        CommPermQueryRepository permQuery = mock(CommPermQueryRepository.class);
        when(permQuery.folderLov()).thenReturn(List.of(
                Map.of("MENU_ID", "F1", "MENU_PATH", "공통 › 하나"),
                Map.of("MENU_ID", "F2", "MENU_PATH", "공통 › 둘")));
        when(permQuery.objMenus()).thenReturn(Map.of(
                "O1", new CommPermQueryRepository.ObjMenu("M0", "화면1", "F1", "공통 › 하나", "1", 1),
                "O2", new CommPermQueryRepository.ObjMenu("M2", "화면2", "F1", "공통 › 하나", "2", 1),
                "O3", new CommPermQueryRepository.ObjMenu("M3", "화면3", "M1", null, "3", 1)));

        PermImpactNames names = mock(PermImpactNames.class);
        when(names.objectNames(any())).thenReturn(Map.of("O1", "화면1"));

        return new PermSimBenchService(loaders, roleRepository, permQuery, names, Clock.fixed(NOW, ZoneOffset.UTC));
    }

    /** 99.95% 가 반올림으로 100.0 이 되어도 낱개가 다르면 「동일」이 아니고 포함 목록에 남는다. */
    @Test
    void 반올림_100_은_동일이_아니다() {
        String many = java.util.stream.IntStream.rangeClosed(1, 1998).mapToObj(i -> "t" + i)
                .collect(java.util.stream.Collectors.joining(","));
        Map<String, Map<String, RolePerm>> perms = new LinkedHashMap<>();
        put(perms, "BIG", "O1", many);
        put(perms, "BIG", "O2", "");      // 화면 등록 하나 더 → 낱개 2000
        put(perms, "SMALL", "O1", many);  // 낱개 1999
        Map<String, RoleMeta> roles = Map.of("BIG", new RoleMeta("BIG", "Y", null, null),
                "SMALL", new RoleMeta("SMALL", "Y", null, null));
        Map<String, Object> out = serviceFor(new PermGraph(Map.of(), Map.of(), roles, Map.of(), Map.of(), perms, List.of()))
                .searchRoleSimilar();

        assertThat(grid(out, "roles")).extracting(r -> r.get("SAME_PCT"), r -> r.get("SAME_YN"))
                .containsExactly(tuple(100.0, "N"), tuple(100.0, "N"));
        assertThat(grid(out, "contains")).extracting(r -> r.get("SMALL_ROLE_ID"), r -> r.get("BIG_ROLE_ID"),
                r -> r.get("OUTSIDE_CNT")).containsExactly(tuple("SMALL", "BIG", 0));
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> grid(Map<String, Object> out, String name) {
        return (List<Map<String, Object>>) out.get(name);
    }

    private static CommPermBenchCompareRolesRequest compare(String a, String b) {
        CommPermBenchCompareRolesRequest r = new CommPermBenchCompareRolesRequest();
        r.setRoleA(a);
        r.setRoleB(b);
        return r;
    }

    @Test
    void 칩과_유사_쌍_포함_기존더하기_목록() {
        Map<String, Object> out = service.searchRoleSimilar();

        assertThat(out.keySet()).containsExactly(
                "roles", "pairs", "contains", "plus", "noUser", "multiFolder", "groupPlus");
        assertThat(grid(out, "roles")).extracting(r -> r.get("ROLE_ID"), r -> r.get("SIM_ROLE_ID"),
                        r -> r.get("SAME_PCT"), r -> r.get("SAME_YN"), r -> r.get("FOLDER_CNT"))
                .containsExactly(
                        tuple("R_A", "R_A2", 100.0, "Y", 1),
                        tuple("R_A2", "R_A", 100.0, "Y", 1),
                        tuple("R_BIG", null, null, "N", 2),
                        tuple("R_C", null, null, "N", 1),
                        tuple("R_ED", null, null, "N", 0),
                        tuple("R_NEW", null, null, "N", 0),
                        tuple("R_OLD", null, null, "N", 0),
                        tuple("R_RD", null, null, "N", 0));
        assertThat(grid(out, "pairs")).singleElement().satisfies(r -> assertThat(r.values())
                .containsExactly("R_A", "R_A2", 100.0, 100.0, 2, 1, 4, 1));
        // 조회 ⊂ 편집(R_RD ⊂ R_ED)과 같은 쌍(R_A = R_A2)은 빠진다. 포함률 같으면 일치율 낮은 것 먼저
        assertThat(grid(out, "contains")).extracting(r -> r.get("SMALL_ROLE_ID"), r -> r.get("BIG_ROLE_ID"),
                        r -> r.get("CONTAIN_PCT"), r -> r.get("SAME_PCT"), r -> r.get("OUTSIDE_CNT"),
                        r -> r.get("SMALL_USER_CNT"), r -> r.get("BOTH_USER_CNT"))
                .containsExactly(
                        tuple("R_C", "R_BIG", 100.0, 28.6, 0, 0, 0),
                        tuple("R_A", "R_BIG", 100.0, 71.4, 0, 2, 2),
                        tuple("R_A2", "R_BIG", 100.0, 71.4, 0, 1, 1));
        // 역할마다 한 줄 — core 가 먼저 준 기존 역할
        assertThat(grid(out, "plus")).singleElement().satisfies(r -> assertThat(r.values())
                .containsExactly("R_BIG", "R_A", 100.0, "O3", "R_C", 2, 1));
    }

    @Test
    void 사용자_없는_역할_폴더_여러_곳_그룹() {
        Map<String, Object> out = service.searchRoleSimilar();

        // R_NEW 는 생성 30일 미만이라 빠지고, R_OLD 는 사람 없는 그룹 하나
        assertThat(grid(out, "noUser")).extracting(r -> r.get("ROLE_ID"), r -> r.get("ROLE_NM"), r -> r.get("GROUP_CNT"))
                .containsExactly(
                        tuple("R_C", null, 1),
                        tuple("R_ED", null, 0),
                        tuple("R_OLD", "옛 역할", 1),
                        tuple("R_RD", null, 0));
        assertThat(grid(out, "multiFolder")).singleElement().satisfies(r -> assertThat(r.values())
                .containsExactly("R_BIG", 2, "공통 › 둘 · 공통 › 하나"));
        assertThat(grid(out, "groupPlus")).extracting(r -> r.get("ROLE_GROUP_ID"), r -> r.get("BASE_GROUP_ID"),
                        r -> r.get("ADDED_ROLE_ID"))
                .contains(tuple("G1", "G5", "R_BIG"), tuple("G4", "G5", "R_C"))
                .doesNotContain(tuple("G6", "G5", "SYSADMIN"));
    }

    @Test
    void 역할_비교는_roleB_가_비면_가장_비슷한_역할을_고른다() {
        Map<String, Object> out = service.searchRoleCompare(compare("R_BIG", " "));

        assertThat(grid(out, "summary")).singleElement().satisfies(r -> assertThat(r.values())
                .containsExactly("R_BIG", "R_A", 71.4, 66.7, 71.4, 100.0, 2, 2, 1, 4, 2));
        assertThat(grid(out, "rows")).extracting(r -> r.get("OBJECT_ID"), r -> r.get("OBJECT_NM"), r -> r.get("KIND"),
                        r -> r.get("VALUE"), r -> r.get("SIDE"))
                .containsExactly(
                        tuple("O1", "화면1", "-", null, "BOTH"),
                        tuple("O1", "화면1", "B", "save", "BOTH"),
                        tuple("O1", "화면1", "B", "search", "BOTH"),
                        tuple("O2", null, "-", null, "BOTH"),
                        tuple("O2", null, "B", "search", "BOTH"),
                        tuple("O3", null, "-", null, "A"),
                        tuple("O3", null, "B", "search", "A"));
    }

    @Test
    void 역할_비교_상대_없음과_잘못된_입력() {
        Map<String, Object> none = service.searchRoleCompare(compare("R_OLD", null));
        assertThat(grid(none, "summary")).isEmpty();
        assertThat(grid(none, "rows")).isEmpty();

        assertThatThrownBy(() -> service.searchRoleCompare(compare(null, "R_A")))
                .isInstanceOf(BusinessException.class).hasMessageStartingWith("PERM_REQUIRED:");
        assertThatThrownBy(() -> service.searchRoleCompare(compare("R_A", "SYSADMIN")))
                .isInstanceOf(BusinessException.class).hasMessageStartingWith("PERM_BAD_VALUE:");
        assertThatThrownBy(() -> service.searchRoleCompare(compare("NOPE", null)))
                .isInstanceOf(BusinessException.class).hasMessageStartingWith("PERM_BAD_VALUE:");
    }
}
