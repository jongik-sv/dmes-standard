/*
 * 작성자: p4-engine
 * 작성일: 2026-12-01
 * 내용: commTeamStdMng saveTeamStd 입력 DTO(요청 키 = 계약 §3.6 SNAKE_CASE)
 */
package com.dongkuk.dmes.mcm.csa.commTeamStdMng.dto;

/** BPMN serviceTask 의 dto property — OASIS 가 params 를 이 DTO 로 바꾼다. */
public class CommTeamStdMngSaveTeamStdRequest {

    private String DEPT_CD;
    private String APPLY_MEMO;
    private String CONFIRM_LOSS;
    private String PREVIEW_YN;

    public CommTeamStdMngSaveTeamStdRequest() {}

    public String getDEPT_CD() { return DEPT_CD; }
    public void setDEPT_CD(String DEPT_CD) { this.DEPT_CD = DEPT_CD; }
    public String getAPPLY_MEMO() { return APPLY_MEMO; }
    public void setAPPLY_MEMO(String APPLY_MEMO) { this.APPLY_MEMO = APPLY_MEMO; }
    public String getCONFIRM_LOSS() { return CONFIRM_LOSS; }
    public void setCONFIRM_LOSS(String CONFIRM_LOSS) { this.CONFIRM_LOSS = CONFIRM_LOSS; }
    public String getPREVIEW_YN() { return PREVIEW_YN; }
    public void setPREVIEW_YN(String PREVIEW_YN) { this.PREVIEW_YN = PREVIEW_YN; }
}
