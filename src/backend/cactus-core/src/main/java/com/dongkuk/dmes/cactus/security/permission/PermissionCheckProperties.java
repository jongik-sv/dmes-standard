package com.dongkuk.dmes.cactus.security.permission;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;
import java.util.List;

/**
 * 업무 모듈의 화면 권한 검사 설정 — {@code cactus.security.permission-check.*} (2026-12-15).
 *
 * <pre>
 * cactus:
 *   security:
 *     permission-check:
 *       enabled: true                              # 적지 않으면 꺼짐. 각 업무 모듈 application.yml 은 켠다
 *       mcm-base-url: ${MCM_WAS_URL:http://localhost:8100}
 *       login-only: [mdm/rulecalc/view]            # 로그인만 보는 권한키. 포털 proxy.ts 의 authOnlyPrefixes 와 같아야 한다
 *       routes:                                    # OASIS 가 아닌 주소와 권한키. 적지 않은 주소는 403
 *         - { method: GET, path: "/api/mdm/erd/stream/[^/]+", key: mdm/erdedit/view }
 *       callers:                                   # 사용자가 아닌 호출자. 적은 권한키(앞부분 비교)만 부를 수 있다
 *         - { names: ["system:mls"], role: SYSTEM, keys: [mdm/metafeed/] }
 * </pre>
 */
@ConfigurationProperties(prefix = "cactus.security.permission-check")
public class PermissionCheckProperties {

    /** 검사 여부. */
    private boolean enabled = false;

    /** 권한키를 받을 mcm 주소({@code GET {mcm-base-url}/api/sec/perm-keys}). 문맥 경로가 있으면 포함한다. */
    private String mcmBaseUrl;

    /** 받은 권한키를 그대로 쓰는 시간. 포털(BFF)의 60초와 같게 둔다. */
    private Duration cacheTtl = Duration.ofSeconds(60);

    /** 권한이 없다고 나왔을 때 이보다 오래된 값이면 한 번 다시 받는다 — 방금 준 권한이 바로 통하게 한다. */
    private Duration recheckAfter = Duration.ofSeconds(5);

    /** mcm 에 연결되지 않을 때 만료된 값을 더 쓰는 시간. 포털(BFF)의 5분과 같게 둔다. */
    private Duration staleMax = Duration.ofMinutes(5);

    private Duration connectTimeout = Duration.ofSeconds(2);
    private Duration readTimeout = Duration.ofSeconds(3);

    /** 로그인만 보는 권한키({@code module/objId/action}, 소문자). */
    private List<String> loginOnly = List.of();

    /** OASIS 가 아닌 주소의 권한키. */
    private List<Route> routes = List.of();

    /** 사용자가 아닌 호출자(다른 모듈·도구). */
    private List<Caller> callers = List.of();

    /**
     * @param method HTTP 메서드
     * @param path   문맥 경로를 뺀 주소 전체와 맞출 정규식
     * @param key    권한키({@code module/objId/action})
     */
    public record Route(String method, String path, String key) {
    }

    /**
     * @param names {@code X-Authenticated-User} 값
     * @param role  함께 있어야 하는 역할({@code ROLE_} 없이). 비우면 보지 않는다
     * @param keys  부를 수 있는 권한키의 앞부분
     */
    public record Caller(List<String> names, String role, List<String> keys) {
        public Caller {
            names = names == null ? List.of() : List.copyOf(names); // 환경 변수로 준 이름이 비어 있으면 아무도 아니다
            keys = keys == null ? List.of() : List.copyOf(keys);
        }
    }

    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }

    public String getMcmBaseUrl() { return mcmBaseUrl; }
    public void setMcmBaseUrl(String mcmBaseUrl) { this.mcmBaseUrl = mcmBaseUrl; }

    public Duration getCacheTtl() { return cacheTtl; }
    public void setCacheTtl(Duration cacheTtl) { this.cacheTtl = cacheTtl; }

    public Duration getRecheckAfter() { return recheckAfter; }
    public void setRecheckAfter(Duration recheckAfter) { this.recheckAfter = recheckAfter; }

    public Duration getStaleMax() { return staleMax; }
    public void setStaleMax(Duration staleMax) { this.staleMax = staleMax; }

    public Duration getConnectTimeout() { return connectTimeout; }
    public void setConnectTimeout(Duration connectTimeout) { this.connectTimeout = connectTimeout; }

    public Duration getReadTimeout() { return readTimeout; }
    public void setReadTimeout(Duration readTimeout) { this.readTimeout = readTimeout; }

    public List<String> getLoginOnly() { return loginOnly; }
    public void setLoginOnly(List<String> loginOnly) { this.loginOnly = loginOnly; }

    public List<Route> getRoutes() { return routes; }
    public void setRoutes(List<Route> routes) { this.routes = routes; }

    public List<Caller> getCallers() { return callers; }
    public void setCallers(List<Caller> callers) { this.callers = callers; }
}
