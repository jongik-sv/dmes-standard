package com.dongkuk.dmes.mdm.common.llm;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * mdm 이 직접 부르는 LLM 설정 {@code mdm.llm.*}(설계 2026-12-21-legacy-column-migration §9.1).
 *
 * <p>값은 application.yml 이 {@code ${MDM_LLM_X:${AI_PANEL_X:기본}}} 로 채운다 — mdm 전용 값이 없으면 AI 채팅창과 같은 모델을 쓴다.
 * 키는 환경 변수로만 넣는다. {@link #toString()} 은 키를 보이지 않는다.
 */
@ConfigurationProperties(prefix = "mdm.llm")
public class MdmLlmProperties {

    private boolean enabled = false;
    /** OpenAI 호환 서버 주소(예 {@code http://host:8080/v1}). */
    private String baseUrl = "";
    private String model = "";
    private String apiKey = "";
    /** 읽기 시간 제한(초). */
    private int timeoutSec = 120;
    /** 답 최대 토큰. */
    private int maxTokens = 8192;
    /** 한 번 호출에 넣는 낱말 수. */
    private int batchSize = 5;
    /** 생각 끔 칸을 보낼지 — 이 칸을 모르는 서버면 false. */
    private boolean thinkingParam = true;
    /** 생각 칸 모양 — {@code chat-template}(vLLM 식) 또는 {@code glm}. */
    private String thinkingStyle = "chat-template";

    public boolean isEnabled() { return enabled; }
    public String getBaseUrl() { return baseUrl; }
    public String getModel() { return model; }
    public String getApiKey() { return apiKey; }
    public int getTimeoutSec() { return timeoutSec; }
    public int getMaxTokens() { return maxTokens; }
    public int getBatchSize() { return batchSize; }
    public boolean isThinkingParam() { return thinkingParam; }
    public String getThinkingStyle() { return thinkingStyle; }

    public void setEnabled(boolean v) { this.enabled = v; }
    public void setBaseUrl(String v) { this.baseUrl = v == null ? "" : v.trim(); }
    public void setModel(String v) { this.model = v == null ? "" : v.trim(); }
    public void setApiKey(String v) { this.apiKey = v == null ? "" : v.trim(); }
    public void setTimeoutSec(int v) { this.timeoutSec = v; }
    public void setMaxTokens(int v) { this.maxTokens = v; }
    public void setBatchSize(int v) { this.batchSize = v; }
    public void setThinkingParam(boolean v) { this.thinkingParam = v; }
    public void setThinkingStyle(String v) { this.thinkingStyle = v == null || v.isBlank() ? "chat-template" : v.trim(); }

    @Override
    public String toString() {
        return "MdmLlmProperties{enabled=" + enabled + ", baseUrl=" + baseUrl + ", model=" + model
                + ", apiKey=" + (apiKey.isEmpty() ? "(없음)" : "(설정됨)") + ", timeoutSec=" + timeoutSec
                + ", maxTokens=" + maxTokens + ", batchSize=" + batchSize + ", thinkingParam=" + thinkingParam
                + ", thinkingStyle=" + thinkingStyle + "}";
    }
}
