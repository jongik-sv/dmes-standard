package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

/** {@code lgcColMng} action={@code view} 요청 — COLUMN_NAME 하나의 상세(기능설계서 §3.4). */
public class LgcColViewRequest {

    /** 필수. */
    private String columnName;

    public String getColumnName() { return columnName; }

    public void setColumnName(String v) { this.columnName = v; }
}
