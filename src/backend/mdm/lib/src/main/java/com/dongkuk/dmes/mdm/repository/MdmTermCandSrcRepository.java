package com.dongkuk.dmes.mdm.repository;

import com.dongkuk.dmes.mdm.entity.MdmTermCandSrc;
import com.dongkuk.dmes.mdm.entity.MdmTermCandSrcId;
import org.springframework.data.jpa.repository.JpaRepository;

/** {@code TB_MDM_TERM_CAND_SRC} JPA Repository(mdm V23 — 선언만). */
public interface MdmTermCandSrcRepository extends JpaRepository<MdmTermCandSrc, MdmTermCandSrcId> {
}
