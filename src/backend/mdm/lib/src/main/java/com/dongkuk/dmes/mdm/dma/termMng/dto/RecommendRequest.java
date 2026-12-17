package com.dongkuk.dmes.mdm.dma.termMng.dto;

/**
 * {@code termMng} action={@code compare}(method=recommend) 요청 — A-RECO.
 *
 * <p>편집 중인 용어의 {@code termId}(자기 자신 제외, 신규 등록 중이면 null)와 표기·영문명을 받는다(I18). 2차 질의는
 * {@code "{표기} ({영문명})"} 로 만든다(결정 7, 2026-12-17). {@code definition} 은 옛 화면과의 호환을 위해 받기만 하고 쓰지 않는다.
 *
 * <p>추천 설정 세 값은 선택이다. 비우면 서버 설정({@code mdm.recommend.stage1-top-n}·{@code stage2-top-n}·
 * {@code mdm.embedding.min-score})을 쓴다. 범위: 개수 1~100, 최소 유사도 -1~1.
 */
public class RecommendRequest {

    private Long termId;
    private String termName;
    private String definition;
    private String engName;
    /** 1차(이름) 추천 최대 건수. */
    private Integer stage1TopN;
    /** 2차(의미) 추천 최대 건수. */
    private Integer stage2TopN;
    /** 2차(의미) 추천 최소 코사인 유사도. */
    private Double minScore;
    /** 합성어 확인(D-172)을 함께 받을지. 참이면 응답에 {@code compound} 가 붙는다(구성 후보·자동 약어·같은 구성 합성어·문제). */
    private Boolean withCompound;
    /** 합성어 확인용 — 지금 입력한 영문 약어(옛 약어로 구성 후보를 찾는다, 결정 16). */
    private String engAbbr;
    /** 합성어 확인용 — 지금 고른 구성 용어 ID, 쉼표 구분(OASIS 파라미터는 배열을 받지 못한다). */
    private String partIds;

    public Long getTermId() { return termId; }
    public String getTermName() { return termName; }
    public String getDefinition() { return definition; }
    public String getEngName() { return engName; }
    public Integer getStage1TopN() { return stage1TopN; }
    public Integer getStage2TopN() { return stage2TopN; }
    public Double getMinScore() { return minScore; }
    public Boolean getWithCompound() { return withCompound; }
    public String getEngAbbr() { return engAbbr; }
    public String getPartIds() { return partIds; }

    public void setTermId(Long v) { this.termId = v; }
    public void setTermName(String v) { this.termName = v; }
    public void setDefinition(String v) { this.definition = v; }
    public void setEngName(String v) { this.engName = v; }
    public void setStage1TopN(Integer v) { this.stage1TopN = v; }
    public void setStage2TopN(Integer v) { this.stage2TopN = v; }
    public void setMinScore(Double v) { this.minScore = v; }
    public void setWithCompound(Boolean v) { this.withCompound = v; }
    public void setEngAbbr(String v) { this.engAbbr = v; }
    public void setPartIds(String v) { this.partIds = v; }
}
