package com.dongkuk.dmes.cactus.remote;

/** 대상 모듈에 닿지 못했거나(주소 없음·연결 실패·끊김) 응답이 OASIS 형식이 아니다. 화면 문구에는 주소를 넣지 않는다. */
public class RemoteUnavailableException extends RemoteServiceException {

    public static final String CODE = "REMOTE_UNAVAILABLE";

    public RemoteUnavailableException(String message, Throwable cause) {
        super(CODE, message, null);
        if (cause != null) {
            initCause(cause);
        }
    }
}
