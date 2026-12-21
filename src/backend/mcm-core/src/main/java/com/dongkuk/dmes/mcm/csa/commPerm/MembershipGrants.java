/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: 사람↔역할 그룹 소속(D26 기간)을 주는 규칙 — 사용자 관리·역할 복사 화면이 같이 쓴다
 */
package com.dongkuk.dmes.mcm.csa.commPerm;

import com.dongkuk.dmes.mcm.entity.SecPermHisDtl;
import com.dongkuk.dmes.mcm.entity.SecUserMapping;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.security.perm.UserGroupPeriod;
import com.dongkuk.dmes.mcm.security.service.ActiveMemberships;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 소속 기간을 보고 복사할 줄을 고르고 소속을 준다. 판정 규칙은 {@link UserGroupPeriod#active} 하나다.
 * 저장소({@code repository} 패키지)에 두지 않는 까닭: {@code repository → security} 의존이 생기면 패키지 사이클이 된다.
 */
public final class MembershipGrants {

    /** {@link #grant} 결과. */
    public enum Grant {
        /** 줄이 없어 넣었다. */
        ADDED,
        /** 끝난 줄의 기간·사유를 덮어썼다. */
        REPLACED,
        /** 지금 유효한 줄이 있어 그대로 두었다. */
        KEPT,
        /** 아직 시작 전(예정)인 줄이 있어 그대로 두었다 — 지금 권한은 생기지 않는다. */
        PLANNED
    }

    private MembershipGrants() {
    }

    /**
     * 복사할 소속 — userIdCopy 의 <b>지금 유효한</b> 소속 중 userId 에 없거나 끝난 그룹
     * (As-Is selectRoleMergeObject xml:265~276 에 소속 기간을 더했다). userId 의 시작 전(예정) 줄은 「있음」이고,
     * 끝난 줄은 「없음」이다 — {@link #grant} 가 덮어쓴다. 돌려준 줄의 기간·사유를 새 소속에 넣어야 상시가 되지 않는다.
     */
    public static List<SecUserMapping> activeMappingsToCopy(SecUserMappingRepository mappings, String userId,
                                                            String userIdCopy, LocalDateTime now) {
        Set<String> held = mappings.findByUserId(userId).stream()
                .filter(m -> !ended(m, now))
                .map(SecUserMapping::getRoleGroupId)
                .collect(Collectors.toSet());
        return ActiveMemberships.of(mappings, userIdCopy, now).stream()
                .filter(m -> !held.contains(m.getRoleGroupId()))
                .toList();
    }

    /**
     * 소속을 준다: 줄이 없으면 넣고, 끝난 줄이면 기간·사유를 이 값으로 덮어쓰고, 지금 유효하거나 시작 전(예정)인 줄이면
     * 아무것도 바꾸지 않는다({@link Grant#KEPT}·{@link Grant#PLANNED}). start·end 가 모두 null 이면 상시.
     *
     * @param his 권한 이력 줄을 모으는 곳 — 실제로 바뀐 소속만 넣는다. 부른 쪽이 {@link PermHistoryWriter#write} 로 쓴다
     */
    public static Grant grant(SecUserMappingRepository mappings, String userId, String roleGroupId,
                              LocalDateTime start, LocalDateTime end, String rsn, LocalDateTime now,
                              List<SecPermHisDtl> his) {
        SecUserMapping.PK pk = new SecUserMapping.PK(userId, roleGroupId);
        // existsById 먼저 — 같은 트랜잭션에서 지운 줄이 있으면 이 조회가 DELETE 를 먼저 내보낸다
        SecUserMapping old = mappings.existsById(pk) ? mappings.findById(pk).orElse(null) : null;
        if (old != null && !ended(old, now)) {
            return UserGroupPeriod.active(old.getStartActiveDate(), null, now) ? Grant.KEPT : Grant.PLANNED;
        }
        String beforePeriod = old == null ? null : PermHistoryWriter.periodVal(old);
        SecUserMapping m = old;
        if (m == null) {
            m = new SecUserMapping();
            m.setUserId(userId);
            m.setRoleGroupId(roleGroupId);
        }
        m.setStartActiveDate(start);
        m.setEndActiveDate(end);
        m.setPeriodRsn(rsn);
        mappings.save(m);
        his.add(old == null ? PermHistoryWriter.userGroupAdded(m) : PermHistoryWriter.userGroupChanged(m, beforePeriod));
        return old == null ? Grant.ADDED : Grant.REPLACED;
    }

    /** 끝난 소속인가 — 종료만 본 {@link UserGroupPeriod#active}(자정 종료는 그날 끝까지). 시작 전(예정) 줄은 끝난 것이 아니다. */
    private static boolean ended(SecUserMapping m, LocalDateTime now) {
        return !UserGroupPeriod.active(null, m.getEndActiveDate(), now);
    }
}
