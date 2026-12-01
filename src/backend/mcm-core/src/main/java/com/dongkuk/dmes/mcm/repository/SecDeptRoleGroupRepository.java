/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-01
 * 내용: SecDeptRoleGroup (TB_MCM_SEC_DEPT_ROLEGROUP) JPA Repository — 팀 표준(V34)
 */
package com.dongkuk.dmes.mcm.repository;

import com.dongkuk.dmes.mcm.entity.SecDeptRoleGroup;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

/** 팀 표준(팀 → 역할 그룹) 저장소. */
public interface SecDeptRoleGroupRepository extends JpaRepository<SecDeptRoleGroup, SecDeptRoleGroup.PK> {

    /** 한 팀의 팀 표준 줄. */
    List<SecDeptRoleGroup> findByDeptCd(String deptCd);

    /** 여러 팀의 팀 표준 줄. */
    List<SecDeptRoleGroup> findByDeptCdIn(Collection<String> deptCds);

    /** 그룹들을 팀 표준으로 쓰는 줄 — 거꾸로 길(그룹 → 팀). */
    List<SecDeptRoleGroup> findByRoleGroupIdIn(Collection<String> roleGroupIds);

    /** 그룹 하나를 팀 표준으로 쓰는 줄. */
    List<SecDeptRoleGroup> findByRoleGroupId(String roleGroupId);

    /** 그룹을 팀 표준으로 쓰는 팀 수 — 그룹 삭제 검사(「팀 표준 n곳에서 쓰는 그룹」). */
    long countByRoleGroupId(String roleGroupId);

    boolean existsByDeptCdAndRoleGroupId(String deptCd, String roleGroupId);

    /** 팀 표준 줄 하나 지우기(벌크 — 영속성 컨텍스트를 거치지 않는다). 지운 줄 수. */
    @Modifying
    @Query("DELETE FROM SecDeptRoleGroup d WHERE d.deptCd = :deptCd AND d.roleGroupId = :roleGroupId")
    int deleteByDeptCdAndRoleGroupId(@Param("deptCd") String deptCd, @Param("roleGroupId") String roleGroupId);
}
