package com.dongkuk.dmes.mcm.job.server;

import java.time.LocalDateTime;

/**
 * AI 예약(JOB_KIND='AGENT')의 대기 행 계약(설계 2026-12-23-ai-scheduled-tasks §4.2). 판정({@link JobDispatchService})이 회차를 선점하는
 * <b>같은 트랜잭션</b>에서 부른다 — 구현은 자기 트랜잭션을 열지 않는다. 모듈 호출과 실행 풀을 거치지 않으므로 같은 시각에 예약이 몰려도 회차가 빠지지 않는다.
 */
public interface AgentRunQueue {

    /** 예약 상세(TB_MCM_AGENT_JOB)가 있는지. 없으면 판정이 「정의 오류」로 닫는다. */
    boolean exists(String jobId);

    /** 대기 또는 실행 중인 회차가 있는지. 접수 기록(TB_MCM_JOB_RUN)은 바로 닫히므로 그 표로는 알 수 없다. */
    boolean busy(String jobId);

    /** 대기 행 하나를 넣는다. {@code slotAt} 은 대상일을 정하는 회차 시각이다. */
    void enqueue(String jobId, String runId, LocalDateTime slotAt);
}
