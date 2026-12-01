/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-01
 * 내용: SecUserTeam (TB_MCM_SEC_USER_TEAM) JPA Repository — 사람-팀 소속(V34)
 */
package com.dongkuk.dmes.mcm.repository;

import com.dongkuk.dmes.mcm.entity.SecUserTeam;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

/**
 * 사람-팀 소속 저장소.
 *
 * <p>{@code findBy…} = 기간을 보지 않고 줄을 모두 준다. {@code findLive…} = now 에 살아 있는 줄만 — 규칙은
 * {@code security.service.UserTeamPeriod.live}(= {@code UserGroupPeriod.active}: 시작 ≤ now, 종료 없음 또는 종료 ≥ now,
 * 종료가 자정이면 그날 끝까지)와 같다. now 는 KST({@code UserTeamPeriod.now()}, A7)를 넘긴다.
 * 자정 규칙을 JPQL 로 옮기면 「종료 ≥ now 또는 종료 = 오늘 0시」다(자정 종료가 내일 이후면 이미 종료 ≥ now).
 */
public interface SecUserTeamRepository extends JpaRepository<SecUserTeam, String> {

    /** 살아 있는 줄 조건(JPQL 조각, 별칭 t · 매개 :now · :today). */
    String LIVE = " t.startActiveDate <= :now AND (t.endActiveDate IS NULL OR t.endActiveDate >= :now OR t.endActiveDate = :today) ";

    /** 한 사람의 소속 줄 전체(끝난 줄 · 시작 전 줄 포함). */
    List<SecUserTeam> findByUserId(String userId);

    /** 여러 사람의 소속 줄 전체. ids 는 1,000개 이하(Oracle IN 한도) — 호출측이 나눈다. */
    List<SecUserTeam> findByUserIdIn(Collection<String> userIds);

    /** 팀들의 소속 줄 전체. */
    List<SecUserTeam> findByDeptCdIn(Collection<String> deptCds);

    /** 한 사람의 소속 줄 전체, 시작일 · ID 순(소속 이력 표시용). */
    List<SecUserTeam> findByUserIdOrderByStartActiveDateAscUserTeamIdAsc(String userId);

    /** 한 팀의 소속 줄 전체. */
    List<SecUserTeam> findByDeptCd(String deptCd);

    // ── 살아 있는 줄(now = KST) ─────────────────────────────────────

    @Query("SELECT t FROM SecUserTeam t WHERE t.userId = :userId AND" + LIVE + "ORDER BY t.startActiveDate, t.userTeamId")
    List<SecUserTeam> findLiveByUserId(@Param("userId") String userId, @Param("now") LocalDateTime now,
                                       @Param("today") LocalDateTime today);

    @Query("SELECT t FROM SecUserTeam t WHERE t.userId IN :userIds AND" + LIVE + "ORDER BY t.userId, t.startActiveDate, t.userTeamId")
    List<SecUserTeam> findLiveByUserIdIn(@Param("userIds") Collection<String> userIds, @Param("now") LocalDateTime now,
                                         @Param("today") LocalDateTime today);

    @Query("SELECT t FROM SecUserTeam t WHERE t.deptCd = :deptCd AND" + LIVE + "ORDER BY t.userId, t.startActiveDate, t.userTeamId")
    List<SecUserTeam> findLiveByDeptCd(@Param("deptCd") String deptCd, @Param("now") LocalDateTime now,
                                       @Param("today") LocalDateTime today);

    @Query("SELECT t FROM SecUserTeam t WHERE t.userTeamId = :userTeamId AND" + LIVE)
    Optional<SecUserTeam> findLiveById(@Param("userTeamId") String userTeamId, @Param("now") LocalDateTime now,
                                       @Param("today") LocalDateTime today);

    /** 한 사람의 now 에 살아 있는 줄(시작일 · ID 순). */
    default List<SecUserTeam> findLiveByUserId(String userId, LocalDateTime now) {
        return findLiveByUserId(userId, now, now.toLocalDate().atStartOfDay());
    }

    /** 여러 사람의 now 에 살아 있는 줄. ids 는 1,000개 이하(Oracle IN 한도) — 호출측이 나눈다. 빈 ids = 빈 결과. */
    default List<SecUserTeam> findLiveByUserIdIn(Collection<String> userIds, LocalDateTime now) {
        if (userIds == null || userIds.isEmpty()) return List.of();
        return findLiveByUserIdIn(userIds, now, now.toLocalDate().atStartOfDay());
    }

    /** 한 팀의 now 에 살아 있는 줄(사람 · 시작일 순). */
    default List<SecUserTeam> findLiveByDeptCd(String deptCd, LocalDateTime now) {
        return findLiveByDeptCd(deptCd, now, now.toLocalDate().atStartOfDay());
    }

    /** 줄 하나 — now 에 살아 있을 때만. */
    default Optional<SecUserTeam> findLiveById(String userTeamId, LocalDateTime now) {
        return findLiveById(userTeamId, now, now.toLocalDate().atStartOfDay());
    }

    /** 사람의 인사 상태(HR_ST). 사용자가 없으면 빈 목록, 있으면 한 줄(값이 null 일 수 있다). 팀 경로 제외 판정용(A6). */
    @Query("SELECT u.hrSt FROM McmSecUser u WHERE u.userId = :userId")
    List<String> findHrStOfUser(@Param("userId") String userId);
}
