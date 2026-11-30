/*
 * 작성자: role-dedup-p1
 * 작성일: 2026-11-30
 * 내용: commPermBench searchObjRoles 입력 DTO — 이 화면을 가진 역할 조회 조건(objectId)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.dto;

/**
 * commPermBench {@code searchObjRoles} action 의 입력 DTO (docs/perm-bench/role-copy-dedup/phase1-contract.md §3 「BE action」).
 * BPMN serviceTask 의 dto property 로 params → 본 DTO 변환.
 */
public class CommPermBenchSearchObjRolesRequest {

    private String objectId;

    public CommPermBenchSearchObjRolesRequest() {}

    public String getObjectId() { return objectId; }
    public void setObjectId(String objectId) { this.objectId = objectId; }
}
