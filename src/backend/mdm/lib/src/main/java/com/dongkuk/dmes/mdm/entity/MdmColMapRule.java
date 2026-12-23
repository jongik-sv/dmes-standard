package com.dongkuk.dmes.mdm.entity;

import com.dongkuk.dmes.cactus.audit.CactusAuditEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;

/**
 * 컬럼 맵핑 규칙 — {@code TB_MDM_COL_MAP_RULE}(mdm V23).
 *
 * <p>기존 컬럼(테이블 단위) → 사전 컬럼({@code COL_ID})·새 테이블 컬럼(설계 §5.3). 「이름 확정」(P3)에서 행을 만들고 {@code COL_ID} 만 채운다. 새 테이블·변환식은 P4 에서 채운다.
 *
 * <p>감사 칸은 {@link CactusAuditEntity} 가 채운다. ID 는 IDENTITY 로 매긴다(불변 규칙 10).
 */
@Entity
@Table(name = "TB_MDM_COL_MAP_RULE")
public class MdmColMapRule extends CactusAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "RULE_ID")
    private Long ruleId;

    @Column(name = "LGC_COL_ID", nullable = false)
    private Long lgcColId;

    /** 컬럼 사전 아이디(TB_MDM_COLUMN.COLUMN_ID). */
    @Column(name = "COL_ID")
    private Long colId;

    @Column(name = "NUM_VAL")
    private Integer numVal;

    @Column(name = "NUM_PAD")
    private Integer numPad;

    @Column(name = "TBL_MAP_ID")
    private Long tblMapId;

    @Column(name = "TGT_COLUMN")
    private String tgtColumn;

    /** {@code AS_IS}·{@code CAST}·{@code CODE}·{@code EXPR}·{@code CONST}·{@code DROP}. */
    @Column(name = "RULE_TP")
    private String ruleTp;

    /** 식({@code :v} = 기존 값). 코드 변환은 매핑 목록 JSON. */
    @Lob
    @Column(name = "RULE_EXPR")
    private String ruleExpr;

    @Lob
    @Column(name = "AI_JSON")
    private String aiJson;

    /** {@code DRAFT}·{@code CONFIRMED}. */
    @Column(name = "RULE_STAT", nullable = false)
    private String ruleStat = "DRAFT";

    @Column(name = "RULE_VER", nullable = false)
    private int ruleVer = 1;

    protected MdmColMapRule() {
        // JPA 기본 생성자
    }

    public MdmColMapRule(Long lgcColId) {
        this.lgcColId = lgcColId;
    }

    public Long getRuleId() { return ruleId; }
    public Long getLgcColId() { return lgcColId; }
    public Long getColId() { return colId; }
    public Integer getNumVal() { return numVal; }
    public Integer getNumPad() { return numPad; }
    public Long getTblMapId() { return tblMapId; }
    public String getTgtColumn() { return tgtColumn; }
    public String getRuleTp() { return ruleTp; }
    public String getRuleExpr() { return ruleExpr; }
    public String getAiJson() { return aiJson; }
    public String getRuleStat() { return ruleStat; }
    public int getRuleVer() { return ruleVer; }

    public void setLgcColId(Long v) { this.lgcColId = v; }
    public void setColId(Long v) { this.colId = v; }
    public void setNumVal(Integer v) { this.numVal = v; }
    public void setNumPad(Integer v) { this.numPad = v; }
    public void setTblMapId(Long v) { this.tblMapId = v; }
    public void setTgtColumn(String v) { this.tgtColumn = v; }
    public void setRuleTp(String v) { this.ruleTp = v; }
    public void setRuleExpr(String v) { this.ruleExpr = v; }
    public void setAiJson(String v) { this.aiJson = v; }
    public void setRuleStat(String v) { this.ruleStat = v; }
    public void setRuleVer(int v) { this.ruleVer = v; }
}
