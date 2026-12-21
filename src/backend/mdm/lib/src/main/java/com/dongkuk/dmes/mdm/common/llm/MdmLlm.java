package com.dongkuk.dmes.mdm.common.llm;

import com.dongkuk.dmes.mcm.widget.chat.llm.LlmClient;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmMessage;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmOptions;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmReply;
import java.util.List;

/**
 * mdm 의 LLM 창구(설계 §9.1). 공급자({@link LlmClient})를 감싸 혼자 갖는다 — <b>{@link LlmClient} 를 빈으로 내놓지 않는다</b>
 * (mcm-core {@code WidgetChatService} 가 형으로 주입받으므로 빈이 둘이면 기동이 멈출 수 있다).
 *
 * <p>꺼져 있으면 {@code client} 가 null 이고 {@link #enabled()} 가 false 다. 시험은 가짜 공급자를 넣어 만든다.
 *
 * @param client     공급자(꺼져 있으면 null)
 * @param model      화면에 보일 모델 이름(꺼져 있으면 null)
 * @param batchSize  한 번 호출에 넣는 낱말 수(1 이상)
 * @param noThinking 호출마다 생각 끔({@code enable_thinking=false})을 보낼지
 */
public record MdmLlm(LlmClient client, String model, int batchSize, boolean noThinking) {

    public MdmLlm {
        batchSize = batchSize > 0 ? batchSize : 5;
        if (client == null) {
            model = null;
        }
    }

    /** 꺼진 창구. */
    public static MdmLlm disabled() {
        return new MdmLlm(null, null, 5, false);
    }

    public boolean enabled() {
        return client != null;
    }

    /** 시스템 지시와 사용자 글 하나로 한 번 묻는다. 도구는 주지 않는다. 오류는 공급자 예외({@code LlmException}) 그대로. */
    public LlmReply complete(String systemPrompt, String userText) {
        if (client == null) {
            throw new IllegalStateException("LLM 이 꺼져 있습니다");
        }
        return client.chat(systemPrompt, List.of(LlmMessage.user(userText)), List.of(),
                noThinking ? new LlmOptions(Boolean.FALSE) : null);
    }
}
