/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: commPermBench explain 입력 DTO — 왜 되나/안 되나 설명 조건(source=CUR|DRAFT)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.dto;

/**
 * commPermBench {@code explain} action 의 입력 DTO (docs/perm-bench/decompose.md §0.3).
 * BPMN serviceTask 의 dto property 로 params → 본 DTO 변환.
 */
public class CommPermBenchExplainRequest {

    private String userId;
    private String objectId;
    private String source;

    /**
     * 사람 기준 미리보기에서 「끈」(눈 아이콘) 역할 그룹·역할 ID(쉼표 목록, 2026-12-01). 계산에만 사용 안 함(useTp=N)으로 얹고
     * 초안·DB 는 바꾸지 않는다. userId 일 때만 쓴다.
     */
    private String offGroupIds;
    private String offRoleIds;
    /**
     * 사람 기준 미리보기에서 「켠」(눈 아이콘) 역할 그룹·역할 ID(쉼표 목록, 2026-12-01). 그 사람이 안 가진 그룹·역할을
     * 받았다고 보고 계산한다(그룹 = 소속 추가, 역할 = 시뮬레이션 그룹으로 직접 받음). 초안·DB 는 바꾸지 않는다. userId 일 때만 쓴다.
     */
    private String onGroupIds;
    private String onRoleIds;

    public CommPermBenchExplainRequest() {}

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public String getObjectId() { return objectId; }
    public void setObjectId(String objectId) { this.objectId = objectId; }

    public String getSource() { return source; }
    public void setSource(String source) { this.source = source; }

    public String getOffGroupIds() { return offGroupIds; }
    public void setOffGroupIds(String offGroupIds) { this.offGroupIds = offGroupIds; }

    public String getOffRoleIds() { return offRoleIds; }
    public void setOffRoleIds(String offRoleIds) { this.offRoleIds = offRoleIds; }

    public String getOnGroupIds() { return onGroupIds; }
    public void setOnGroupIds(String onGroupIds) { this.onGroupIds = onGroupIds; }

    public String getOnRoleIds() { return onRoleIds; }
    public void setOnRoleIds(String onRoleIds) { this.onRoleIds = onRoleIds; }
}
