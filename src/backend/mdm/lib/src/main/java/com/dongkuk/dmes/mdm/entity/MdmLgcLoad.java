package com.dongkuk.dmes.mdm.entity;

import com.dongkuk.dmes.cactus.audit.CactusAuditEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * 기존 컬럼 적재 회차 — {@code TB_MDM_LGC_LOAD}(mdm V23).
 *
 * <p>엑셀(컬럼 목록)·타입 파일을 한 번 올린 기록(설계 §5.1). 행 묶음으로 나눠 올리므로 마지막 묶음이 오기 전까지 {@code LOAD_STAT} 은 {@code LOADING} 이다.
 *
 * <p>감사 칸은 {@link CactusAuditEntity} 가 채운다. ID 는 IDENTITY 로 매긴다(불변 규칙 10).
 */
@Entity
@Table(name = "TB_MDM_LGC_LOAD")
public class MdmLgcLoad extends CactusAuditEntity {

    /** 적재 회차 아이디. */
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "LOAD_ID")
    private Long loadId;

    /** {@code COLUMN}(컬럼 목록) 또는 {@code TYPE}(타입 파일). */
    @Column(name = "LOAD_KIND", nullable = false)
    private String loadKind;

    @Column(name = "FILE_NAME")
    private String fileName;

    /** {@code LOADING}(올리는 중) 또는 {@code DONE}(끝). */
    @Column(name = "LOAD_STAT", nullable = false)
    private String loadStat = "LOADING";

    @Column(name = "ROW_CNT", nullable = false)
    private int rowCnt;

    @Column(name = "NEW_CNT", nullable = false)
    private int newCnt;

    /** 바뀐 행 수. 타입 파일은 채운 행 수. */
    @Column(name = "CHG_CNT", nullable = false)
    private int chgCnt;

    /** 원본에 없어 제외한 행 수. */
    @Column(name = "DEL_CNT", nullable = false)
    private int delCnt;

    /** 빈 값이 있어 건너뛴 행 수(XV-002). */
    @Column(name = "SKIP_CNT", nullable = false)
    private int skipCnt;

    /** 파일 안에서 같은 키가 다시 나온 행 수(XV-003). */
    @Column(name = "DUP_CNT", nullable = false)
    private int dupCnt;

    /** 기존 컬럼을 찾지 못한 행 수(타입 파일). */
    @Column(name = "MISS_CNT", nullable = false)
    private int missCnt;

    protected MdmLgcLoad() {
        // JPA 기본 생성자
    }

    public MdmLgcLoad(String loadKind, String fileName) {
        this.loadKind = loadKind;
        this.fileName = fileName;
    }

    public Long getLoadId() { return loadId; }
    public String getLoadKind() { return loadKind; }
    public String getFileName() { return fileName; }
    public String getLoadStat() { return loadStat; }
    public int getRowCnt() { return rowCnt; }
    public int getNewCnt() { return newCnt; }
    public int getChgCnt() { return chgCnt; }
    public int getDelCnt() { return delCnt; }
    public int getSkipCnt() { return skipCnt; }
    public int getDupCnt() { return dupCnt; }
    public int getMissCnt() { return missCnt; }

    public void setLoadKind(String v) { this.loadKind = v; }
    public void setFileName(String v) { this.fileName = v; }
    public void setLoadStat(String v) { this.loadStat = v; }
    public void setRowCnt(int v) { this.rowCnt = v; }
    public void setNewCnt(int v) { this.newCnt = v; }
    public void setChgCnt(int v) { this.chgCnt = v; }
    public void setDelCnt(int v) { this.delCnt = v; }
    public void setSkipCnt(int v) { this.skipCnt = v; }
    public void setDupCnt(int v) { this.dupCnt = v; }
    public void setMissCnt(int v) { this.missCnt = v; }
}
