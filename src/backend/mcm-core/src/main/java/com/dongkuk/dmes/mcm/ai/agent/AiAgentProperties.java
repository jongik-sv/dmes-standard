package com.dongkuk.dmes.mcm.ai.agent;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * AI 예약 설정 — yml prefix {@code dmes.ai-agent}(설계 2026-12-23-ai-scheduled-tasks §6.3).
 *
 * <p>AI 도우미({@code dmes.ai-panel})와 <b>일부러 나눈다</b>. AI 도우미는 외부 모델로 바꿔 쓸 때가 있어, 설정을 같이 쓰면 무인 실행이 생산 자료를 밖으로 보낸다.
 * {@code base-url} 의 호스트가 {@code allowed-hosts} 에 없으면 AI 를 부르지 않는다. 키는 환경 변수로만 넣고 {@link #toString()} 은 키를 보이지 않는다.
 */
@ConfigurationProperties(prefix = "dmes.ai-agent")
public class AiAgentProperties {

    /** 끄면 AI 예약을 선점하지 않고 작업자도 돌지 않는다. 화면의 결과 조회는 된다. */
    private boolean enabled = false;
    private String baseUrl = "";
    private String model = "";
    private String apiKey = "";
    /** 부를 수 있는 사내 모델 서버의 호스트(정확 일치). 비면 AI 를 부르지 않는다. */
    private List<String> allowedHosts = List.of();
    private int maxTokens = 2048;
    /** AI 호출 한 번의 읽기 시간 제한(초). 0 이하면 60. */
    private int timeoutSec = 60;
    /** 동시에 실행하는 예약 수. */
    private int workerThreads = 2;
    /** 생각 끔 칸을 보낼지 — 이 칸을 모르는 서버면 false. */
    private boolean thinkingParam = true;
    private String thinkingStyle = "chat-template";
    /** 보고서 구성(등록할 때, AI 도우미의 모델) 호출 한 번의 시간(초)과 토큰 한도. */
    private int authorTimeoutSec = 180;
    private int authorMaxTokens = 16000;
    /** 보고서 구성 호출의 생각 끔 칸 모양(chat-template·glm). 비면 AI 도우미의 설정을 따른다. */
    private String authorThinkingStyle = "";

    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public String getBaseUrl() { return baseUrl; }
    public void setBaseUrl(String baseUrl) { this.baseUrl = baseUrl; }
    public String getModel() { return model; }
    public void setModel(String model) { this.model = model; }
    public String getApiKey() { return apiKey; }
    public void setApiKey(String apiKey) { this.apiKey = apiKey; }
    public List<String> getAllowedHosts() { return allowedHosts; }
    public void setAllowedHosts(List<String> allowedHosts) { this.allowedHosts = allowedHosts == null ? List.of() : allowedHosts; }
    public int getMaxTokens() { return maxTokens; }
    public void setMaxTokens(int maxTokens) { this.maxTokens = maxTokens; }
    public int getTimeoutSec() { return timeoutSec; }
    public void setTimeoutSec(int timeoutSec) { this.timeoutSec = timeoutSec; }
    public int getWorkerThreads() { return workerThreads; }
    public void setWorkerThreads(int workerThreads) { this.workerThreads = workerThreads; }
    public boolean isThinkingParam() { return thinkingParam; }
    public void setThinkingParam(boolean thinkingParam) { this.thinkingParam = thinkingParam; }
    public String getThinkingStyle() { return thinkingStyle; }
    public void setThinkingStyle(String thinkingStyle) { this.thinkingStyle = thinkingStyle; }
    public int getAuthorTimeoutSec() { return authorTimeoutSec; }
    public void setAuthorTimeoutSec(int authorTimeoutSec) { this.authorTimeoutSec = authorTimeoutSec; }
    public int getAuthorMaxTokens() { return authorMaxTokens; }
    public void setAuthorMaxTokens(int authorMaxTokens) { this.authorMaxTokens = authorMaxTokens; }
    public String getAuthorThinkingStyle() { return authorThinkingStyle; }
    public void setAuthorThinkingStyle(String authorThinkingStyle) { this.authorThinkingStyle = authorThinkingStyle; }

    @Override
    public String toString() {
        return "AiAgentProperties{enabled=" + enabled + ", baseUrl=" + baseUrl + ", model=" + model + ", apiKey="
                + (apiKey == null || apiKey.isBlank() ? "없음" : "설정됨") + ", allowedHosts=" + allowedHosts + ", workerThreads=" + workerThreads + "}";
    }
}
