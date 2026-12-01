/*
 * 작성자: p4-engine
 * 작성일: 2026-12-01
 * 내용: commTeamStdMng searchTeams 입력 DTO(요청 키 = 계약 §3.6 SNAKE_CASE)
 */
package com.dongkuk.dmes.mcm.csa.commTeamStdMng.dto;

/** BPMN serviceTask 의 dto property — OASIS 가 params 를 이 DTO 로 바꾼다. */
public class CommTeamStdMngSearchTeamsRequest {

    private String KEYWORD;
    private String ST;

    public CommTeamStdMngSearchTeamsRequest() {}

    public String getKEYWORD() { return KEYWORD; }
    public void setKEYWORD(String KEYWORD) { this.KEYWORD = KEYWORD; }
    public String getST() { return ST; }
    public void setST(String ST) { this.ST = ST; }
}
