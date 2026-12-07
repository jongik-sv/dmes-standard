package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** AI 권한 값 규칙(D48) — {@link PermAiRules}. */
class PermAiRulesTest {

    @Test
    @DisplayName("처음 값 = BTN ∪ POPUP(겹친 값 한 번)")
    void allowedIsUnion() {
        assertThat(PermAiRules.allowed(List.of("find", "save"), List.of("pop", "find"))).containsExactly("find", "save", "pop");
        assertThat(PermAiRules.allowed(null, null)).isEmpty();
    }

    @Test
    @DisplayName("보낸 값 = 줄 밖 값은 버린다 · 빈 글 = 없음 · null = 처음 값")
    void resolve() {
        assertThat(PermAiRules.resolve("save,delete,pop", List.of("find", "save"), List.of("pop"))).containsExactly("save", "pop");
        assertThat(PermAiRules.resolve("", List.of("find"), List.of())).isEmpty();
        assertThat(PermAiRules.resolve(null, List.of("find"), List.of("pop"))).containsExactly("find", "pop");
    }

    @Test
    @DisplayName("따라가기 — 옛 AI 중 남은 값 + 새로 켠 값, 끈 값은 빠진다")
    void follow() {
        // 옛: BTN find,save,delete · AI find(사람이 save·delete 를 AI 에서 뺐다)
        List<String> ai = PermAiRules.follow(List.of("find", "save", "delete"), List.of(), List.of("find"),
                List.of("find", "save", "excel"), List.of("pop"));
        assertThat(ai).containsExactly("find", "excel", "pop");
    }

    @Test
    @DisplayName("DB 값 — 빈 목록은 NULL")
    void toDb() {
        assertThat(PermAiRules.toDb(List.of())).isNull();
        assertThat(PermAiRules.toDb(List.of("a", "b"))).isEqualTo("a,b");
    }
}
