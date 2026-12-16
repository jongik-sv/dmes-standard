package com.dongkuk.dmes.cactus.autoconfigure;

import com.dongkuk.dmes.cactus.security.permission.EndpointPermissionCheckFilter;
import com.dongkuk.dmes.cactus.security.permission.McmPermissionKeySource;
import com.dongkuk.dmes.cactus.security.permission.PermissionCheckProperties;
import com.dongkuk.dmes.cactus.security.permission.PermissionKeySource;
import com.dongkuk.dmes.cactus.security.permission.UserPermissionKeys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.AutoConfigureBefore;
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.client.RestClient;

/**
 * 업무 모듈의 화면 권한 검사({@link EndpointPermissionCheckFilter}) 자동 구성.
 *
 * <p>{@code cactus.security.permission-check.enabled=true} 인 모듈만 켜진다. 켰는데 mcm 주소나 모듈 이름이 비어 있으면 기동을 막는다 —
 * 설정이 빠진 채로 검사 없이 뜨지 않게 한다. 필터는 {@link CactusWebSecurityAutoConfiguration} 의 default 체인에 들어간다
 * (자체 {@code SecurityFilterChain} 을 만드는 모듈은 그 체인에 직접 넣어야 한다).
 */
@AutoConfiguration
@AutoConfigureBefore(CactusWebSecurityAutoConfiguration.class)
@ConditionalOnClass({SecurityFilterChain.class, RestClient.class})
@ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
@ConditionalOnProperty(prefix = "cactus.security.permission-check", name = "enabled", havingValue = "true")
@EnableConfigurationProperties(PermissionCheckProperties.class)
public class PermissionCheckAutoConfiguration {

    @Bean
    @ConditionalOnMissingBean
    public PermissionKeySource permissionKeySource(PermissionCheckProperties props,
                                                   @Value("${cactus.security.client-key:}") String clientKey) {
        require(props.getMcmBaseUrl(), "cactus.security.permission-check.mcm-base-url");
        return new McmPermissionKeySource(props, clientKey);
    }

    @Bean
    public EndpointPermissionCheckFilter endpointPermissionCheckFilter(
            PermissionCheckProperties props, PermissionKeySource source,
            @Value("${cactus.oasis.service-group:}") String module) {
        require(module, "cactus.oasis.service-group");
        return new EndpointPermissionCheckFilter(module, props, new UserPermissionKeys(
                source, props.getCacheTtl(), props.getRecheckAfter(), props.getStaleMax()));
    }

    /** servlet 컨테이너 측 자동 등록 차단 — 보안 체인 안에서만 돈다. */
    @Bean
    public FilterRegistrationBean<EndpointPermissionCheckFilter> endpointPermissionCheckFilterRegistration(
            EndpointPermissionCheckFilter filter) {
        FilterRegistrationBean<EndpointPermissionCheckFilter> registration = new FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }

    private static void require(String value, String name) {
        if (value == null || value.isBlank()) {
            throw new IllegalStateException("화면 권한 검사를 켰는데 " + name + " 이 비어 있습니다.");
        }
    }
}
