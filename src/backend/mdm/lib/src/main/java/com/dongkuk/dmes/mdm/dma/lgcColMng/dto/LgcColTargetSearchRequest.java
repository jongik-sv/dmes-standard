package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

/** {@code lgcColMng} action={@code targetSearch} 요청 — 탭 ③ 등록 대상 목록(COLUMN_NAME·설명 묶음). */
public class LgcColTargetSearchRequest {

    /** COLUMN_NAME·설명·가안 논리명·가안 물리명 부분 일치(대소문자 무시). */
    private String keyword;
    /** {@code ALL}·{@code UNMAPPED}·{@code DRAFT}·{@code CONFIRMED}·{@code MIXED}. 비면 전체. */
    private String mapStat;
    /** 쪽 번호(1부터). 비면 1. */
    private Integer page;
    /** 한 쪽 묶음 수. 비면 200, 최대 1000. */
    private Integer pageSize;

    public String getKeyword() { return keyword; }
    public String getMapStat() { return mapStat; }
    public Integer getPage() { return page; }
    public Integer getPageSize() { return pageSize; }

    public void setKeyword(String v) { this.keyword = v; }
    public void setMapStat(String v) { this.mapStat = v; }
    public void setPage(Integer v) { this.page = v; }
    public void setPageSize(Integer v) { this.pageSize = v; }
}
