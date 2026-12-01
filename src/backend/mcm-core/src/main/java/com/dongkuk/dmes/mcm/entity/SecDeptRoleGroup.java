/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-01
 * 내용: SecDeptRoleGroup 엔티티 — TB_MCM_SEC_DEPT_ROLEGROUP (팀 표준 = 팀 → 역할 그룹, V34 · D46) 복합 PK
 */
package com.dongkuk.dmes.mcm.entity;

import com.dongkuk.dmes.mcm.common.audit.McmAuditEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;

import java.io.Serializable;
import java.util.Objects;

/**
 * 팀 표준 한 줄 — 이 팀에 살아 있는 소속({@link SecUserTeam})이 있는 사람은 이 역할 그룹을 받는다.
 *
 * <p>기간 칸이 없다(A2 — 빼면 바로 빠진다). 외래 키가 없어 그룹 삭제 검사가 이 표도 센다.
 * 시스템관리자 · 민감 그룹은 팀 표준에 넣지 않는다(쓰는 코드가 막는다).
 */
@Entity
@Table(name = "TB_MCM_SEC_DEPT_ROLEGROUP", schema = "MCMAPUSER")
@IdClass(SecDeptRoleGroup.PK.class)
public class SecDeptRoleGroup extends McmAuditEntity {

    @Id
    @Column(name = "DEPT_CD", length = 10, nullable = false)
    private String deptCd;

    @Id
    @Column(name = "ROLE_GROUP_ID", length = 30, nullable = false)
    private String roleGroupId;

    public SecDeptRoleGroup() {}

    public SecDeptRoleGroup(String deptCd, String roleGroupId) {
        this.deptCd = deptCd;
        this.roleGroupId = roleGroupId;
    }

    public String getDeptCd() { return deptCd; }
    public void setDeptCd(String deptCd) { this.deptCd = deptCd; }
    public String getRoleGroupId() { return roleGroupId; }
    public void setRoleGroupId(String roleGroupId) { this.roleGroupId = roleGroupId; }

    /** 복합 PK — {@link SecDeptRoleGroup#deptCd} + {@link SecDeptRoleGroup#roleGroupId}. */
    public static class PK implements Serializable {
        private static final long serialVersionUID = 1L;

        private String deptCd;
        private String roleGroupId;

        public PK() {}

        public PK(String deptCd, String roleGroupId) {
            this.deptCd = deptCd;
            this.roleGroupId = roleGroupId;
        }

        public String getDeptCd() { return deptCd; }
        public void setDeptCd(String deptCd) { this.deptCd = deptCd; }
        public String getRoleGroupId() { return roleGroupId; }
        public void setRoleGroupId(String roleGroupId) { this.roleGroupId = roleGroupId; }

        @Override
        public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof PK pk)) return false;
            return Objects.equals(deptCd, pk.deptCd) && Objects.equals(roleGroupId, pk.roleGroupId);
        }

        @Override
        public int hashCode() {
            return Objects.hash(deptCd, roleGroupId);
        }
    }
}
