package com.dongkuk.dmes.mcm.widget.chat.llm;

import java.util.Map;

/**
 * 모델이 요청한 도구 호출 한 건.
 *
 * @param id               공급자가 준 호출 ID(Anthropic tool_use.id · OpenAI tool_calls[].id) — 결과를 돌려줄 때 쓴다
 * @param name             도구 이름
 * @param input            입력(JSON 객체를 Map 으로)
 * @param invalidArguments 인자를 JSON 객체로 읽지 못했을 때 원문(읽었으면 null). 이때 {@code input} 은 빈 값이라
 *                         다시 보낼 때 {@code {}} 가 된다
 */
public record LlmToolCall(String id, String name, Map<String, Object> input, String invalidArguments) {

    public LlmToolCall {
        input = input == null ? Map.of() : input;
    }

    public LlmToolCall(String id, String name, Map<String, Object> input) {
        this(id, name, input, null);
    }
}
