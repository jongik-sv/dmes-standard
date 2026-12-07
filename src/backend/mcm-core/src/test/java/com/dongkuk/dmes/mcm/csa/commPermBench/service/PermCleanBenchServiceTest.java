/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: PermCleanBenchService 단위 시험(가짜 그래프·저장소, 실제 core 계산, Oracle 없음) — searchMergePlan·searchSplitPlan 응답 조립·오류
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.csa.commPerm.SysadminGuard;
import com.dongkuk.dmes.mcm.csa.commPermBench.dto.CommPermBenchMergePlanRequest;
import com.dongkuk.dmes.mcm.csa.commPermBench.dto.CommPermBenchSplitPlanRequest;
import com.dongkuk.dmes.mcm.entity.SecRole;
import com.dongkuk.dmes.mcm.repository.CommPermQueryRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleRepository;
import com.dongkuk.dmes.mcm.security.perm.GroupMeta;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.PermTokens;
import com.dongkuk.dmes.mcm.security.perm.RoleMeta;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class PermCleanBenchServiceTest {

    private PermCleanBenchService service;

    /**
     * R_A = O1 조회(G2: u2), R_B = O1 조회·저장 + O3 조회(G1: u1), R_STD = O3 조회·인쇄(「둘 조회」),
     * R_STD_E = O1 저장·삭제(「하나 편집」), R_OFF = 사용 안 함.
     * O1 은 폴더 F1(하나), O3 는 폴더 F2(둘).
     */
    private static PermGraph graph() {
        Map<String, Set<String>> userGroups = Map.of("u1", Set.of("G1"), "u2", Set.of("G2"));
        Map<String, Set<String>> groupRoles = Map.of("G1", Set.of("R_B"), "G2", Set.of("R_A"));
        Map<String, RoleMeta> roles = new LinkedHashMap<>();
        for (String r : List.of("SYSADMIN", "R_A", "R_B", "R_STD", "R_STD_E")) {
            roles.put(r, new RoleMeta(r, "Y", null, null));
        }
        roles.put("R_OFF", new RoleMeta("R_OFF", "N", null, null));
        Map<String, GroupMeta> groups = Map.of("G1", new GroupMeta("G1", "Y", null, null),
                "G2", new GroupMeta("G2", "Y", null, null));
        Map<String, Map<String, RolePerm>> perms = new LinkedHashMap<>();
        put(perms, "R_A", "O1", "search");
        put(perms, "R_B", "O1", "search,save");
        put(perms, "R_B", "O3", "search");
        put(perms, "R_STD", "O3", "search,print");
        put(perms, "R_STD_E", "O1", "save,delete");
        put(perms, "R_OFF", "O1", "search");
        return new PermGraph(userGroups, groupRoles, roles, groups, Map.of(), perms, List.of());
    }

    private static void put(Map<String, Map<String, RolePerm>> perms, String role, String obj, String btn) {
        perms.computeIfAbsent(role, k -> new LinkedHashMap<>())
                .put(obj, new RolePerm(role, obj, PermTokens.parse(btn), PermTokens.parse(""), null));
    }

    private static SecRole meta(String roleId, String roleNm) {
        SecRole r = mock(SecRole.class);
        when(r.getRoleId()).thenReturn(roleId);
        when(r.getRoleNm()).thenReturn(roleNm);
        return r;
    }

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setUp() {
        PermGraphLoader loader = mock(PermGraphLoader.class);
        when(loader.loadAll()).thenReturn(graph());
        ObjectProvider<PermGraphLoader> loaders = mock(ObjectProvider.class);
        when(loaders.getIfAvailable()).thenReturn(loader);

        List<SecRole> metas = List.of(meta("R_A", "가 역할"), meta("R_B", "큰 역할"),
                meta("R_STD", "둘 조회"), meta("R_STD_E", "하나 편집"));
        SecRoleRepository roleRepository = mock(SecRoleRepository.class);
        when(roleRepository.findAll()).thenReturn(metas);

        CommPermQueryRepository permQuery = mock(CommPermQueryRepository.class);
        when(permQuery.folderLov()).thenReturn(List.of(
                Map.of("MENU_ID", "F1", "MENU_NM", "하나", "MENU_PATH", "공통 › 하나"),
                Map.of("MENU_ID", "F2", "MENU_NM", "둘", "MENU_PATH", "공통 › 둘")));
        when(permQuery.objMenus()).thenReturn(Map.of(
                "O1", new CommPermQueryRepository.ObjMenu("M1", "화면1", "F1", "공통 › 하나", "1", 1),
                "O3", new CommPermQueryRepository.ObjMenu("M3", "화면3", "F2", "공통 › 둘", "3", 1)));

        PermImpactNames names = mock(PermImpactNames.class);
        when(names.objectNames(any())).thenReturn(Map.of("O1", "화면1", "O3", "화면3"));

        SysadminGuard guard = mock(SysadminGuard.class);
        when(guard.sensitiveRoles(any())).thenAnswer(call -> ((Collection<String>) call.getArgument(0)).stream()
                .filter("SYSADMIN"::equals).collect(Collectors.toSet()));

        service = new PermCleanBenchService(loaders, roleRepository, permQuery, names, guard);
    }

    @Test
    void 합치기_계획은_그룹과_없앨_역할에만_있는_화면을_늘고_주는_사람_수와_함께_준다() {
        Map<String, Object> out = service.searchMergePlan(merge("R_A", "R_B"));

        assertThat(out.keySet()).containsExactly("summary", "groups", "onlyRetire");
        assertThat(rows(out, "summary")).singleElement().satisfies(r -> assertThat(r)
                .containsEntry("KEEP_ROLE_ID", "R_A").containsEntry("RETIRE_ROLE_ID", "R_B")
                .containsEntry("GROUP_CNT", 1).containsEntry("GROUP_HAVE_KEEP_CNT", 0)
                .containsEntry("KEEP_ONLY_GAIN_USER_CNT", 0).containsEntry("DATA_PERM_YN", "N"));
        // 그룹 이름 칸(5단계) — 그룹 저장소를 주지 않은 조립이라 null
        assertThat(rows(out, "groups")).singleElement().satisfies(g -> assertThat(g)
                .containsOnlyKeys("ROLE_GROUP_ID", "HAS_KEEP_YN", "ROLE_GROUP_NM")
                .containsEntry("ROLE_GROUP_ID", "G1").containsEntry("HAS_KEEP_YN", "N").containsEntry("ROLE_GROUP_NM", null));
        List<Map<String, Object>> only = rows(out, "onlyRetire");
        assertThat(only).extracting(r -> r.get("OBJECT_ID")).containsExactly("O1", "O3");
        assertThat(only.get(0)).containsEntry("OBJECT_NM", "화면1").containsEntry("FOLDER_PATH", "공통 › 하나")
                .containsEntry("BTN_PERM", "save").containsEntry("POPUP_PERM", null).containsEntry("REGISTER_YN", "N")
                .containsEntry("ADD_GAIN_USER_CNT", 1).containsEntry("DROP_LOSE_USER_CNT", 1)
                .containsEntry("AI_PERM", "search,save"); // D48 — B 의 그 화면 AI 전부(화면이 A ∪ B 로 합친다)
        assertThat(only.get(1)).containsEntry("BTN_PERM", "search").containsEntry("REGISTER_YN", "Y");
    }

    @Test
    void 폴더별_나누기는_부분마다_ID_이름_폴더_표준_역할_후보를_준다() {
        Map<String, Object> out = service.searchSplitPlan(split("R_B", "FOLDER", null));

        assertThat(out.keySet()).containsExactly("summary", "parts", "partPerms", "screens", "groups");
        assertThat(rows(out, "summary")).singleElement().satisfies(r -> assertThat(r)
                .containsEntry("ROLE_ID", "R_B").containsEntry("SPLIT_TP", "FOLDER").containsEntry("GROUP_CNT", 1)
                .containsEntry("USER_CNT", 1).containsEntry("BLOCK_CD", null).containsEntry("DATA_PERM_YN", "N")
                .containsEntry("LOST_TOKENS", null));
        List<Map<String, Object>> parts = rows(out, "parts");
        assertThat(parts).hasSize(2);
        assertThat(parts.get(0)).containsEntry("PART_NO", 1).containsEntry("SUGGEST_ID", "R_B_1")
                .containsEntry("SUGGEST_NM", "하나 담당").containsEntry("FOLDER_ID", "F1")
                .containsEntry("FOLDER_PATH", "공통 › 하나")
                // 저장 값이 있는 부분은 「하나 편집」 역할이 후보
                .containsEntry("STANDARD_ROLE_ID", "R_STD_E");
        // 두 번째 부분은 조회 값만 → 「둘 조회」 역할이 후보
        assertThat(parts.get(1)).containsEntry("SUGGEST_NM", "둘 담당").containsEntry("REUSE_ROLE_ID", null)
                .containsEntry("STANDARD_ROLE_ID", "R_STD");
        assertThat(rows(out, "partPerms")).extracting(r -> r.get("PART_NO"), r -> r.get("OBJECT_ID"), r -> r.get("BTN_PERM"),
                        r -> r.get("AI_PERM"))
                .containsExactly(org.assertj.core.groups.Tuple.tuple(1, "O1", "search,save", "search,save"),
                        org.assertj.core.groups.Tuple.tuple(2, "O3", "search", "search"));
        assertThat(rows(out, "screens")).extracting(r -> r.get("OBJECT_ID")).containsExactly("O1", "O3");
        assertThat(rows(out, "groups")).singleElement().satisfies(g -> assertThat(g)
                .containsOnlyKeys("ROLE_GROUP_ID", "ROLE_GROUP_NM").containsEntry("ROLE_GROUP_ID", "G1").containsEntry("ROLE_GROUP_NM", null));
    }

    @Test
    void 화면별_나누기는_screenParts_대로_나누고_빠진_화면은_막힘으로_돌려준다() {
        Map<String, Object> out = service.searchSplitPlan(split("R_B", "SCREEN", "O1:0"));

        assertThat(rows(out, "summary").get(0)).containsEntry("BLOCK_CD", "LOSS");
        assertThat((String) rows(out, "summary").get(0).get("LOST_TOKENS")).contains("O3|B|search");
        assertThat(rows(out, "partPerms")).extracting(r -> r.get("PART_NO")).containsOnly(1);

        assertError(() -> service.searchSplitPlan(split("R_B", "SCREEN", "O1:3")), "PERM_BAD_VALUE: role:R_B screenParts");
    }

    @Test
    void 기존_더하기_조금_나누기는_다시_쓰는_부분에_DB_역할_이름을_붙인다() {
        Map<String, Object> out = service.searchSplitPlan(split("R_B", "PLUS", null));

        assertThat(rows(out, "parts")).extracting(r -> r.get("SUGGEST_ID"), r -> r.get("SUGGEST_NM"), r -> r.get("REUSE_ROLE_ID"))
                .containsExactly(org.assertj.core.groups.Tuple.tuple("R_A", "가 역할", "R_A"),
                        org.assertj.core.groups.Tuple.tuple("R_A_ADD", "하나 추가", null));
    }

    @Test
    void 대상_역할이_안_맞으면_오류_코드로_바꾼다() {
        assertError(() -> service.searchMergePlan(merge("R_A", "SYSADMIN")), "PERM_FORBIDDEN: role:SYSADMIN");
        assertError(() -> service.searchMergePlan(merge("R_A", "R_A")), "PERM_BAD_VALUE: role:R_A");
        assertError(() -> service.searchMergePlan(merge("R_A", "NOPE")), "PERM_BAD_VALUE: role:NOPE");
        // 사용 안 함 역할 — 남길 쪽이든 없앨 쪽이든 안 맞는 역할 ID 를 돌려준다
        assertError(() -> service.searchMergePlan(merge("R_A", "R_OFF")), "PERM_BAD_VALUE: role:R_OFF");
        assertError(() -> service.searchMergePlan(merge("R_OFF", "R_B")), "PERM_BAD_VALUE: role:R_OFF");
        assertError(() -> service.searchSplitPlan(split("R_OFF", "FOLDER", null)), "PERM_BAD_VALUE: role:R_OFF");
        assertError(() -> service.searchSplitPlan(split("R_B", "WHAT", null)), "PERM_BAD_VALUE: role:R_B splitTp");
        assertError(() -> service.searchSplitPlan(split(" ", "FOLDER", null)), "PERM_REQUIRED:");
    }

    private static void assertError(org.assertj.core.api.ThrowableAssert.ThrowingCallable call, String prefix) {
        assertThatThrownBy(call).isInstanceOf(BusinessException.class).hasMessageStartingWith(prefix);
    }

    private static CommPermBenchMergePlanRequest merge(String keep, String retire) {
        CommPermBenchMergePlanRequest r = new CommPermBenchMergePlanRequest();
        r.setKeepRoleId(keep);
        r.setRetireRoleId(retire);
        return r;
    }

    private static CommPermBenchSplitPlanRequest split(String roleId, String tp, String screenParts) {
        CommPermBenchSplitPlanRequest r = new CommPermBenchSplitPlanRequest();
        r.setRoleId(roleId);
        r.setSplitTp(tp);
        r.setScreenParts(screenParts);
        return r;
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> rows(Map<String, Object> out, String key) {
        return (List<Map<String, Object>>) out.get(key);
    }
}
