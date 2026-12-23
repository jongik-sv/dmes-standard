package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

import java.util.List;

/**
 * {@code lgcColMng} action={@code clean}·{@code split} 요청 — 설명 종류 단위 배치. 화면이 {@code done} 까지 반복 호출한다
 * ({@code termMng} reencodeBatch 와 같은 방식).
 */
public class LgcColBatchRequest {

    /** 한 번에 처리할 설명 종류 수. 비면 500, 최대 2000. */
    private Integer chunkSize;
    /**
     * 처음 호출만 true — 이미 끝난 행도 다시 대상으로 표시한다. clean 은 사람이 고치지 않은 행 전체, split 은 미처리·용어 대기·분해 끝 행 전체.
     */
    private Boolean restart;
    /**
     * split 만(2026-12-22) — 「기존 컬럼」 목록에서 체크한 컬럼명. 오면 그 컬럼명의 행 전체(목록 한 행 = 컬럼명 하나)만 한 번에 다시 분해한다.
     * {@code lgcColIds} 와 합친다. 둘 다 비면 전체 배치.
     */
    private List<String> columnNames;
    /** split 만 — 체크한 기존 컬럼 ID(LGC_COL_ID). */
    private List<Long> lgcColIds;
    /**
     * split 만(2026-12-23, [근거 다시 계산]) — 용어 대상 ID. 오면 그 대상에 걸린 행과 다듬은 설명에 그 낱말이 든 행을 다시 분해한다. 위 두 칸과
     * 합친다.
     */
    private List<Long> candIds;
    /** split 만 — 쓰지 않고 다시 분해할 행 수만 센다(전체 실행 확인 창 {@code targetRows}). */
    private Boolean dryRun;

    public Integer getChunkSize() { return chunkSize; }
    public Boolean getRestart() { return restart; }
    public List<String> getColumnNames() { return columnNames; }
    public List<Long> getLgcColIds() { return lgcColIds; }
    public List<Long> getCandIds() { return candIds; }
    public Boolean getDryRun() { return dryRun; }

    public void setChunkSize(Integer v) { this.chunkSize = v; }
    public void setRestart(Boolean v) { this.restart = v; }
    public void setColumnNames(List<String> v) { this.columnNames = v; }
    public void setLgcColIds(List<Long> v) { this.lgcColIds = v; }
    public void setCandIds(List<Long> v) { this.candIds = v; }
    public void setDryRun(Boolean v) { this.dryRun = v; }
}
