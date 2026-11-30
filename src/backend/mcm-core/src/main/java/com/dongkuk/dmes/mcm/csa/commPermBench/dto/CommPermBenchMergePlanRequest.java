/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: commPermBench searchMergePlan 입력 DTO — 남길 역할(keepRoleId)과 없앨 역할(retireRoleId)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.dto;

/** commPermBench {@code searchMergePlan} action 의 입력 DTO (계약 phase3-contract.md §3.2). */
public class CommPermBenchMergePlanRequest {

    private String keepRoleId;
    private String retireRoleId;

    public CommPermBenchMergePlanRequest() {}

    public String getKeepRoleId() { return keepRoleId; }
    public void setKeepRoleId(String keepRoleId) { this.keepRoleId = keepRoleId; }

    public String getRetireRoleId() { return retireRoleId; }
    public void setRetireRoleId(String retireRoleId) { this.retireRoleId = retireRoleId; }
}
