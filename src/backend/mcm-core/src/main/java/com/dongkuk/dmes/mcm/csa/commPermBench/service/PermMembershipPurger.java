/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: 만료 소속 정리(D26) — 종료일 + GRACE_DAYS 가 지난 사람↔역할 그룹 소속 줄을 지우고 적용 이력 표에 남긴다
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.common.event.RoleChangedEvent;
import com.dongkuk.dmes.mcm.csa.commPermBench.repository.PermApplyRepository;
import com.dongkuk.dmes.mcm.entity.SecPermHis;
import com.dongkuk.dmes.mcm.entity.SecPermHisDtl;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.UserGroupPeriod;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Clock;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * 만료 소속 정리. 부르는 쪽 = 예약 작업 {@link PermMembershipPurgeJob}. OASIS 서비스가 아니라 트랜잭션을 여기서 연다.
 *
 * <p><b>대상</b> = {@code END_ACTIVE_DATE < 오늘 0시(KST) − GRACE_DAYS} 인 줄, 곧 {@code !UserGroupPeriod.active(null, end, 그 시각)}.
 * 시작일은 보지 않는다 — 넣으면 최근에 시작했거나 아직 시작 전인 소속까지 지워진다.
 *
 * <p><b>한 트랜잭션</b>: 대상 줄을 {@code FOR UPDATE SKIP LOCKED} 로 잠가 읽고 → 지우고 → 이력 머리 1줄(APPLY_ID {@code PJ…},
 * 적용자 {@value #APPLY_USER})과 줄마다 {@code USER_GRP DEL}. 지운 줄이 없으면 이력도 이벤트도 없다. 커밋 뒤 {@link RoleChangedEvent}.
 * 다른 트랜잭션이 잠근 줄은 다음 실행이 지운다.
 *
 * <p><b>SYSADMIN 검사를 타지 않는다</b>: 지우는 줄은 이미 끝난 소속이라 활성 SYSADMIN 보유자
 * ({@code SysadminGuard} 는 소속 기간을 본다)에 처음부터 없다. 지워도 보유자 집합은 그대로다.
 *
 * <p><b>알려진 한계</b>: 소속을 쓰는 다른 경로는 쓰기 전에 그 줄을 잠그지 않는다 — 작업대 적용, 사용자 관리 저장, 소속 복사
 * ({@code MembershipGrants}), 인사 처리의 소속 회수({@code UserLifecycleCore}, 예약 작업 {@code mcm.hrEventProcess}). 기본 일정은 그 작업의 10분 간격을 비켜 둔다.
 * 그 경로가 줄을 읽은 뒤 쓰기 전에 이 작업이 같은 줄을 지우면 그쪽 트랜잭션이 오류로 되돌아간다. 다시 하면 된다
 * (작업대 초안은 남고 다시 적용하면 {@code PERM_CONFLICT}, 인사 처리는 다음 실행이 다시 한다).
 */
@Component
public class PermMembershipPurger {

    /** 가정값. 종료일 뒤 이 날수가 지난 줄만 지운다(그동안 화면에 「끝남」, 기간 수정으로 되살릴 수 있다). */
    public static final int GRACE_DAYS = 7;

    static final String APPLY_USER = "JOB:mcm.permMembershipPurge";
    static final String MEMO = "[만료 정리] 종료일+7일 지난 소속";

    private static final ZoneId KST = ZoneId.of("Asia/Seoul");
    private static final DateTimeFormatter ID_TIME = DateTimeFormatter.ofPattern("yyyyMMddHHmmssSSS");

    private final PermApplyRepository repository;
    private final ApplicationEventPublisher events;
    private final Clock clock;

    @Autowired
    public PermMembershipPurger(PermApplyRepository repository, ApplicationEventPublisher events) {
        this(repository, events, Clock.system(KST));
    }

    /** 시각을 고정하는 구성(시험용). */
    PermMembershipPurger(PermApplyRepository repository, ApplicationEventPublisher events, Clock clock) {
        this.repository = repository;
        this.events = events;
        this.clock = clock;
    }

    /** @return 지운 줄 수 */
    @Transactional
    public int purgeExpired() {
        LocalDateTime now = LocalDateTime.now(clock.withZone(KST));
        LocalDateTime cutoff = now.toLocalDate().atStartOfDay().minusDays(GRACE_DAYS);
        List<UserGroupPeriod> gone = new ArrayList<>();
        for (UserGroupPeriod m : repository.lockEndedUserGroups(cutoff)) {
            if (!UserGroupPeriod.active(null, m.end(), cutoff)
                    && repository.deleteUserGroup(m.userId(), m.roleGroupId())) {
                gone.add(m);
            }
        }
        if (gone.isEmpty()) {
            return 0;
        }
        writeHistory(now, gone);
        Set<String> groups = new LinkedHashSet<>();
        gone.forEach(m -> groups.add(m.roleGroupId()));
        publishAfterCommit(new RoleChangedEvent(repository.findRoleIdsOfGroups(groups)));
        return gone.size();
    }

    private void writeHistory(LocalDateTime now, List<UserGroupPeriod> gone) {
        String applyId = newApplyId(now);
        SecPermHis his = new SecPermHis();
        his.setApplyId(applyId);
        his.setApplyUserId(APPLY_USER);
        his.setApplyAt(now);
        his.setChangeCnt(gone.size());
        his.setGainUserCnt(0);
        his.setLoseUserCnt(0);
        his.setApplyMemo(MEMO);
        List<SecPermHisDtl> rows = new ArrayList<>(gone.size());
        for (UserGroupPeriod m : gone) {
            SecPermHisDtl d = new SecPermHisDtl();
            d.setApplyId(applyId);
            d.setSeqNo(rows.size() + 1);
            d.setTargetTp(PermChange.USER_GRP);
            d.setKey1(m.userId());
            d.setKey2(m.roleGroupId());
            d.setOpTp(PermChange.DEL);
            // 전 값 = Y|START=yyyy-MM-dd|END=yyyy-MM-dd|RSN=…(시작일이 없으면 START=)
            d.setBeforeVal(PermApplyService.LINK_ON + "|START=" + (m.start() == null ? "" : m.start().toLocalDate().toString())
                    + "|END=" + m.end().toLocalDate() + "|RSN=" + (m.rsn() == null ? "" : m.rsn()));
            d.setAfterVal(PermApplyService.LINK_OFF);
            rows.add(d);
        }
        repository.insertHistory(his, rows);
    }

    /** {@code PJ} + yyyyMMddHHmmssSSS + 일련 3자리(작업대 적용의 {@code PA…} 와 같은 길이). */
    private String newApplyId(LocalDateTime at) {
        String prefix = "PJ" + ID_TIME.format(at);
        for (int i = 0; i < 1000; i++) {
            String id = prefix + String.format("%03d", i);
            if (!repository.applyIdExists(id)) {
                return id;
            }
        }
        throw new IllegalStateException("만료 정리 이력 ID 를 만들 수 없습니다: " + prefix);
    }

    /** 커밋 뒤 발행(실패·롤백이면 발행하지 않는다). 트랜잭션 동기화가 없으면(직접 호출) 곧바로 발행한다. */
    private void publishAfterCommit(RoleChangedEvent event) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            events.publishEvent(event);
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                events.publishEvent(event);
            }
        });
    }
}
