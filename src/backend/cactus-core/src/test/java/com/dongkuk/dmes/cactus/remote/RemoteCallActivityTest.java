package com.dongkuk.dmes.cactus.remote;

import static org.assertj.core.api.Assertions.assertThat;

import com.dongkuk.dmes.cactus.oasis.CactusRequestConverter;
import com.dongkuk.dmes.cactus.oasis.CactusResponseConverter;
import com.dongkuk.dmes.cactus.oasis.OasisAutoConfiguration;
import com.dongkuk.dmes.cactus.oasis.OasisProperties;
import com.dongkuk.dmes.cactus.oasis.OasisServiceExecutor;
import com.dongkuk.dmes.cactus.security.context.UserContextHolder;
import com.dongkuk.dmes.cactus.security.context.UserInfo;
import com.dongkuk.dmes.cactus.tx.CactusTxProperties;
import com.dongkuk.dmes.cactus.web.request.CactusRequest;
import com.dongkuk.dmes.cactus.web.request.GridData;
import com.dongkuk.dmes.cactus.web.request.RequestMeta;
import com.dongkuk.dmes.cactus.web.response.CactusResponse;
import com.dongkuk.oasis.TraceConstants;
import com.dongkuk.oasis.service.ServiceStarter;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpServer;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.parallel.Execution;
import org.junit.jupiter.api.parallel.ExecutionMode;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.slf4j.MDC;
import org.springframework.context.support.GenericApplicationContext;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.AbstractPlatformTransactionManager;
import org.springframework.transaction.support.DefaultTransactionStatus;

/**
 * callActivity 의 {@code module} 속성(ADR 0004) — BPMN 을 실제 엔진으로 돌리고 대상 모듈은 JDK 내장 HTTP 서버로 흉내 낸다.
 * 요청 본문·헤더, 결과를 다음 태스크에서 쓰는 방식, 오류 전달, 실행기 선택을 고정한다.
 */
@Execution(ExecutionMode.SAME_THREAD)
class RemoteCallActivityTest {

    private static final ObjectMapper JSON = new ObjectMapper()
            .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
            .setNodeFactory(JsonNodeFactory.withExactBigDecimals(true));
    private static final String OK = """
            {"meta":{"txId":"T-REMOTE","success":true,"code":"OK","message":"ok"},
             "data":{"total":2,"rate":0.10,"none":null},
             "grids":{"list":{"rows":[{"code":"A","qty":1.50},{"code":"B","qty":2}]}}}""";

    private record Received(String path, Headers headers, JsonNode body) {
    }

    private final List<Received> received = new CopyOnWriteArrayList<>();
    private volatile int status = 200;
    private volatile String reply = OK;
    private volatile long delayMillis;

    private HttpServer server;
    private GenericApplicationContext ctx;

    @BeforeEach
    void start() throws Exception {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.setExecutor(Executors.newCachedThreadPool(r -> {
            Thread t = new Thread(r);
            t.setDaemon(true);
            return t;
        }));
        server.createContext("/", ex -> {
            received.add(new Received(ex.getRequestURI().getRawPath(), ex.getRequestHeaders(), JSON.readTree(ex.getRequestBody())));
            try {
                Thread.sleep(delayMillis);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            byte[] b = reply.getBytes(StandardCharsets.UTF_8);
            ex.sendResponseHeaders(status, b.length);
            ex.getResponseBody().write(b);
            ex.close();
        });
        server.start();
    }

    @AfterEach
    void stop() {
        server.stop(0);
        if (ctx != null) {
            ctx.close();
        }
        UserContextHolder.clear();
        MDC.clear();
    }

    // ── 요청 ────────────────────────────────────────────────────

    @Test
    void 입력을_params_와_grids_로_나눠_보내고_결과를_다음_태스크에서_쓴다() {
        MDC.put(TraceConstants.SERVICE_TAG, "IJ4G");
        Map<String, Object> params = new HashMap<>();
        params.put("plant", "P01");
        params.put("qty", 3);

        CactusResponse res = run("remoteRead", "search", params,
                Map.of("rows", new GridData(List.of(Map.of("code", "X")))));

        assertThat(res.getMeta().success()).as(res.getMeta().message()).isTrue();
        Received r = received.get(0);
        assertThat(r.path()).isEqualTo("/mdm/oasis/codeMng/search");
        assertThat(r.body().path("params")).isEqualTo(json("{\"plantCd\":\"P01\",\"qty\":3}"));
        assertThat(r.body().path("grids")).isEqualTo(json("{\"items\":{\"rows\":[{\"code\":\"X\"}]}}"));
        assertThat(r.body().path("meta").path("menuId").asText()).isEqualTo("M1");

        assertThat(r.headers().getFirst(CallHeaders.CLIENT_KEY)).isEqualTo("key");
        assertThat(r.headers().getFirst(CallHeaders.AUTH_USER)).isEqualTo("system:mpp");
        assertThat(r.headers().getFirst(CallHeaders.AUTH_ROLE)).isEqualTo("SYSTEM");
        assertThat(r.headers().getFirst(CallHeaders.TX_ID)).isEqualTo(res.getMeta().txId());
        assertThat(r.headers().getFirst(CallHeaders.SERVICE_TAG)).isEqualTo("IJ4G");
        assertThat(r.headers().getFirst(CallHeaders.CALL_DEPTH)).isEqualTo("1");
        assertThat(r.headers().getFirst(CallHeaders.CALLER)).isEqualTo("mpp:remoteRead");
        assertThat(r.headers().getFirst(CallHeaders.ORIGIN_USER)).isEqualTo("hong");

        // codeResult.list 를 serviceTask 입력과 반복 실행 collection 으로 쓴다. 소수 자릿수(1.50)도 남는다.
        JsonNode out = JSON.valueToTree(res);
        assertThat(out.path("data").path("listSize").asInt()).isEqualTo(2);
        assertThat(out.toString()).contains("A=1.50").contains("B=2");
        // callActivity 결과가 응답까지 남아도 형 정보 없이 값만 나간다
        assertThat(out.path("data").path("codeResult")).isEqualTo(json(
                "{\"total\":2,\"rate\":0.10,\"none\":null,\"list\":[{\"code\":\"A\",\"qty\":1.50},{\"code\":\"B\",\"qty\":2}]}"));
    }

    @Test
    void 반복_실행이면_항목의_값을_행마다_보낸다() {
        CactusResponse res = run("remoteLoop", "search", Map.of(),
                Map.of("rows", new GridData(List.of(Map.of("code", "A"), Map.of("code", "B")))));

        assertThat(res.getMeta().success()).as(res.getMeta().message()).isTrue();
        assertThat(received).extracting(r -> r.path()).containsOnly("/mdm/oasis/codeMng/view").hasSize(2);
        assertThat(received.get(0).body().toString()).contains("\"A\"").doesNotContain("\"B\"");
        assertThat(received.get(1).body().toString()).contains("\"B\"").doesNotContain("\"A\"");
    }

    @Test
    void 병렬_분기에서도_호출_정보를_보낸다() {
        CactusResponse res = run("remoteParallel", "search", Map.of(), null);

        assertThat(res.getMeta().success()).as(res.getMeta().message()).isTrue();
        assertThat(received).hasSize(2).allSatisfy(r -> {
            assertThat(r.headers().getFirst(CallHeaders.TX_ID)).isEqualTo(res.getMeta().txId());
            assertThat(r.headers().getFirst(CallHeaders.ORIGIN_USER)).isEqualTo("hong");
            assertThat(r.headers().getFirst(CallHeaders.CALL_DEPTH)).isEqualTo("1");
        });
    }

    @Test
    void 다른_BE_를_거친_요청이면_깊이에_1을_더하고_원_사용자를_그대로_넘긴다() {
        MDC.put(CallHeaders.MDC_CALL_DEPTH, "2");
        MDC.put(CallHeaders.MDC_ORIGIN_USER, "kim");

        run("remotePlain", "search", Map.of(), null);

        assertThat(received.get(0).headers().getFirst(CallHeaders.CALL_DEPTH)).isEqualTo("3");
        assertThat(received.get(0).headers().getFirst(CallHeaders.ORIGIN_USER)).isEqualTo("kim");
    }

    @Test
    void DTO_는_보내지_않고_오류를_낸다() {
        CactusResponse res = run("remoteDto", "search", Map.of(), null);

        assertThat(res.getMeta().success()).isFalse();
        assertThat(res.getMeta().message()).contains("[dto]");
        assertThat(received).isEmpty();
    }

    // ── 오류 ────────────────────────────────────────────────────

    @Test
    void 대상_모듈의_오류_코드_문구_상세가_그대로_나온다() {
        reply = """
                {"meta":{"txId":"T","success":false,"code":"MDM001","message":"코드가 없습니다"},
                 "errors":[{"code":"MDM005","message":"용어명이 비었습니다"}]}""";

        CactusResponse res = run("remotePlain", "search", Map.of(), null);

        assertThat(res.getMeta().success()).isFalse();
        assertThat(res.getMeta().code()).isEqualTo("MDM001");
        assertThat(res.getMeta().message()).isEqualTo("코드가 없습니다");
        assertThat(JSON.valueToTree(res).path("errors").toString()).contains("MDM005").contains("용어명이 비었습니다");
    }

    @Test
    void 제한_시간을_넘으면_REMOTE_TIMEOUT() {
        delayMillis = 1500;

        CactusResponse res = run("remotePlain", "search", Map.of(), null);

        assertThat(res.getMeta().code()).isEqualTo(RemoteTimeoutException.CODE);
    }

    @Test
    void 연결하지_못하면_REMOTE_UNAVAILABLE_이고_주소를_보여_주지_않는다() throws Exception {
        int closed;
        try (ServerSocket s = new ServerSocket(0)) {
            closed = s.getLocalPort();
        }

        CactusResponse res = run(starter("http://127.0.0.1:" + closed), "remotePlain", "search", Map.of(), null);

        assertThat(res.getMeta().code()).isEqualTo(RemoteUnavailableException.CODE);
        assertThat(res.getMeta().message()).doesNotContain("127.0.0.1").doesNotContain(String.valueOf(closed));
    }

    @Test
    void 주소가_없으면_REMOTE_UNAVAILABLE() {
        assertThat(run(starter(null), "remotePlain", "search", Map.of(), null).getMeta().code())
                .isEqualTo(RemoteUnavailableException.CODE);
    }

    @Test
    void OASIS_형식이_아닌_응답이면_REMOTE_UNAVAILABLE_이고_HTTP_상태를_알려_준다() {
        status = 401;
        reply = "{\"success\":false,\"message\":\"x\",\"errorCode\":\"A001\"}";

        CactusResponse res = run("remotePlain", "search", Map.of(), null);

        assertThat(res.getMeta().code()).isEqualTo(RemoteUnavailableException.CODE);
        assertThat(res.getMeta().message()).contains("401");
    }

    @Test
    void 인증_거절_문구는_화면에_보이지_않는다() {
        status = 401;
        reply = "{\"meta\":{\"success\":false,\"code\":\"A006\",\"message\":\"계정 상태가 바뀌어 로그아웃되었습니다\"}}";

        CactusResponse res = run("remotePlain", "search", Map.of(), null);

        assertThat(res.getMeta().code()).isEqualTo(RemoteUnavailableException.CODE);
        assertThat(res.getMeta().message()).contains("401").doesNotContain("로그아웃");
    }

    @Test
    void Error_Boundary_Event_로_잡을_수_있다() {
        reply = "{\"meta\":{\"success\":false,\"code\":\"E001\",\"message\":\"x\"}}";

        assertThat(run("remoteBoundary", "search", Map.of(), null).getMeta().success()).isTrue();
        assertThat(received).hasSize(1);
    }

    // ── 실행기 선택 ─────────────────────────────────────────────

    @Test
    void 자기_모듈이면_HTTP_없이_실행하고_callActivity_의_action_을_넘긴다() {
        CactusResponse res = run("selfCall", "search", Map.of("plant", "P01"), null);

        assertThat(res.getMeta().success()).as(res.getMeta().message()).isTrue();
        assertThat(received).isEmpty();
        assertThat(JSON.valueToTree(res).toString()).contains("P01/view");
    }

    @Test
    void module_이_없으면_기존대로_실행한다() {
        CactusResponse res = run("localCall", "search", Map.of("plant", "P01"), null);

        assertThat(res.getMeta().success()).as(res.getMeta().message()).isTrue();
        assertThat(received).isEmpty();
        assertThat(JSON.valueToTree(res).toString()).contains("P01/search");
    }

    @ParameterizedTest
    @CsvSource({"badNoAction, action 이 필요합니다", "badAsync, 비동기 호출", "badWrite, 동기 실적 처리", "badTimeout, timeout",
            "badServiceDto, createNewService", "badParallelLoop, 병렬 반복"})
    void 지원하지_않는_속성은_호출_전에_오류를_낸다(String service, String message) {
        CactusResponse res = run(service, "search", Map.of(), null);

        assertThat(res.getMeta().success()).isFalse();
        assertThat(res.getMeta().message()).contains(message);
        assertThat(received).isEmpty();
    }

    // ── 도우미 ──────────────────────────────────────────────────

    private CactusResponse run(String service, String action, Map<String, Object> params, Map<String, GridData> grids) {
        return run(starter("http://127.0.0.1:" + server.getAddress().getPort() + "/mdm/"), service, action, params, grids);
    }

    private CactusResponse run(ServiceStarter starter, String service, String action, Map<String, Object> params,
                               Map<String, GridData> grids) {
        UserContextHolder.set(new UserInfo("hong", "홍길동", "E1"));
        return new OasisServiceExecutor(starter, ctx, new CactusRequestConverter(), new CactusResponseConverter())
                .execute(service, action, new CactusRequest(new RequestMeta("hong", "M1"), params, grids));
    }

    private ServiceStarter starter(String mdmUrl) {
        RemoteOasisClient client = new RemoteOasisClient("mpp", m -> "mdm".equals(m) ? mdmUrl : null, call -> {
            Map<String, String> h = new HashMap<>(CallHeaders.system("mpp"));
            h.put(CallHeaders.CLIENT_KEY, "key");
            return h;
        }, Duration.ofSeconds(1), Duration.ofMillis(700));
        ctx = new GenericApplicationContext();
        ctx.registerBean("txBiz", PlatformTransactionManager.class, NoopTxManager::new);
        ctx.registerBean(RemoteOasisClient.class, () -> client);
        ctx.refresh();

        OasisProperties props = new OasisProperties();
        props.setTransactional(true);
        props.setServicePath("/cactus-remote-call");
        CactusTxProperties tx = new CactusTxProperties();
        tx.getManagers().put("txBiz", new CactusTxProperties.TxMgrConfig());
        tx.setDefaultManager("txBiz");
        return new OasisAutoConfiguration().serviceStarter(props, tx, ctx);
    }

    private static JsonNode json(String text) {
        try {
            return JSON.readTree(text);
        } catch (Exception e) {
            throw new IllegalArgumentException(e);
        }
    }

    private static final class NoopTxManager extends AbstractPlatformTransactionManager {
        @Override
        protected Object doGetTransaction() {
            return new Object();
        }

        @Override
        protected void doBegin(Object transaction, TransactionDefinition definition) {
        }

        @Override
        protected void doCommit(DefaultTransactionStatus status) {
        }

        @Override
        protected void doRollback(DefaultTransactionStatus status) {
        }
    }
}
