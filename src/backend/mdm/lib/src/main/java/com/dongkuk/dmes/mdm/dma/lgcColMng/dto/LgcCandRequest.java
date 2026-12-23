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
    /** candHint 저장 대상 — 비면 사람 힌트, {@code oldAbbr} 면 사람 옛 약어(2026-12-22). */
    private String target;
    /** 사람 옛 약어 — candHint {@code target=oldAbbr}. 비면 지운다. */
    private String oldAbbr;
    /** candHint target=align 만 — 직접 맞춤 [{surface, at:[조각 순번]}]. 비면 지운다. 고칠 행은 lgcColIds. */
    private List<Map<String, Object>> align;
    /** candHint target=align 만 — 컬럼명과 설명이 같은 행 모두에 저장. */
    private Boolean sameRows;
    /** 나눈 조각(낱말 순서대로) — candSplit. 빈칸을 빼고 이으면 낱말과 같아야 한다. */
    private List<String> parts;
    /** 미리 보기만(쓰지 않음) — candSplit. 조각이 없으면 제안 조각으로 본다. */
    private Boolean dryRun;
    /** 바꿀 낱말(보통 하나, 「누계/량」 처럼 둘도) — candRename. 걸린 행 다듬은 설명에 있어야 한다. */
    private List<String> newWords;
    /** 자를 낱말 — wordCut. 모든 다듬은 설명에서 이 낱말을 잘라 낸다. */
    private String word;
    /** 대표 확인함 대상(등록 전 용어) — candAliasQuick 에서 {@code termId} 대신(2026-12-22). */
    private Long repCandId;
    /** true 면 겹침 검사(약어·용어명)가 걸려도 등록 — candRegister([겹쳐도 등록]). */
    private Boolean force;

    public Long getCandId() { return candId; }
    public List<Long> getCandIds() { return candIds; }
    public Long getTermId() { return termId; }
    public String getMemo() { return memo; }
    public Map<String, Object> getFix() { return fix; }
    public Boolean getAccept() { return accept; }
    public List<String> getWords() { return words; }
    public List<Long> getLgcColIds() { return lgcColIds; }
    public String getHint() { return hint; }
    public String getTarget() { return target; }
    public String getOldAbbr() { return oldAbbr; }
    public List<Map<String, Object>> getAlign() { return align; }
    public void setAlign(List<Map<String, Object>> v) { this.align = v; }
    public Boolean getSameRows() { return sameRows; }
    public void setSameRows(Boolean v) { this.sameRows = v; }
    public List<String> getParts() { return parts; }
    public Boolean getDryRun() { return dryRun; }

    /** wordCut — 합치기·자르기 취소(사람이 넣은 낱말을 빼고 다시 분해, 2026-12-22). */
    private Boolean undo;

    public Boolean getUndo() { return undo; }

    public void setUndo(Boolean undo) { this.undo = undo; }
    public List<String> getNewWords() { return newWords; }
    public String getWord() { return word; }

    public void setCandId(Long v) { this.candId = v; }
    public void setCandIds(List<Long> v) { this.candIds = v; }
    public void setTermId(Long v) { this.termId = v; }
    public void setMemo(String v) { this.memo = v; }
    public void setFix(Map<String, Object> v) { this.fix = v; }
    public void setAccept(Boolean v) { this.accept = v; }
    public void setWords(List<String> v) { this.words = v; }
    public void setLgcColIds(List<Long> v) { this.lgcColIds = v; }
    public void setHint(String v) { this.hint = v; }
    public void setTarget(String v) { this.target = v; }
    public void setOldAbbr(String v) { this.oldAbbr = v; }
    public void setParts(List<String> v) { this.parts = v; }
    public void setDryRun(Boolean v) { this.dryRun = v; }
    public void setNewWords(List<String> v) { this.newWords = v; }
    public void setWord(String v) { this.word = v; }
    public Long getRepCandId() { return repCandId; }
    public void setRepCandId(Long v) { this.repCandId = v; }
    public Boolean getForce() { return force; }
    public void setForce(Boolean v) { this.force = v; }
}
