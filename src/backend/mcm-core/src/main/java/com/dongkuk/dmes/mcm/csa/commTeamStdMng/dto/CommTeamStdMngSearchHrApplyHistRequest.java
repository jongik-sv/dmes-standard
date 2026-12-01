/*
 * 작성자: p4-engine
 * 작성일: 2026-12-01
 * 내용: commTeamStdMng searchHrApplyHist 입력 DTO(요청 키 = 계약 §3.6 SNAKE_CASE)
 */
package com.dongkuk.dmes.mcm.csa.commTeamStdMng.dto;

/** BPMN serviceTask 의 dto property — OASIS 가 params 를 이 DTO 로 바꾼다. */
public class CommTeamStdMngSearchHrApplyHistRequest {

    private String DEPT_CD;
    private String FROM_DT;
    private String TO_DT;

    public CommTeamStdMngSearchHrApplyHistRequest() {}

    public String getDEPT_CD() { return DEPT_CD; }
    public void setDEPT_CD(String DEPT_CD) { this.DEPT_CD = DEPT_CD; }
    public String getFROM_DT() { return FROM_DT; }
    public void setFROM_DT(String FROM_DT) { this.FROM_DT = FROM_DT; }
    public String getTO_DT() { return TO_DT; }
    public void setTO_DT(String TO_DT) { this.TO_DT = TO_DT; }
}
