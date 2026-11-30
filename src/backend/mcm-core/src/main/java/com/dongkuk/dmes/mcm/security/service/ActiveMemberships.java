/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: 사람↔역할 그룹 소속 중 지금 유효한 것만 읽는다(D26) — 런타임 권한과 소속 복사가 같이 쓴다
 */
package com.dongkuk.dmes.mcm.security.service;

import com.dongkuk.dmes.mcm.entity.SecUserMapping;
import com.dongkuk.dmes.mcm.repository.SecUserMappingRepository;
import com.dongkuk.dmes.mcm.security.perm.UserGroupPeriod;

import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;

/**
 * 지금 유효한 소속 조회. 판정 규칙은 {@link UserGroupPeriod#active} 하나다.
 *
 * <p>권한을 주거나 옮기는 판단은 {@link SecUserMappingRepository#findRoleGroupIdsByUserId}(기간을 안 본다)가 아니라
 * 이 클래스를 쓴다. csa 쪽은 이 클래스를 부른다(csa → security 한 방향).
 */
public final class ActiveMemberships {

    private ActiveMemberships() {
    }

    /** userId 의 now 에 유효한 소속 줄(기간·사유 포함). */
    public static List<SecUserMapping> of(SecUserMappingRepository mappings, String userId, LocalDateTime now) {
        return mappings.findByUserId(userId).stream()
                .filter(m -> UserGroupPeriod.active(m.getStartActiveDate(), m.getEndActiveDate(), now))
                .toList();
    }

    /** userId 의 now 에 유효한 소속의 ROLE_GROUP_ID. */
    public static List<String> roleGroupIds(SecUserMappingRepository mappings, String userId, LocalDateTime now) {
        return of(mappings, userId, now).stream().map(SecUserMapping::getRoleGroupId).toList();
    }

    /**
     * now 뒤에 유효 여부가 처음 바뀌는 시각 — 아직 시작 전인 소속의 시작, 아직 안 끝난 소속의 끝 바로 뒤 중 가장 이른 것.
     * 바뀔 일이 없으면 null. 이 시각이 지나면 now 로 계산한 권한은 낡은 값이다.
     *
     * @param rows 한 사람의 소속 줄 전체(기간 밖 줄 포함)
     */
    public static LocalDateTime nextChange(List<SecUserMapping> rows, LocalDateTime now) {
        LocalDateTime next = null;
        for (SecUserMapping m : rows) {
            next = nextChange(next, m.getStartActiveDate(), m.getEndActiveDate(), now);
        }
        return next;
    }

    /**
     * 기간 하나를 더 본 「다음에 바뀌는 시각」 — best 와 이 기간의 시작·종료 가운데 now 뒤 가장 이른 것.
     * 역할·역할 그룹·오브젝트의 사용 기간도 같은 규칙이라 같이 쓴다.
     *
     * @param best 지금까지의 값(없으면 null)
     */
    public static LocalDateTime nextChange(LocalDateTime best, LocalDateTime start, LocalDateTime end, LocalDateTime now) {
        LocalDateTime next = earlierFuture(best, start, now);
        if (end != null) {
            // UserGroupPeriod.active 와 같게: 자정 종료 = 다음 날 0시부터 무효, 그 밖 = 종료 시각을 지나면 무효
            LocalDateTime lapse = end.toLocalTime().equals(LocalTime.MIDNIGHT)
                    ? end.plusDays(1) : end.plusNanos(1_000_000);
            next = earlierFuture(next, lapse, now);
        }
        return next;
    }

    private static LocalDateTime earlierFuture(LocalDateTime best, LocalDateTime candidate, LocalDateTime now) {
        if (candidate == null || !candidate.isAfter(now)) {
            return best;
        }
        return best == null || candidate.isBefore(best) ? candidate : best;
    }
}
