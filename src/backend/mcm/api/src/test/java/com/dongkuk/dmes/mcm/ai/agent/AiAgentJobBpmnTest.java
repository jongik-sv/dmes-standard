package com.dongkuk.dmes.mcm.ai.agent;

import static org.assertj.core.api.Assertions.assertThat;

import com.dongkuk.dmes.cactus.oasis.CactusRequestConverter;
import com.dongkuk.dmes.cactus.oasis.CactusResponseConverter;
import com.dongkuk.dmes.cactus.oasis.OasisAutoConfiguration;
import com.dongkuk.dmes.cactus.oasis.OasisProperties;
import com.dongkuk.dmes.cactus.oasis.OasisServiceExecutor;
import com.dongkuk.dmes.cactus.tx.CactusTxProperties;
import com.dongkuk.dmes.cactus.web.request.CactusRequest;
import com.dongkuk.dmes.cactus.web.request.RequestMeta;
import com.dongkuk.dmes.cactus.web.response.CactusResponse;
import com.dongkuk.dmes.mcm.ai.agent.dto.AiAgentJobRequest;
import com.dongkuk.dmes.mcm.ai.agent.service.AiAgentJobService;
import com.dongkuk.dmes.mcm.init.seed.ObjPermCatalog;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.AbstractPlatformTransactionManager;
import org.springframework.transaction.support.DefaultTransactionStatus;

/**
 * 실제 services/cmq/aiAgentJob.bpmn 을 OASIS 실행기로 돌려 분기와 DTO 바인딩을 확인한다. 서비스는 불린 메서드를 적는 대역이고
 * 업무 동작은 mcm-core 의 {@code AiAgentJobServiceOraTest} 가 확인한다.
 */
@SpringJUnitConfig(AiAgentJobBpmnTest.Config.class)
class AiAgentJobBpmnTest {

    private static final List<String> ACTIONS = List.of("resultList", "result", "search", "get", "reports", "draft", "preview", "save", "setUse", "delete", "runNow",
            "searchAll", "stopAll", "ownerSearch", "changeOwner");

    @Autowired ApplicationContext ctx;
    private OasisServiceExecutor executor;

    @BeforeEach
    void setUp() {
        OasisProperties props = new OasisProperties();
        props.setTransactional(true);
        props.setServicePath("/services");
        CactusTxProperties tx = new CactusTxProperties();
        tx.getManagers().put("txBiz", new CactusTxProperties.TxMgrConfig());
        tx.setDefaultManager("txBiz");
        executor = new OasisServiceExecutor(new OasisAutoConfiguration().serviceStarter(props, tx, ctx), ctx, new CactusRequestConverter(),
                new CactusResponseConverter());
    }

    @Test
    @DisplayName("동작마다 같은 이름의 메서드로 간다. 화면이 글자로 보낸 숫자 칸(ver·dayOfMonth·limit)이 바인딩된다")
    void routes() {
        for (String action : ACTIONS) {
            Map<String, Object> params = new HashMap<>(Map.of("jobId", "a1", "ver", "3", "dayOfMonth", "15", "limit", "20", "time", "07:00", "receiversJson", "[\"u\"]"));
            CactusResponse res = executor.execute("aiAgentJob", action, new CactusRequest(new RequestMeta("admin", "aiAgentJob"), params, Map.of()));
            assertThat(res.getMeta().success()).as(action + " " + res.getMeta().message()).isTrue();
            assertThat(res.getData().get("result")).as(action).isEqualTo(Map.of("method", action, "text", "a1/3/15/20/07:00/[\"u\"]"));
        }
    }

    @Test
    @DisplayName("오브젝트 허용 값 = BPMN 분기 전부")
    void catalog() {
        assertThat(ObjPermCatalog.btnPerm("aiAgentJob").split(",")).containsExactlyInAnyOrderElementsOf(ACTIONS);
    }

    @Configuration
    static class Config {

        @Bean(name = {"transactionManager", "txBiz"})
        PlatformTransactionManager transactionManager() {
            return new AbstractPlatformTransactionManager() {
                @Override protected Object doGetTransaction() { return new Object(); }
                @Override protected void doBegin(Object transaction, org.springframework.transaction.TransactionDefinition definition) {}
                @Override protected void doCommit(DefaultTransactionStatus status) {}
                @Override protected void doRollback(DefaultTransactionStatus status) {}
            };
        }

        @Bean
        AiAgentJobService aiAgentJobService() {
            return new Recorder();
        }
    }

    static class Recorder extends AiAgentJobService {
        Recorder() { super(null, null, null, null, null, null, null, false); }

        private static Map<String, Object> hit(String method, AiAgentJobRequest r) {
            return Map.of("method", method, "text", String.join("/", r.getJobId(), String.valueOf(r.getVer()), String.valueOf(r.getDayOfMonth()),
                    String.valueOf(r.getLimit()), r.getTime(), r.getReceiversJson()));
        }

        @Override public Map<String, Object> resultList(AiAgentJobRequest r) { return hit("resultList", r); }
        @Override public Map<String, Object> result(AiAgentJobRequest r) { return hit("result", r); }
        @Override public Map<String, Object> search(AiAgentJobRequest r) { return hit("search", r); }
        @Override public Map<String, Object> searchAll(AiAgentJobRequest r) { return hit("searchAll", r); }
        @Override public Map<String, Object> get(AiAgentJobRequest r) { return hit("get", r); }
        @Override public Map<String, Object> reports(AiAgentJobRequest r) { return hit("reports", r); }
        @Override public Map<String, Object> draft(AiAgentJobRequest r) { return hit("draft", r); }
        @Override public Map<String, Object> preview(AiAgentJobRequest r) { return hit("preview", r); }
        @Override public Map<String, Object> save(AiAgentJobRequest r) { return hit("save", r); }
        @Override public Map<String, Object> setUse(AiAgentJobRequest r) { return hit("setUse", r); }
        @Override public Map<String, Object> delete(AiAgentJobRequest r) { return hit("delete", r); }
        @Override public Map<String, Object> ownerSearch(AiAgentJobRequest r) { return hit("ownerSearch", r); }
        @Override public Map<String, Object> changeOwner(AiAgentJobRequest r) { return hit("changeOwner", r); }
        @Override public Map<String, Object> runNow(AiAgentJobRequest r) { return hit("runNow", r); }
        @Override public Map<String, Object> stopAll(AiAgentJobRequest r) { return hit("stopAll", r); }
    }
}
