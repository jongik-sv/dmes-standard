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

    /** 고를 수 있는 모델 목록 — 기본 창구 빈을 기본 모델로 쓴다. 다른 모델 창구는 처음 고를 때 만든다. */
    @Bean
    public MdmLlmModels mdmLlmModels(MdmLlmProperties props, MdmLlm mdmLlm) {
        MdmLlmModels models = models(props, mdmLlm);
        if (models.enabled()) {
            log.info("[mdm] LLM 모델 고르기 — 기본 {}, 목록 {}", models.defaultId(),
                    models.choices().stream().map(MdmLlmModels.Choice::id).toList());
        }
        return models;
    }

    /**
     * 설정 → 모델 목록(순수, 창구는 아직 만들지 않음). 순서: 기본 모델 → {@code model-choices}(기본 주소·키, 기본과 같은 이름은 뺌) →
     * {@code profiles}. 꺼져 있으면 빈 목록이다. 기본 주소·모델이 비면 기본·{@code model-choices} 없이 {@code profiles} 만 두고 첫 것이 기본이다.
     * ID·주소·모델이 빈 profile 과 겹친 ID 는 건너뛴다.
     *
     * @param defaultLlm 기본 창구(이미 만든 것). 꺼져 있으면 기본 없음.
     */
    public static MdmLlmModels models(MdmLlmProperties props, MdmLlm defaultLlm) {
        MdmLlmModels.Builder b = new MdmLlmModels.Builder();
        if (!props.isEnabled()) {
            return b.build();
        }
        boolean hasDefault = defaultLlm != null && defaultLlm.enabled();
        if (hasDefault) {
            b.add(defaultLlm.model(), defaultLlm.model(), defaultLlm.model(), () -> defaultLlm);
            for (String m : props.getModelChoices().split(",")) {
                String name = m.trim();
                if (!name.isEmpty()) {
                    b.add(name, name, name, () -> llm(props, props.getBaseUrl(), name, props.getApiKey(), props.isThinkingParam(),
                            props.getThinkingStyle()));
                }
            }
        } else if (!props.getModelChoices().isBlank()) {
            log.warn("[mdm] mdm.llm.model-choices 는 기본 base-url·model 이 있어야 씁니다 — 건너뜁니다");
        }
        for (MdmLlmProperties.Profile p : props.getProfiles()) {
            if (p == null || blank(p.getId()) || blank(p.getBaseUrl()) || blank(p.getModel())) {
                log.warn("[mdm] mdm.llm.profiles 항목에 id·base-url·model 이 필요합니다 — 건너뜁니다: {}", p);
                continue;
            }
            boolean thinking = p.getThinkingParam() == null ? props.isThinkingParam() : p.getThinkingParam();
            String style = p.getThinkingStyle() == null ? props.getThinkingStyle() : p.getThinkingStyle();
            b.add(p.getId(), p.getLabel(), p.getModel(), () -> llm(props, p.getBaseUrl(), p.getModel(), p.getApiKey(), thinking, style));
        }
        b.skipped().stream().filter(id -> id != null && !id.isBlank())
                .forEach(id -> log.warn("[mdm] LLM 모델 ID 가 겹쳐 뒤의 것을 건너뜁니다: {}", id));
        return b.build();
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
        return llm(props, props.getBaseUrl(), props.getModel(), props.getApiKey(), props.isThinkingParam(), props.getThinkingStyle());
    }

    /** 주소·모델·키 하나로 창구를 만든다. 시간 제한·최대 토큰·묶음 수는 {@code mdm.llm} 값을 같이 쓴다. */
    static MdmLlm llm(MdmLlmProperties props, String baseUrl, String model, String apiKey, boolean thinkingParam, String thinkingStyle) {
        int timeoutSec = props.getTimeoutSec() > 0 ? props.getTimeoutSec() : 120;
        HttpClient httpClient = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(CONNECT_TIMEOUT).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(Duration.ofSeconds(timeoutSec));
        OpenAiCompatibleLlmClient client = new OpenAiCompatibleLlmClient(RestClient.builder().requestFactory(factory),
                new OpenAiCompatibleLlmClient.Settings(baseUrl, model, apiKey,
                        props.getMaxTokens() > 0 ? props.getMaxTokens() : 8192, thinkingStyle));
        return new MdmLlm(client, model, props.getBatchSize(), thinkingParam);
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }
}
