/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-02
 * 내용: SecRoleCleanRepository — TB_MCM_SEC_ROLE_CLEAN JPA 저장소 (역할 정리 상태, V37)
 */
package com.dongkuk.dmes.mcm.repository;

import com.dongkuk.dmes.mcm.entity.SecRoleClean;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

/** 역할 정리 상태({@link SecRoleClean}) 저장소. */
public interface SecRoleCleanRepository extends JpaRepository<SecRoleClean, SecRoleClean.PK> {

    /** 대상 종류 하나의 모든 행(역할 = {@link SecRoleClean#TP_ROLE}). */
    List<SecRoleClean> findByTargetTp(String targetTp);
}
