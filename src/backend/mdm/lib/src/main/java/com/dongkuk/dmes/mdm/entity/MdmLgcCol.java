package com.dongkuk.dmes.mdm.entity;

import com.dongkuk.dmes.cactus.audit.CactusAuditEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * 기존 컬럼 — {@code TB_MDM_LGC_COL}(mdm V23).
 *
 * <p>기존 시스템 테이블·컬럼 한 행(설계 §5.1). 유일 키는 {@code OWNER, TABLE_NAME, COLUMN_NAME} 이다. 컬럼 사전 연결은 두지 않는다 — 맵핑 표({@link MdmColMapRule})만 갖는다(설계 §2).
 *
 * <p>대량 쓰기(적재·다듬기·분해)는 {@code lgcColMng} 서비스가 JDBC 로 한다. 이 엔티티는 단건 읽기·시험용이다.
 *
 * <p>감사 칸은 {@link CactusAuditEntity} 가 채운다. ID 는 IDENTITY 로 매긴다(불변 규칙 10).
 */
@Entity
@Table(name = "TB_MDM_LGC_COL")
public class MdmLgcCol extends CactusAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "LGC_COL_ID")
    private Long lgcColId;

    /** 마지막으로 반영한 적재 회차. */
    @Column(name = "LOAD_ID", nullable = false)
    private Long loadId;

    /** 원천 시스템 {@code MES}·{@code APS}·{@code ETC}(OWNER 로 정함). */
    @Column(name = "SRC_SYS", nullable = false)
    private String srcSys;

    @Column(name = "OWNER", nullable = false)
    private String owner;

    @Column(name = "TABLE_NAME", nullable = false)
    private String tableName;

    @Column(name = "COLUMN_NAME", nullable = false)
    private String columnName;

    /** 테이블 묶음(TB_ 뒤 첫 조각, 예: M47·APS). */
    @Column(name = "TBL_GRP")
    private String tblGrp;

    /** 제외 후보(LOG_·TMP_·_BAK·TEST 테이블) — 표시만 하고 제외는 담당자가 정한다. */
    @Column(name = "EXCL_CAND_YN", nullable = false)
    private String exclCandYn = "N";

    /** 엑셀 설명 원문. */
    @Column(name = "COMMENTS")
    private String comments;

    /** 다듬은 설명(분해 입력). */
    @Column(name = "CLEAN_CMT")
    private String cleanCmt;

    /** 적용한 다듬기 규칙(JSON 배열). */
    @Column(name = "CLEAN_RULES")
    private String cleanRules;

    /** 사람이 고친 다듬은 설명 — Y 면 다시 다듬어도 안 덮는다. */
    @Column(name = "CLEAN_EDITED_YN", nullable = false)
    private String cleanEditedYn = "N";

    /** N 이면 다듬기 배치 대상. */
    @Column(name = "CLEAN_DONE_YN", nullable = false)
    private String cleanDoneYn = "N";

    @Column(name = "DATA_TYPE")
    private String dataType;

    @Column(name = "DATA_LEN")
    private Integer dataLen;

    @Column(name = "DATA_SCALE")
    private Integer dataScale;

    @Column(name = "NULL_YN")
    private String nullYn;

    @Column(name = "PK_SEQ")
    private Integer pkSeq;

    /** 타입 출처 {@code WIKI}·{@code DB}·{@code MANUAL}. */
    @Column(name = "TYPE_SRC")
    private String typeSrc;

    /** 처리 상태(설계 §6). */
    @Column(name = "PROC_STAT", nullable = false)
    private String procStat = "NEW";

    /** N 이면 분해 배치 대상. */
    @Column(name = "SPLIT_DONE_YN", nullable = false)
    private String splitDoneYn = "N";

    /** 마지막 분해 결과(화면 표시용). */
    @Lob
    @Column(name = "SPLIT_JSON")
    private String splitJson;

    @Column(name = "PROP_LOGICAL")
    private String propLogical;

    @Column(name = "PROP_PHYS")
    private String propPhys;

    /** 가안 여부(모르는 낱말이 섞임). */
    @Column(name = "PLACEHOLDER_YN", nullable = false)
    private String placeholderYn = "N";

    @Column(name = "EXCL_RSN")
    private String exclRsn;

    @Column(name = "MEMO")
    private String memo;

    /** 컬럼 등록 대상(탭 ③ 바구니) 여부 — {@code Y}·{@code N}(mdm V24). */
    @Column(name = "REG_TGT_YN", nullable = false, length = 1)
    @JdbcTypeCode(SqlTypes.CHAR)
    private String regTgtYn = "N";

    /** 등록 대상에 넣은 일시. */
    @Column(name = "REG_TGT_AT")
    private java.time.LocalDateTime regTgtAt;

    /** 등록 대상에 넣은 사용자 아이디. */
    @Column(name = "REG_TGT_BY")
    private String regTgtBy;

    /** 등록 대상 사람 지정 논리명 — 탭 ① [맵핑 등록]의 새 이름(mdm V27). 바로 맵핑하거나 대상에서 빼면 비운다. */
    @Column(name = "REG_LOGICAL", length = 200)
    private String regLogical;

    /** 등록 대상 사람 지정 물리명(mdm V27). */
    @Column(name = "REG_PHYS", length = 50)
    private String regPhys;

    /** 직접 맞춤(사람) — 설명 낱말 나누기와 낱말별 컬럼명 조각 자리(JSON). 없으면 NULL(자동). */
    @Column(name = "MANUAL_ALIGN", length = 4000)
    private String manualAlign;

    protected MdmLgcCol() {
        // JPA 기본 생성자
    }

    public MdmLgcCol(Long loadId, String srcSys, String owner, String tableName, String columnName) {
        this.loadId = loadId;
        this.srcSys = srcSys;
        this.owner = owner;
        this.tableName = tableName;
        this.columnName = columnName;
    }

    public Long getLgcColId() { return lgcColId; }
    public Long getLoadId() { return loadId; }
    public String getSrcSys() { return srcSys; }
    public String getOwner() { return owner; }
    public String getTableName() { return tableName; }
    public String getColumnName() { return columnName; }
    public String getTblGrp() { return tblGrp; }
    public String getExclCandYn() { return exclCandYn; }
    public String getComments() { return comments; }
    public String getCleanCmt() { return cleanCmt; }
    public String getCleanRules() { return cleanRules; }
    public String getCleanEditedYn() { return cleanEditedYn; }
    public String getCleanDoneYn() { return cleanDoneYn; }
    public String getDataType() { return dataType; }
    public Integer getDataLen() { return dataLen; }
    public Integer getDataScale() { return dataScale; }
    public String getNullYn() { return nullYn; }
    public Integer getPkSeq() { return pkSeq; }
    public String getTypeSrc() { return typeSrc; }
    public String getProcStat() { return procStat; }
    public String getSplitDoneYn() { return splitDoneYn; }
    public String getSplitJson() { return splitJson; }
    public String getPropLogical() { return propLogical; }
    public String getPropPhys() { return propPhys; }
    public String getPlaceholderYn() { return placeholderYn; }
    public String getExclRsn() { return exclRsn; }
    public String getMemo() { return memo; }
    public String getRegTgtYn() { return regTgtYn; }
    public java.time.LocalDateTime getRegTgtAt() { return regTgtAt; }
    public String getRegTgtBy() { return regTgtBy; }
    public String getRegLogical() { return regLogical; }
    public String getRegPhys() { return regPhys; }

    public void setLoadId(Long v) { this.loadId = v; }
    public void setSrcSys(String v) { this.srcSys = v; }
    public void setOwner(String v) { this.owner = v; }
    public void setTableName(String v) { this.tableName = v; }
    public void setColumnName(String v) { this.columnName = v; }
    public void setTblGrp(String v) { this.tblGrp = v; }
    public void setExclCandYn(String v) { this.exclCandYn = v; }
    public void setComments(String v) { this.comments = v; }
    public void setCleanCmt(String v) { this.cleanCmt = v; }
    public void setCleanRules(String v) { this.cleanRules = v; }
    public void setCleanEditedYn(String v) { this.cleanEditedYn = v; }
    public void setCleanDoneYn(String v) { this.cleanDoneYn = v; }
    public void setDataType(String v) { this.dataType = v; }
    public void setDataLen(Integer v) { this.dataLen = v; }
    public void setDataScale(Integer v) { this.dataScale = v; }
    public void setNullYn(String v) { this.nullYn = v; }
    public void setPkSeq(Integer v) { this.pkSeq = v; }
    public void setTypeSrc(String v) { this.typeSrc = v; }
    public void setProcStat(String v) { this.procStat = v; }
    public void setSplitDoneYn(String v) { this.splitDoneYn = v; }
    public void setSplitJson(String v) { this.splitJson = v; }
    public void setPropLogical(String v) { this.propLogical = v; }
    public void setPropPhys(String v) { this.propPhys = v; }
    public void setPlaceholderYn(String v) { this.placeholderYn = v; }
    public void setExclRsn(String v) { this.exclRsn = v; }
    public void setMemo(String v) { this.memo = v; }
    public void setRegTgtYn(String v) { this.regTgtYn = v; }
    public void setRegTgtAt(java.time.LocalDateTime v) { this.regTgtAt = v; }
    public void setRegTgtBy(String v) { this.regTgtBy = v; }
    public void setRegLogical(String v) { this.regLogical = v; }
    public void setRegPhys(String v) { this.regPhys = v; }
    public String getManualAlign() { return manualAlign; }
    public void setManualAlign(String v) { this.manualAlign = v; }
}
