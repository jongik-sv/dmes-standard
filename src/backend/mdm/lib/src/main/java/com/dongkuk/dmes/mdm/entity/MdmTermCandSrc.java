package com.dongkuk.dmes.mdm.entity;

import com.dongkuk.dmes.cactus.audit.CactusAuditEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;

/**
 * 용어 대상이 걸린 기존 컬럼 — {@code TB_MDM_TERM_CAND_SRC}(mdm V23).
 *
 * <p>같은 낱말이 다른 설명에서 또 나오면 새 대상 대신 이 표에 행만 더한다(설계 §5.2). 복합 PK — {@link MdmTermCandSrcId}.
 *
 * <p>감사 칸은 {@link CactusAuditEntity} 가 채운다.
 */
@Entity
@Table(name = "TB_MDM_TERM_CAND_SRC")
@IdClass(MdmTermCandSrcId.class)
public class MdmTermCandSrc extends CactusAuditEntity {

    @Id
    @Column(name = "CAND_ID", nullable = false)
    private Long candId;

    @Id
    @Column(name = "LGC_COL_ID", nullable = false)
    private Long lgcColId;

    /** 설명 안 토큰 순번. */
    @Column(name = "SEQ", nullable = false)
    private int seq;

    protected MdmTermCandSrc() {
        // JPA 기본 생성자
    }

    public MdmTermCandSrc(Long candId, Long lgcColId, int seq) {
        this.candId = candId;
        this.lgcColId = lgcColId;
        this.seq = seq;
    }

    public Long getCandId() { return candId; }
    public Long getLgcColId() { return lgcColId; }
    public int getSeq() { return seq; }

    public void setSeq(int v) { this.seq = v; }
}
