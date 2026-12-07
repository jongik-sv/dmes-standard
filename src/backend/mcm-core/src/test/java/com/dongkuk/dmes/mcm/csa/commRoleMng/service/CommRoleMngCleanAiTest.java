package com.dongkuk.dmes.mcm.csa.commRoleMng.service;

import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** 역할 정리(합치기·나누기) 적용의 AI 권한 채우기(D48) — {@link CommRoleMngCleanService#withAi}. */
class CommRoleMngCleanAiTest {

    private static PermGraph graph(RolePerm... perms) {
        Map<String, Map<String, RolePerm>> rp = new LinkedHashMap<>();
        for (RolePerm p : perms) {
            rp.computeIfAbsent(p.roleId(), k -> new LinkedHashMap<>()).put(p.objectId(), p);
        }
        return new PermGraph(Map.of(), Map.of(), Map.of(), Map.of(), Map.of(), rp, List.of());
    }

    private static String ai(PermChange c) {
        return c.attr(PermChange.ATTR_AI_PERM);
    }

    @Test
    @DisplayName("합치기: A 줄 AI = A 의 AI ∪ B 의 AI (그 줄 BTN ∪ POPUP 안), 둘 다 없던 새 값은 켠다")
    void mergeUnion() {
        PermGraph g = graph(
                new RolePerm("A", "o1", List.of("find", "save"), List.of(), List.of("find"), null),
                new RolePerm("B", "o1", List.of("find", "delete"), List.of("pop"), List.of("delete"), null));
        List<PermChange> out = CommRoleMngCleanService.withAi(List.of(
                PermChange.roleObj("A", "o1", PermChange.UPD, "find,save,delete", "pop"),
                new PermChange(PermChange.ROLE, "B", "", PermChange.UPD, null, null, Map.of("useTp", "N"))), "B", g);
        // save = A 가 AI 에서 뺐던 값 → 계속 뺌, pop = B 가 AI 에서 뺐던 값 → 뺌
        assertThat(ai(out.get(0))).isEqualTo("find,delete");
        assertThat(out.get(1).attrs()).doesNotContainKey(PermChange.ATTR_AI_PERM);
    }

    @Test
    @DisplayName("나누기: 새 조각 줄 AI = X 의 AI 중 그 조각 안 값, 보낸 AI 는 그대로, 출처 없으면 그대로(처음 값)")
    void splitWithin() {
        PermGraph g = graph(new RolePerm("X", "o1", List.of("find", "save", "delete"), List.of("pop"), List.of("find", "pop"), null));
        List<PermChange> out = CommRoleMngCleanService.withAi(List.of(
                PermChange.roleObj("X_1", "o1", PermChange.ADD, "find,save", ""),
                PermChange.roleObj("X_2", "o1", PermChange.ADD, "delete", "pop"),
                new PermChange(PermChange.ROLE_OBJ, "X_3", "o1", PermChange.ADD, "find", "", Map.of(PermChange.ATTR_AI_PERM, "")),
                PermChange.roleObj("X_4", "o9", PermChange.ADD, "find", "")), "X", g);
        assertThat(ai(out.get(0))).isEqualTo("find");
        assertThat(ai(out.get(1))).isEqualTo("pop");
        assertThat(ai(out.get(2))).isEmpty();
        assertThat(ai(out.get(3))).isNull();
    }
}
