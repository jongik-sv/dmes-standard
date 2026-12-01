/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: commPermBench searchMenuTree 입력 DTO — 메뉴 트리 조건(userId 또는 roleId, source=CUR|DRAFT, menuTp=메뉴 셋)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.dto;

/**
 * commPermBench {@code searchMenuTree} action 의 입력 DTO (docs/perm-bench/decompose.md §0.3).
 * BPMN serviceTask 의 dto property 로 params → 본 DTO 변환.
 */
public class CommPermBenchSearchMenuTreeRequest {

    private String userId;
    private String roleId;
    private String source;
    /** 메뉴 셋(WEB·MOBIL). 빈 값 = 모든 셋(2026-11-29 m23 D5). */
    private String menuTp;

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

    public CommPermBenchSearchMenuTreeRequest() {}

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public String getRoleId() { return roleId; }
    public void setRoleId(String roleId) { this.roleId = roleId; }

    public String getSource() { return source; }
    public void setSource(String source) { this.source = source; }

    public String getMenuTp() { return menuTp; }
    public void setMenuTp(String menuTp) { this.menuTp = menuTp; }

    public String getOffGroupIds() { return offGroupIds; }
    public void setOffGroupIds(String offGroupIds) { this.offGroupIds = offGroupIds; }

    public String getOffRoleIds() { return offRoleIds; }
    public void setOffRoleIds(String offRoleIds) { this.offRoleIds = offRoleIds; }

    public String getOnGroupIds() { return onGroupIds; }
    public void setOnGroupIds(String onGroupIds) { this.onGroupIds = onGroupIds; }

    public String getOnRoleIds() { return onRoleIds; }
    public void setOnRoleIds(String onRoleIds) { this.onRoleIds = onRoleIds; }
}
