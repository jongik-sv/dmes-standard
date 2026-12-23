package com.dongkuk.dmes.mcm.ai.agent;

import static org.assertj.core.api.Assertions.assertThat;

import com.dongkuk.dmes.mcm.ai.agent.report.Fact;
import com.dongkuk.dmes.mcm.ai.agent.report.ReportWriter;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmClient;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmMessage;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmOptions;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmReply;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmTool;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmUsage;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 보고서 문장 대조 — AI 가 숫자를 직접 쓰거나 없는 키를 쓰면 그 문장은 결과에 들어가지 않는다. */
class ReportWriterTest {

    private static final List<Fact> FACTS = List.of(new Fact("run_cnt", "실행 건수", "1,204건"), new Fact("run_diff", "전일 대비", "12건 감소"),
            new Fact("job", "작업", "mdm.sync$1"));

    /** 답을 차례로 내는 대역. null 은 호출 실패다. */
    private static final class Script implements LlmClient {
        final Deque<String> replies = new ArrayDeque<>();
        final List<List<LlmMessage>> asked = new ArrayList<>();
        final List<List<LlmTool>> tools = new ArrayList<>();
        private boolean fail;

        Script reply(String... texts) {
            replies.addAll(List.of(texts));
            return this;
        }

        Script failing() {
            fail = true;
            return this;
        }

        @Override
        public LlmReply chat(String system, List<LlmMessage> messages, List<LlmTool> t) {
            asked.add(messages);
            tools.add(t);
            if (fail) throw new IllegalStateException("연결 실패");
            return new LlmReply(replies.removeFirst(), List.of(), "end_turn", null, new LlmUsage(100L, 20L));
        }

        @Override
        public LlmReply chat(String system, List<LlmMessage> messages, List<LlmTool> t, LlmOptions options) {
            return chat(system, messages, t);
        }
    }

    private final List<ReportWriter.Call> calls = new ArrayList<>();

    private ReportWriter.Written write(LlmClient client) {
        return new ReportWriter(new AgentLlm(client, "m", null)).write("보고서", FACTS, calls::add);
    }

    @Test
    @DisplayName("키를 값으로 바꾼다. 값에 든 $ 도 그대로 들어간다. 코드 울타리는 뗀다. 도구는 주지 않는다")
    void replacesKeys() {
        Script s = new Script().reply("```json\n{\"summary\":[\"실행은 {{run_cnt}}으로 전일보다 {{ run_diff }}입니다.\"],\"checks\":[\"{{job}} 확인이 필요합니다.\"]}\n```");
        ReportWriter.Written w = write(s);
        assertThat(w.written()).isTrue();
        assertThat(w.summary()).containsExactly("실행은 1,204건으로 전일보다 12건 감소입니다.");
        assertThat(w.checks()).containsExactly("mdm.sync$1 확인이 필요합니다.");
        assertThat(s.tools).containsExactly(List.of());
        assertThat(calls).hasSize(1);
        assertThat(calls.get(0).usage()).isEqualTo(new LlmUsage(100L, 20L));
    }

    @Test
    @DisplayName("숫자를 직접 쓰면 한 번 더 부르고, 고친 답을 쓴다")
    void retriesOnce() {
        Script s = new Script().reply("{\"summary\":[\"실행은 1204건입니다.\"]}", "{\"summary\":[\"실행은 {{run_cnt}}입니다.\"]}");
        assertThat(write(s).summary()).containsExactly("실행은 1,204건입니다.");
        assertThat(s.asked).hasSize(2);
        assertThat(s.asked.get(1)).hasSize(3);
        assertThat(calls).hasSize(2);
    }

    @Test
    @DisplayName("두 번 모두 규칙을 어기면 문장 없이 끝낸다 — 숫자·없는 키·방향·JSON 아님·빈 요약")
    void rejects() {
        for (String bad : List.of("{\"summary\":[\"실행은 ３건입니다.\"]}", "{\"summary\":[\"{{none}}입니다.\"]}", "{\"summary\":[\"실행이 증가했습니다.\"]}",
                "실행이 많습니다", "{\"summary\":[]}", "{\"summary\":\"글\"}", "{\"summary\":[\"{{run-cnt}}입니다.\"]}")) {
            ReportWriter.Written w = write(new Script().reply(bad, bad));
            assertThat(w.written()).as(bad).isFalse();
            assertThat(w.summary()).isEmpty();
        }
    }

    @Test
    @DisplayName("호출이 실패하면 두 번까지만 부르고 문장 없이 끝낸다. 연결 설정이 없으면 부르지 않는다")
    void failure() {
        Script s = new Script().failing();
        assertThat(write(s).written()).isFalse();
        assertThat(s.asked).hasSize(2);
        assertThat(calls).extracting(ReportWriter.Call::ok).containsExactly(false, false);
        calls.clear();
        assertThat(new ReportWriter(AgentLlm.NONE).write("보고서", FACTS, calls::add).written()).isFalse();
        assertThat(calls).isEmpty();
    }
}
