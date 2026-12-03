package com.dongkuk.dmes.mcm.widget.chat.llm;

/** 공급자가 시간 안에 답하지 않음(읽기 시간 초과). 연결 자체의 시간 초과는 {@link LlmException} 그대로다. */
public class LlmTimeoutException extends LlmException {

    public LlmTimeoutException(String message) {
        super(message);
    }
}
