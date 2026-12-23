package com.dongkuk.dmes.mcm.ai.agent;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** AI 예약의 모델 연결 — 허용한 사내 호스트가 아니면 부르지 않는다. */
class AgentLlmTest {

    private static AiAgentProperties props(String url, String... hosts) {
        AiAgentProperties p = new AiAgentProperties();
        p.setEnabled(true);
        p.setBaseUrl(url);
        p.setModel("qwen");
        p.setAllowedHosts(List.of(hosts));
        return p;
    }

    @Test
    @DisplayName("허용 목록에 정확히 있는 호스트만 연결한다")
    void allowedHost() {
        assertThat(AgentLlm.of(props("http://llm.internal:8000/v1", "llm.internal")).available()).isTrue();
        assertThat(AgentLlm.of(props("http://LLM.internal/v1", "llm.internal")).available()).isTrue();
        assertThat(AgentLlm.of(props("http://llm.internal/v1")).available()).isFalse();
        assertThat(AgentLlm.of(props("https://api.example.com/v1", "llm.internal")).available()).isFalse();
        assertThat(AgentLlm.of(props("http://llm.internal.example.com/v1", "llm.internal")).available()).isFalse();
        assertThat(AgentLlm.of(props("http://llm.internal@example.com/v1", "llm.internal")).available()).isFalse();
        assertThat(AgentLlm.of(props("http://x@llm.internal/v1", "llm.internal")).available()).isFalse();
        assertThat(AgentLlm.of(props("주소 아님", "llm.internal")).available()).isFalse();
    }

    @Test
    @DisplayName("꺼져 있거나 모델이 비면 연결하지 않는다. toString 은 키를 보이지 않는다")
    void offAndSecret() {
        AiAgentProperties p = props("http://llm.internal/v1", "llm.internal");
        p.setApiKey("sk-secret");
        assertThat(p.toString()).doesNotContain("sk-secret");
        p.setModel(" ");
        assertThat(AgentLlm.of(p).available()).isFalse();
        p.setModel("qwen");
        p.setEnabled(false);
        assertThat(AgentLlm.of(p).available()).isFalse();
    }
}
