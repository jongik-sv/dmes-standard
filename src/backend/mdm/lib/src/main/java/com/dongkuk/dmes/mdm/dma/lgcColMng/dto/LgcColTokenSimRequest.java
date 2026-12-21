package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

/** {@code lgcColMng} action={@code tokenSim} 요청 — 분해 낱말마다 용어 의미 유사도(KURE). {@code cleanCmt} 가 비면 대표 설명. */
public class LgcColTokenSimRequest {

    private String columnName;
    /** 설명 묶음 — {@code view.descs[].cleanCmt}(없으면 원문). */
    private String cleanCmt;

    public String getColumnName() { return columnName; }
    public String getCleanCmt() { return cleanCmt; }

    public void setColumnName(String v) { this.columnName = v; }
    public void setCleanCmt(String v) { this.cleanCmt = v; }
}
