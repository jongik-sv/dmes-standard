package com.dongkuk.dmes.cactus.remote;

import java.util.Map;

/**
 * BE 간 호출의 인증 헤더를 만든다. 기본 구현은 공유 키({@code X-Client-Key})와 {@code system:{모듈}} 주체다.
 *
 * <p>모듈별 키·서명 토큰처럼 인증 방식이 정해지면(ADR 0004 미결 항목) 이 빈만 바꾼다.
 */
@FunctionalInterface
public interface RemoteCallCredentials {

    Map<String, String> headers(RemoteCall call);
}
