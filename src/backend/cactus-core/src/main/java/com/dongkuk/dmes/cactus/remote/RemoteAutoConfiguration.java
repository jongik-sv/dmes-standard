package com.dongkuk.dmes.cactus.remote;

import com.dongkuk.dmes.cactus.oasis.OasisAutoConfiguration;
import com.dongkuk.oasis.service.ServiceStarter;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.core.env.Environment;

/**
 * 다른 BE 의 BPMN 서비스를 callActivity 로 부르는 기능의 자동 설정. {@link RemoteOasisClient} 빈이 있으면
 * {@link OasisAutoConfiguration} 이 실행기 팩토리를 {@link LocationAwareExecutorFactory} 로 바꾼다.
 */
@AutoConfiguration(before = OasisAutoConfiguration.class)
@ConditionalOnClass(ServiceStarter.class)
@ConditionalOnProperty(prefix = "cactus.remote", name = "enabled", havingValue = "true", matchIfMissing = true)
@EnableConfigurationProperties(RemoteProperties.class)
public class RemoteAutoConfiguration {

    /** 공유 키 + {@code system:{모듈}}. 인증 방식이 정해지면 호스트가 같은 형의 빈으로 바꾼다. */
    @Bean
    @ConditionalOnMissingBean
    public RemoteCallCredentials remoteCallCredentials(RemoteProperties props, Environment env) {
        String self = selfModule(props, env);
        String key = firstText(props.getClientKey(), env.getProperty("BACKEND_CLIENT_KEY"), env.getProperty("cactus.security.client-key"));
        return call -> {
            Map<String, String> h = new LinkedHashMap<>(CallHeaders.system(self));
            if (key != null) {
                h.put(CallHeaders.CLIENT_KEY, key);
            }
            return h;
        };
    }

    @Bean
    @ConditionalOnMissingBean
    public RemoteOasisClient remoteOasisClient(RemoteProperties props, RemoteCallCredentials credentials, Environment env) {
        return new RemoteOasisClient(selfModule(props, env), module -> baseUrl(props, env, module), credentials,
                props.getConnectTimeout(), props.getReadTimeout());
    }

    /** {@code cactus.remote.modules.{모듈}.base-url} → 환경 변수 {@code {모듈}_WAS_URL}. */
    static String baseUrl(RemoteProperties props, Environment env, String module) {
        RemoteProperties.Module configured = props.getModules().get(module);
        return firstText(configured == null ? null : configured.getBaseUrl(),
                env.getProperty(module.toUpperCase(Locale.ROOT) + "_WAS_URL"));
    }

    static String selfModule(RemoteProperties props, Environment env) {
        String name = firstText(props.getModule(), env.getProperty("cactus.mdm.module"), env.getProperty("cactus.oasis.service-group"), "app");
        return name.toLowerCase(Locale.ROOT);
    }

    private static String firstText(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) {
                return v.trim();
            }
        }
        return null;
    }
}
