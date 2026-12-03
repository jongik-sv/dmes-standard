package com.dongkuk.dmes.mcm.widget.chat.llm;

/**
 * 호출 한 번의 선택 사항(설계 2026-12-03-ai-chat-panel §7). null 인 칸은 공급자 요청에 아무것도 더하지 않는다.
 *
 * @param thinking 생각(thinking)을 켤지 — OpenAI 호환은 {@code chat_template_kwargs.enable_thinking} 으로 보낸다
 */
public record LlmOptions(Boolean thinking) {}
