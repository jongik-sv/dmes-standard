/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-02
 * 내용: SecRoleClean 엔티티 — TB_MCM_SEC_ROLE_CLEAN (역할 정리 상태 KEEP · DONE, V37 · D32) 복합 PK
 */
package com.dongkuk.dmes.mcm.entity;

import com.dongkuk.dmes.mcm.common.audit.McmAuditEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.time.LocalDateTime;
import java.util.Objects;

/**
 * 역할 정리 상태 한 줄 — 사람이 정한 상태만 저장한다(계약 phase5-contract.md §3.1, 가정 A6).
 *
 * <ul>
 *   <li>KEEP = 「그대로 둠」. 사유 필수, permFp = 그때 권한 지문. 지금 지문과 다르면 다시 할 일(TODO)</li>
 *   <li>DONE = 역할 관리 합치기 · 나누기 · 사용 안 함(applyRoleClean)으로 끈 역할. applyId = 그 적용 이력</li>
 * </ul>
 * TODO · NONE 은 저장하지 않고 계산한다. 외래 키 없음(targetId = TB_MCM_SEC_ROLE.ROLE_ID 논리 FK).
 */
@Entity
@Table(name = "TB_MCM_SEC_ROLE_CLEAN", schema = "MCMAPUSER")
@IdClass(SecRoleClean.PK.class)
public class SecRoleClean extends McmAuditEntity {

    /** 대상 종류 — 역할. */
    public static final String TP_ROLE = "ROLE";
    public static final String ST_KEEP = "KEEP";
    public static final String ST_DONE = "DONE";

    @Id
    @Column(name = "TARGET_TP", length = 10, nullable = false)
    private String targetTp;

    @Id
    @Column(name = "TARGET_ID", length = 30, nullable = false)
    private String targetId;

    @Column(name = "CLEAN_ST", length = 10, nullable = false)
    private String cleanSt;

    @Column(name = "PERM_FP", length = 64, nullable = false)
    private String permFp;

    @Column(name = "CLEAN_RSN", length = 1000)
    private String cleanRsn;

    @Column(name = "APPLY_ID", length = 22)
    private String applyId;

    @Column(name = "PROC_USER_ID", length = 30, nullable = false)
    private String procUserId;

    @Column(name = "PROC_AT", nullable = false)
    private LocalDateTime procAt;

    public SecRoleClean() {}

    public SecRoleClean(String targetTp, String targetId) {
        this.targetTp = targetTp;
        this.targetId = targetId;
    }

    public String getTargetTp() { return targetTp; }
    public void setTargetTp(String targetTp) { this.targetTp = targetTp; }
    public String getTargetId() { return targetId; }
    public void setTargetId(String targetId) { this.targetId = targetId; }
    public String getCleanSt() { return cleanSt; }
    public void setCleanSt(String cleanSt) { this.cleanSt = cleanSt; }
    public String getPermFp() { return permFp; }
    public void setPermFp(String permFp) { this.permFp = permFp; }
    public String getCleanRsn() { return cleanRsn; }
    public void setCleanRsn(String cleanRsn) { this.cleanRsn = cleanRsn; }
    public String getApplyId() { return applyId; }
    public void setApplyId(String applyId) { this.applyId = applyId; }
    public String getProcUserId() { return procUserId; }
    public void setProcUserId(String procUserId) { this.procUserId = procUserId; }
    public LocalDateTime getProcAt() { return procAt; }
    public void setProcAt(LocalDateTime procAt) { this.procAt = procAt; }

    /** 복합 PK — {@link SecRoleClean#targetTp} + {@link SecRoleClean#targetId}. */
    public static class PK implements Serializable {
        private static final long serialVersionUID = 1L;

        private String targetTp;
        private String targetId;

        public PK() {}

        public PK(String targetTp, String targetId) {
            this.targetTp = targetTp;
            this.targetId = targetId;
        }

        public String getTargetTp() { return targetTp; }
        public void setTargetTp(String targetTp) { this.targetTp = targetTp; }
        public String getTargetId() { return targetId; }
        public void setTargetId(String targetId) { this.targetId = targetId; }

        @Override
        public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof PK pk)) return false;
            return Objects.equals(targetTp, pk.targetTp) && Objects.equals(targetId, pk.targetId);
        }

        @Override
        public int hashCode() {
            return Objects.hash(targetTp, targetId);
        }
    }
}
