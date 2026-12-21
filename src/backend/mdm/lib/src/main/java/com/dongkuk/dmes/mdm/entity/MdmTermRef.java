package com.dongkuk.dmes.mdm.entity;

import com.dongkuk.dmes.cactus.audit.CactusAuditEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * 참고 단어 사전 — {@code TB_MDM_TERM_REF}(mdm V23).
 *
 * <p>화면 「참고사항」으로만 보인다. 등록·분해·약어 판단에 쓰지 않는다(설계 §2).
 *
 * <p>감사 칸은 {@link CactusAuditEntity} 가 채운다. ID 는 IDENTITY 로 매긴다(불변 규칙 10).
 */
@Entity
@Table(name = "TB_MDM_TERM_REF")
public class MdmTermRef extends CactusAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "REF_ID")
    private Long refId;

    /** 출처 이름(출처별로 다시 올림). */
    @Column(name = "SRC_NAME", nullable = false)
    private String srcName;

    @Column(name = "WORD", nullable = false)
    private String word;

    @Column(name = "ENG_NAME")
    private String engName;

    /** 약어(참고만). */
    @Column(name = "ABBR")
    private String abbr;

    @Column(name = "CATEGORY")
    private String category;

    @Column(name = "CLASS_WORD_YN")
    private String classWordYn;

    @Column(name = "SYNONYMS")
    private String synonyms;

    protected MdmTermRef() {
        // JPA 기본 생성자
    }

    public MdmTermRef(String srcName, String word) {
        this.srcName = srcName;
        this.word = word;
    }

    public Long getRefId() { return refId; }
    public String getSrcName() { return srcName; }
    public String getWord() { return word; }
    public String getEngName() { return engName; }
    public String getAbbr() { return abbr; }
    public String getCategory() { return category; }
    public String getClassWordYn() { return classWordYn; }
    public String getSynonyms() { return synonyms; }

    public void setSrcName(String v) { this.srcName = v; }
    public void setWord(String v) { this.word = v; }
    public void setEngName(String v) { this.engName = v; }
    public void setAbbr(String v) { this.abbr = v; }
    public void setCategory(String v) { this.category = v; }
    public void setClassWordYn(String v) { this.classWordYn = v; }
    public void setSynonyms(String v) { this.synonyms = v; }
}
