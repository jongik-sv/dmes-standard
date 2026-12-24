package com.dongkuk.dmes.mcm.ai.agent;

import com.dongkuk.dmes.mcm.ai.panel.AiPanelConfig;
import com.dongkuk.dmes.mcm.ai.panel.AiPanelProperties;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmClient;
import com.dongkuk.dmes.mcm.widget.chat.llm.LlmOptions;
import com.dongkuk.dmes.mcm.widget.chat.llm.OpenAiCompatibleLlmClient;
import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/**
 * AI 예약이 쓰는 모델 연결 — 공급자·모델 이름·생각 끔 옵션. {@link LlmClient} 를 <b>빈으로 올리지 않으려고</b> 이 형으로 감싼다
 * ({@code WidgetChatService} 가 형으로 주입받아 빈이 둘이면 기동이 멈춘다).
 *
 * @param client  공급자. 연결할 수 없는 설정이면 null — 보고서는 문장 없이 만든다
 * @param model   모델 이름(사용량·결과에 남긴다)
 * @param options 생각 끔 칸(보내지 않으면 null)
 */
public record AgentLlm(LlmClient client, String model, LlmOptions options) {

    private static final Logger log = LoggerFactory.getLogger(AgentLlm.class);
    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(3);
    private static final int DEFAULT_TIMEOUT_SEC = 60;

    public static final AgentLlm NONE = new AgentLlm(null, null, null);

    public boolean available() {
        return client != null;
    }

    /** 설정으로 만든다. 꺼져 있거나 주소·모델이 비었거나 허용 호스트가 아니면 {@link #NONE}. 기동은 막지 않는다. */
    public static AgentLlm of(AiAgentProperties props) {
        if (!props.isEnabled()) return NONE;
        if (blank(props.getBaseUrl()) || blank(props.getModel())) {
            log.warn("[aiAgent] base-url·model 이 없어 AI 를 부르지 않습니다 — 보고서는 숫자와 표만 만듭니다");
            return NONE;
        }
        if (!allowed(props.getBaseUrl(), props.getAllowedHosts())) {
            log.warn("[aiAgent] base-url 의 호스트가 allowed-hosts 에 없어 AI 를 부르지 않습니다 — 보고서는 숫자와 표만 만듭니다");
            return NONE;
        }
        // 넘겨주기(redirect)를 따라가지 않는다 — 허용한 호스트가 다른 곳으로 보내지 못하게.
        HttpClient http = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(CONNECT_TIMEOUT)
                .followRedirects(HttpClient.Redirect.NEVER).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(Duration.ofSeconds(props.getTimeoutSec() > 0 ? props.getTimeoutSec() : DEFAULT_TIMEOUT_SEC));
        LlmClient client = new OpenAiCompatibleLlmClient(RestClient.builder().requestFactory(factory), new OpenAiCompatibleLlmClient.Settings(
                props.getBaseUrl(), props.getModel(), props.getApiKey(), props.getMaxTokens(), props.getThinkingStyle()));
        return new AgentLlm(client, props.getModel().trim(), props.isThinkingParam() ? new LlmOptions(false) : null);
    }

    /**
     * 보고서 구성(예약을 등록할 때)이 쓰는 연결 — 사용자가 화면 앞에서 시키는 일이라 AI 도우미의 모델을 쓴다. 테이블·컬럼 설명과 도움말만 보내고 자료의 값은 보내지 않는다.
     * 답이 길어 시간과 토큰을 따로 두고, 생각을 끈다(생각을 켜면 답이 나오기 전에 토큰을 다 쓴다).
     */
    public static AgentLlm author(AiPanelProperties panel, AiAgentProperties props) {
        boolean own = !blank(props.getAuthorThinkingStyle());
        LlmClient client = AiPanelConfig.createClient(panel, props.getAuthorTimeoutSec(), props.getAuthorMaxTokens(),
                own ? props.getAuthorThinkingStyle() : panel.getThinkingStyle());
        return client == null ? NONE : new AgentLlm(client, panel.getModel().trim(), own || panel.isThinkingParam() ? new LlmOptions(false) : null);
    }

    /** 주소의 호스트가 목록에 정확히 있는지. 사용자 정보가 든 주소(user@host)는 호스트를 속일 수 있어 거절한다. */
    static boolean allowed(String baseUrl, List<String> hosts) {
        try {
            URI uri = URI.create(baseUrl.trim());
            String host = uri.getHost();
            if (host == null || uri.getUserInfo() != null) return false;
            return hosts.stream().anyMatch(h -> h != null && host.equalsIgnoreCase(h.trim()));
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }
}
