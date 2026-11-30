/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: RoleSimilarity 순수 단위 시험(in-memory PermGraph, DB 없음) — README 측정 예를 시험 값으로 쓴다
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.similar;

import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity.Check;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity.GroupPlus;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity.Pair;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity.Plus;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity.Verdict;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.RoleMeta;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

class RoleSimilarityTest {

    /** 역할별 권한 만들기 도구. obj("O1", "a,b", "p") 꼴. */
    private static final class G {
        final Map<String, Map<String, RolePerm>> perms = new LinkedHashMap<>();
        final Map<String, RoleMeta> roles = new LinkedHashMap<>();
        final Map<String, Set<String>> userGroups = new LinkedHashMap<>();
        final Map<String, Set<String>> groupRoles = new LinkedHashMap<>();

        G obj(String role, String obj, String btn, String popup) {
            perms.computeIfAbsent(role, k -> new LinkedHashMap<>())
                    .put(obj, new RolePerm(role, obj, csv(btn), csv(popup), "DP"));
            return this;
        }

        G meta(String role, String useTp) {
            roles.put(role, new RoleMeta(role, useTp, null, null));
            return this;
        }

        PermGraph build() {
            return new PermGraph(userGroups, groupRoles, roles, Map.of(), Map.of(), perms, List.of());
        }

        static List<String> csv(String s) {
            return s == null || s.isEmpty() ? List.of() : List.of(s.split(","));
        }
    }

    private static String seq(String p, int from, int to) {
        List<String> out = new ArrayList<>();
        for (int i = from; i <= to; i++) {
            out.add(p + i);
        }
        return String.join(",", out);
    }

    @Test
    void tokens_counts_screen_registration_and_skips_data_perm() {
        Map<String, RolePerm> m = new G().obj("R", "O1", "save,search", "pop").obj("R", "O2", null, null)
                .build().rolePerms().get("R");
        assertThat(RoleSimilarity.tokens(m))
                .containsExactlyInAnyOrder("O1|-|", "O1|B|save", "O1|B|search", "O1|P|pop", "O2|-|");
        assertThat(RoleSimilarity.screens(m)).containsExactly("O1", "O2");
    }

    /** README: MDM_STD_ADMIN·MDM_STEWARD 같은 값 59.2%, 같은 화면 96.4%. */
    @Test
    void pair_matches_readme_mdm_example() {
        G g = new G();
        for (int i = 1; i <= 28; i++) {
            g.obj("A", "S" + i, i <= 2 ? "search" : null, null);
        }
        for (int i = 1; i <= 27; i++) {
            g.obj("B", "S" + i, i <= 2 ? "search" : (i <= 21 ? "save" : null), null);
        }
        Pair p = RoleSimilarity.pair(g.build(), "A", "B");
        assertThat(p.samePct()).isEqualTo(59.2);
        assertThat(p.screenPct()).isEqualTo(96.4);
        assertThat(p.common()).isEqualTo(29);
        assertThat(p.onlyA() + p.onlyB()).isEqualTo(20);
    }

    /** README D15: 작은 역할 11 중 10 이 큰 역할 21 안 → 같은 값 45.5%, 포함 90.9%. */
    @Test
    void contain_pct_and_pairsAtLeast_pick_contained_pair() {
        PermGraph g = new G()
                .obj("SMALL", "O1", seq("t", 1, 10), null)
                .obj("BIG", "O1", seq("t", 1, 9), null).obj("BIG", "O2", seq("u", 1, 10), null)
                .obj("OTHER", "O9", "x", null)
                .build();
        Pair p = RoleSimilarity.pair(g, "SMALL", "BIG");
        assertThat(p.samePct()).isEqualTo(45.5);
        assertThat(p.aInBPct()).isEqualTo(90.9);

        List<Pair> pairs = RoleSimilarity.pairsAtLeast(g, RoleSimilarity.CONTAIN_PCT);
        assertThat(pairs).extracting(Pair::roleA, Pair::roleB).containsExactly(org.assertj.core.groups.Tuple.tuple("BIG", "SMALL"));
        assertThat(pairs.get(0).bInAPct()).isEqualTo(90.9);
    }

    @Test
    void checkDraft_blocks_same_role_and_nearest_skips_sysadmin_and_unused() {
        G base = new G()
                .obj("R1", "O1", "search,save", null).obj("R1", "O2", "search", null)
                .obj("SYSADMIN", "O1", "search,save", null).obj("SYSADMIN", "O2", "search", null)
                .obj("OFF", "O1", "search,save", null).obj("OFF", "O2", "search", null).meta("OFF", "N");
        PermGraph before = base.build();
        assertThat(RoleSimilarity.comparable(before, "SYSADMIN")).isFalse();
        assertThat(RoleSimilarity.comparable(before, "OFF")).isFalse();
        assertThat(RoleSimilarity.nearest(before, "R1")).isEmpty();

        List<PermChange> draft = List.of(
                PermChange.roleObj("NEW", "O1", PermChange.ADD, "save,search", null),
                PermChange.roleObj("NEW", "O2", PermChange.ADD, "search", null));
        List<Check> checks = RoleSimilarity.checkDraft(before, draft);
        assertThat(checks).hasSize(1);
        Check c = checks.get(0);
        assertThat(c.verdict()).isEqualTo(Verdict.BLOCK);
        assertThat(c.reasonCd()).isEqualTo("SAME");
        assertThat(c.best().roleB()).isEqualTo("R1");
        assertThat(c.best().samePct()).isEqualTo(100.0);
    }

    @Test
    void checkDraft_warns_near_and_diff_small_and_ok() {
        PermGraph before = new G()
                .obj("BIG", "O1", seq("t", 1, 19), null)   // 낱개 20
                .obj("TINY", "O5", "a,b", null)            // 낱개 3
                .obj("FAR", "O8", seq("z", 1, 9), null)
                .build();
        List<Check> checks = RoleSimilarity.checkDraft(before, List.of(
                PermChange.roleObj("N1", "O1", PermChange.ADD, seq("t", 1, 18), null),   // 19/20 = 95%
                PermChange.roleObj("N2", "O5", PermChange.ADD, "a,b,c", null),            // 3/4 = 75%, 차이 1
                PermChange.roleObj("N3", "O7", PermChange.ADD, "q", null)));
        assertThat(checks).extracting(Check::roleId, Check::verdict, Check::reasonCd).containsExactly(
                org.assertj.core.groups.Tuple.tuple("N1", Verdict.WARN, "NEAR"),
                org.assertj.core.groups.Tuple.tuple("N2", Verdict.WARN, "DIFF_SMALL"),
                org.assertj.core.groups.Tuple.tuple("N3", Verdict.OK, "NONE"));
        assertThat(checks.get(0).best().samePct()).isEqualTo(95.0);
        assertThat(checks.get(1).best().roleB()).isEqualTo("TINY");
    }

    /** README D16: 낱개 21개 역할에 화면 2개(낱개 4개)를 더하면 같은 값 84% → PLUS, 추가 역할 C 를 대안으로. */
    @Test
    void checkDraft_detects_plus_with_alt_role() {
        PermGraph before = new G()
                .obj("BASE", "O1", seq("t", 1, 20), null)   // 낱개 21
                .obj("ADDON", "X1", "view", null).obj("ADDON", "X2", "view", null)
                .obj("WIDE", "X1", "view", null).obj("WIDE", "X2", "view", null).obj("WIDE", "X3", "view", null)
                .build();
        List<PermChange> draft = new ArrayList<>();
        draft.add(PermChange.roleObj("NEW", "O1", PermChange.ADD, seq("t", 1, 20), null));
        draft.add(PermChange.roleObj("NEW", "X1", PermChange.ADD, "view", null));
        draft.add(PermChange.roleObj("NEW", "X2", PermChange.ADD, "view", null));
        Check c = RoleSimilarity.checkDraft(before, draft).get(0);
        assertThat(c.verdict()).isEqualTo(Verdict.WARN);
        assertThat(c.reasonCd()).isEqualTo("PLUS");
        assertThat(c.best().roleB()).isEqualTo("BASE");
        assertThat(c.best().samePct()).isEqualTo(84.0);
        Plus p = c.plus();
        assertThat(p.baseRoleId()).isEqualTo("BASE");
        assertThat(p.baseInRolePct()).isEqualTo(100.0);
        assertThat(p.addedObjectIds()).containsExactly("X1", "X2");
        assertThat(p.altRoleIds()).containsExactly("ADDON");   // WIDE 는 X3 까지 늘어 제외

        PermGraph after = before.applyChanges(draft);
        assertThat(RoleSimilarity.plusAll(after)).extracting(Plus::roleId).contains("NEW");
    }

    /** 기존 역할이 95~99.9% 만 들어 있으면 A + C 가 B 보다 커지므로 대안을 주지 않는다. 진짜 기존 역할이 먼저 온다. */
    @Test
    void plusOf_gives_no_alt_when_base_not_fully_inside_and_ranks_real_base_first() {
        PermGraph before = new G()
                .obj("BASE", "O1", seq("t", 1, 20), null)   // 낱개 21
                .obj("ADDON", "X1", "view", null)
                .build();
        PermGraph after = before.applyChanges(List.of(
                PermChange.roleObj("NEW", "O1", PermChange.ADD, seq("t", 1, 19), null),
                PermChange.roleObj("NEW", "X1", PermChange.ADD, "view", null)));
        List<Plus> plus = RoleSimilarity.plusOf(after, "NEW");
        assertThat(plus).extracting(Plus::baseRoleId).containsExactly("BASE", "ADDON");
        assertThat(plus.get(0).baseInRolePct()).isEqualTo(95.2);
        assertThat(plus.get(0).altRoleIds()).isEmpty();
    }

    /** 99.95% 가 반올림으로 100 이 되어도 차이가 있으면 BLOCK 이 아니다. */
    @Test
    void checkDraft_does_not_block_on_rounded_100() {
        PermGraph before = new G().obj("BIG", "O1", seq("t", 1, 1999), null).build();   // 낱개 2000
        Check c = RoleSimilarity.checkDraft(before, List.of(
                PermChange.roleObj("NEW", "O1", PermChange.ADD, seq("t", 1, 1998), null))).get(0);
        assertThat(c.best().samePct()).isEqualTo(100.0);
        assertThat(c.verdict()).isEqualTo(Verdict.WARN);
        assertThat(c.reasonCd()).isEqualTo("NEAR");
    }

    @Test
    void usersOf_folderCnt_groupPlus() {
        G g = new G().obj("R1", "O1", "a", null).obj("R1", "O2", "a", null).obj("R1", "O3", null, null)
                .obj("R2", "O1", "a", null);
        g.groupRoles.put("G1", Set.of("R1"));
        g.groupRoles.put("G2", Set.of("R1", "R2"));
        g.groupRoles.put("G3", Set.of("R2"));
        g.userGroups.put("u1", Set.of("G1"));
        g.userGroups.put("u2", Set.of("G2", "G3"));
        g.userGroups.put("u3", Set.of("G3"));
        PermGraph pg = g.build();

        assertThat(RoleSimilarity.usersOf(pg, "R1")).containsExactly("u1", "u2");
        assertThat(RoleSimilarity.folderCnt(pg, Map.of("O1", "F1", "O2", "F2")))
                .containsEntry("R1", 2).containsEntry("R2", 1);
        assertThat(RoleSimilarity.groupPlus(pg)).containsExactly(
                new GroupPlus("G2", "G1", "R2"), new GroupPlus("G2", "G3", "R1"));
    }

    @Test
    void suggestAddonId_skips_taken_ids_and_gives_blank_over_30_chars() {
        assertThat(RoleSimilarity.suggestAddonId(new G().obj("A", "O1", "a", null).build(), "A")).isEqualTo("A_ADD");
        // 메타만 있는 역할(초안 ROLE ADD)·대소문자만 다른 ID 도 「있음」
        PermGraph g = new G().obj("a_add", "O1", "a", null).meta("A_ADD2", "Y").build();
        assertThat(RoleSimilarity.suggestAddonId(g, "A")).isEqualTo("A_ADD3");
        String base = "B".repeat(26);
        assertThat(RoleSimilarity.suggestAddonId(g, base)).isEqualTo(base + "_ADD");
        assertThat(RoleSimilarity.suggestAddonId(g, base + "B")).isEmpty();
    }

    @Test
    void checkDraft_includes_role_added_by_draft() {
        PermGraph before = new G().obj("A", "O1", "x,y", null).build();
        List<Check> checks = RoleSimilarity.checkDraft(before, List.of(
                new PermChange(PermChange.ROLE, "NEW", "", PermChange.ADD, null, null, Map.of("roleNm", "새 역할")),
                PermChange.roleObj("NEW", "O1", PermChange.ADD, "x,y", "")));
        assertThat(checks).extracting(Check::roleId, Check::verdict).containsExactly(
                org.assertj.core.groups.Tuple.tuple("NEW", Verdict.BLOCK));
    }

    @Test
    void readEditSplit_true_only_when_extra_values_are_edit() {
        PermGraph g = new G()
                .obj("VIEW", "O1", "search", null)
                .obj("EDIT", "O1", "search,save,delete", null)
                .obj("EDIT2", "O1", "search,excel", null)
                .build();
        assertThat(RoleSimilarity.readEditSplit(g, RoleSimilarity.pair(g, "VIEW", "EDIT"))).isTrue();
        assertThat(RoleSimilarity.readEditSplit(g, RoleSimilarity.pair(g, "VIEW", "EDIT2"))).isFalse();
        assertThat(RoleSimilarity.readEditSplit(g, RoleSimilarity.pair(g, "EDIT", "VIEW"))).isTrue();
    }

    /** 색인 재사용 overload 는 색인을 안 넘기는 메서드와 같은 값을 낸다(여러 역할 · 색인 밖 역할 포함). */
    @Test
    void index_overloads_match_plain_methods() {
        G g = new G()
                .obj("BASE", "O1", seq("t", 1, 20), null)
                .obj("ADDON", "X1", "view", null).obj("ADDON", "X2", "view", null)
                .obj("WIDE", "X1", "view", null).obj("WIDE", "X2", "view", null).obj("WIDE", "X3", "view", null)
                .obj("BIGGER", "O1", seq("t", 1, 20), null).obj("BIGGER", "X1", "view", null).obj("BIGGER", "X2", "view", null)
                .obj("COPY", "O1", seq("t", 1, 20), null)
                .obj("SYSADMIN", "O1", seq("t", 1, 20), null)
                .obj("OFF", "O1", seq("t", 1, 20), null).meta("OFF", "N");
        PermGraph graph = g.build();
        RoleSimilarity.Index idx = RoleSimilarity.index(graph);
        for (double min : new double[] {0, 50, 90, 100}) {
            assertThat(RoleSimilarity.pairsAtLeast(graph, idx, min)).isEqualTo(RoleSimilarity.pairsAtLeast(graph, min));
        }
        assertThat(RoleSimilarity.pairsAtLeast(graph, 90)).isNotEmpty();
        assertThat(RoleSimilarity.plusAll(graph, idx)).isEqualTo(RoleSimilarity.plusAll(graph));
        assertThat(RoleSimilarity.plusAll(graph)).isNotEmpty();
        for (String r : List.of("BASE", "ADDON", "WIDE", "BIGGER", "COPY", "SYSADMIN", "OFF", "NOPE")) {
            assertThat(RoleSimilarity.nearest(graph, idx, r)).isEqualTo(RoleSimilarity.nearest(graph, r));
            assertThat(RoleSimilarity.plusOf(graph, idx, r)).isEqualTo(RoleSimilarity.plusOf(graph, r));
        }
    }

    /** 색인에 없는 역할(기준 밖·초안 역할)도 색인 한 개로 비교할 수 있다. */
    @Test
    void index_serves_role_outside_index() {
        PermGraph graph = new G().obj("A", "O1", "x,y", null).obj("A", "O2", "x", null)
                .obj("OUT", "O1", "x,y", null).obj("OUT", "O2", "x", null).meta("OUT", "N").build();
        RoleSimilarity.Index idx = RoleSimilarity.index(graph);
        Pair p = RoleSimilarity.nearest(graph, idx, "OUT").orElseThrow();
        assertThat(p.roleB()).isEqualTo("A");
        assertThat(p.samePct()).isEqualTo(100.0);
        assertThat(p.common()).isEqualTo(5);
    }
}
