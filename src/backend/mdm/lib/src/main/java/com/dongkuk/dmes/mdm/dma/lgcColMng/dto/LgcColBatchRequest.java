package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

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

    public Integer getChunkSize() { return chunkSize; }
    public Boolean getRestart() { return restart; }

    public void setChunkSize(Integer v) { this.chunkSize = v; }
    public void setRestart(Boolean v) { this.restart = v; }
}
