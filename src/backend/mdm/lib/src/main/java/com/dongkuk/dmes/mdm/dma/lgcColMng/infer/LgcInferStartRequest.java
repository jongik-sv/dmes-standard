package com.dongkuk.dmes.mdm.dma.lgcColMng.infer;

import java.util.List;

/**
 * {@code lgcColMng} 용어 대상 내용 유추 시작 요청(설계 §9.2 {@code inferStart}). 고른 대상({@code candIds}) 또는 유추 전 전체({@code all}).
 * 둘 다 오면 {@code all} 이 이긴다. {@code modelId} 는 고른 모델({@code inferStatus.models[].id}), 비면 기본 모델. {@code hint} 가 있으면
 * 줄에 넣기 전에 고른 대상마다 사람 힌트({@code HINT})로 저장한다(「선택한 낱말에 같은 힌트」). 비면 기존 힌트를 그대로 둔다.
 */
public class LgcInferStartRequest {

    /** 고른 용어 대상 ID. 유추 전·유추됨만 넣는다(유추됨은 다시 유추). */
    private List<Long> candIds;
    /** true 면 유추 전({@code CAND_STAT='NEW'}) 전체. */
    private Boolean all;
    /** 고른 모델 ID. 비면 기본 모델. 목록에 없으면 MDM021({@code LLM_MODEL_UNKNOWN}). */
    private String modelId;
    /** 고른 대상 모두에 저장할 사람 힌트. 비면 기존 힌트 그대로. {@code all} 과 함께 쓸 수 없다. 최대 1,000자. */
    private String hint;
    /** 담당자가 정한 조치. 합성어({@code COMPOUND})만 받는다. 비면 LLM 이 고른다. {@code all} 과 함께 쓸 수 없다. */
    private String fixAction;

    public LgcInferStartRequest() {
        // 바인딩용
    }

    public LgcInferStartRequest(List<Long> candIds, Boolean all) {
        this.candIds = candIds;
        this.all = all;
    }

    public LgcInferStartRequest(List<Long> candIds, Boolean all, String modelId) {
        this(candIds, all);
        this.modelId = modelId;
    }

    public List<Long> getCandIds() { return candIds; }
    public Boolean getAll() { return all; }
    public String getModelId() { return modelId; }
    public String getHint() { return hint; }
    public String getFixAction() { return fixAction; }

    public void setCandIds(List<Long> v) { this.candIds = v; }
    public void setAll(Boolean v) { this.all = v; }
    public void setModelId(String v) { this.modelId = v; }
    public void setHint(String v) { this.hint = v; }
    public void setFixAction(String v) { this.fixAction = v; }
}
