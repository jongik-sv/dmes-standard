package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

import java.util.List;
import java.util.Map;

/**
 * {@code lgcColMng} action={@code mapSave}·{@code mapCancel} 요청 — 기존 컬럼을 사람이 고른 사전 컬럼에 잇거나 푼다(기능설계서 B-201·B-204).
 *
 * <p>대상 행: {@code lgcColIds} 가 있으면 그 행만. 비면 {@code columnName} 의 행(맵핑은 제외·보류 행을 빼고, 해제는 맵핑이 있는 행).
 * {@code target} 은 {@code {colId}}(사전에 있는 컬럼) 또는 {@code {logical, phys}}(이름을 고친 새 컬럼)이다. 중첩 객체는 Map 으로 받는다
 * ({@code RuleCalcRequest.values} 와 같은 방식).
 */
public class LgcColMapSaveRequest {

    private List<Long> lgcColIds;
    private String columnName;
    /** {@code colId} 또는 {@code logical}·{@code phys}. 해제({@code mapCancel})는 쓰지 않는다. */
    private Map<String, Object> target;
    /** 같은 물리명의 사전 컬럼이 논리명만 다를 때 그 컬럼에 그대로 잇는다. */
    private Boolean force;

    public List<Long> getLgcColIds() { return lgcColIds; }
    public String getColumnName() { return columnName; }
    public Map<String, Object> getTarget() { return target; }
    public Boolean getForce() { return force; }

    public void setLgcColIds(List<Long> v) { this.lgcColIds = v; }
    public void setColumnName(String v) { this.columnName = v; }
    public void setTarget(Map<String, Object> v) { this.target = v; }
    public void setForce(Boolean v) { this.force = v; }
}
