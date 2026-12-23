package com.dongkuk.dmes.mdm.entity;

import com.dongkuk.dmes.cactus.audit.CactusAuditEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * 테이블 대응 — {@code TB_MDM_TBL_MAP}(mdm V23).
 *
 * <p>기존 1 → 새 N 은 행 N 개, 기존 N → 새 1 은 같은 새 테이블 행 N 개(설계 §5.3).
 *
 * <p>감사 칸은 {@link CactusAuditEntity} 가 채운다. ID 는 IDENTITY 로 매긴다(불변 규칙 10).
 */
@Entity
@Table(name = "TB_MDM_TBL_MAP")
public class MdmTblMap extends CactusAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "TBL_MAP_ID")
    private Long tblMapId;

    @Column(name = "SRC_OWNER", nullable = false)
    private String srcOwner;

    @Column(name = "SRC_TABLE", nullable = false)
    private String srcTable;

    @Column(name = "TGT_SCHEMA")
    private String tgtSchema;

    @Column(name = "TGT_TABLE")
    private String tgtTable;

    /** {@code DRAFT}·{@code CONFIRMED}·{@code EXCLUDED}. */
    @Column(name = "MAP_STAT", nullable = false)
    private String mapStat = "DRAFT";

    @Column(name = "MEMO")
    private String memo;

    protected MdmTblMap() {
        // JPA 기본 생성자
    }

    public MdmTblMap(String srcOwner, String srcTable) {
        this.srcOwner = srcOwner;
        this.srcTable = srcTable;
    }

    public Long getTblMapId() { return tblMapId; }
    public String getSrcOwner() { return srcOwner; }
    public String getSrcTable() { return srcTable; }
    public String getTgtSchema() { return tgtSchema; }
    public String getTgtTable() { return tgtTable; }
    public String getMapStat() { return mapStat; }
    public String getMemo() { return memo; }

    public void setSrcOwner(String v) { this.srcOwner = v; }
    public void setSrcTable(String v) { this.srcTable = v; }
    public void setTgtSchema(String v) { this.tgtSchema = v; }
    public void setTgtTable(String v) { this.tgtTable = v; }
    public void setMapStat(String v) { this.mapStat = v; }
    public void setMemo(String v) { this.memo = v; }
}
