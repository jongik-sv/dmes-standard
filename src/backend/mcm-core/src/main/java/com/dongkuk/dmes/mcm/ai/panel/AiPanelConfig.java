package com.dongkuk.dmes.mcm.ai.panel;

import com.dongkuk.dmes.mcm.widget.chat.llm.LlmClient;
import com.dongkuk.dmes.mcm.widget.chat.llm.OpenAiCompatibleLlmClient;
import java.net.http.HttpClient;
import java.time.Duration;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/**
 * 포털 AI 채팅창 설정(설계 2026-12-03-ai-chat-panel §7). <b>{@link LlmClient} 빈을 만들지 않는다</b> — {@code WidgetChatService} 가
 * 형으로 주입받으므로 빈이 둘이면 기동이 멈춘다. 공급자는 {@code AiPanelService} 가 이 팩토리로 만들어 혼자 갖는다.
 * 공급자는 OpenAI 호환 하나뿐이다. 이름이 {@code *AutoConfiguration} 이 아니어야 mcm api 컴포넌트 스캔에 잡힌다.
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(AiPanelProperties.class)
public class AiPanelConfig {

    private static final Logger log = LoggerFactory.getLogger(AiPanelConfig.class);

    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(3);
    private static final int DEFAULT_TIMEOUT_SEC = 60;

    /** 연결 3초·읽기 {@code timeout-sec} 이 걸린 공급자. 쓸 수 없는 설정이면 null(부팅을 막지 않는다). */
    public static LlmClient createClient(AiPanelProperties props) {
        HttpClient httpClient = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(CONNECT_TIMEOUT).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(Duration.ofSeconds(props.getTimeoutSec() > 0 ? props.getTimeoutSec() : DEFAULT_TIMEOUT_SEC));
        return createClient(props, RestClient.builder().requestFactory(factory));
    }

    /** 빌더에는 요청 팩토리가 이미 걸려 있어야 한다. 꺼져 있거나 base-url·model 이 비면 null. */
    static LlmClient createClient(AiPanelProperties props, RestClient.Builder builder) {
        if (!props.isEnabled()) return null;
        if (blank(props.getBaseUrl()) || blank(props.getModel())) {
            log.warn("[aiPanel] enabled=true 에는 base-url·model 이 필요합니다 — 꺼진 것으로 둡니다");
            return null;
        }
        return new OpenAiCompatibleLlmClient(builder, new OpenAiCompatibleLlmClient.Settings(
                props.getBaseUrl(), props.getModel(), props.getApiKey(), props.getMaxTokens()));
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }
}
