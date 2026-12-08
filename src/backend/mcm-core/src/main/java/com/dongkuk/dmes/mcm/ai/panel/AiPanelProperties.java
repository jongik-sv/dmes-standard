package com.dongkuk.dmes.mcm.ai.panel;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 포털 AI 채팅창 설정 — yml prefix {@code dmes.ai-panel}(설계 2026-12-03-ai-chat-panel §7). 위젯 챗봇({@code dmes.widget.llm})과 따로 둔다.
 *
 * <pre>{@code
 * dmes:
 *   ai-panel:
 *     enabled: false             # 기본 꺼짐
 *     base-url:                  # OpenAI 호환 서버 주소(예: http://host:8080/v1). 비우면 꺼진 것과 같다
 *     model:                     # 비우면 꺼진 것과 같다
 *     api-key:                   # 필요 없으면 비운다
 *     max-tokens: 4096
 *     timeout-sec: 60            # AI 호출 한 번의 읽기 시간 제한
 *     allowed-users:             # 쉼표로 나눈 사용자 ID. 비우면 아무도 못 씀, * 는 모두
 *     daily-limit: 500           # 사용자별 하루(서울 날짜) AI 호출 수
 *     thinking-param: true       # 생각 켬·끔 칸(chat_template_kwargs)을 보낼지. false 면 화면의 「생각」 단추도 없다
 *     thinking-style: chat-template # 생각 칸 모양. chat-template=chat_template_kwargs(vLLM), glm=최상위 thinking.type(z.ai GLM)
 *     thinking-timeout-sec: 180  # 생각을 켠 호출의 읽기 시간 제한
 *     thinking-max-tokens: 8192  # 생각을 켠 호출의 최대 토큰(생각 글도 센다)
 *     image-input: false         # 그림 붙여넣기. 그림을 읽는 모델일 때만 켠다
 *     feedback-rate: 0.2         # 일을 한 답에서 만족도를 물을 비율(0=안 물음, 1=늘). 한 대화 한 번까지
 * }</pre>
 * 키는 환경 변수로만 넣는다. {@link #toString()} 은 키를 보이지 않는다(로그 유출 방지).
 */
@ConfigurationProperties(prefix = "dmes.ai-panel")
public class AiPanelProperties {

    private boolean enabled = false;

    private String baseUrl = "";

    private String model = "";

    private String apiKey = "";

    /** 답 최대 토큰. */
    private int maxTokens = 4096;

    /** AI 호출 한 번의 읽기 시간 제한(초). 0 이하면 60. */
    private int timeoutSec = 60;

    /** 쓸 수 있는 사용자 ID. 비면 아무도 못 쓰고 {@code *} 는 모두. */
    private List<String> allowedUsers = List.of();

    /** 사용자별 하루(Asia/Seoul 날짜) AI 호출 수 상한. 메모리에서 세므로 재기동하면 0 부터, 서버가 여럿이면 서버마다 따로 센다. 0 이하면 500. */
    private int dailyLimit = 500;

    /** 생각 켬·끔 칸을 보낼지 — 이 칸을 모르는 서버면 false. */
    private boolean thinkingParam = true;

    /** 생각 칸 모양 — {@code chat-template}(기본) 또는 {@code glm}. thinking-param 이 true 일 때만 쓴다. */
    private String thinkingStyle = "chat-template";

    /** 생각을 켠 호출의 읽기 시간 제한(초). 0 이하면 180. */
    private int thinkingTimeoutSec = 180;

    /** 생각을 켠 호출의 최대 토큰 — 생각 글도 센다. 0 이하면 8192. */
    private int thinkingMaxTokens = 8192;

    /** 질문에 그림을 붙일 수 있는지 — 그림을 읽지 못하는 모델이면 false. */
    private boolean imageInput = false;

    /** 일을 한 답에서 만족도를 물을 비율(0~1, 설계 2026-12-08-ai-feedback). 0 이면 묻지 않는다. 범위 밖 값은 0·1 로 자른다. */
    private double feedbackRate = 0.2;

    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public String getBaseUrl() { return baseUrl; }
    public void setBaseUrl(String baseUrl) { this.baseUrl = baseUrl; }
    public String getModel() { return model; }
    public void setModel(String model) { this.model = model; }
    public String getApiKey() { return apiKey; }
    public void setApiKey(String apiKey) { this.apiKey = apiKey; }
    public int getMaxTokens() { return maxTokens; }
    public void setMaxTokens(int maxTokens) { this.maxTokens = maxTokens; }
    public int getTimeoutSec() { return timeoutSec; }
    public void setTimeoutSec(int timeoutSec) { this.timeoutSec = timeoutSec; }
    public List<String> getAllowedUsers() { return allowedUsers; }
    public void setAllowedUsers(List<String> allowedUsers) { this.allowedUsers = allowedUsers == null ? List.of() : allowedUsers; }
    public int getDailyLimit() { return dailyLimit; }
    public void setDailyLimit(int dailyLimit) { this.dailyLimit = dailyLimit; }
    public boolean isThinkingParam() { return thinkingParam; }
    public void setThinkingParam(boolean thinkingParam) { this.thinkingParam = thinkingParam; }
    public String getThinkingStyle() { return thinkingStyle; }
    public void setThinkingStyle(String thinkingStyle) { this.thinkingStyle = thinkingStyle == null || thinkingStyle.isBlank() ? "chat-template" : thinkingStyle.trim(); }
    public int getThinkingTimeoutSec() { return thinkingTimeoutSec; }
    public void setThinkingTimeoutSec(int thinkingTimeoutSec) { this.thinkingTimeoutSec = thinkingTimeoutSec; }
    public int getThinkingMaxTokens() { return thinkingMaxTokens; }
    public void setThinkingMaxTokens(int thinkingMaxTokens) { this.thinkingMaxTokens = thinkingMaxTokens; }
    public boolean isImageInput() { return imageInput; }
    public void setImageInput(boolean imageInput) { this.imageInput = imageInput; }
    public double getFeedbackRate() { return feedbackRate; }
    public void setFeedbackRate(double feedbackRate) {
        this.feedbackRate = Double.isNaN(feedbackRate) ? 0 : Math.max(0, Math.min(1, feedbackRate));
    }

    @Override
    public String toString() {
        return "AiPanelProperties{enabled=" + enabled + ", baseUrl=" + baseUrl + ", model=" + model
                + ", apiKey=" + (apiKey == null || apiKey.isBlank() ? "(없음)" : "(설정됨)")
                + ", maxTokens=" + maxTokens + ", timeoutSec=" + timeoutSec + ", allowedUsers=" + allowedUsers
                + ", dailyLimit=" + dailyLimit + ", thinkingParam=" + thinkingParam + ", thinkingStyle=" + thinkingStyle + ", thinkingTimeoutSec=" + thinkingTimeoutSec
                + ", thinkingMaxTokens=" + thinkingMaxTokens + ", imageInput=" + imageInput + ", feedbackRate=" + feedbackRate + "}";
    }
}
