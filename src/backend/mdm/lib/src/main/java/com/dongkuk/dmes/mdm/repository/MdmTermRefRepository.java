package com.dongkuk.dmes.mdm.repository;

import com.dongkuk.dmes.mdm.entity.MdmTermRef;
import org.springframework.data.jpa.repository.JpaRepository;

/** {@code TB_MDM_TERM_REF} JPA Repository(mdm V23 — 선언만). */
public interface MdmTermRefRepository extends JpaRepository<MdmTermRef, Long> {
}
