package com.dongkuk.dmes.analog.security;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

/** 빈 키·저장소에 공개된 키로 analog 가 뜨지 않는지(cactus-core SharedSecretCheck 와 같은 규칙). */
class ClientKeySecurityConfigTest {

    private static final String PUBLISHED = "dmes-bff-local-client-key-2026";

    private static MockEnvironment profile(String... active) {
        MockEnvironment env = new MockEnvironment();
        env.setActiveProfiles(active);
        return env;
    }

    @Test
    void 공개된_키는_local_에서만_쓴다() {
        assertDoesNotThrow(() -> ClientKeySecurityConfig.requireOwnKey(profile("local"), PUBLISHED));
        assertThrows(IllegalStateException.class, () -> ClientKeySecurityConfig.requireOwnKey(profile(), PUBLISHED));
        assertThrows(IllegalStateException.class, () -> ClientKeySecurityConfig.requireOwnKey(profile("prod"), PUBLISHED));
        assertDoesNotThrow(() -> ClientKeySecurityConfig.requireOwnKey(profile("prod"), "other"));
    }

    @Test
    void 빈_키는_늘_거절한다() {
        assertThrows(IllegalStateException.class, () -> ClientKeySecurityConfig.requireOwnKey(profile("local"), ""));
        assertThrows(IllegalStateException.class, () -> ClientKeySecurityConfig.requireOwnKey(profile("local"), null));
    }
}
