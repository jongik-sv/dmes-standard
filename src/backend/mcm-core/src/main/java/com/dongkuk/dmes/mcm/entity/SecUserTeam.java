/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-01
 * 내용: SecUserTeam 엔티티 — TB_MCM_SEC_USER_TEAM (사람-팀 소속 기간, V34 · D44~D47)
 */
package com.dongkuk.dmes.mcm.entity;

import com.dongkuk.dmes.mcm.common.audit.McmAuditEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.LocalDateTime;

/**
 * 사람-팀 소속 한 줄. 받는 그룹 = 오늘 살아 있는 소속 줄의 팀 표준({@link SecDeptRoleGroup}) ∪ 살아 있는 개인 소속.
 *
 * <p>TEAM_TP: {@code MAIN} 주 팀 · {@code SUB} 보조 팀 · {@code PREV} 이전 팀(발령 뒤 유예, D45).
 * MAIN 은 종료일이 비어도 되고 SUB · PREV 는 종료일이 있어야 한다(DB CK).
 * 살아 있음 판정 = {@code security.service.UserTeamPeriod.live}(KST, 종료가 자정이면 그날 끝까지).
 *
 * <p>저장 규칙(쓰는 코드가 지킴, DB 제약 아님): 같은 사람 · 같은 팀 기간 겹침 금지, 기간 안 MAIN 1개 · SUB 3개까지,
 * 같은 팀 MAIN · SUB 동시 금지.
 */
@Entity
@Table(name = "TB_MCM_SEC_USER_TEAM", schema = "MCMAPUSER")
public class SecUserTeam extends McmAuditEntity {

    public static final String TP_MAIN = "MAIN";
    public static final String TP_SUB = "SUB";
    public static final String TP_PREV = "PREV";

    /** 'UT' + UUID 30자(EVT_ID 방식). */
    @Id
    @Column(name = "USER_TEAM_ID", length = 40, nullable = false)
    private String userTeamId;

    @Column(name = "USER_ID", length = 30, nullable = false)
    private String userId;

    @Column(name = "DEPT_CD", length = 10, nullable = false)
    private String deptCd;

    @Column(name = "TEAM_TP", length = 10, nullable = false)
    private String teamTp;

    @Column(name = "START_ACTIVE_DATE", nullable = false)
    private LocalDateTime startActiveDate;

    /** null = 상시(MAIN 만). 자정이면 그날 끝까지. */
    @Column(name = "END_ACTIVE_DATE")
    private LocalDateTime endActiveDate;

    /** 「발령 HR…」 · 「바로 끝내기: 사유」. */
    @Column(name = "RSN", length = 300)
    private String rsn;

    /** 이 줄을 만든 인사 정보(없으면 null). */
    @Column(name = "EVT_ID", length = 40)
    private String evtId;

    public SecUserTeam() {}

    public String getUserTeamId() { return userTeamId; }
    public void setUserTeamId(String userTeamId) { this.userTeamId = userTeamId; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getDeptCd() { return deptCd; }
    public void setDeptCd(String deptCd) { this.deptCd = deptCd; }
    public String getTeamTp() { return teamTp; }
    public void setTeamTp(String teamTp) { this.teamTp = teamTp; }
    public LocalDateTime getStartActiveDate() { return startActiveDate; }
    public void setStartActiveDate(LocalDateTime startActiveDate) { this.startActiveDate = startActiveDate; }
    public LocalDateTime getEndActiveDate() { return endActiveDate; }
    public void setEndActiveDate(LocalDateTime endActiveDate) { this.endActiveDate = endActiveDate; }
    public String getRsn() { return rsn; }
    public void setRsn(String rsn) { this.rsn = rsn; }
    public String getEvtId() { return evtId; }
    public void setEvtId(String evtId) { this.evtId = evtId; }
}
