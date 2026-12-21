package com.dongkuk.dmes.cactus.remote;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 다른 BE 의 BPMN 서비스를 callActivity 로 호출하는 기능의 설정.
 *
 * <pre>
 * cactus:
 *   remote:
 *     enabled: true            # false 면 callActivity 에 module 을 쓸 수 없다
 *     module:                  # 자기 모듈 이름. 비면 cactus.mdm.module → cactus.oasis.service-group
 *     client-key:              # 비면 BACKEND_CLIENT_KEY → cactus.security.client-key
 *     connect-timeout: 2s
 *     read-timeout: 10s        # callActivity 의 timeout 속성이 없을 때
 *     max-call-depth: 3        # 받는 쪽 제한. 넘으면 거절(순환 호출 방지)
 *     modules:
 *       mdm: { base-url: ... } # 비면 환경 변수 {모듈}_WAS_URL (예: MDM_WAS_URL)
 * </pre>
 */
@ConfigurationProperties(prefix = "cactus.remote")
public class RemoteProperties {

    private boolean enabled = true;
    private String module;
    private String clientKey;
    private Duration connectTimeout = Duration.ofSeconds(2);
    private Duration readTimeout = Duration.ofSeconds(10);
    private Map<String, Module> modules = new LinkedHashMap<>();

    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }

    public String getModule() { return module; }
    public void setModule(String module) { this.module = module; }

    public String getClientKey() { return clientKey; }
    public void setClientKey(String clientKey) { this.clientKey = clientKey; }

    public Duration getConnectTimeout() { return connectTimeout; }
    public void setConnectTimeout(Duration connectTimeout) { this.connectTimeout = connectTimeout; }

    public Duration getReadTimeout() { return readTimeout; }
    public void setReadTimeout(Duration readTimeout) { this.readTimeout = readTimeout; }

    public Map<String, Module> getModules() { return modules; }
    public void setModules(Map<String, Module> modules) { this.modules = modules; }

    /** 모듈 하나의 주소. 프로토콜·호스트·포트·경로를 한 값으로 둔다(예: {@code http://mdm-was.dmes.local:8080/mdm}). */
    public static class Module {
        private String baseUrl;

        public String getBaseUrl() { return baseUrl; }
        public void setBaseUrl(String baseUrl) { this.baseUrl = baseUrl; }
    }
}
