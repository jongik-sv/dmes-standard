/*
 * 작성자: p4-engine
 * 작성일: 2026-12-01
 * 내용: commTeamStdMng searchTeamStd · searchTeamMembers 입력 DTO(요청 키 = 계약 §3.6 SNAKE_CASE)
 */
package com.dongkuk.dmes.mcm.csa.commTeamStdMng.dto;

/** BPMN serviceTask 의 dto property — OASIS 가 params 를 이 DTO 로 바꾼다. */
public class CommTeamStdMngDeptRequest {

    private String DEPT_CD;

    public CommTeamStdMngDeptRequest() {}

    public String getDEPT_CD() { return DEPT_CD; }
    public void setDEPT_CD(String DEPT_CD) { this.DEPT_CD = DEPT_CD; }
}
