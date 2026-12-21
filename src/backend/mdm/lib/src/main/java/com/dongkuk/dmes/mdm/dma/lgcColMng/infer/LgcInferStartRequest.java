package com.dongkuk.dmes.mdm.dma.lgcColMng.infer;

import java.util.List;

/**
 * {@code lgcColMng} 용어 대상 내용 유추 시작 요청(설계 §9.2 {@code inferStart}). 고른 대상({@code candIds}) 또는 유추 전 전체({@code all}).
 * 둘 다 오면 {@code all} 이 이긴다.
 */
public class LgcInferStartRequest {

    /** 고른 용어 대상 ID. 유추 전·유추됨만 넣는다(유추됨은 다시 유추). */
    private List<Long> candIds;
    /** true 면 유추 전({@code CAND_STAT='NEW'}) 전체. */
    private Boolean all;

    public LgcInferStartRequest() {
        // 바인딩용
    }

    public LgcInferStartRequest(List<Long> candIds, Boolean all) {
        this.candIds = candIds;
        this.all = all;
    }

    public List<Long> getCandIds() { return candIds; }
    public Boolean getAll() { return all; }

    public void setCandIds(List<Long> v) { this.candIds = v; }
    public void setAll(Boolean v) { this.all = v; }
}
