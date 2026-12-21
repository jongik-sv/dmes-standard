package com.dongkuk.dmes.mdm.entity;

import java.io.Serializable;
import java.util.Objects;

/**
 * {@link MdmTermCandSrc} 복합 PK({@code CAND_ID, LGC_COL_ID}) — {@code @IdClass} 대상.
 *
 * <p>필드명은 {@link MdmTermCandSrc} 의 {@code @Id} 필드명과 정확히 같아야 한다(JPA {@code @IdClass} 계약).
 */
public class MdmTermCandSrcId implements Serializable {

    private Long candId;
    private Long lgcColId;

    public MdmTermCandSrcId() {
        // JPA 기본 생성자
    }

    public MdmTermCandSrcId(Long candId, Long lgcColId) {
        this.candId = candId;
        this.lgcColId = lgcColId;
    }

    public Long getCandId() { return candId; }
    public Long getLgcColId() { return lgcColId; }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof MdmTermCandSrcId other)) {
            return false;
        }
        return Objects.equals(candId, other.candId) && Objects.equals(lgcColId, other.lgcColId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(candId, lgcColId);
    }
}
