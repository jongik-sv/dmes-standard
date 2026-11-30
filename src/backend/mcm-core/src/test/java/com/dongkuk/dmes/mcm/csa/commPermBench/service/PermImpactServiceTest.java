/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: PermImpactCalculator·PermImpactService 단위 시험(가짜 계산기·가짜 이름 원천, Oracle 없음) + 1,000명 영향 측정
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity;
import com.dongkuk.dmes.mcm.repository.CommPermQueryRepository;
import com.dongkuk.dmes.mcm.repository.SecRoleRepository;
import com.dongkuk.dmes.mcm.security.perm.impl.DefaultImpactCalculator;
import com.dongkuk.dmes.mcm.security.perm.impl.DefaultPermResolver;
import com.dongkuk.dmes.mcm.security.perm.GroupMeta;
import com.dongkuk.dmes.mcm.security.perm.ImpactCalculator;
import com.dongkuk.dmes.mcm.security.perm.ObjMeta;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.PermResolver;
import com.dongkuk.dmes.mcm.security.perm.PermTokens;
import com.dongkuk.dmes.mcm.security.perm.RoleMeta;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;
import com.dongkuk.dmes.mcm.security.perm.UserImpact;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.support.DefaultListableBeanFactory;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PermImpactServiceTest {

    // ────────────────────────────────────────────────────────────────
    // 그래프 도우미
    // ────────────────────────────────────────────────────────────────

    private static ObjMeta obj(String id, String btn, String popup) {
        return new ObjMeta(id, "mcm", "Y", PermTokens.parse(btn), PermTokens.parse(popup), null, null);
    }

    private static RolePerm perm(String role, String obj, String btn, String popup) {
        return new RolePerm(role, obj, PermTokens.parse(btn), PermTokens.parse(popup), null);
    }

    /** u1·u2 ∈ G1(R1), u3 ∈ G2(R2), u4 는 그룹 없음. 오브젝트 O1·O2·O3. */
    private static PermGraph small() {
        Map<String, Set<String>> ug = new LinkedHashMap<>();
        ug.put("u1", Set.of("G1"));
        ug.put("u2", Set.of("G1"));
        ug.put("u3", Set.of("G2"));
        ug.put("u4", Set.of());
        Map<String, Set<String>> gr = Map.of("G1", Set.of("R1"), "G2", Set.of("R2"));
        Map<String, RoleMeta> roles = Map.of("R1", new RoleMeta("R1", "Y", null, null), "R2", new RoleMeta("R2", "Y", null, null));
        Map<String, GroupMeta> groups = Map.of("G1", new GroupMeta("G1", "Y", null, null), "G2", new GroupMeta("G2", "Y", null, null));
        Map<String, ObjMeta> objs = new LinkedHashMap<>();
        objs.put("O1", obj("O1", "ADD,SAVE,DEL", "POP"));
        objs.put("O2", obj("O2", "ADD,SAVE", ""));
        objs.put("O3", obj("O3", "ADD", ""));
        Map<String, Map<String, RolePerm>> rp = new LinkedHashMap<>();
        rp.put("R1", new LinkedHashMap<>(Map.of("O1", perm("R1", "O1", "ADD,SAVE", ""))));
        rp.put("R2", new LinkedHashMap<>(Map.of("O2", perm("R2", "O2", "ADD", ""))));
        return new PermGraph(ug, gr, roles, groups, objs, rp, List.of());
    }

    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-11-27T03:00:00Z"), ZoneId.of("UTC"));
    private final DefaultPermResolver resolver = new DefaultPermResolver(CLOCK);
    private final DefaultImpactCalculator impactCalc = new DefaultImpactCalculator(CLOCK);
    private final PermImpactCalculator calc = new PermImpactCalculator(resolver, impactCalc);

    // ────────────────────────────────────────────────────────────────
    // 계산
    // ────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("변경 없음 = 0 건, 빈 영향")
    void emptyChanges() {
        PermImpactCalculator.Result r = calc.compute(small(), List.of());
        assertThat(r.gainUserCnt()).isZero();
        assertThat(r.loseUserCnt()).isZero();
        assertThat(r.screenCnt()).isZero();
        assertThat(r.impacts()).isEmpty();
    }

    @Test
    @DisplayName("역할 퍼미션 변경 — 그 역할을 가진 사용자만 후보, gained·lost 가 따로 센다")
    void roleChange() {
        // R1·O1: ADD,SAVE -> SAVE,DEL  => gained DEL, lost ADD  (u1,u2)
        PermImpactCalculator.Result r = calc.compute(small(),
                List.of(PermChange.roleObj("R1", "O1", PermChange.UPD, "SAVE,DEL", "")));
        assertThat(r.candidates()).containsExactly("u1", "u2");
        assertThat(r.gainUserCnt()).isEqualTo(2);
        assertThat(r.loseUserCnt()).isEqualTo(2);
        assertThat(r.screenCnt()).isEqualTo(1);
        assertThat(r.impacts()).extracting(UserImpact::userId, UserImpact::objectId).containsExactly(
                org.assertj.core.groups.Tuple.tuple("u1", "O1"), org.assertj.core.groups.Tuple.tuple("u2", "O1"));
    }

    @Test
    @DisplayName("후보 = before ∪ after — 같은 초안에서 새로 역할을 받는 사용자(USER_GRP+GRP_ROLE)도 잡는다")
    void candidateUnion() {
        // u4 에게 G3 를 주고, G3 에 R2 를 준다. G3 는 before 에 없으므로 after 에서만 u4 가 후보로 잡힌다.
        List<PermChange> ch = List.of(
                PermChange.link(PermChange.USER_GRP, "u4", "G3", PermChange.ADD),
                PermChange.link(PermChange.GRP_ROLE, "G3", "R2", PermChange.ADD));
        PermImpactCalculator.Result r = calc.compute(small(), ch);
        assertThat(r.candidates()).containsExactly("u4");
        assertThat(r.impacts()).hasSize(1);
        assertThat(r.impacts().get(0).userId()).isEqualTo("u4");
        assertThat(r.impacts().get(0).objectId()).isEqualTo("O2");
        assertThat(r.gainUserCnt()).isEqualTo(1);
        assertThat(r.loseUserCnt()).isZero();
    }

    @Test
    @DisplayName("GRP_ROLE 로 역할을 뺀 사용자 = lost, 그룹 구성원 모두 후보")
    void groupRoleDel() {
        PermImpactCalculator.Result r = calc.compute(small(),
                List.of(PermChange.link(PermChange.GRP_ROLE, "G1", "R1", PermChange.DEL)));
        assertThat(r.candidates()).containsExactly("u1", "u2");
        assertThat(r.loseUserCnt()).isEqualTo(2);
        assertThat(r.gainUserCnt()).isZero();
        assertThat(r.impacts()).allSatisfy(i -> assertThat(i.lost()).containsExactlyInAnyOrder("ADD", "SAVE"));
    }

    @Test
    @DisplayName("보임만 바뀌는 변경(action 은 그대로) — impacts 는 비고 SCREEN_CNT 만 센다")
    void visibilityOnly() {
        // R1 에 O3 퍼미션 추가인데 BTN 이 오브젝트 허용 밖(SAVE)이라 효과 action 은 비지만 가짜 보임에는 잡힌다.
        PermImpactCalculator.Result r = calc.compute(small(),
                List.of(PermChange.roleObj("R1", "O3", PermChange.ADD, "SAVE", "")));
        assertThat(r.impacts()).isEmpty();
        assertThat(r.gainUserCnt()).isZero();
        assertThat(r.loseUserCnt()).isZero();
        assertThat(r.screenCnt()).isEqualTo(1);
    }

    @Test
    @DisplayName("한 사용자가 얻고 잃기 모두 하면 양쪽에 센다, 서로 다른 오브젝트 수 = SCREEN_CNT")
    void userInBothCounts() {
        PermImpactCalculator.Result r = calc.compute(small(), List.of(
                PermChange.roleObj("R1", "O1", PermChange.UPD, "SAVE,DEL", ""),
                PermChange.roleObj("R1", "O2", PermChange.ADD, "ADD", "")));
        assertThat(r.gainUserCnt()).isEqualTo(2);
        assertThat(r.loseUserCnt()).isEqualTo(2);
        assertThat(r.screenCnt()).isEqualTo(2);
        assertThat(r.impacts()).hasSize(4);
    }

    // ────────────────────────────────────────────────────────────────
    // 서비스(grid 변환·500줄·빈 초안·빈 미등록)
    // ────────────────────────────────────────────────────────────────

    private static <T> ObjectProvider<T> provider(Class<T> type, T bean) {
        DefaultListableBeanFactory bf = new DefaultListableBeanFactory();
        if (bean != null) {
            bf.registerSingleton("b", bean);
        }
        return bf.getBeanProvider(type);
    }

    private static final PermImpactNames NAMES = new PermImpactNames() {
        @Override
        public Map<String, String> userNames(Collection<String> ids) {
            Map<String, String> m = new HashMap<>();
            ids.forEach(i -> m.put(i, "이름-" + i));
            return m;
        }

        @Override
        public Map<String, String> objectNames(Collection<String> ids) {
            Map<String, String> m = new HashMap<>();
            ids.forEach(i -> m.put(i, "화면-" + i));
            return m;
        }
    };

    private PermImpactService service(List<PermChange> changes, PermGraph g, boolean withBeans) {
        PermDraftService draft = org.mockito.Mockito.mock(PermDraftService.class);
        org.mockito.Mockito.when(draft.myChanges()).thenReturn(changes);
        PermGraphLoader loader = new PermGraphLoader() {
            @Override
            public PermGraph loadForUsers(Set<String> userIds) {
                throw new AssertionError("loadAll 만 쓴다");
            }

            @Override
            public PermGraph loadAll() {
                return g;
            }
        };
        PermImpactService svc = new PermImpactService(draft,
                provider(PermGraphLoader.class, withBeans ? loader : null),
                provider(PermResolver.class, withBeans ? resolver : null),
                provider(ImpactCalculator.class, withBeans ? impactCalc : null), NAMES, warnings());
        svc.simCheck = simStub;
        return svc;
    }

    /** 폴더 F1(화면 O1) · F2(화면 O2·O3), 역할 표에는 아무것도 없음. */
    private static PermRoleWarnings warnings() {
        CommPermQueryRepository query = org.mockito.Mockito.mock(CommPermQueryRepository.class);
        org.mockito.Mockito.when(query.folderLov()).thenReturn(List.of(
                Map.of("MENU_ID", "F1", "MENU_NM", "품목"), Map.of("MENU_ID", "F2", "MENU_NM", "설비")));
        Map<String, CommPermQueryRepository.ObjMenu> menus = new LinkedHashMap<>();
        menus.put("O1", new CommPermQueryRepository.ObjMenu("M1", "m", "F1", "p", "1", 1));
        menus.put("O2", new CommPermQueryRepository.ObjMenu("M2", "m", "F2", "p", "2", 1));
        menus.put("O3", new CommPermQueryRepository.ObjMenu("M3", "m", "F2", "p", "3", 1));
        org.mockito.Mockito.when(query.objMenus()).thenReturn(menus);
        return new PermRoleWarnings(query, org.mockito.Mockito.mock(SecRoleRepository.class));
    }

    private static PermChange role(String id, String op, Map<String, String> attrs) {
        return new PermChange(PermChange.ROLE, id, "", op, null, null, attrs);
    }

    @Test
    @DisplayName("retire — 없앤 역할 한 줄(계약 칸), retireTp 없이도 그룹이 남으면 GROUP_LEFT")
    @SuppressWarnings("unchecked")
    void retireRows() {
        Map<String, Object> res = service(List.of(
                PermChange.link(PermChange.GRP_ROLE, "G2", "R2", PermChange.DEL),
                PermChange.link(PermChange.GRP_ROLE, "G2", "R1", PermChange.ADD),
                role("R2", PermChange.UPD, Map.of("useTp", "N", "retireTp", "SPLIT", "intoRoleIds", "R1")),
                role("R1", PermChange.UPD, Map.of("useTp", "N"))), small(), true).impact();
        List<Map<String, Object>> rows = (List<Map<String, Object>>) res.get("retire");
        assertThat(rows).extracting(r -> r.get("ROLE_ID"), r -> r.get("RETIRE_TP"), r -> r.get("INTO_ROLE_IDS"),
                        r -> r.get("GROUP_CNT"), r -> r.get("FAIL_CD"))
                .containsExactly(org.assertj.core.groups.Tuple.tuple("R2", "SPLIT", "R1", 1, "LOSS"),
                        org.assertj.core.groups.Tuple.tuple("R1", null, null, 1, "GROUP_LEFT"));
        assertThat(rows.get(0)).containsEntry("LOSE_USER_CNT", 3).containsOnlyKeys("ROLE_ID", "RETIRE_TP",
                "INTO_ROLE_IDS", "GROUP_CNT", "GAIN_USER_CNT", "LOSE_USER_CNT", "FAIL_CD");
    }

    @Test
    @DisplayName("newAddon — PLUS 인데 대신 줄 역할이 없으면 제안 ID·폴더 이름·B 를 든 그룹")
    @SuppressWarnings("unchecked")
    void newAddon() {
        // R2(O2) 에 O1 을 더하면 「R1(O1) + 화면 1개」, 남는 낱개(O2)만 가진 역할이 R2 말고 없다
        simStub = (g, c) -> List.of(new RoleSimilarity.Check("R2", RoleSimilarity.Verdict.WARN, "PLUS", null,
                        new RoleSimilarity.Plus("R2", "R1", 100.0, List.of("O2"), List.of())),
                new RoleSimilarity.Check("R9", RoleSimilarity.Verdict.WARN, "PLUS", null,
                        new RoleSimilarity.Plus("R9", "R1", 100.0, List.of("O2"), List.of("R3"))));
        Map<String, Object> res = service(List.of(PermChange.roleObj("R2", "O1", PermChange.ADD, "ADD,SAVE", "")), small(), true)
                .impact();
        List<Map<String, Object>> rows = (List<Map<String, Object>>) res.get("newAddon");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("ROLE_ID", "R2").containsEntry("BASE_ROLE_ID", "R1")
                .containsEntry("ADDED_OBJECT_IDS", "O2").containsEntry("SUGGEST_ROLE_ID", "R1_ADD")
                .containsEntry("SUGGEST_ROLE_NM", "설비 추가").containsEntry("GROUP_IDS", "G2");
        // 같은 화면의 값이 기준 역할과 다르면 「기준 + 더한 화면」이 원래 권한과 달라지므로 제안하지 않는다
        res = service(List.of(PermChange.roleObj("R2", "O1", PermChange.ADD, "ADD,SAVE,DEL", "")), small(), true).impact();
        assertThat((List<?>) res.get("newAddon")).isEmpty();
    }

    @Test
    @DisplayName("groupSame·roleWarn — 새 그룹이 기존 그룹과 같은 권한, 새 역할의 이름 금지어·폴더 2곳(추가 역할 화면 5개 이하는 제외)")
    @SuppressWarnings("unchecked")
    void groupSameAndRoleWarn() {
        Map<String, Object> res = service(List.of(
                new PermChange(PermChange.ROLEGROUP, "GN", "", PermChange.ADD, null, null, Map.of("roleGroupNm", "새 그룹")),
                PermChange.link(PermChange.GRP_ROLE, "GN", "R1", PermChange.ADD),
                role("NB", PermChange.ADD, Map.of("roleNm", "품목 복사", "roleDesc", "목적 목적 목적 목적")),
                PermChange.roleObj("NB", "O1", PermChange.ADD, "ADD", ""),
                PermChange.roleObj("NB", "O2", PermChange.ADD, "ADD", ""),
                role("NA", PermChange.ADD, Map.of("roleNm", "설비 추가", "roleKindTp", "A")),
                PermChange.roleObj("NA", "O1", PermChange.ADD, "SAVE", ""),
                PermChange.roleObj("NA", "O2", PermChange.ADD, "SAVE", "")), small(), true).impact();
        assertThat((List<Map<String, Object>>) res.get("groupSame"))
                .containsExactly(Map.of("ROLE_GROUP_ID", "GN", "SAME_GROUP_ID", "G1"));
        assertThat((List<Map<String, Object>>) res.get("roleWarn"))
                .extracting(w -> w.get("ROLE_ID"), w -> w.get("WARN_CD"), w -> w.get("DETAIL"))
                .containsExactly(org.assertj.core.groups.Tuple.tuple("NB", "NAME_WORD", "복사"),
                        org.assertj.core.groups.Tuple.tuple("NB", "FOLDER_MULTI", "설비 · 품목"));
    }

    @Test
    @DisplayName("FOLDER_MULTI — 이미 폴더 2곳인 역할의 버튼만 바꾸면 경고 없음, 없던 폴더가 생기면 경고")
    void folderMultiOnlyWhenFoldersGrow() {
        PermGraph two = small().applyChanges(List.of(PermChange.roleObj("R1", "O2", PermChange.ADD, "ADD", "")));
        List<PermChange> buttons = List.of(PermChange.roleObj("R1", "O1", PermChange.UPD, "SAVE", ""));
        assertThat(warnings().check(two, two.applyChanges(buttons), buttons)).isEmpty();
        List<PermChange> grow = List.of(PermChange.roleObj("R1", "O2", PermChange.ADD, "ADD", ""));
        assertThat(warnings().check(small(), small().applyChanges(grow), grow))
                .extracting(PermRoleWarnings.Warn::roleId, PermRoleWarnings.Warn::warnCd)
                .containsExactly(org.assertj.core.groups.Tuple.tuple("R1", "FOLDER_MULTI"));
    }

    @Test
    @DisplayName("ROLE UPD useTp=N — 그 역할을 가진 사람이 권한을 잃는다")
    void roleDisabled() {
        PermImpactCalculator.Result r = calc.compute(small(), List.of(role("R1", PermChange.UPD, Map.of("useTp", "N"))));
        assertThat(r.candidates()).containsExactly("u1", "u2");
        assertThat(r.loseUserCnt()).isEqualTo(2);
    }

    /** 비슷함 판정(기본 = 실제 core). 받은 그래프를 남긴다. */
    private final List<PermGraph> simGraphs = new ArrayList<>();
    private java.util.function.BiFunction<PermGraph, List<PermChange>, List<RoleSimilarity.Check>> simStub = (g, c) -> {
        simGraphs.add(g);
        return RoleSimilarity.checkDraft(g, c);
    };

    @Test
    @DisplayName("impact — summary 한 줄 + impacts 줄(이름·정렬된 코드)")
    @SuppressWarnings("unchecked")
    void serviceGrids() {
        Map<String, Object> res = service(List.of(PermChange.roleObj("R1", "O1", PermChange.UPD, "SAVE,DEL", "")),
                small(), true).impact();
        assertThat(res).containsOnlyKeys("summary", "impacts", "similar", "newAddon", "groupSame", "roleWarn", "retire");
        assertThat((List<?>) res.get("retire")).isEmpty();
        List<Map<String, Object>> summary = (List<Map<String, Object>>) res.get("summary");
        assertThat(summary).hasSize(1);
        assertThat(summary.get(0)).containsEntry("GAIN_USER_CNT", 2).containsEntry("LOSE_USER_CNT", 2).containsEntry("SCREEN_CNT", 1);
        List<Map<String, Object>> impacts = (List<Map<String, Object>>) res.get("impacts");
        assertThat(impacts).hasSize(2);
        assertThat(impacts.get(0)).containsEntry("USER_ID", "u1").containsEntry("USER_NM", "이름-u1")
                .containsEntry("OBJECT_ID", "O1").containsEntry("OBJECT_NM", "화면-O1")
                .containsEntry("GAINED", "DEL").containsEntry("LOST", "ADD");
    }

    @Test
    @DisplayName("초안 없음·빈 초안 — summary 0, impacts 빈 목록, 그래프를 읽지 않는다")
    @SuppressWarnings("unchecked")
    void noDraft() {
        Map<String, Object> res = service(List.of(), small(), false).impact();   // 빈 없어도 오류 없음
        assertThat(((List<Map<String, Object>>) res.get("summary")).get(0))
                .containsEntry("GAIN_USER_CNT", 0).containsEntry("LOSE_USER_CNT", 0).containsEntry("SCREEN_CNT", 0);
        assertThat((List<?>) res.get("impacts")).isEmpty();
        assertThat((List<?>) res.get("similar")).isEmpty();
        assertThat(simGraphs).isEmpty();
    }

    @Test
    @DisplayName("similar — 바뀐 역할마다 한 줄(BLOCK·WARN PLUS·OK), 칸 = 계약, 같은 적용 전 그래프로 판정")
    @SuppressWarnings("unchecked")
    void similarRows() {
        PermGraph g = small();
        simStub = (gr, c) -> {
            simGraphs.add(gr);
            return List.of(
                    new RoleSimilarity.Check("R1", RoleSimilarity.Verdict.BLOCK, "SAME",
                            new RoleSimilarity.Pair("R2", "R1", 100.0, 100.0, 100.0, 100.0, 3, 0, 0), null),
                    new RoleSimilarity.Check("R3", RoleSimilarity.Verdict.WARN, "PLUS",
                            new RoleSimilarity.Pair("R3", "R2", 60.0, 70.0, 60.0, 100.0, 6, 4, 0),
                            new RoleSimilarity.Plus("R3", "R2", 97.5, List.of("O2", "O3"), List.of("R4", "R5"))),
                    new RoleSimilarity.Check("R4", RoleSimilarity.Verdict.OK, "NONE", null, null));
        };
        Map<String, Object> res = service(List.of(PermChange.roleObj("R1", "O1", PermChange.UPD, "SAVE,DEL", "")), g, true)
                .impact();
        assertThat(simGraphs).containsExactly(g);
        List<Map<String, Object>> sim = (List<Map<String, Object>>) res.get("similar");
        assertThat(sim).hasSize(3);
        assertThat(sim).allSatisfy(row -> assertThat(row.keySet()).containsExactlyElementsOf(PermImpactService.SIM_COLS));
        assertThat(sim.get(0)).containsEntry("VERDICT", "BLOCK").containsEntry("REASON_CD", "SAME")
                .containsEntry("SIM_ROLE_ID", "R2").containsEntry("SAME_PCT", 100.0).containsEntry("CONTAIN_PCT", 100.0)
                .containsEntry("DIFF_CNT", 0).containsEntry("PLUS_BASE_ROLE_ID", null);
        assertThat(sim.get(1)).containsEntry("VERDICT", "WARN").containsEntry("SIM_ROLE_ID", "R2")
                .containsEntry("CONTAIN_PCT", 97.5).containsEntry("DIFF_CNT", 4).containsEntry("PLUS_BASE_ROLE_ID", "R2")
                .containsEntry("PLUS_OBJECT_IDS", "O2,O3").containsEntry("ALT_ROLE_IDS", "R4,R5");
        assertThat(sim.get(2)).containsEntry("ROLE_ID", "R4").containsEntry("VERDICT", "OK").containsEntry("REASON_CD", "NONE")
                .containsEntry("SIM_ROLE_ID", null).containsEntry("SAME_PCT", null).containsEntry("CONTAIN_PCT", null);
    }

    @Test
    @DisplayName("계산 빈이 없으면 PERM_NOT_READY")
    void notReady() {
        assertThatThrownBy(() -> service(List.of(PermChange.roleObj("R1", "O1", PermChange.UPD, "SAVE", "")), small(), false).impact())
                .isInstanceOf(BusinessException.class).hasMessageStartingWith("PERM_NOT_READY");
    }

    @Test
    @DisplayName("impacts 는 앞 500줄만, summary 는 전체 건수")
    @SuppressWarnings("unchecked")
    void cap500() {
        PermGraph g = synthetic(300, 10);   // 300명 × 10 오브젝트 = 3,000 행
        Map<String, Object> res = service(List.of(PermChange.roleObj("R", "O0", PermChange.UPD, "ADD", ""),
                PermChange.roleObj("R", "O1", PermChange.UPD, "ADD", "")), g, true).impact();
        // 두 오브젝트에서 SAVE 를 잃는다 → 300명 × 2 = 600 줄, 500 줄만 나간다
        List<Map<String, Object>> impacts = (List<Map<String, Object>>) res.get("impacts");
        assertThat(impacts).hasSize(PermImpactService.MAX_ROWS);
        assertThat(((List<Map<String, Object>>) res.get("summary")).get(0)).containsEntry("LOSE_USER_CNT", 300);
        assertThat(impacts.get(0).get("USER_ID")).isEqualTo("u0000");
    }

    // ────────────────────────────────────────────────────────────────
    // 측정 — 역할 1건 변경이 1,000명에 닿는 경우
    // ────────────────────────────────────────────────────────────────

    /** 사용자 수 × 오브젝트 수. 사용자 전원이 그룹 G → 역할 R. 오브젝트 O0..On, 역할 R 이 모든 오브젝트에 퍼미션. */
    private static PermGraph synthetic(int users, int objects) {
        Map<String, Set<String>> ug = new LinkedHashMap<>();
        for (int i = 0; i < users; i++) {
            ug.put(String.format("u%04d", i), Set.of("G"));
        }
        Map<String, ObjMeta> objs = new LinkedHashMap<>();
        Map<String, RolePerm> perms = new LinkedHashMap<>();
        for (int i = 0; i < objects; i++) {
            String id = "O" + i;
            objs.put(id, obj(id, "ADD,SAVE,DEL", "POP"));
            perms.put(id, perm("R", id, "ADD,SAVE", ""));
        }
        return new PermGraph(ug, Map.of("G", Set.of("R")), Map.of("R", new RoleMeta("R", "Y", null, null)),
                Map.of("G", new GroupMeta("G", "Y", null, null)), objs, Map.of("R", perms), List.of());
    }

    @Test
    @DisplayName("측정 — 역할 1건 변경 × 1,000명 × 1,004 오브젝트의 영향 계산(compute 만, loadAll·이름 조회 제외) ≤ 2초")
    void timing() {
        PermGraph g = synthetic(1000, 1004);
        List<PermChange> change = List.of(PermChange.roleObj("R", "O0", PermChange.UPD, "SAVE,DEL", ""));

        calc.compute(g, change, PermImpactService.MAX_ROWS);                      // 예열
        long best = Long.MAX_VALUE;
        PermImpactCalculator.Result r = null;
        StringBuilder runs = new StringBuilder();
        for (int i = 0; i < 3; i++) {
            long t0 = System.nanoTime();
            r = calc.compute(g, change, PermImpactService.MAX_ROWS);
            long d = System.nanoTime() - t0;
            runs.append(d / 1_000_000).append("ms ");
            best = Math.min(best, d);
        }
        long ms = best / 1_000_000;
        System.out.println("[PERM-IMPACT-TIMING] runs=" + runs + "best-of-3=" + ms + "ms candidates=" + r.candidates().size()
                + " rows=" + r.totalRows());
        assertThat(r.candidates()).hasSize(1000);
        assertThat(r.gainUserCnt()).isEqualTo(1000);
        assertThat(ms).isLessThanOrEqualTo(2000);
    }

    @Test
    @DisplayName("측정 — 1,000명이 모두 다른 그룹 조합이어도 유효 역할 집합이 같으면 한 번만 계산")
    void timingDistinctGroupsSameRoles() {
        PermGraph base = synthetic(1000, 1004);
        Map<String, Set<String>> ug = new LinkedHashMap<>();
        Map<String, Set<String>> gr = new LinkedHashMap<>(base.groupRoles());
        Map<String, GroupMeta> groups = new LinkedHashMap<>(base.groups());
        for (int i = 0; i < 1000; i++) {
            ug.put(String.format("u%04d", i), Set.of("G", "X" + i));
            gr.put("X" + i, Set.of("R"));
            groups.put("X" + i, new GroupMeta("X" + i, "Y", null, null));
        }
        PermGraph g = new PermGraph(ug, gr, base.roles(), groups, base.objects(), base.rolePerms(), List.of());
        List<PermChange> change = List.of(PermChange.roleObj("R", "O0", PermChange.UPD, "SAVE,DEL", ""));
        calc.compute(g, change, PermImpactService.MAX_ROWS);
        long t0 = System.nanoTime();
        PermImpactCalculator.Result r = calc.compute(g, change, PermImpactService.MAX_ROWS);
        long ms = (System.nanoTime() - t0) / 1_000_000;
        System.out.println("[PERM-IMPACT-DISTINCT-GROUPS-SAME-ROLES] " + ms + "ms");
        assertThat(r.gainUserCnt()).isEqualTo(1000);
        assertThat(ms).isLessThanOrEqualTo(2000);
    }

    @Test
    @DisplayName("측정(최악) — 1,000명이 모두 서로 다른 역할 집합(R + 개인 역할)이라 묶이지 않을 때 (상한 2초)")
    void timingDistinctRoleSets() {
        PermGraph base = synthetic(1000, 1004);
        Map<String, Set<String>> ug = new LinkedHashMap<>();
        Map<String, Set<String>> gr = new LinkedHashMap<>(base.groupRoles());
        Map<String, GroupMeta> groups = new LinkedHashMap<>(base.groups());
        Map<String, RoleMeta> roles = new LinkedHashMap<>(base.roles());
        Map<String, Map<String, RolePerm>> rp = new LinkedHashMap<>(base.rolePerms());
        for (int i = 0; i < 1000; i++) {
            String u = String.format("u%04d", i);
            ug.put(u, Set.of("G", "X" + i));
            gr.put("X" + i, Set.of("Q" + i));
            groups.put("X" + i, new GroupMeta("X" + i, "Y", null, null));
            roles.put("Q" + i, new RoleMeta("Q" + i, "Y", null, null));
            rp.put("Q" + i, Map.of("O1", perm("Q" + i, "O1", "ADD", "")));
        }
        PermGraph g = new PermGraph(ug, gr, roles, groups, base.objects(), rp, List.of());
        List<PermChange> change = List.of(PermChange.roleObj("R", "O0", PermChange.UPD, "SAVE,DEL", ""));
        calc.compute(g, change, PermImpactService.MAX_ROWS);
        long t0 = System.nanoTime();
        PermImpactCalculator.Result r = calc.compute(g, change, PermImpactService.MAX_ROWS);
        long ms = (System.nanoTime() - t0) / 1_000_000;
        System.out.println("[PERM-IMPACT-WORST-DISTINCT-ROLESETS] " + ms + "ms");
        assertThat(r.gainUserCnt()).isEqualTo(1000);
        assertThat(ms).isLessThanOrEqualTo(2000);
    }

    @Test
    @DisplayName("묶기 키(DefaultPermResolver#activeRolesOf)가 규칙대로다 — 사용 안 함·기간 밖 그룹/역할은 빠지고, 키가 같으면 효과도 같다")
    void roleSetKeyMatchesResolver() {
        PermGraph b = small();
        Map<String, Set<String>> ug = new LinkedHashMap<>();
        ug.put("a", Set.of("G1"));
        ug.put("b", Set.of("G1", "GN"));                     // GN = 사용 안 함
        ug.put("c", Set.of("G1", "GE"));                     // GE = 어제 끝난 그룹(자정 값)
        ug.put("d", Set.of("G1", "GL"));                     // GL = 오늘 자정 끝 → 오늘 끝까지 유효
        ug.put("e", Set.of("G3"));                           // G3 → 만료 역할 RX 만
        ug.put("f", Set.of("G2"));
        Map<String, Set<String>> gr = new LinkedHashMap<>(b.groupRoles());
        gr.put("GN", Set.of("R2"));
        gr.put("GE", Set.of("R2"));
        gr.put("GL", Set.of("R2"));
        gr.put("G3", Set.of("RX"));
        Map<String, GroupMeta> groups = new LinkedHashMap<>(b.groups());
        groups.put("GN", new GroupMeta("GN", "N", null, null));
        groups.put("GE", new GroupMeta("GE", "Y", null, java.time.LocalDateTime.of(2026, 11, 26, 0, 0)));
        groups.put("GL", new GroupMeta("GL", "Y", null, java.time.LocalDateTime.of(2026, 11, 27, 0, 0)));
        Map<String, RoleMeta> roles = new LinkedHashMap<>(b.roles());
        roles.put("RX", new RoleMeta("RX", "Y", null, java.time.LocalDateTime.of(2026, 1, 1, 12, 0)));
        PermGraph g = new PermGraph(ug, gr, roles, groups, b.objects(), b.rolePerms(), List.of());

        assertThat(resolver.activeRolesOf(g, "a")).containsExactly("R1");
        assertThat(resolver.activeRolesOf(g, "b")).containsExactly("R1");
        assertThat(resolver.activeRolesOf(g, "c")).containsExactly("R1");
        assertThat(resolver.activeRolesOf(g, "d")).containsExactly("R1", "R2");
        assertThat(resolver.activeRolesOf(g, "e")).isEmpty();
        assertThat(resolver.activeRolesOf(g, "f")).containsExactly("R2");
        // 키가 같으면 실제 resolver 의 효과·보임도 같다
        for (String x : List.of("a", "b", "c")) {
            assertThat(resolver.actionsOf(g, x)).isEqualTo(resolver.actionsOf(g, "a"));
            assertThat(resolver.visibleObjects(g, x)).isEqualTo(resolver.visibleObjects(g, "a"));
        }
        assertThat(resolver.actionsOf(g, "d")).containsKeys("O1", "O2");
        assertThat(resolver.actionsOf(g, "e")).isEmpty();
    }

    @Test
    @DisplayName("측정(최악) — 1,000명 그룹에 SYSADMIN 추가 = 약 100만 줄. 앞 500줄만 만들고 건수는 전체")
    void timingSysadminWorst() {
        PermGraph base = synthetic(1000, 1004);
        Map<String, RoleMeta> roles = new LinkedHashMap<>(base.roles());
        roles.put("SYSADMIN", new RoleMeta("SYSADMIN", "Y", null, null));
        PermGraph g = new PermGraph(base.userGroups(), base.groupRoles(), roles, base.groups(), base.objects(), base.rolePerms(), List.of());
        List<PermChange> change = List.of(PermChange.link(PermChange.GRP_ROLE, "G", "SYSADMIN", PermChange.ADD));
        calc.compute(g, change, PermImpactService.MAX_ROWS);
        Runtime rt = Runtime.getRuntime();
        System.gc();
        long m0 = rt.totalMemory() - rt.freeMemory();
        long t0 = System.nanoTime();
        PermImpactCalculator.Result r = calc.compute(g, change, PermImpactService.MAX_ROWS);
        long ms = (System.nanoTime() - t0) / 1_000_000;
        long m1 = rt.totalMemory() - rt.freeMemory();
        System.out.println("[PERM-IMPACT-WORST-SYSADMIN] " + ms + "ms totalRows=" + r.totalRows() + " heapDelta~" + (m1 - m0) / 1_000_000 + "MB");
        // R 이 이미 O 전부에 ADD,SAVE 를 줬으므로 SYSADMIN 은 DEL(·POP)을 더 준다 → 행 수 = 1000 x 1004
        assertThat(r.totalRows()).isEqualTo(1000L * 1004);
        assertThat(r.impacts()).hasSize(PermImpactService.MAX_ROWS);
        assertThat(r.gainUserCnt()).isEqualTo(1000);
        assertThat(r.screenCnt()).isEqualTo(1004);
        assertThat(r.impacts().get(0).userId()).isEqualTo("u0000");
        assertThat(ms).isLessThanOrEqualTo(2000);
    }

    // ────────────────────────────────────────────────────────────────
    // 규칙 경계(실제 계산기)
    // ────────────────────────────────────────────────────────────────

    private static PermGraph with(PermGraph g, Map<String, Set<String>> ug, Map<String, GroupMeta> groups,
                                  Map<String, RoleMeta> roles, Map<String, ObjMeta> objs) {
        return new PermGraph(ug == null ? g.userGroups() : ug, g.groupRoles(), roles == null ? g.roles() : roles,
                groups == null ? g.groups() : groups, objs == null ? g.objects() : objs, g.rolePerms(), g.menus());
    }

    @Test
    @DisplayName("USER_GRP DEL 로 마지막 그룹을 빼면 그 사람의 action 을 모두 잃는다")
    void lastGroupDel() {
        PermImpactCalculator.Result r = calc.compute(small(),
                List.of(PermChange.link(PermChange.USER_GRP, "u3", "G2", PermChange.DEL)));
        assertThat(r.candidates()).containsExactly("u3");
        assertThat(r.loseUserCnt()).isEqualTo(1);
        assertThat(r.gainUserCnt()).isZero();
        assertThat(r.impacts()).hasSize(1);
        assertThat(r.impacts().get(0).objectId()).isEqualTo("O2");
        assertThat(r.impacts().get(0).lost()).containsExactly("ADD");
        assertThat(r.screenCnt()).isEqualTo(1);
    }

    @Test
    @DisplayName("GRP_ROLE ADD SYSADMIN — 쓰는 오브젝트 전부의 (BTN∪POPUP) 중 없던 것을 얻는다, SCREEN_CNT = 쓰는 오브젝트 수")
    void sysadminGrant() {
        Map<String, RoleMeta> roles = new LinkedHashMap<>(small().roles());
        roles.put("SYSADMIN", new RoleMeta("SYSADMIN", "Y", null, null));
        PermGraph g = with(small(), null, null, roles, null);
        PermImpactCalculator.Result r = calc.compute(g,
                List.of(PermChange.link(PermChange.GRP_ROLE, "G2", "SYSADMIN", PermChange.ADD)));
        assertThat(r.candidates()).containsExactly("u3");
        assertThat(r.screenCnt()).isEqualTo(3);            // O1·O2·O3 전부
        assertThat(r.gainUserCnt()).isEqualTo(1);
        assertThat(r.impacts()).extracting(UserImpact::objectId).containsExactly("O1", "O2", "O3");
        assertThat(r.impacts().get(0).gained()).containsExactlyInAnyOrder("ADD", "SAVE", "DEL", "POP");
    }

    @Test
    @DisplayName("SYSADMIN 역할의 ROLE_OBJ 변경은 영향 0 (퍼미션 행을 보지 않는다)")
    void sysadminRoleObj() {
        Map<String, RoleMeta> roles = new LinkedHashMap<>(small().roles());
        roles.put("SYSADMIN", new RoleMeta("SYSADMIN", "Y", null, null));
        Map<String, Set<String>> gr = new LinkedHashMap<>(small().groupRoles());
        gr.put("G2", Set.of("R2", "SYSADMIN"));
        PermGraph base = small();
        PermGraph g = new PermGraph(base.userGroups(), gr, roles, base.groups(), base.objects(), base.rolePerms(), List.of());
        PermImpactCalculator.Result r = calc.compute(g,
                List.of(PermChange.roleObj("SYSADMIN", "O1", PermChange.ADD, "ADD", "")));
        assertThat(r.impacts()).isEmpty();
        assertThat(r.screenCnt()).isZero();
        assertThat(r.gainUserCnt()).isZero();
    }

    @Test
    @DisplayName("USE_TP N 그룹으로 들어가도 영향 0")
    void unusedGroup() {
        Map<String, GroupMeta> groups = new LinkedHashMap<>(small().groups());
        groups.put("G1", new GroupMeta("G1", "N", null, null));
        PermGraph g = with(small(), null, groups, null, null);
        PermImpactCalculator.Result r = calc.compute(g,
                List.of(PermChange.link(PermChange.USER_GRP, "u4", "G1", PermChange.ADD)));
        assertThat(r.impacts()).isEmpty();
        assertThat(r.gainUserCnt()).isZero();
        assertThat(r.screenCnt()).isZero();
    }

    @Test
    @DisplayName("기간이 끝난 역할의 ROLE_OBJ 변경은 영향 0")
    void expiredRole() {
        Map<String, RoleMeta> roles = new LinkedHashMap<>(small().roles());
        roles.put("R1", new RoleMeta("R1", "Y", null, java.time.LocalDateTime.of(2026, 1, 1, 0, 0)));
        PermGraph g = with(small(), null, null, roles, null);
        PermImpactCalculator.Result r = calc.compute(g,
                List.of(PermChange.roleObj("R1", "O1", PermChange.UPD, "SAVE,DEL", "")));
        assertThat(r.impacts()).isEmpty();
        assertThat(r.screenCnt()).isZero();
    }

    @Test
    @DisplayName("USE_TP N 오브젝트에 ROLE_OBJ ADD — 보임도 안 바뀐다")
    void unusedObject() {
        Map<String, ObjMeta> objs = new LinkedHashMap<>(small().objects());
        objs.put("O3", new ObjMeta("O3", "mcm", "N", List.of("ADD"), List.of(), null, null));
        PermGraph g = with(small(), null, null, null, objs);
        PermImpactCalculator.Result r = calc.compute(g,
                List.of(PermChange.roleObj("R1", "O3", PermChange.ADD, "ADD", "")));
        assertThat(r.impacts()).isEmpty();
        assertThat(r.screenCnt()).isZero();
    }

    @Test
    @DisplayName("limit — 건수는 전체, 줄은 앞 limit 줄(사용자·오브젝트 순)")
    void limitRows() {
        PermImpactCalculator.Result r = calc.compute(small(),
                List.of(PermChange.roleObj("R1", "O1", PermChange.UPD, "SAVE,DEL", "")), 1);
        assertThat(r.totalRows()).isEqualTo(2);
        assertThat(r.impacts()).hasSize(1);
        assertThat(r.impacts().get(0).userId()).isEqualTo("u1");
        assertThat(r.gainUserCnt()).isEqualTo(2);
    }
}
