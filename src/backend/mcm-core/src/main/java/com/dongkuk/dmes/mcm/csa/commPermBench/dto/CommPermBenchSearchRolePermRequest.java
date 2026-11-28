/*
 * 작성자: perm-bench-be
 * 작성일: 2026-11-27
 * 내용: commPermBench searchRolePerm 입력 DTO — 역할 퍼미션 조회 조건(source=CUR|DRAFT)
 * 수정: 2026-11-29 m25 F1 — roleIds(쉼표 구분)로 역할 여러 개를 한 번에 받는다
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.dto;

/**
 * commPermBench {@code searchRolePerm} action 의 입력 DTO (docs/perm-bench/decompose.md §0.3).
 * BPMN serviceTask 의 dto property 로 params → 본 DTO 변환.
 *
 * <p>roleIds = 역할 ID 를 쉼표로 이은 글(params 에는 배열을 넣지 않는다 — 가이드 02 §6-E-2). roleId 하나만 보내도 된다(하위 호환).
 * 둘 다 보내면 합친다.
 */
public class CommPermBenchSearchRolePermRequest {

    private String roleId;
    private String roleIds;
    private String menuFolderId;
    private String source;

    public CommPermBenchSearchRolePermRequest() {}

    public String getRoleId() { return roleId; }
    public void setRoleId(String roleId) { this.roleId = roleId; }

    public String getRoleIds() { return roleIds; }
    public void setRoleIds(String roleIds) { this.roleIds = roleIds; }

    public String getMenuFolderId() { return menuFolderId; }
    public void setMenuFolderId(String menuFolderId) { this.menuFolderId = menuFolderId; }

    public String getSource() { return source; }
    public void setSource(String source) { this.source = source; }
}
