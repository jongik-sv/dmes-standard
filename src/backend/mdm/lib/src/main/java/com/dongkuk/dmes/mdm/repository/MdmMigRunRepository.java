package com.dongkuk.dmes.mdm.repository;

import com.dongkuk.dmes.mdm.entity.MdmMigRun;
import org.springframework.data.jpa.repository.JpaRepository;

/** {@code TB_MDM_MIG_RUN} JPA Repository(mdm V23 — 선언만). */
public interface MdmMigRunRepository extends JpaRepository<MdmMigRun, Long> {
}
