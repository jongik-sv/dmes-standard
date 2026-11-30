/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: commPermBench searchRoleCompare 입력 DTO — 비교할 두 역할(roleB 가 비면 roleA 와 가장 비슷한 역할)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.dto;

/** commPermBench {@code searchRoleCompare} action 의 입력 DTO (계약 phase1-contract.md §3). */
public class CommPermBenchCompareRolesRequest {

    private String roleA;
    private String roleB;

    public CommPermBenchCompareRolesRequest() {}

    public String getRoleA() { return roleA; }
    public void setRoleA(String roleA) { this.roleA = roleA; }

    public String getRoleB() { return roleB; }
    public void setRoleB(String roleB) { this.roleB = roleB; }
}
