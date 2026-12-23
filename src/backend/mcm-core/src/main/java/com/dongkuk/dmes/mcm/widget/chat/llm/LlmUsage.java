package com.dongkuk.dmes.mcm.widget.chat.llm;

/**
 * 호출 한 번의 토큰 사용량.
 *
 * @param inputTokens  입력 토큰 수(모르면 null)
 * @param outputTokens 출력 토큰 수(모르면 null)
 */
public record LlmUsage(Long inputTokens, Long outputTokens) {}
