/*
 * 작성자: p4-engine
 * 작성일: 2026-12-01
 * 내용: commPermBench searchUserTeams 입력 DTO — userIds 쉼표 목록(searchRolePerm roleIds 와 같은 방식, 4단계 계약 §3.6)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.dto;

/** BPMN serviceTask 의 dto property — params.userIds(쉼표 목록) → 이 DTO. */
public class CommPermBenchSearchUserTeamsRequest {

    private String userIds;

    public CommPermBenchSearchUserTeamsRequest() {}

    public String getUserIds() { return userIds; }
    public void setUserIds(String userIds) { this.userIds = userIds; }
}
