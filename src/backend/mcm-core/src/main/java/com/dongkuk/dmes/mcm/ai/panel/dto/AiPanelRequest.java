package com.dongkuk.dmes.mcm.ai.panel.dto;

/**
 * aiPanel info·step 공용 요청(params, 설계 2026-12-03-ai-chat-panel §7). 사용자는 늘 인증 컨텍스트(요청에 userId 를 받지 않는다).
 * info 는 아무것도 쓰지 않는다. feedback 은 score·source·question·commentTxt·convJson 을 더 쓴다(설계 2026-12-08-ai-feedback). {@code messagesJson} 은 대화 배열을 담은 JSON 글자열이다(OASIS params 는 배열을 받지 못한다).
 */
public class AiPanelRequest {

    private String turnId;
    private Integer stepNo;
    private String pageId;
    private String messagesJson;
    private Boolean thinking;
    private Integer score;
    private String source;
    private String question;
    private String commentTxt;
    private String convJson;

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
    /** feedback: 만족도 1~5(5 가 가장 좋음). */
    public Integer getScore() { return score; }
    public void setScore(Integer score) { this.score = score; }
    /** feedback: ASKED(가끔 물어서) 또는 USER(사용자가 「의견」을 눌러서). */
    public String getSource() { return source; }
    public void setSource(String source) { this.source = source; }
    /** feedback: 그 답을 낸 질문. */
    public String getQuestion() { return question; }
    public void setQuestion(String question) { this.question = question; }
    /** feedback: 아쉬운 점(1~3 점, 선택). */
    public String getCommentTxt() { return commentTxt; }
    public void setCommentTxt(String commentTxt) { this.commentTxt = commentTxt; }
    /** feedback: 대화 전체 JSON 글자열(1~3 점만). */
    public String getConvJson() { return convJson; }
    public void setConvJson(String convJson) { this.convJson = convJson; }
}
