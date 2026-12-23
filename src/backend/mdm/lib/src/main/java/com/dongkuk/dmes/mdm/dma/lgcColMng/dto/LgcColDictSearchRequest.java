package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

/** {@code lgcColMng} action={@code dictSearch} 요청 — 맵핑할 사전 컬럼 찾기(논리명·물리명 부분 일치, 대소문자 무시). */
public class LgcColDictSearchRequest {

    private String keyword;
    /** 기본 50, 최대 200. */
    private Integer limit;

    public String getKeyword() { return keyword; }
    public Integer getLimit() { return limit; }

    public void setKeyword(String v) { this.keyword = v; }
    public void setLimit(Integer v) { this.limit = v; }
}
