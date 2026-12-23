package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

/**
 * {@code lgcColMng} action={@code candSearch} 요청 — 용어 대상 목록(기능설계서 §4.1). 걸린 행 많은 순으로 한 쪽씩 준다.
 */
public class LgcCandSearchRequest {

    /** 상태({@code NEW}·{@code INFERRED}·{@code CONFIRMED}·{@code REGISTERED}·{@code HOLD}·{@code REJECTED}). 비거나 ALL 이면 전체. */
    private String stat;
    /** 낱말·유추 용어명·확정 용어명 부분 일치(대소문자 무시). */
    private String keyword;
    private Integer page;
    /** 비면 200, 최대 1000. */
    private Integer pageSize;

    public String getStat() { return stat; }
    public String getKeyword() { return keyword; }
    public Integer getPage() { return page; }
    public Integer getPageSize() { return pageSize; }

    public void setStat(String v) { this.stat = v; }
    public void setKeyword(String v) { this.keyword = v; }
    public void setPage(Integer v) { this.page = v; }
    public void setPageSize(Integer v) { this.pageSize = v; }
}
