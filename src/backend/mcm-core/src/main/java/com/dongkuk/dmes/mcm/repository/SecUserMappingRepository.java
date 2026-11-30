/*
 * 작성자: @junhwan-park
 * 작성일: 2026-06-01
 * 내용: SecUserMapping (TB_MCM_SEC_USER_MAPPING) JPA Repository — commUserMng 화면 owner (W5)
 */
package com.dongkuk.dmes.mcm.repository;

import com.dongkuk.dmes.mcm.entity.SecUserMapping;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

/**
 * {@code MCMAPUSER.TB_MCM_SEC_USER_MAPPING} JPA Repository (commUserMng 화면 owner / W5).
 *
 * <p>PK 복합 (USER_ID, ROLE_GROUP_ID) — W4 stub 과 호환 (변경 ✗).
 *
 * <p>본 화면 INSERT (역할 추가) + DELETE (역할 삭제). UPDATE 는 끝난 소속 줄을 덮어쓸 때만 한다
 * ({@code csa.commPerm.MembershipGrants}).
 *
 * <p>{@link #findRoleGroupIdsByUserId} 는 소속 기간을 보지 않는다. 권한을 주거나 옮기는 판단에는 기간을 보는 쪽을 쓴다.
 *
 * <p>인용 SQL:
 * <ul>
 *   <li>표준 save() = As-Is {@code insertCommUserRoleGrp} (xml:163~174) — saveAll INSERT</li>
 *   <li>표준 deleteById() = As-Is {@code deleteCommUserRoleGrp} (xml:176~180)</li>
 *   <li>{@link #findRoleGroupIdsByUserId(String)} = As-Is mergeCommonCopyRoleGrp 의 NOT MATCHED 검증 보조 +
 *       SaveRoleGroupCopyHis.java:45 의 selectRoleMergeObject (USER_ID 기준 ROLE_GROUP_ID 보유 목록) 등가</li>
 * </ul>
 */
public interface SecUserMappingRepository extends JpaRepository<SecUserMapping, SecUserMapping.PK> {

    /**
     * 특정 USER_ID 의 보유 ROLE_GROUP_ID 전체 — mergeCommonCopyRoleGrp 의 보조 검증용.
     * As-Is xml:233~236 NOT IN subquery (USER_ID 기준 보유 ROLE_GROUP_ID) 등가.
     */
    @Query("SELECT m.roleGroupId FROM SecUserMapping m WHERE m.userId = :userId")
    List<String> findRoleGroupIdsByUserId(@Param("userId") String userId);

    /**
     * USER_ID_COPY 의 ROLE_GROUP 중 USER_ID 에 없는 것만 — As-Is selectRoleMergeObject (xml:265~276) 등가.
     * SaveRoleGroupCopyHis.java:45 / mergeCommonCopyRoleGrp 양쪽에서 사용.
     *
     * <p>구현 — JPQL NOT IN 으로 단순화:
     */
    @Query("""
            SELECT m.roleGroupId FROM SecUserMapping m
            WHERE m.userId = :userIdCopy
              AND m.roleGroupId NOT IN (
                  SELECT m2.roleGroupId FROM SecUserMapping m2 WHERE m2.userId = :userId
              )
            """)
    List<String> findRoleGroupIdsToCopy(@Param("userId") String userId,
                                        @Param("userIdCopy") String userIdCopy);

    /** 특정 USER_ID 의 소속 줄 전체(기간 포함, 끝난 소속·아직 시작 안 한 소속도 나온다). */
    List<SecUserMapping> findByUserId(String userId);

    /**
     * 역방향 전개 — ROLE_GROUP_ID 보유 사용자 목록 (포털 알림 ROLE_GROUP 타겟 fan-out,
     * 설계 docs/framework/포털알림-WebSocket-Push-상세설계.md §3.3).
     */
    @Query("SELECT DISTINCT m.userId FROM SecUserMapping m WHERE m.roleGroupId IN :roleGroupIds")
    List<String> findUserIdsByRoleGroupIdIn(@Param("roleGroupIds") Collection<String> roleGroupIds);

    /** 그룹들의 소속 가운데 시작일이나 종료일이 있는 줄(끝난 것 포함) — 권한 작업대의 시스템관리자 부여 검사. */
    @Query("SELECT m FROM SecUserMapping m WHERE m.roleGroupId IN :roleGroupIds "
            + "AND (m.startActiveDate IS NOT NULL OR m.endActiveDate IS NOT NULL)")
    List<SecUserMapping> findDatedByRoleGroupIdIn(@Param("roleGroupIds") Collection<String> roleGroupIds);
}
