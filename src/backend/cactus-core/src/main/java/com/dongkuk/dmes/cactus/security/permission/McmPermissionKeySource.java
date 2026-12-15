package com.dongkuk.dmes.cactus.security.permission;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.http.HttpClient;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * mcm {@code GET /api/sec/perm-keys} 로 권한키를 받는다 — 포털(BFF)과 같은 주소라 두 검사가 같은 답을 본다
 * (팀 표준·기간·제외 규칙을 모듈이 다시 계산하지 않는다).
 */
public class McmPermissionKeySource implements PermissionKeySource {

    private static final Logger log = LoggerFactory.getLogger(McmPermissionKeySource.class);
    private static final ObjectMapper MAPPER = new ObjectMapper();

    private final RestClient restClient;

    public McmPermissionKeySource(PermissionCheckProperties props, String clientKey) {
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(props.getConnectTimeout()).build());
        factory.setReadTimeout(props.getReadTimeout());
        this.restClient = RestClient.builder()
                .requestFactory(factory)
                .baseUrl(props.getMcmBaseUrl().replaceAll("/+$", ""))
                .defaultHeader("X-Client-Key", clientKey)
                .build();
    }

    @Override
    public Set<String> load(String userId, String roles) {
        String body;
        try {
            body = restClient.get().uri("/api/sec/perm-keys")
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
    }
}
