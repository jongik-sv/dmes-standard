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
    private static final int DEFAULT_THINKING_TIMEOUT_SEC = 180;
    private static final int DEFAULT_THINKING_MAX_TOKENS = 8192;

    /** 연결 3초·읽기 {@code timeout-sec} 이 걸린 공급자. 쓸 수 없는 설정이면 null(부팅을 막지 않는다). */
    public static LlmClient createClient(AiPanelProperties props) {
        return createClient(props, builder(positive(props.getTimeoutSec(), DEFAULT_TIMEOUT_SEC)), props.getMaxTokens());
    }

    /** 생각을 켠 호출이 쓰는 공급자 — 오래 걸리고 생각 글도 토큰을 쓰므로 시간과 토큰 한도를 따로 둔다. */
    public static LlmClient createThinkingClient(AiPanelProperties props) {
        return createClient(props, builder(positive(props.getThinkingTimeoutSec(), DEFAULT_THINKING_TIMEOUT_SEC)),
                positive(props.getThinkingMaxTokens(), DEFAULT_THINKING_MAX_TOKENS));
    }

    /** 답이 긴 호출(AI 예약의 보고서 구성)이 쓰는 공급자 — 시간·토큰 한도와 생각 칸 모양을 따로 정한다. */
    public static LlmClient createClient(AiPanelProperties props, int timeoutSec, int maxTokens, String thinkingStyle) {
        return createClient(props, builder(positive(timeoutSec, DEFAULT_THINKING_TIMEOUT_SEC)), maxTokens, thinkingStyle);
    }

    private static RestClient.Builder builder(int readTimeoutSec) {
        HttpClient httpClient = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(CONNECT_TIMEOUT).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(Duration.ofSeconds(readTimeoutSec));
        return RestClient.builder().requestFactory(factory);
    }

    /** 빌더에는 요청 팩토리가 이미 걸려 있어야 한다. 꺼져 있거나 base-url·model 이 비면 null. */
    static LlmClient createClient(AiPanelProperties props, RestClient.Builder builder, int maxTokens) {
        return createClient(props, builder, maxTokens, props.getThinkingStyle());
    }

    private static LlmClient createClient(AiPanelProperties props, RestClient.Builder builder, int maxTokens, String thinkingStyle) {
        if (!props.isEnabled()) return null;
        if (blank(props.getBaseUrl()) || blank(props.getModel())) {
            log.warn("[aiPanel] enabled=true 에는 base-url·model 이 필요합니다 — 꺼진 것으로 둡니다");
            return null;
        }
        return new OpenAiCompatibleLlmClient(builder, new OpenAiCompatibleLlmClient.Settings(
                props.getBaseUrl(), props.getModel(), props.getApiKey(), maxTokens, thinkingStyle));
    }

    private static int positive(int value, int fallback) {
        return value > 0 ? value : fallback;
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }
}
