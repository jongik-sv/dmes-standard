package com.dongkuk.dmes.analog.security;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * 화면 권한 검사 등록 — {@code cactus.security.permission-check.enabled=true} 일 때만. 속성 이름은 cactus-core 와 같다.
 * analog 는 Spring Security 를 쓰지 않아 servlet 필터 순서로 {@link ClientKeyFilter} 뒤에 세운다.
 */
@Configuration
@ConditionalOnProperty(prefix = "cactus.security.permission-check", name = "enabled", havingValue = "true")
@EnableConfigurationProperties(PermissionCheckConfig.Props.class)
public class PermissionCheckConfig {

    private static final Logger log = LoggerFactory.getLogger(PermissionCheckConfig.class);
    private static final ObjectMapper MAPPER = new ObjectMapper();

    /** @param mcmBaseUrl 권한키를 받을 mcm 주소 */
    @ConfigurationProperties(prefix = "cactus.security.permission-check")
    public record Props(String mcmBaseUrl, List<PermissionCheckFilter.Route> routes) {
    }

    /** 키 검사가 먼저다 — 순서를 정하지 않은 필터는 맨 뒤라 권한 검사보다 늦게 돌 수 있다. */
    @Bean
    FilterRegistrationBean<ClientKeyFilter> clientKeyFilterRegistration(ClientKeyFilter filter) {
        FilterRegistrationBean<ClientKeyFilter> registration = new FilterRegistrationBean<>(filter);
        registration.setOrder(Ordered.LOWEST_PRECEDENCE - 20);
        return registration;
    }

    @Bean
    FilterRegistrationBean<PermissionCheckFilter> permissionCheckFilterRegistration(
            Props props, @Value("${cactus.security.client-key:}") String clientKey) {
        if (props.mcmBaseUrl() == null || props.mcmBaseUrl().isBlank() || props.routes() == null) {
            throw new IllegalStateException("화면 권한 검사를 켰는데 cactus.security.permission-check 의 mcm-base-url·routes 가 비어 있습니다.");
        }
        FilterRegistrationBean<PermissionCheckFilter> registration = new FilterRegistrationBean<>(new PermissionCheckFilter(
                props.routes(), new UserPermissionKeys(mcm(props.mcmBaseUrl(), clientKey),
                Duration.ofSeconds(60), Duration.ofSeconds(5), Duration.ofMinutes(5))));
        registration.setOrder(Ordered.LOWEST_PRECEDENCE - 10);
        return registration;
    }

    /** mcm {@code GET /api/sec/perm-keys} — 포털(BFF)과 같은 주소라 두 검사가 같은 답을 본다. */
    static UserPermissionKeys.Source mcm(String baseUrl, String clientKey) {
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build());
        factory.setReadTimeout(Duration.ofSeconds(3));
        RestClient client = RestClient.builder().requestFactory(factory)
                .baseUrl(baseUrl.replaceAll("/+$", ""))
                .defaultHeader("X-Client-Key", clientKey)
                .build();
        return (userId, roles) -> {
            String body;
            try {
                body = client.get().uri("/api/sec/perm-keys")
                        .header("X-Authenticated-User", userId)
                        .header("X-Authenticated-Role", roles)
                        .retrieve()
                        .body(String.class);
            } catch (HttpClientErrorException e) {
                // 401 = 사용 중지·퇴직 계정이거나 키가 다르다. 어느 쪽이든 권한이 없는 것으로 다룬다.
                log.warn("[permission-check] mcm 이 권한키 요청을 거절했습니다. user={} status={}", userId, e.getStatusCode().value());
                return Set.of();
            }
            try {
                JsonNode keys = MAPPER.readTree(body == null ? "" : body).path("data").path("permKeys");
                if (!keys.isArray()) throw new IllegalStateException("mcm 권한키 응답에 data.permKeys 가 없습니다");
                Set<String> out = new HashSet<>();
                keys.forEach(k -> out.add(k.asText().toLowerCase(Locale.ROOT)));
                return Set.copyOf(out);
            } catch (IOException e) {
                throw new UncheckedIOException("mcm 권한키 응답이 JSON 이 아닙니다", e);
            }
        };
    }
}
