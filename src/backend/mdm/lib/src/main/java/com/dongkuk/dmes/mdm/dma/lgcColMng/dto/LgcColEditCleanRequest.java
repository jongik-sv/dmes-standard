package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

import java.util.List;

/** {@code lgcColMng} action={@code editClean} 요청 — 다듬은 설명을 사람이 고치고 바로 다시 분해한다(기능설계서 D-002). */
public class LgcColEditCleanRequest {

    /** 기존 컬럼 ID(LGC_COL_ID). {@code columnNames} 와 합친다. */
    private List<Long> ids;
    /** 이 COLUMN_NAME 의 행 전체. */
    private List<String> columnNames;
    /** 새 다듬은 설명. 비우면 설명 없음(물리명 역분해)으로 둔다. */
    private String cleanCmt;
    /** true 면 사람 수정을 풀고 자동 다듬기 값으로 되돌린다({@code cleanCmt} 무시). */
    private Boolean revert;

    public List<Long> getIds() { return ids; }
    public List<String> getColumnNames() { return columnNames; }
    public String getCleanCmt() { return cleanCmt; }
    public Boolean getRevert() { return revert; }

    public void setIds(List<Long> v) { this.ids = v; }
    public void setColumnNames(List<String> v) { this.columnNames = v; }
    public void setCleanCmt(String v) { this.cleanCmt = v; }
    public void setRevert(Boolean v) { this.revert = v; }
}
