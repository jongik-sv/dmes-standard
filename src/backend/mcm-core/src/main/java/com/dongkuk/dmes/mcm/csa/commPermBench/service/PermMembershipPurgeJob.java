/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: 예약 작업 mcm.permMembershipPurge — 매일 00:35 만료 소속 정리(D26)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.job.JobModule;
import com.dongkuk.dmes.mcm.job.agent.JobContext;
import com.dongkuk.dmes.mcm.job.agent.ScheduledJob;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * 만료 소속 정리 예약 작업. 건수는 지운 줄 수. 일정·사용 여부는 예약 작업 관리 화면에서 바꾼다(처음 등록 때만 기본 일정을 넣는다).
 *
 * <p>{@code JobServerConfig} 의 bean 으로 두지 않는다 — {@code csa → job} 의존이 이미 있어 {@code job → csa} 는 패키지 사이클이 된다.
 */
@Component
public class PermMembershipPurgeJob implements ScheduledJob {

    private final PermMembershipPurger purger;

    public PermMembershipPurgeJob(PermMembershipPurger purger) {
        this.purger = purger;
    }

    @Override
    public String id() {
        return "mcm.permMembershipPurge";
    }

    @Override
    public JobModule module() {
        return JobModule.MCM;
    }

    @Override
    public String name() {
        return "만료 소속 정리";
    }

    @Override
    public String defaultCron() {
        return "35 0 * * *"; // 10분마다 도는 mcm.hrEventProcess(소속 회수)와 겹치지 않는 시각
    }

    @Override
    public Duration defaultTimeout() {
        return Duration.ofMinutes(10);
    }

    @Override
    public int run(JobContext ctx) {
        return purger.purgeExpired();
    }
}
