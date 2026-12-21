package com.dongkuk.dmes.mdm.common.llm;

import com.dongkuk.dmes.mcm.widget.chat.llm.OpenAiCompatibleLlmClient;
import java.net.http.HttpClient;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/**
 * mdm LLM 창구 빈(설계 §9.1). mcm-core {@link OpenAiCompatibleLlmClient}({@code POST {base-url}/chat/completions}, 응답 한 번에 받음)를
 * {@code mdm.llm.*} 로 만들어 {@link MdmLlm} 에 넣는다. 연결 3초, 읽기 {@code timeout-sec}({@code AiPanelConfig} 와 같은 방식).
 *
 * <p>꺼져 있거나 base-url·model 이 비면 꺼진 창구를 낸다 — 부팅을 막지 않는다. 키는 로그에 남기지 않는다.
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(MdmLlmProperties.class)
public class MdmLlmConfig {

    private static final Logger log = LoggerFactory.getLogger(MdmLlmConfig.class);
    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(3);

    @Bean
    public MdmLlm mdmLlm(MdmLlmProperties props) {
        MdmLlm llm = create(props);
        log.info("[mdm] LLM 창구 — {}", llm.enabled() ? "켜짐, 모델 " + llm.model() : "꺼짐");
        return llm;
    }

    /** 설정 → 창구. 꺼져 있거나 base-url·model 이 비면 꺼진 창구. */
    public static MdmLlm create(MdmLlmProperties props) {
        if (!props.isEnabled()) {
            return MdmLlm.disabled();
        }
        if (blank(props.getBaseUrl()) || blank(props.getModel())) {
            log.warn("[mdm] mdm.llm.enabled=true 에는 base-url·model 이 필요합니다 — 꺼진 것으로 둡니다");
            return MdmLlm.disabled();
        }
        int timeoutSec = props.getTimeoutSec() > 0 ? props.getTimeoutSec() : 120;
        HttpClient httpClient = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(CONNECT_TIMEOUT).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(Duration.ofSeconds(timeoutSec));
        OpenAiCompatibleLlmClient client = new OpenAiCompatibleLlmClient(RestClient.builder().requestFactory(factory),
                new OpenAiCompatibleLlmClient.Settings(props.getBaseUrl(), props.getModel(), props.getApiKey(),
                        props.getMaxTokens() > 0 ? props.getMaxTokens() : 2048, props.getThinkingStyle()));
        return new MdmLlm(client, props.getModel(), props.getBatchSize(), props.isThinkingParam());
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }
}
