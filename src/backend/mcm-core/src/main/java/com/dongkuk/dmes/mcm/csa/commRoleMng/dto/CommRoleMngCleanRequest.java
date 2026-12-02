/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-02
 * 내용: commRoleMng 비슷함 · 정리 action 의 params DTO (5단계 계약 phase5-contract.md §3.3)
 */
package com.dongkuk.dmes.mcm.csa.commRoleMng.dto;

/**
 * commRoleMng 비슷함 · 정리 action 의 params DTO.
 *
 * <ul>
 *   <li>{@code searchRoleCheck} — 없음</li>
 *   <li>{@code searchRoleRank} — roleId · limit</li>
 *   <li>{@code searchRoleMap} — folderId · limit</li>
 *   <li>{@code checkRolePerms} — roleId(+ grids {@code perms} 는 메서드 인자로 따로 받는다)</li>
 *   <li>{@code saveCleanState} — roleId · state · reason</li>
 *   <li>{@code applyRoleClean} — kind · targetRoleId · reason · previewYn · confirmLoss(+ grids {@code changes})</li>
 * </ul>
 *
 * <p>OASIS 가 서비스 입력 전체를 Gson 으로 필드 이름에 맞춰 넣는다. 그래서 grid 키({@code perms} · {@code changes})·{@code action}
 * 과 같은 이름의 필드를 두지 않는다.
 */
public class CommRoleMngCleanRequest {

    private String roleId;
    /** 줄 수(searchRoleRank 1-200 기본 20, searchRoleMap 2-80 기본 40). 범위 밖은 가까운 끝으로 맞춘다. */
    private Integer limit;
    /** 메뉴 폴더 ID(searchRoleMap). 그 폴더 · 아래 폴더 화면을 하나라도 가진 역할만. */
    private String folderId;
    /** KEEP | UNDO(saveCleanState). */
    private String state;
    /** 사유 5-1,000자(saveCleanState KEEP · applyRoleClean). */
    private String reason;
    /** MERGE | SPLIT | OFF(applyRoleClean). */
    private String kind;
    /** 없앨 · 나눌 · 끌 역할(applyRoleClean). */
    private String targetRoleId;
    /** Y = 저장 없이 미리보기(applyRoleClean). */
    private String previewYn;
    /** Y = 잃는 사람 확인함(applyRoleClean). */
    private String confirmLoss;

    public CommRoleMngCleanRequest() {}

    public String getRoleId() { return roleId; }
    public void setRoleId(String roleId) { this.roleId = roleId; }
    public Integer getLimit() { return limit; }
    public void setLimit(Integer limit) { this.limit = limit; }
    public String getFolderId() { return folderId; }
    public void setFolderId(String folderId) { this.folderId = folderId; }
    public String getState() { return state; }
    public void setState(String state) { this.state = state; }
    public String getReason() { return reason; }
    public void setReason(String reason) { this.reason = reason; }
    public String getKind() { return kind; }
    public void setKind(String kind) { this.kind = kind; }
    public String getTargetRoleId() { return targetRoleId; }
    public void setTargetRoleId(String targetRoleId) { this.targetRoleId = targetRoleId; }
    public String getPreviewYn() { return previewYn; }
    public void setPreviewYn(String previewYn) { this.previewYn = previewYn; }
    public String getConfirmLoss() { return confirmLoss; }
    public void setConfirmLoss(String confirmLoss) { this.confirmLoss = confirmLoss; }
}
