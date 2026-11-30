/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: commPermBench searchSplitPlan 입력 DTO — 나눌 역할·나누는 법·화면별 나누기의 화면 배치
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.dto;

/** commPermBench {@code searchSplitPlan} action 의 입력 DTO (계약 phase3-contract.md §3.2). */
public class CommPermBenchSplitPlanRequest {

    private String roleId;
    /** FOLDER | SCREEN | READEDIT | PLUS. */
    private String splitTp;
    /** SCREEN 만. 「OBJECT_ID:0|1|2」 쉼표 목록(0 = ①, 1 = ②, 2 = 둘 다). */
    private String screenParts;

    public CommPermBenchSplitPlanRequest() {}

    public String getRoleId() { return roleId; }
    public void setRoleId(String roleId) { this.roleId = roleId; }

    public String getSplitTp() { return splitTp; }
    public void setSplitTp(String splitTp) { this.splitTp = splitTp; }

    public String getScreenParts() { return screenParts; }
    public void setScreenParts(String screenParts) { this.screenParts = screenParts; }
}
