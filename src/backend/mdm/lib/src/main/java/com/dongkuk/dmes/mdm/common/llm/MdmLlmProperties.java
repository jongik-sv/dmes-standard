package com.dongkuk.dmes.mdm.common.llm;

import java.util.ArrayList;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * mdm 이 직접 부르는 LLM 설정 {@code mdm.llm.*}(설계 2026-12-21-legacy-column-migration §9.1).
 *
 * <p>값은 application.yml 이 {@code ${MDM_LLM_X:${AI_PANEL_X:기본}}} 로 채운다 — mdm 전용 값이 없으면 AI 채팅창과 같은 모델을 쓴다.
 * 키는 환경 변수로만 넣는다. {@link #toString()} 은 키를 보이지 않는다.
 *
 * <p>모델 고르기(2026-12-21): {@code model-choices} 는 기본과 같은 주소·키로 부를 다른 모델 이름(쉼표 목록), {@code profiles} 는 다른 주소의
 * 모델(사내 모델 등)이다. 화면에는 ID·이름·모델 이름만 나가고 주소·키는 나가지 않는다({@link MdmLlmModels}).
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
    /** 동시에 부르는 묶음 수(용어 대상 유추). 1 이면 하나씩. */
    private int concurrency = 1;
    /** 생각 끔 칸을 보낼지 — 이 칸을 모르는 서버면 false. */
    private boolean thinkingParam = true;
    /** 생각 칸 모양 — {@code chat-template}(vLLM 식) 또는 {@code glm}. */
    private String thinkingStyle = "chat-template";
    /** 기본과 같은 주소·키로 부를 다른 모델 이름, 쉼표 목록(예 {@code m2,m3}). 비면 기본 모델만. */
    private String modelChoices = "";
    /** 다른 주소의 모델. 비면 없음. */
    private List<Profile> profiles = new ArrayList<>();

    /**
     * 다른 주소의 모델 하나. {@code thinking-param}·{@code thinking-style} 이 비면 기본 값을 쓴다. 키가 비면 키 없이 부른다.
     */
    public static class Profile {

        private String id = "";
        private String label = "";
        private String baseUrl = "";
        private String model = "";
        private String apiKey = "";
        private Boolean thinkingParam;
        private String thinkingStyle;

        public String getId() { return id; }
        public String getLabel() { return label; }
        public String getBaseUrl() { return baseUrl; }
        public String getModel() { return model; }
        public String getApiKey() { return apiKey; }
        public Boolean getThinkingParam() { return thinkingParam; }
        public String getThinkingStyle() { return thinkingStyle; }

        public void setId(String v) { this.id = v == null ? "" : v.trim(); }
        public void setLabel(String v) { this.label = v == null ? "" : v.trim(); }
        public void setBaseUrl(String v) { this.baseUrl = v == null ? "" : v.trim(); }
        public void setModel(String v) { this.model = v == null ? "" : v.trim(); }
        public void setApiKey(String v) { this.apiKey = v == null ? "" : v.trim(); }
        public void setThinkingParam(Boolean v) { this.thinkingParam = v; }
        public void setThinkingStyle(String v) { this.thinkingStyle = v == null || v.isBlank() ? null : v.trim(); }

        @Override
        public String toString() {
            return "Profile{id=" + id + ", label=" + label + ", baseUrl=" + baseUrl + ", model=" + model
                    + ", apiKey=" + (apiKey.isEmpty() ? "(없음)" : "(설정됨)") + "}";
        }
    }

    public boolean isEnabled() { return enabled; }
    public String getBaseUrl() { return baseUrl; }
    public String getModel() { return model; }
    public String getApiKey() { return apiKey; }
    public int getTimeoutSec() { return timeoutSec; }
    public int getMaxTokens() { return maxTokens; }
    public int getBatchSize() { return batchSize; }
    public int getConcurrency() { return concurrency; }
    public boolean isThinkingParam() { return thinkingParam; }
    public String getThinkingStyle() { return thinkingStyle; }
    public String getModelChoices() { return modelChoices; }
    public List<Profile> getProfiles() { return profiles; }

    public void setEnabled(boolean v) { this.enabled = v; }
    public void setBaseUrl(String v) { this.baseUrl = v == null ? "" : v.trim(); }
    public void setModel(String v) { this.model = v == null ? "" : v.trim(); }
    public void setApiKey(String v) { this.apiKey = v == null ? "" : v.trim(); }
    public void setTimeoutSec(int v) { this.timeoutSec = v; }
    public void setMaxTokens(int v) { this.maxTokens = v; }
    public void setBatchSize(int v) { this.batchSize = v; }
    public void setConcurrency(int v) { this.concurrency = v; }
    public void setThinkingParam(boolean v) { this.thinkingParam = v; }
    public void setThinkingStyle(String v) { this.thinkingStyle = v == null || v.isBlank() ? "chat-template" : v.trim(); }
    public void setModelChoices(String v) { this.modelChoices = v == null ? "" : v.trim(); }
    public void setProfiles(List<Profile> v) { this.profiles = v == null ? new ArrayList<>() : v; }

    @Override
    public String toString() {
        return "MdmLlmProperties{enabled=" + enabled + ", baseUrl=" + baseUrl + ", model=" + model
                + ", apiKey=" + (apiKey.isEmpty() ? "(없음)" : "(설정됨)") + ", timeoutSec=" + timeoutSec
                + ", maxTokens=" + maxTokens + ", batchSize=" + batchSize + ", concurrency=" + concurrency + ", thinkingParam=" + thinkingParam
                + ", thinkingStyle=" + thinkingStyle + ", modelChoices=" + modelChoices + ", profiles=" + profiles + "}";
    }
}
