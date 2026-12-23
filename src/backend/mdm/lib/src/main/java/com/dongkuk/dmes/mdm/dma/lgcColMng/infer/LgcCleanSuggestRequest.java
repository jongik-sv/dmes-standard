package com.dongkuk.dmes.mdm.dma.lgcColMng.infer;

/**
 * {@code lgcColMng} 설명 띄어쓰기 제안 요청({@code cleanSuggest}, 2026-12-21). {@code text} 는 「다듬은 설명」 칸의 지금 글, {@code modelId} 는
 * 고른 모델({@code inferStatus.models[].id}, 비면 기본 모델). 같은 글·모델로 다시 부르면 진행 상태나 결과를 돌려준다(따로 조회 동작 없음).
 * {@code retry} = true 면 실패한 결과를 버리고 다시 넣는다(단추를 다시 누름). 진행 확인 호출은 보내지 않는다.
 */
public class LgcCleanSuggestRequest {

    private String text;
    private String modelId;
    private Boolean retry;

    public String getText() { return text; }
    public void setText(String v) { this.text = v; }
    public String getModelId() { return modelId; }
    public void setModelId(String v) { this.modelId = v; }
    public Boolean getRetry() { return retry; }
    public void setRetry(Boolean v) { this.retry = v; }
}
