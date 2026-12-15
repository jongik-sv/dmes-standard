package com.dongkuk.dmes.cactus.security;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;

import java.util.Set;

/**
 * 공유 키(BFF 신뢰 채널 키·JWT 서명 키)가 비었거나 저장소에 공개된 로컬 개발용 값이면 기동을 막는다(2026-12-15).
 *
 * <p>저장소 값을 그대로 쓰는 서버는 누구나 {@code X-Client-Key} 를 붙여 아무 사용자로 부르거나 토큰을 만들 수 있다.
 * <ul>
 *   <li>빈 값 — 늘 실패. 빈 키면 {@code ClientKeyFilter} 가 검증을 건너뛴다.</li>
 *   <li>공개된 값 — {@code local} 프로파일이면 경고만 남기고, 그 밖에는 실패.</li>
 * </ul>
 * 값이 아예 없을 때는 application.yml 의 {@code ${BACKEND_CLIENT_KEY}} 를 풀지 못해 Spring 이 먼저 기동을 멈춘다.
 */
public final class SharedSecretCheck {

    private static final Logger log = LoggerFactory.getLogger(SharedSecretCheck.class);

    /** 각 모듈 application-local.yml 과 포털 .env.example 에 적힌 로컬 개발용 값. */
    static final Set<String> PUBLISHED_LOCAL_VALUES = Set.of(
            "dmes-bff-local-client-key-2026",
            "Y2FjdHVzLXNhbXBsZS1zZWNyZXQta2V5LWZvci10ZXN0aW5nLW9ubHktMjAyNg==");

    private SharedSecretCheck() {
    }

    /**
     * @param envName 안내에 적을 환경 변수 이름
     * @param value   실제로 쓸 값
     * @return {@code value} 그대로
     */
    public static String require(Environment env, String envName, String value) {
        if (value == null || value.isBlank()) {
            throw new IllegalStateException(envName + " 가 비어 있습니다. 환경 변수로 값을 넣으세요.");
        }
        if (PUBLISHED_LOCAL_VALUES.contains(value.trim())) {
            if (!env.acceptsProfiles(Profiles.of("local"))) {
                throw new IllegalStateException(envName + " 가 저장소에 공개된 로컬 개발용 값입니다. 환경 변수로 다른 값을 넣으세요.");
            }
            log.warn("[cactus] {} 가 저장소에 공개된 로컬 개발용 값입니다. 다른 사람이 접속하는 서버라면 환경 변수로 바꾸세요.", envName);
        }
        return value;
    }
}
