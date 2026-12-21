package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

import java.util.List;
import java.util.Map;

/**
 * {@code lgcColMng} 용어 대상 동작 요청(기능설계서 §4·§6.2) — {@code candView}·{@code candSave}·{@code candHold}·{@code candReject}·
 * {@code candRelease}·{@code candRegister}·{@code candAdd}·{@code candHint}·{@code candAliasQuick}·{@code candAliasCancel}·{@code inferStatus}·
 * {@code inferStop} 이 함께 쓴다. 동작마다 쓰는 칸만 채운다. 중첩 객체({@code fix})는 Map 으로 받는다.
 */
public class LgcCandRequest {

    /** 대상 하나 — candView·candSave·candAliasQuick·candAliasCancel. */
    private Long candId;
    /** 대상 여럿 — candHold·candReject·candRelease·candRegister. */
    private List<Long> candIds;
    /** 별칭으로 붙일 용어 — candAliasQuick. */
    private Long termId;
    /** 보류 사유 — candHold. */
    private String memo;
    /** 확정 값 — candSave. {@code action}·{@code termName}·{@code engAbbr}·{@code engName}·{@code definition}·{@code repTermId}·{@code partAbbrs}. */
    private Map<String, Object> fix;
    /** true 면 유추 값({@code AI_JSON})을 그대로 확정 값으로 — candSave. */
    private Boolean accept;
    /** 직접 넣는 낱말 — candAdd. */
    private List<String> words;
    /** 낱말을 이을 기존 컬럼 — candAdd. */
    private List<Long> lgcColIds;
    /** 사람 힌트 — candHint. 비면 지운다. 최대 1,000자. */
    private String hint;
    /** 나눈 조각(낱말 순서대로) — candSplit. 빈칸을 빼고 이으면 낱말과 같아야 한다. */
    private List<String> parts;
    /** 미리 보기만(쓰지 않음) — candSplit. 조각이 없으면 제안 조각으로 본다. */
    private Boolean dryRun;

    public Long getCandId() { return candId; }
    public List<Long> getCandIds() { return candIds; }
    public Long getTermId() { return termId; }
    public String getMemo() { return memo; }
    public Map<String, Object> getFix() { return fix; }
    public Boolean getAccept() { return accept; }
    public List<String> getWords() { return words; }
    public List<Long> getLgcColIds() { return lgcColIds; }
    public String getHint() { return hint; }
    public List<String> getParts() { return parts; }
    public Boolean getDryRun() { return dryRun; }

    public void setCandId(Long v) { this.candId = v; }
    public void setCandIds(List<Long> v) { this.candIds = v; }
    public void setTermId(Long v) { this.termId = v; }
    public void setMemo(String v) { this.memo = v; }
    public void setFix(Map<String, Object> v) { this.fix = v; }
    public void setAccept(Boolean v) { this.accept = v; }
    public void setWords(List<String> v) { this.words = v; }
    public void setLgcColIds(List<Long> v) { this.lgcColIds = v; }
    public void setHint(String v) { this.hint = v; }
    public void setParts(List<String> v) { this.parts = v; }
    public void setDryRun(Boolean v) { this.dryRun = v; }
}
