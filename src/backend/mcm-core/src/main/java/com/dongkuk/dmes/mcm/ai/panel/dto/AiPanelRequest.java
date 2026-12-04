package com.dongkuk.dmes.mcm.ai.panel.dto;

/**
 * aiPanel info·step 공용 요청(params, 설계 2026-12-03-ai-chat-panel §7). 사용자는 늘 인증 컨텍스트(요청에 userId 를 받지 않는다).
 * info 는 아무것도 쓰지 않는다. {@code messagesJson} 은 대화 배열을 담은 JSON 글자열이다(OASIS params 는 배열을 받지 못한다).
 */
public class AiPanelRequest {

    private String turnId;
    private Integer stepNo;
    private String pageId;
    private String messagesJson;
    private Boolean thinking;

    public AiPanelRequest() {}

    public String getTurnId() { return turnId; }
    public void setTurnId(String turnId) { this.turnId = turnId; }
    public Integer getStepNo() { return stepNo; }
    public void setStepNo(Integer stepNo) { this.stepNo = stepNo; }
    public String getPageId() { return pageId; }
    public void setPageId(String pageId) { this.pageId = pageId; }
    public String getMessagesJson() { return messagesJson; }
    public void setMessagesJson(String messagesJson) { this.messagesJson = messagesJson; }
    /** 사용자가 「생각」을 켰는지(없으면 끔). */
    public Boolean getThinking() { return thinking; }
    public void setThinking(Boolean thinking) { this.thinking = thinking; }
}
