package com.dongkuk.dmes.cactus.remote;

import com.dongkuk.dmes.cactus.web.response.ErrorDetail;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import java.net.ConnectException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpConnectTimeoutException;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Function;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * 다른 BE 의 {@code POST {base-url}/oasis/{service}/{action}} 을 부르는 공통 부품(ADR 0004). 응답을 기다리는 동기 호출만 한다.
 *
 * <ul>
 *   <li>성공 여부는 HTTP 상태가 아니라 {@code meta.success} 로 본다(OASIS 는 업무 오류도 200 이다).</li>
 *   <li>대상 모듈의 오류 응답은 {@link RemoteServiceException}, 닿지 못하면 {@link RemoteUnavailableException}, 시간 초과는
 *       {@link RemoteTimeoutException} 이다. 재시도하지 않는다.</li>
 *   <li>주소·인증값·입력값은 로그와 예외 문구에 넣지 않는다.</li>
 * </ul>
 */
public class RemoteOasisClient {

    private static final Logger log = LoggerFactory.getLogger(RemoteOasisClient.class);

    /** 소수는 BigDecimal 로, 끝자리 0(1.50)까지 그대로 읽는다 — double 로 읽으면 수량·치수의 자릿수가 바뀐다. */
    private static final ObjectMapper MAPPER = new ObjectMapper()
            .setNodeFactory(JsonNodeFactory.withExactBigDecimals(true))
            .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
            .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES);
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {
    };
    private static final TypeReference<List<Map<String, Object>>> ROWS = new TypeReference<>() {
    };
    private static final TypeReference<List<ErrorDetail>> ERRORS = new TypeReference<>() {
    };

    private final String selfModule;
    private final Function<String, String> baseUrls;
    private final RemoteCallCredentials credentials;
    private final Duration readTimeout;
    private final HttpClient http;

    /**
     * @param selfModule     자기 모듈 이름
     * @param baseUrls       모듈 이름(소문자) → 전체 주소. 없으면 null
     * @param credentials    인증 헤더
     * @param connectTimeout 연결 시간 제한
     * @param readTimeout    호출에 시간 제한이 없을 때 쓰는 응답 대기 시간
     */
    public RemoteOasisClient(String selfModule, Function<String, String> baseUrls, RemoteCallCredentials credentials,
                             Duration connectTimeout, Duration readTimeout) {
        this.selfModule = selfModule;
        this.baseUrls = baseUrls;
        this.credentials = credentials;
        this.readTimeout = readTimeout;
        this.http = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(connectTimeout)
                .followRedirects(HttpClient.Redirect.NEVER).build();
    }

    public String selfModule() {
        return selfModule;
    }

    /** 호출하고 성공 응답을 돌려준다. 실패는 모두 {@link RemoteServiceException} 계열이다. */
    public RemoteResult call(RemoteCall call) {
        HttpRequest request = request(call);
        long startedAt = System.currentTimeMillis();
        log.info("Remote call start - module [{}] service [{}/{}]", call.module(), call.service(), call.action());
        String outcome = "ERROR";
        try {
            HttpResponse<String> response = send(call, request);
            RemoteResult result = read(call, response);
            outcome = "OK txId=" + CallHeaders.safeText(result.txId());
            return result;
        } catch (RemoteServiceException e) {
            outcome = e.responseCode();
            throw e;
        } finally {
            log.info("Remote call end - module [{}] service [{}/{}] elapsed [{}]ms result [{}]", call.module(), call.service(),
                    call.action(), System.currentTimeMillis() - startedAt, outcome);
        }
    }

    private HttpRequest request(RemoteCall call) {
        String base = baseUrls.apply(call.module());
        if (base == null || base.isBlank()) {
            log.error("[remote] 모듈 주소가 없다 — 환경 변수 {}_WAS_URL 을 설정한다", call.module().toUpperCase(java.util.Locale.ROOT));
            throw new RemoteUnavailableException(call.module() + " 서비스의 주소가 설정되지 않았습니다.", null);
        }
        Map<String, Object> body = new LinkedHashMap<>();
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("menuId", call.menuId());
        body.put("meta", meta);
        body.put("params", call.params());
        Map<String, Object> grids = new LinkedHashMap<>();
        call.grids().forEach((k, rows) -> grids.put(k, Map.of("rows", rows)));
        body.put("grids", grids);
        try {
            HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(base.trim().replaceAll("/+$", "")
                            + "/oasis/" + encode(call.service()) + "/" + encode(call.action())))
                    .header("Content-Type", "application/json")
                    .header("Accept", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(MAPPER.writeValueAsString(body)));
            credentials.headers(call).forEach(b::setHeader);
            CallHeaders.trace(call.txId()).forEach(b::setHeader);
            b.setHeader(CallHeaders.CALL_DEPTH, String.valueOf(call.depth()));
            String caller = CallHeaders.safeText(selfModule + (call.callerService() == null ? "" : ":" + call.callerService()));
            if (caller != null) {
                b.setHeader(CallHeaders.CALLER, caller);
            }
            String origin = CallHeaders.safeText(call.originUser());
            if (origin != null) {
                b.setHeader(CallHeaders.ORIGIN_USER, origin);
            }
            return b.build();
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException("다른 BE 로 보낼 입력을 JSON 으로 바꿀 수 없습니다: " + e.getOriginalMessage(), e);
        } catch (IllegalArgumentException e) {
            log.error("[remote] 모듈 {} 의 주소 또는 헤더 형식이 잘못됐다: {}", call.module(), e.getClass().getSimpleName());
            throw new RemoteUnavailableException(call.module() + " 서비스의 주소 설정이 잘못됐습니다.", null);
        }
    }

    /** {@code HttpRequest.timeout} 은 응답 헤더까지만 잰다. 본문까지 포함해 재려고 비동기로 보내고 전체 시간을 기다린다. */
    private HttpResponse<String> send(RemoteCall call, HttpRequest request) {
        Duration limit = call.timeout() != null ? call.timeout() : readTimeout;
        CompletableFuture<HttpResponse<String>> future =
                http.sendAsync(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        try {
            return future.get(limit.toMillis(), TimeUnit.MILLISECONDS);
        } catch (TimeoutException e) {
            future.cancel(true);
            throw new RemoteTimeoutException(call.module() + " 서비스가 " + limit.toSeconds() + "초 안에 응답하지 않았습니다.");
        } catch (InterruptedException e) {
            future.cancel(true);
            Thread.currentThread().interrupt();
            throw new RemoteUnavailableException(call.module() + " 서비스 호출이 중단됐습니다.", e);
        } catch (ExecutionException e) {
            Throwable cause = e.getCause();
            if (cause instanceof HttpTimeoutException && !(cause instanceof HttpConnectTimeoutException)) {
                throw new RemoteTimeoutException(call.module() + " 서비스가 " + limit.toSeconds() + "초 안에 응답하지 않았습니다.");
            }
            String what = cause instanceof ConnectException || cause instanceof HttpConnectTimeoutException
                    ? " 서비스에 연결하지 못했습니다." : " 서비스와 통신 중 오류가 발생했습니다.";
            throw new RemoteUnavailableException(call.module() + what, cause);
        }
    }

    private RemoteResult read(RemoteCall call, HttpResponse<String> response) {
        JsonNode root;
        try {
            root = MAPPER.readTree(response.body() == null ? "" : response.body());
        } catch (JsonProcessingException e) {
            root = null;   // 원인에 본문 조각이 들어가므로 싣지 않는다
        }
        JsonNode meta = root == null ? null : root.path("meta");
        if (response.statusCode() == 401 || response.statusCode() == 403) {
            // 대상 모듈의 필터가 system:{모듈} 을 거절했다(공유 키·호출자 등록·권한 설정 문제). 그 문구(「로그아웃되었습니다」 등)는 화면
            // 사용자에게 하는 말이 아니므로 로그에만 남긴다.
            log.error("[remote] 모듈 {} 이 호출자 {} 를 거절했다 HTTP {} code={}", call.module(), CallHeaders.principal(selfModule),
                    response.statusCode(), meta == null ? null : CallHeaders.safeText(meta.path("code").asText(null)));
            throw new RemoteUnavailableException(
                    call.module() + " 서비스가 호출을 허용하지 않았습니다(HTTP " + response.statusCode() + ").", null);
        }
        if (meta == null || !meta.path("success").isBoolean()) {
            log.warn("[remote] OASIS 형식이 아닌 응답 module={} HTTP {}", call.module(), response.statusCode());
            throw new RemoteUnavailableException(
                    call.module() + " 서비스가 요청을 처리하지 못했습니다(HTTP " + response.statusCode() + ").", null);
        }
        if (!meta.path("success").asBoolean()) {
            List<ErrorDetail> errors = root.path("errors").isArray() ? MAPPER.convertValue(root.path("errors"), ERRORS) : null;
            throw new RemoteServiceException(meta.path("code").asText(null), meta.path("message").asText(null), errors);
        }
        Map<String, Object> data = root.path("data").isObject() ? MAPPER.convertValue(root.path("data"), MAP) : Map.of();
        Map<String, List<Map<String, Object>>> grids = new LinkedHashMap<>();
        root.path("grids").fields().forEachRemaining(e -> grids.put(e.getKey(),
                e.getValue().path("rows").isArray() ? MAPPER.convertValue(e.getValue().path("rows"), ROWS) : List.of()));
        return new RemoteResult(meta.path("txId").asText(null), data, grids);
    }

    private static String encode(String segment) {
        return URLEncoder.encode(segment, StandardCharsets.UTF_8).replace("+", "%20");
    }
}
