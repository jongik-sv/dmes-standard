package com.dongkuk.dmes.mdm.dma.termMng.dto;

import java.util.List;

/**
 * {@code termMng} action={@code save} 응답 — {@code warnings} 는 비차단 경고 코드다.
 * <ul>
 *   <li>{@code ENG_ABBR_DUP} — 영문 약어가 다른 용어와 같다(I8).</li>
 *   <li>{@code SYNONYM_CLASH} — 동의어가 다른 용어의 표기·동의어와 같다(결정 4). 문장은 {@code synonymWarnings} 에 있다.</li>
 *   <li>{@code SYNONYM_EXISTS} — [동의어로 등록]한 말이 이미 그 용어의 동의어라 쓰지 않았다(결정 8).</li>
 * </ul>
 * 전체 용어 목록은 싣지 않는다(8천 건·약 3MB 가 저장마다 오가던 것을 뺐다) — 화면이 현재 조건(첫 조회 상한 포함)으로 다시 조회한다.
 */
public class TermSaveResult {

    private Long termId;
    private List<String> warnings;
    /** 동의어 겹침 경고 문장(결정 4) — 화면이 저장 뒤 그대로 보인다. 겹침이 없으면 빈 목록. */
    private List<String> synonymWarnings = List.of();

    public TermSaveResult() {
    }

    public TermSaveResult(Long termId, List<String> warnings) {
        this.termId = termId;
        this.warnings = warnings;
    }

    public TermSaveResult(Long termId, List<String> warnings, List<String> synonymWarnings) {
        this.termId = termId;
        this.warnings = warnings;
        this.synonymWarnings = synonymWarnings;
    }

    public Long getTermId() { return termId; }
    public List<String> getWarnings() { return warnings; }
    public List<String> getSynonymWarnings() { return synonymWarnings; }

    public void setTermId(Long v) { this.termId = v; }
    public void setWarnings(List<String> v) { this.warnings = v; }
    public void setSynonymWarnings(List<String> v) { this.synonymWarnings = v; }
}
