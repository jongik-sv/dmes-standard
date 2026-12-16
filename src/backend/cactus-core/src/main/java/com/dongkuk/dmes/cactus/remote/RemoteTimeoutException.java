package com.dongkuk.dmes.cactus.remote;

/** 제한 시간 안에 응답이 오지 않았다. 대상 모듈이 처리했는지는 알 수 없다. */
public class RemoteTimeoutException extends RemoteServiceException {

    public static final String CODE = "REMOTE_TIMEOUT";

    public RemoteTimeoutException(String message) {
        super(CODE, message, null);
    }
}
