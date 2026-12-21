package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

/**
 * {@code lgcColMng} action={@code compoundSuggest}·{@code compoundAdd} 요청 — 추천 합성어(설계 §8.2, 기능설계서 §4.3).
 */
public class LgcCompoundRequest {

    /** 추천 기준 비율 — 비면 0.7. */
    private Double minRatio;
    /** 추천할 최소 걸린 행 수 — 비면 3. */
    private Integer minRows;
    /** 합성어 용어명 — compoundAdd. */
    private String termName;
    /** 약어 묶음({@code SHT_CNT}) — compoundAdd. 조각마다 사전 용어 약어여야 한다. */
    private String abbrGroup;
    /** 정의 — compoundAdd. 비면 「구성 용어: 시트 + 수」. */
    private String definition;

    public Double getMinRatio() { return minRatio; }
    public Integer getMinRows() { return minRows; }
    public String getTermName() { return termName; }
    public String getAbbrGroup() { return abbrGroup; }
    public String getDefinition() { return definition; }

    public void setMinRatio(Double v) { this.minRatio = v; }
    public void setMinRows(Integer v) { this.minRows = v; }
    public void setTermName(String v) { this.termName = v; }
    public void setAbbrGroup(String v) { this.abbrGroup = v; }
    public void setDefinition(String v) { this.definition = v; }
}
