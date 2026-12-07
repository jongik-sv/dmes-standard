/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: RoleCleanPlan 순수 단위 시험(in-memory PermGraph, DB 없음)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.similar;

import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleCleanPlan.MergePlan;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleCleanPlan.OnlyItem;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleCleanPlan.Retire;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleCleanPlan.SplitPlan;
import com.dongkuk.dmes.mcm.csa.commPermBench.similar.RoleCleanPlan.SplitTp;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RoleCleanPlanTest {

    private static final class G {
        final Map<String, Map<String, RolePerm>> perms = new LinkedHashMap<>();
        final Map<String, Set<String>> userGroups = new LinkedHashMap<>();
        final Map<String, Set<String>> groupRoles = new LinkedHashMap<>();

        G obj(String role, String obj, String btn, String popup) {
            return obj(role, obj, btn, popup, null);
        }

        G obj(String role, String obj, String btn, String popup, String dataPerm) {
            perms.computeIfAbsent(role, k -> new LinkedHashMap<>())
                    .put(obj, new RolePerm(role, obj, csv(btn), csv(popup), dataPerm));
            return this;
        }

        G group(String grp, String... roles) {
            groupRoles.put(grp, new LinkedHashSet<>(List.of(roles)));
            return this;
        }

        G user(String user, String... groups) {
            userGroups.put(user, new LinkedHashSet<>(List.of(groups)));
            return this;
        }

        PermGraph build() {
            return new PermGraph(userGroups, groupRoles, Map.of(), Map.of(), Map.of(), perms, List.of());
        }

        static List<String> csv(String s) {
            return s == null || s.isEmpty() ? List.of() : List.of(s.split(","));
        }
    }

    private static PermChange roleUpd(String role, String retireTp, String into) {
        Map<String, String> a = new LinkedHashMap<>();
        a.put("useTp", "N");
        if (retireTp != null) {
            a.put("retireTp", retireTp);
        }
        if (into != null) {
            a.put("intoRoleIds", into);
        }
        return new PermChange(PermChange.ROLE, role, "", PermChange.UPD, null, null, a);
    }

    @Test
    void isReadToken_agreesWithRoleSimilarityReadEditSplit() {
        for (String v : List.of("save", "delete", "approve", "searchX", "view", "query", "getList", "listA",
                "poLov", "excel", "print", "export", "download", "upload")) {
            PermGraph g = new G().obj("S", "O1", "searchX", null).obj("Big", "O1", "searchX," + v, null).build();
            if (v.equals("searchX")) {
                continue;
            }
            RoleSimilarity.Pair p = RoleSimilarity.pair(g, "S", "Big");
            // 큰 역할에만 있는 값이 편집용이면 「조회 ⊂ 편집」 쌍이다
            assertThat(RoleSimilarity.readEditSplit(g, p)).as(v).isEqualTo(!RoleCleanPlan.isReadToken("O1|B|" + v));
        }
    }

    // ------------------------------------------------------------------ 합치기

    private static G mergeGraph() {
        return new G()
                .obj("A", "O1", "searchX,save", null)
                .obj("B", "O1", "searchX", null).obj("B", "O2", "searchY", null)
                .group("G1", "B").group("G2", "A", "B").group("G3", "A")
                .user("u1", "G1").user("u2", "G2").user("u3", "G3").user("u4", "G3");
    }

    @Test
    void mergePlan_groupsAndOnlyItemsAndCounts() {
        MergePlan m = RoleCleanPlan.merge(mergeGraph().build(), "A", "B");
        assertThat(m.groupIds()).containsExactly("G1", "G2");
        assertThat(m.groupsHaveKeep()).containsExactly("G2");
        assertThat(m.onlyRetire()).hasSize(1);
        OnlyItem it = m.onlyRetire().get(0);
        assertThat(it.objectId()).isEqualTo("O2");
        assertThat(it.register()).isTrue();
        assertThat(it.btn()).containsExactly("searchY");
        assertThat(it.addGainUserCnt()).isEqualTo(2);   // u3,u4 (u2 는 B 로 이미 가짐)
        assertThat(it.dropLoseUserCnt()).isEqualTo(2);  // u1,u2 는 B 를 잃어 O2 도 잃음
        assertThat(m.keepOnlyGainUserCnt()).isEqualTo(1); // u1 만 A 의 save 를 새로 얻음
        assertThat(m.dataPerm()).isFalse();
    }

    @Test
    void mergePlan_dataPermFlagAndBadInput() {
        PermGraph g = mergeGraph().obj("B", "O3", "x", null, "DP").build();
        assertThat(RoleCleanPlan.merge(g, "A", "B").dataPerm()).isTrue();
        assertThatThrownBy(() -> RoleCleanPlan.merge(g, "A", "A")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> RoleCleanPlan.merge(g, "A", "SYSADMIN")).isInstanceOf(IllegalArgumentException.class);
    }

    // ------------------------------------------------------------------ 나누기

    private static G splitGraph() {
        return new G()
                .obj("X", "O1", "searchA,save", "pp").obj("X", "O2", "searchB", null).obj("X", "O3", "searchC", null)
                .group("G1", "X").user("u1", "G1").user("u2", "G1");
    }

    @Test
    void split_folder_partsIdsNamesAndNoLoss() {
        Map<String, String> fo = Map.of("O1", "F1", "O2", "F1", "O3", "F2");
        SplitPlan p = RoleCleanPlan.split(splitGraph().build(), "X", SplitTp.FOLDER, fo,
                Map.of("F1", "영업", "F2", "재고"), null);
        assertThat(p.blockCd()).isNull();
        assertThat(p.groupIds()).containsExactly("G1");
        assertThat(p.userCnt()).isEqualTo(2);
        assertThat(p.parts()).extracting(RoleCleanPlan.Part::suggestId).containsExactly("X_1", "X_2");
        assertThat(p.parts()).extracting(RoleCleanPlan.Part::suggestNm).containsExactly("영업 담당", "재고 담당");
        assertThat(p.parts().get(0).perms().keySet()).containsExactly("O1", "O2");
        assertThat(p.parts().get(0).folderId()).isEqualTo("F1");
        assertThat(p.lostTokens()).isEmpty();
    }

    @Test
    void split_folder_onePartAndTooMany() {
        SplitPlan one = RoleCleanPlan.split(splitGraph().build(), "X", SplitTp.FOLDER,
                Map.of("O1", "F1", "O2", "F1", "O3", "F1"), Map.of(), null);
        assertThat(one.blockCd()).isEqualTo("ONE_PART");
        assertThat(one.parts()).isEmpty();

        G many = new G().group("G1", "X").user("u1", "G1");
        Map<String, String> fo = new LinkedHashMap<>();
        for (int i = 1; i <= RoleCleanPlan.SPLIT_MAX_PARTS + 1; i++) {
            many.obj("X", "O" + i, "search" + i, null);
            fo.put("O" + i, "F" + i);
        }
        SplitPlan p = RoleCleanPlan.split(many.build(), "X", SplitTp.FOLDER, fo, Map.of(), null);
        assertThat(p.blockCd()).isEqualTo("SPLIT_TOO_MANY");
        assertThat(p.parts()).isEmpty();
    }

    @Test
    void split_screen_sharedScreenGoesToBothAndMissingIsLoss() {
        PermGraph g = splitGraph().build();
        SplitPlan ok = RoleCleanPlan.split(g, "X", SplitTp.SCREEN, null, null, Map.of("O1", 0, "O2", 1, "O3", 2));
        assertThat(ok.blockCd()).isNull();
        assertThat(ok.parts().get(0).perms().keySet()).containsExactly("O1", "O3");
        assertThat(ok.parts().get(1).perms().keySet()).containsExactly("O2", "O3");
        assertThat(ok.parts()).extracting(RoleCleanPlan.Part::suggestId).containsExactly("X_1", "X_2");

        SplitPlan loss = RoleCleanPlan.split(g, "X", SplitTp.SCREEN, null, null, Map.of("O1", 0, "O2", 1));
        assertThat(loss.blockCd()).isEqualTo("LOSS");
        assertThat(loss.lostTokens()).contains("O3|-|", "O3|B|searchC");
    }

    @Test
    void split_readEdit_classifiesAndNamesIds() {
        SplitPlan p = RoleCleanPlan.split(splitGraph().build(), "X", "영업", SplitTp.READEDIT, null, null, null);
        assertThat(p.blockCd()).isNull();
        assertThat(p.parts()).extracting(RoleCleanPlan.Part::suggestId).containsExactly("X_VIEW", "X_EDIT");
        assertThat(p.parts()).extracting(RoleCleanPlan.Part::suggestNm).containsExactly("영업 조회", "영업 편집");
        RoleCleanPlan.Part view = p.parts().get(0);
        RoleCleanPlan.Part edit = p.parts().get(1);
        assertThat(view.perms().get("O1").btnPerm()).containsExactly("searchA");
        assertThat(view.perms().get("O1").popupPerm()).containsExactly("pp");
        assertThat(edit.perms().get("O1").btnPerm()).containsExactly("save");
        assertThat(edit.perms().get("O1").popupPerm()).isEmpty();
        assertThat(edit.perms().keySet()).containsExactly("O1", "O2", "O3"); // 화면 등록은 둘 다
        assertThat(p.lostTokens()).isEmpty();
        assertThat(RoleCleanPlan.isReadToken("O1|B|searchA")).isTrue();
        assertThat(RoleCleanPlan.isReadToken("O1|B|excel")).isTrue();
        assertThat(RoleCleanPlan.isReadToken("O1|B|save")).isFalse();
        assertThat(RoleCleanPlan.isReadToken("O1|-|")).isFalse();
    }

    @Test
    void split_readEdit_aiPermStaysWithinEachPart() {
        G b = splitGraph();
        // X 의 O1 AI = searchA·pp 만(save 는 AI 에서 뺐다, D48)
        b.perms.get("X").put("O1", new RolePerm("X", "O1", List.of("searchA", "save"), List.of("pp"), List.of("searchA", "pp"), null));
        SplitPlan p = RoleCleanPlan.split(b.build(), "X", "영업", SplitTp.READEDIT, null, null, null);
        RoleCleanPlan.Part view = p.parts().get(0);
        RoleCleanPlan.Part edit = p.parts().get(1);
        assertThat(view.perms().get("O1").aiPerm()).containsExactly("searchA", "pp");
        assertThat(edit.perms().get("O1").aiPerm()).isEmpty();               // save 는 X 에서도 AI 밖
        assertThat(view.perms().get("O2").aiPerm()).containsExactly("searchB"); // 처음 값 그대로 이어받음
    }

    @Test
    void split_readEdit_reusesEqualRoleAndBumpsTakenId() {
        PermGraph g = splitGraph()
                .obj("Y", "O1", "searchA", "pp").obj("Y", "O2", "searchB", null).obj("Y", "O3", "searchC", null)
                .obj("X_VIEW", "Z9", "q", null)
                .build();
        SplitPlan p = RoleCleanPlan.split(g, "X", SplitTp.READEDIT, null, null, null);
        assertThat(p.parts().get(0).reuseRoleId()).isEqualTo("Y");       // 조회 부분 = 기존 Y 와 낱개 100% 같음
        assertThat(p.parts().get(0).suggestId()).isEqualTo("X_VIEW2");  // X_VIEW 는 이미 있음
        assertThat(p.parts().get(1).reuseRoleId()).isNull();
        assertThat(p.parts().get(1).standardRoleId()).isNull(); // 이름 없는 그래프라 항상 null
    }

    @Test
    void split_idBlankWhenTooLong() {
        String longId = "ABCDEFGHIJKLMNOPQRSTUVWXYZ_ABC"; // 30자 → _1 을 붙이면 넘음
        G b = new G().group("G1", longId).user("u1", "G1")
                .obj(longId, "O1", "a", null).obj(longId, "O2", "b", null);
        SplitPlan p = RoleCleanPlan.split(b.build(), longId, SplitTp.SCREEN, null, null, Map.of("O1", 0, "O2", 1));
        assertThat(p.parts()).extracting(RoleCleanPlan.Part::suggestId).containsExactly("", "");
    }

    @Test
    void split_plus_newAddonForRemainderAndReuseOfAlt() {
        G b = new G()
                .obj("A", "O1", "searchA,save", null).obj("A", "O0", "searchZ", null)
                .obj("X", "O1", "searchA,save", null).obj("X", "O0", "searchZ", null).obj("X", "O2", "searchB", null)
                .group("G1", "X").user("u1", "G1");
        Map<String, String> fo = Map.of("O2", "F2");
        SplitPlan p = RoleCleanPlan.split(b.build(), "X", "영업", SplitTp.PLUS, fo, Map.of("F2", "재고"), null);
        assertThat(p.blockCd()).isNull();
        assertThat(p.parts().get(0).reuseRoleId()).isEqualTo("A");
        RoleCleanPlan.Part add = p.parts().get(1);
        assertThat(add.reuseRoleId()).isNull();
        assertThat(add.roleKindTp()).isEqualTo("A");
        assertThat(add.suggestId()).isEqualTo("A_ADD");
        assertThat(add.suggestNm()).isEqualTo("재고 추가");
        assertThat(add.perms().keySet()).containsExactly("O2");

        // 같은 낱개만 가진 기존 역할 C 가 있으면 다시 씀
        G c = new G()
                .obj("A", "O1", "searchA,save", null).obj("A", "O0", "searchZ", null)
                .obj("X", "O1", "searchA,save", null).obj("X", "O0", "searchZ", null).obj("X", "O2", "searchB", null)
                .obj("C", "O2", "searchB", null)
                .group("G1", "X").user("u1", "G1");
        SplitPlan q = RoleCleanPlan.split(c.build(), "X", SplitTp.PLUS, null, null, null);
        assertThat(q.parts().get(0).reuseRoleId()).isEqualTo("A");
        assertThat(q.parts().get(1).reuseRoleId()).isEqualTo("C");
        assertThat(q.parts().get(1).suggestId()).isEqualTo("C");
    }

    @Test
    void split_dataPermBlocksAndBadRoleThrows() {
        PermGraph g = splitGraph().obj("X", "O4", "q", null, "DP").build();
        SplitPlan p = RoleCleanPlan.split(g, "X", SplitTp.READEDIT, null, null, null);
        assertThat(p.dataPerm()).isTrue();
        assertThat(p.blockCd()).isEqualTo("DATA_PERM");
        assertThatThrownBy(() -> RoleCleanPlan.split(g, "NOPE", SplitTp.FOLDER, null, null, null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    // ------------------------------------------------------------------ 없앤 역할 검사

    @Test
    void checkRetire_mergeOkAndGroupLeftAndIntoMissing() {
        PermGraph before = mergeGraph().build();
        List<PermChange> ok = new ArrayList<>(List.of(
                PermChange.link(PermChange.GRP_ROLE, "G1", "B", PermChange.DEL),
                PermChange.link(PermChange.GRP_ROLE, "G1", "A", PermChange.ADD),
                PermChange.link(PermChange.GRP_ROLE, "G2", "B", PermChange.DEL),
                roleUpd("B", "MERGE", "A")));
        Retire r = RoleCleanPlan.checkRetire(before, before.applyChanges(ok), ok).get(0);
        assertThat(r.failCd()).isNull();
        assertThat(r.groupCnt()).isEqualTo(2);
        assertThat(r.loseUserCnt()).isEqualTo(2);   // O2 를 버림: u1,u2
        assertThat(r.gainUserCnt()).isEqualTo(1);   // u1 이 A 의 save 를 얻음

        List<PermChange> left = List.of(roleUpd("B", "MERGE", "A"));
        assertThat(RoleCleanPlan.checkRetire(before, before.applyChanges(left), left).get(0).failCd())
                .isEqualTo("GROUP_LEFT");

        List<PermChange> missing = List.of(
                PermChange.link(PermChange.GRP_ROLE, "G1", "B", PermChange.DEL),
                PermChange.link(PermChange.GRP_ROLE, "G2", "B", PermChange.DEL),
                roleUpd("B", "MERGE", "A"));
        assertThat(RoleCleanPlan.checkRetire(before, before.applyChanges(missing), missing).get(0).failCd())
                .isEqualTo("INTO_MISSING"); // G1 은 A 를 받지 못함
    }

    @Test
    void checkRetire_splitLossAndDataPermAndNoRetireTpOnlyWarns() {
        PermGraph before = splitGraph().build();
        // 부분 R1 은 O1 만, R2 는 O2 만 — O3 를 잃음
        List<PermChange> loss = List.of(
                PermChange.roleObj("R1", "O1", PermChange.ADD, "searchA,save", "pp"),
                PermChange.roleObj("R2", "O2", PermChange.ADD, "searchB", null),
                PermChange.link(PermChange.GRP_ROLE, "G1", "X", PermChange.DEL),
                PermChange.link(PermChange.GRP_ROLE, "G1", "R1", PermChange.ADD),
                PermChange.link(PermChange.GRP_ROLE, "G1", "R2", PermChange.ADD),
                roleUpd("X", "SPLIT", "R1,R2"));
        Retire r = RoleCleanPlan.checkRetire(before, before.applyChanges(loss), loss).get(0);
        assertThat(r.failCd()).isEqualTo("LOSS");
        assertThat(r.loseUserCnt()).isEqualTo(2);
        assertThat(r.intoRoleIds()).containsExactly("R1", "R2");

        PermGraph dp = splitGraph().obj("X", "O4", "q", null, "DP").build();
        List<PermChange> d = List.of(
                PermChange.link(PermChange.GRP_ROLE, "G1", "X", PermChange.DEL),
                PermChange.link(PermChange.GRP_ROLE, "G1", "R1", PermChange.ADD),
                roleUpd("X", "MERGE", "R1"));
        assertThat(RoleCleanPlan.checkRetire(dp, dp.applyChanges(d), d).get(0).failCd()).isEqualTo("DATA_PERM");

        List<PermChange> plain = List.of(roleUpd("X", null, null));
        Retire w = RoleCleanPlan.checkRetire(before, before.applyChanges(plain), plain).get(0);
        assertThat(w.failCd()).isEqualTo("GROUP_LEFT");
        assertThat(w.retireTp()).isNull();
    }

    @Test
    void checkRetire_mergeIntoExistingRoleWithDataPermFails() {
        // 남길 역할 A 의 DATA_PERM 줄은 초안이 건드리지 않아도 B 를 받던 사람에게 새로 간다
        PermGraph before = mergeGraph().obj("A", "O9", "q", null, "DP").build();
        List<PermChange> d = List.of(
                PermChange.link(PermChange.GRP_ROLE, "G1", "B", PermChange.DEL),
                PermChange.link(PermChange.GRP_ROLE, "G1", "A", PermChange.ADD),
                PermChange.link(PermChange.GRP_ROLE, "G2", "B", PermChange.DEL),
                roleUpd("B", "MERGE", "A"));
        assertThat(RoleCleanPlan.checkRetire(before, before.applyChanges(d), d).get(0).failCd()).isEqualTo("DATA_PERM");
    }

    @Test
    void checkRetire_splitReusingExistingRoleWithDataPermFails() {
        // 나눈 부분 대신 다시 쓰는 기존 역할 E 에 DATA_PERM
        PermGraph before = splitGraph().obj("E", "O3", "searchC", null, "DP").build();
        List<PermChange> d = List.of(
                PermChange.roleObj("R1", "O1", PermChange.ADD, "searchA,save", "pp"),
                PermChange.roleObj("R1", "O2", PermChange.ADD, "searchB", null),
                PermChange.link(PermChange.GRP_ROLE, "G1", "X", PermChange.DEL),
                PermChange.link(PermChange.GRP_ROLE, "G1", "R1", PermChange.ADD),
                PermChange.link(PermChange.GRP_ROLE, "G1", "E", PermChange.ADD),
                roleUpd("X", "SPLIT", "R1,E"));
        assertThat(RoleCleanPlan.checkRetire(before, before.applyChanges(d), d).get(0).failCd()).isEqualTo("DATA_PERM");
    }

    @Test
    void checkRetire_unrelatedGroupDelForSamePersonIsNotLoss() {
        PermGraph before = splitGraph().obj("Z", "OZ", "zoom", null).group("GU", "Z").user("u1", "G1", "GU").build();
        // X 를 R1,R2 로 나눠 O1~O3 를 모두 지킨다. 같은 초안이 u1 의 무관한 그룹 GU 도 뗀다.
        List<PermChange> d = List.of(
                PermChange.roleObj("R1", "O1", PermChange.ADD, "searchA,save", "pp"),
                PermChange.roleObj("R1", "O2", PermChange.ADD, "searchB", null),
                PermChange.roleObj("R2", "O3", PermChange.ADD, "searchC", null),
                PermChange.link(PermChange.GRP_ROLE, "G1", "X", PermChange.DEL),
                PermChange.link(PermChange.GRP_ROLE, "G1", "R1", PermChange.ADD),
                PermChange.link(PermChange.GRP_ROLE, "G1", "R2", PermChange.ADD),
                PermChange.link(PermChange.GRP_ROLE, "GU", "Z", PermChange.DEL),
                roleUpd("X", "SPLIT", "R1,R2"));
        Retire r = RoleCleanPlan.checkRetire(before, before.applyChanges(d), d).get(0);
        assertThat(r.failCd()).isNull();
    }
}
