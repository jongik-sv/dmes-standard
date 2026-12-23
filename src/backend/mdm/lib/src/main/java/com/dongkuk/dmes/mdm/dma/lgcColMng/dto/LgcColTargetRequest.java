package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

import java.util.List;

/** {@code lgcColMng} action={@code targetAdd}·{@code targetRemove} 요청 — 컬럼 등록 대상 넣기·빼기. 두 목록을 합친다. */
public class LgcColTargetRequest {

    /** 이 COLUMN_NAME 의 행 전체. */
    private List<String> columnNames;
    /** 기존 컬럼 ID(LGC_COL_ID). */
    private List<Long> lgcColIds;

    public List<String> getColumnNames() { return columnNames; }
    public List<Long> getLgcColIds() { return lgcColIds; }

    public void setColumnNames(List<String> v) { this.columnNames = v; }
    public void setLgcColIds(List<Long> v) { this.lgcColIds = v; }
}
