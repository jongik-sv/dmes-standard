package com.dongkuk.dmes.cactus.remote;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

class RemoteAutoConfigurationTest {

    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withConfiguration(AutoConfigurations.of(RemoteAutoConfiguration.class));

    private static final RemoteCall CALL =
            new RemoteCall("mdm", "codeMng", "search", Map.of(), Map.<String, List<Map<String, Object>>>of(), null, null, null, null, 1, null);

    @Test
    void 자기_모듈_이름은_기존_설정에서_가져온다() {
        runner.withPropertyValues("cactus.oasis.service-group=MPP")
                .run(c -> assertThat(c.getBean(RemoteOasisClient.class).selfModule()).isEqualTo("mpp"));
        runner.withPropertyValues("cactus.oasis.service-group=x", "cactus.mdm.module=mqc")
                .run(c -> assertThat(c.getBean(RemoteOasisClient.class).selfModule()).isEqualTo("mqc"));
    }

    @Test
    void 공유_키는_환경_변수가_먼저다() {
        runner.withPropertyValues("cactus.oasis.service-group=mpp", "cactus.security.client-key=yml", "BACKEND_CLIENT_KEY=env")
                .run(c -> assertThat(c.getBean(RemoteCallCredentials.class).headers(CALL))
                        .containsEntry(CallHeaders.CLIENT_KEY, "env")
                        .containsEntry(CallHeaders.AUTH_USER, "system:mpp")
                        .containsEntry(CallHeaders.AUTH_ROLE, "SYSTEM"));
    }

    @Test
    void 주소는_설정이_먼저고_없으면_환경_변수다() {
        runner.withPropertyValues("MDM_WAS_URL=http://env", "MQC_WAS_URL=http://mqc", "cactus.remote.modules.mdm.base-url=http://yml")
                .run(c -> {
                    RemoteProperties props = c.getBean(RemoteProperties.class);
                    assertThat(RemoteAutoConfiguration.baseUrl(props, c.getEnvironment(), "mdm")).isEqualTo("http://yml");
                    assertThat(RemoteAutoConfiguration.baseUrl(props, c.getEnvironment(), "mqc")).isEqualTo("http://mqc");
                    assertThat(RemoteAutoConfiguration.baseUrl(props, c.getEnvironment(), "mls")).isNull();
                });
    }

    @Test
    void 끄면_빈이_없다() {
        runner.withPropertyValues("cactus.remote.enabled=false")
                .run(c -> assertThat(c).doesNotHaveBean(RemoteOasisClient.class));
    }
}
