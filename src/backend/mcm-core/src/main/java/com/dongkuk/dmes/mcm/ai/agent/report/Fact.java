package com.dongkuk.dmes.mcm.ai.agent.report;

/**
 * 프로그램이 계산한 값 하나. AI 는 {@code {{key}}} 로만 가리키고 서버가 {@code text} 로 바꾼다.
 *
 * @param key   키(영문·숫자·밑줄)
 * @param label 이름(예: 실행 건수)
 * @param text  보고서에 들어갈 글자(단위 포함, 예: 1,204건)
 */
public record Fact(String key, String label, String text) {}
