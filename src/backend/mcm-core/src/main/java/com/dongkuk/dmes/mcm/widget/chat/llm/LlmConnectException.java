package com.dongkuk.dmes.mcm.widget.chat.llm;

/** 공급자까지 연결하지 못했거나 답을 받기 전에 끊겼다 — HTTP 응답이 없어 다시 보내도 된다(시간 초과는 {@link LlmTimeoutException}). */
public class LlmConnectException extends LlmException {

    public LlmConnectException(String message) {
        super(message);
    }
}
