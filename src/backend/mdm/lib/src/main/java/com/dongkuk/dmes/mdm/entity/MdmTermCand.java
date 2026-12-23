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
 * 용어 대상 — {@code TB_MDM_TERM_CAND}(mdm V23).
 *
 * <p>분해에서 나온 모르는 낱말 하나 한 행(설계 §5.2). LLM 값({@code AI_JSON})과 사람 확정 값({@code FIX_JSON})을 따로 둔다.
 *
 * <p>감사 칸은 {@link CactusAuditEntity} 가 채운다. ID 는 IDENTITY 로 매긴다(불변 규칙 10).
 */
@Entity
@Table(name = "TB_MDM_TERM_CAND")
public class MdmTermCand extends CactusAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "CAND_ID")
    private Long candId;

    /** 낱말(유일). */
    @Column(name = "WORD", nullable = false)
    private String word;

    /** {@code NEW}·{@code INFERRED}·{@code CONFIRMED}·{@code REGISTERED}·{@code HOLD}·{@code REJECTED}. */
    @Column(name = "CAND_STAT", nullable = false)
    private String candStat = "NEW";

    /** [등록 취소] 때 되돌릴 상태. */
    @Column(name = "PREV_STAT")
    private String prevStat;

    @Lob
    @Column(name = "AI_JSON")
    private String aiJson;

    @Lob
    @Column(name = "FIX_JSON")
    private String fixJson;

    /** 등록하거나 대체한 용어 아이디. */
    @Column(name = "TERM_ID")
    private Long termId;

    @Column(name = "INFER_ERR")
    private String inferErr;

    @Column(name = "MEMO")
    private String memo;

    /** 사람 힌트 — 유추(LLM) 입력에 「담당자 힌트」로 넣는다(mdm V25). */
    @Column(name = "HINT")
    private String hint;

    /** 사람이 넣은 대상(Y) — 빈 대상 정리에서 지우지 않는다(mdm V26). JDBC 로 쓰므로 엔티티는 읽기만 한다. */
    @Column(name = "MANUAL_YN", length = 1, insertable = false, updatable = false)
    private String manualYn;

    /** 사람이 정한 옛 약어 — 목록 「옛 약어」와 유추 입력 약어 단서 첫째(mdm V28). */
    @Column(name = "OLD_ABBR", length = 60)
    private String oldAbbr;

    protected MdmTermCand() {
        // JPA 기본 생성자
    }

    public MdmTermCand(String word) {
        this.word = word;
    }

    public Long getCandId() { return candId; }
    public String getWord() { return word; }
    public String getCandStat() { return candStat; }
    public String getPrevStat() { return prevStat; }
    public String getAiJson() { return aiJson; }
    public String getFixJson() { return fixJson; }
    public Long getTermId() { return termId; }
    public String getInferErr() { return inferErr; }
    public String getMemo() { return memo; }
    public String getHint() { return hint; }
    public String getManualYn() { return manualYn; }
    public String getOldAbbr() { return oldAbbr; }

    public void setWord(String v) { this.word = v; }
    public void setCandStat(String v) { this.candStat = v; }
    public void setPrevStat(String v) { this.prevStat = v; }
    public void setAiJson(String v) { this.aiJson = v; }
    public void setFixJson(String v) { this.fixJson = v; }
    public void setTermId(Long v) { this.termId = v; }
    public void setInferErr(String v) { this.inferErr = v; }
    public void setMemo(String v) { this.memo = v; }
    public void setHint(String v) { this.hint = v; }
    public void setOldAbbr(String v) { this.oldAbbr = v; }
}
