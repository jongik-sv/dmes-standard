package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

import java.util.List;

/** {@code lgcColMng} action={@code hold}·{@code exclude}·{@code release} 요청(기능설계서 B-006). */
public class LgcColStateRequest {

    /** 기존 컬럼 ID(LGC_COL_ID). {@code columnNames} 와 합친다. */
    private List<Long> ids;
    /** 이 COLUMN_NAME 의 행 전체. */
    private List<String> columnNames;
    /** 보류는 MEMO, 제외는 EXCL_RSN 에 넣는다. 되돌리기는 쓰지 않는다. */
    private String reason;

    public List<Long> getIds() { return ids; }
    public List<String> getColumnNames() { return columnNames; }
    public String getReason() { return reason; }

    public void setIds(List<Long> v) { this.ids = v; }
    public void setColumnNames(List<String> v) { this.columnNames = v; }
    public void setReason(String v) { this.reason = v; }
}
