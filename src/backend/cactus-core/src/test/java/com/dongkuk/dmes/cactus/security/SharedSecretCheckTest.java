package com.dongkuk.dmes.cactus.security;

import com.dongkuk.dmes.cactus.autoconfigure.CactusWebSecurityAutoConfiguration;
import com.dongkuk.dmes.cactus.security.filter.ClientKeyFilter;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

/** 저장소에 공개된 키·빈 키로 서버가 뜨지 않는지(2026-12-15 권한관리 검토 — 기본 키 제거). */
class SharedSecretCheckTest {

    private static final String PUBLISHED = "dmes-bff-local-client-key-2026";

    private static MockEnvironment profile(String... active) {
        MockEnvironment env = new MockEnvironment();
        env.setActiveProfiles(active);
        return env;
    }

    @Test
    @DisplayName("local 이 아니면 저장소에 공개된 값을 거절한다")
    void publishedValueRejectedOutsideLocal() {
        for (MockEnvironment env : List.of(profile("dev", "wildfly"), profile("prod"), profile())) {
            for (String v : SharedSecretCheck.PUBLISHED_LOCAL_VALUES) {
                assertThatThrownBy(() -> SharedSecretCheck.require(env, "BACKEND_CLIENT_KEY", v))
                        .isInstanceOf(IllegalStateException.class).hasMessageContaining("BACKEND_CLIENT_KEY")
                        .hasMessageNotContaining(v);
            }
        }
    }

    @Test
    @DisplayName("local 이면 공개된 값도 쓸 수 있고, 다른 값은 어디서나 통과한다")
    void allowed() {
        assertThat(SharedSecretCheck.require(profile("local"), "BACKEND_CLIENT_KEY", PUBLISHED)).isEqualTo(PUBLISHED);
        assertThat(SharedSecretCheck.require(profile("prod"), "BACKEND_CLIENT_KEY", "other")).isEqualTo("other");
    }

    @Test
    @DisplayName("빈 값은 local 에서도 거절한다 — 빈 키면 ClientKeyFilter 가 검증을 건너뛴다")
    void blankRejected() {
        for (String v : new String[] {null, "", "  "}) {
            assertThatThrownBy(() -> SharedSecretCheck.require(profile("local"), "BACKEND_CLIENT_KEY", v))
                    .isInstanceOf(IllegalStateException.class);
        }
    }

    @Test
    @DisplayName("ClientKeyFilter 를 만들 때 검사한다")
    void wiredIntoClientKeyFilter() {
        String env = System.getenv("BACKEND_CLIENT_KEY");
        assumeTrue(env == null || env.isBlank(), "BACKEND_CLIENT_KEY 가 설정된 셸에서는 건너뛴다");
        CactusWebSecurityAutoConfiguration config = new CactusWebSecurityAutoConfiguration();
        assertThatThrownBy(() -> config.cactusClientKeyFilter(PUBLISHED, List.of(), profile("prod")))
                .isInstanceOf(IllegalStateException.class);
        assertThat(config.cactusClientKeyFilter("other", List.of(), profile("prod"))).isInstanceOf(ClientKeyFilter.class);
    }

    @Test
    @DisplayName("공개된 값은 각 모듈의 application-local.yml 에만 있다")
    void publishedValuesOnlyInLocalYml() throws IOException {
        Path backend = Path.of("..").toAbsolutePath().normalize();
        List<String> found = new ArrayList<>();
        int checked = 0;
        for (String module : List.of("mcm", "mdm", "mls", "mpn", "mpp", "mqc", "analog")) {
            try (Stream<Path> files = Files.list(backend.resolve(module + "/api/src/main/resources"))) {
                for (Path f : files.filter(p -> p.getFileName().toString().matches("application.*\\.yml")).toList()) {
                    checked++;
                    String text = Files.readString(f);
                    if (!f.getFileName().toString().equals("application-local.yml")
                            && SharedSecretCheck.PUBLISHED_LOCAL_VALUES.stream().anyMatch(text::contains)) {
                        found.add(module + "/" + f.getFileName());
                    }
                }
            }
        }
        assertThat(checked).isGreaterThanOrEqualTo(14);
        assertThat(found).isEmpty();
    }
}
