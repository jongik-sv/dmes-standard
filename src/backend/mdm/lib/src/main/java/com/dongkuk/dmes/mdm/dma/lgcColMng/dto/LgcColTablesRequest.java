package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

/** {@code lgcColMng} action={@code tables} 요청 — 고른 COLUMN_NAME 을 쓰는 테이블 목록(기능설계서 §3.3). */
public class LgcColTablesRequest {

    /** 필수. */
    private String columnName;
    /** {@code ALL}(기본)·{@code DESC_DIFF}(설명 다름)·{@code TYPE_DIFF}(타입 다름)·{@code EXCL_CAND}(제외 대상). */
    private String filter;

    public String getColumnName() { return columnName; }
    public String getFilter() { return filter; }

    public void setColumnName(String v) { this.columnName = v; }
    public void setFilter(String v) { this.filter = v; }
}
