/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-02
 * 내용: RoleSimilarity.checkPerms · rank 순수 단위 시험(역할 관리 저장 전 확인, 5단계 계약 §3.2 순서 7가지)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.similar;

import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity.Pair;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity.PermsCheck;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleSimilarity.Verdict;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.RoleMeta;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class RoleSimilarityCheckPermsTest {

    private final Map<String, Map<String, RolePerm>> perms = new LinkedHashMap<>();
    private final Map<String, RoleMeta> roles = new LinkedHashMap<>();

    private RoleSimilarityCheckPermsTest obj(String role, String obj, String btn) {
        perms.computeIfAbsent(role, k -> new LinkedHashMap<>()).put(obj, rp(role, obj, btn));
        return this;
    }

    private PermGraph graph() {
        return new PermGraph(Map.of(), Map.of(), roles, Map.of(), Map.of(), perms, List.of());
    }

    private static RolePerm rp(String role, String obj, String btn) {
        return new RolePerm(role, obj, btn == null || btn.isEmpty() ? List.of() : List.of(btn.split(",")), List.of(), "DP");
    }

    /** 저장 전 퍼미션 묶음. kv = obj, btn, obj, btn … */
    private static Map<String, RolePerm> set(String... kv) {
        Map<String, RolePerm> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put(kv[i], rp(null, kv[i], kv[i + 1]));
        }
        return m;
    }

    private static String seq(String p, int from, int to) {
        List<String> out = new ArrayList<>();
        for (int i = from; i <= to; i++) {
            out.add(p + i);
        }
        return String.join(",", out);
    }

    @Test
    void empty_perms_are_ok_empty() {
        PermsCheck c = RoleSimilarity.checkPerms(obj("R1", "O1", "a").graph(), null, Map.of());
        assertThat(c.verdict()).isEqualTo(Verdict.OK);
        assertThat(c.reasonCd()).isEqualTo("EMPTY");
        assertThat(c.rank()).isEmpty();
    }

    @Test
    void same_blocks_and_picks_smallest_role_id_on_tie() {
        obj("A2", "O1", "a,b").obj("A1", "O1", "a,b").obj("C", "O1", "a");
        PermsCheck c = RoleSimilarity.checkPerms(graph(), null, set("O1", "b,a"));
        assertThat(c.verdict()).isEqualTo(Verdict.BLOCK);
        assertThat(c.reasonCd()).isEqualTo("SAME");
        assertThat(c.needReason()).isFalse();
        assertThat(c.best().roleB()).isEqualTo("A1");
        assertThat(c.best().roleA()).isNull();
        assertThat(c.rank()).extracting(Pair::roleB).containsExactly("A1", "A2", "C");
    }

    @Test
    void subset_warns_with_smallest_superset_before_near() {
        // 낱개: NEW = O1|-| + t1..t18 (19). BIG = 20, HUGE = 21 → 둘 다 NEW 를 모두 가짐. BIG 일치율 95% 라도 SUBSET 이 먼저
        obj("HUGE", "O1", seq("t", 1, 20)).obj("BIG", "O1", seq("t", 1, 19));
        PermsCheck c = RoleSimilarity.checkPerms(graph(), "R9", set("O1", seq("t", 1, 18)));
        assertThat(c.verdict()).isEqualTo(Verdict.WARN);
        assertThat(c.reasonCd()).isEqualTo("SUBSET");
        assertThat(c.needReason()).isTrue();
        assertThat(c.subset().roleB()).isEqualTo("BIG");
        assertThat(c.best().roleB()).isEqualTo("BIG");
        assertThat(c.best().roleA()).isEqualTo("R9");
    }

    @Test
    void near_then_diff_small_then_plus_then_none() {
        obj("BIG", "O1", seq("t", 1, 19))                     // 낱개 20
                .obj("TINY", "O5", "a,b")                     // 낱개 3
                .obj("BASE", "O7", seq("s", 1, 20))           // 낱개 21
                .obj("FAR", "O9", seq("z", 1, 9));
        PermGraph g = graph();

        // 19 같음 / 합 21 = 90.5% → NEAR(차이 2 라도 NEAR 가 먼저)
        PermsCheck near = RoleSimilarity.checkPerms(g, null, set("O1", seq("t", 1, 18) + ",x"));
        assertThat(near.reasonCd()).isEqualTo("NEAR");
        assertThat(near.needReason()).isTrue();
        assertThat(near.best().samePct()).isEqualTo(90.5);

        // 2 같음 / 합 4 = 50%, 차이 2 → DIFF_SMALL
        PermsCheck small = RoleSimilarity.checkPerms(g, null, set("O5", "a,c"));
        assertThat(small.reasonCd()).isEqualTo("DIFF_SMALL");
        assertThat(small.best().roleB()).isEqualTo("TINY");
        assertThat(small.diffCnt()).isEqualTo(2);

        // BASE + 화면 3개 → PLUS(사유 없음)
        PermsCheck plus = RoleSimilarity.checkPerms(g, null,
                set("O7", seq("s", 1, 20), "X1", "v", "X2", "v", "X3", "v"));
        assertThat(plus.verdict()).isEqualTo(Verdict.WARN);
        assertThat(plus.reasonCd()).isEqualTo("PLUS");
        assertThat(plus.needReason()).isFalse();
        assertThat(plus.plus().baseRoleId()).isEqualTo("BASE");
        assertThat(plus.plus().addedObjectIds()).containsExactly("X1", "X2", "X3");
        assertThat(plus.best().roleB()).isEqualTo("BASE");

        PermsCheck none = RoleSimilarity.checkPerms(g, null, set("Q1", "q"));
        assertThat(none.verdict()).isEqualTo(Verdict.OK);
        assertThat(none.reasonCd()).isEqualTo("NONE");
        assertThat(none.best()).isNull();
    }

    @Test
    void existing_role_is_compared_with_new_perms_not_itself() {
        obj("R1", "O1", "a,b").obj("OFF", "O1", "a,b").obj("R2", "O2", "x");
        roles.put("OFF", new RoleMeta("OFF", "N", null, null));
        PermGraph g = graph();
        // R1 의 지금 퍼미션 그대로 → 자기 자신과 견주지 않음, OFF 는 비교 대상 아님 → NONE
        assertThat(RoleSimilarity.checkPerms(g, "R1", set("O1", "a,b")).reasonCd()).isEqualTo("NONE");
        // 사용 안 함 역할 OFF 를 R1 과 같게 → 새 퍼미션 기준으로 BLOCK
        PermsCheck off = RoleSimilarity.checkPerms(g, "OFF", set("O1", "a,b"));
        assertThat(off.reasonCd()).isEqualTo("SAME");
        assertThat(off.best().roleB()).isEqualTo("R1");
        // R1 을 R2 와 같게 → DB 의 옛 R1 퍼미션이 아니라 새 퍼미션으로 견줌
        PermsCheck r1 = RoleSimilarity.checkPerms(g, "R1", set("O2", "x"));
        assertThat(r1.reasonCd()).isEqualTo("SAME");
        assertThat(r1.best().roleB()).isEqualTo("R2");
        // SYSADMIN = 검사 안 함
        assertThat(RoleSimilarity.checkPerms(g, "SYSADMIN", set("O1", "a,b")).reasonCd()).isEqualTo("NONE");
    }

    @Test
    void rank_orders_by_same_pct_and_skips_roles_without_common_tokens() {
        obj("R", "O1", "a,b,c").obj("B", "O1", "a,b").obj("A", "O1", "a,b").obj("C", "O1", "a").obj("Z", "O9", "z");
        PermGraph g = graph();
        List<Pair> rank = RoleSimilarity.rank(g, RoleSimilarity.index(g), "R");
        assertThat(rank).extracting(Pair::roleB).containsExactly("A", "B", "C");
        assertThat(rank.get(0).samePct()).isEqualTo(75.0);
        assertThat(rank.get(0).aInBPct()).isEqualTo(75.0);
        assertThat(rank.get(0).bInAPct()).isEqualTo(100.0);
    }
}
