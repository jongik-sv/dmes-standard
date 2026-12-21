package com.dongkuk.dmes.mdm.dma.termMng.dto;

import java.util.List;
import java.util.Map;

/**
 * {@code termMng} action={@code save} 응답 — {@code warnings} 는 비차단 경고 코드다.
 * <ul>
 *   <li>{@code ENG_ABBR_DUP} — 영문 약어가 다른 용어와 같다(I8).</li>
 *   <li>{@code SYNONYM_CLASH} — 동의어·별칭이 다른 용어의 표기·동의어·별칭과 같다(결정 4). 문장은 {@code synonymWarnings} 에 있다.</li>
 *   <li>{@code ALIAS_EXISTS} — [별칭으로 등록]한 말이 이미 그 용어의 별칭이라 쓰지 않았다(결정 8).</li>
 *   <li>{@code COMPOUND_ABBR_CHANGED} — 이 용어를 쓰는 합성어 약어도 함께 바꿨다(결정 14).</li>
 *   <li>{@code COLUMNS_RENAMED} — 이 용어를 쓰는 사전 컬럼 이름도 함께 바꿨다(D-174).</li>
 * </ul>
 * 전체 용어 목록은 싣지 않는다(8천 건·약 3MB 가 저장마다 오가던 것을 뺐다) — 화면이 현재 조건(첫 조회 상한 포함)으로 다시 조회한다.
 */
public class TermSaveResult {

    private Long termId;
    private List<String> warnings;
    /** 동의어·별칭 겹침 경고 문장(결정 4) — 화면이 저장 뒤 그대로 보인다. 겹침이 없으면 빈 목록. */
    private List<String> synonymWarnings = List.of();
    /** 저장했는지. 영향 확인이 필요하면 거짓이고 아무것도 쓰지 않았다(결정 14·D-174). */
    private boolean saved = true;
    /**
     * 용어 변경 영향(결정 14·D-174) — {@code saved=false} 일 때만 채운다.
     * <ul>
     *   <li>{@code compounds}: 함께 바뀌는 합성어({@code termId, termName, senseNo, oldAbbr, newAbbr}).</li>
     *   <li>{@code columns}: 이름이 함께 바뀌는 사전 컬럼({@code columnId}, 옛 이름 {@code columnName·physName}, 새 이름
     *       {@code newColumnName·newPhysName}), 최대 {@code columnLimit} 건. {@code columnTotal}: 전체 건수.</li>
     *   <li>{@code autoFail}: 자동 변경 불가 컬럼({@code columnId, columnName, physName, reason}), 최대 {@code columnLimit} 건.
     *       {@code autoFailTotal}: 전체 건수.</li>
     *   <li>{@code followUps}: 후속 조치 — 옛 물리명을 쓰는 확정 전문·ERD({@code kind}=LAYOUT·ERD, {@code targetId, targetName, vers,
     *       physNames}). {@code followUpTotal}: 건수.</li>
     * </ul>
     */
    private Map<String, Object> impact;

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
    public boolean isSaved() { return saved; }
    public Map<String, Object> getImpact() { return impact; }

    public void setTermId(Long v) { this.termId = v; }
    public void setWarnings(List<String> v) { this.warnings = v; }
    public void setSynonymWarnings(List<String> v) { this.synonymWarnings = v; }
    public void setSaved(boolean v) { this.saved = v; }
    public void setImpact(Map<String, Object> v) { this.impact = v; }

    /** 영향 확인이 필요해 저장하지 않은 결과(결정 14). */
    public static TermSaveResult needsImpactConfirm(Long termId, Map<String, Object> impact) {
        TermSaveResult r = new TermSaveResult(termId, List.of());
        r.saved = false;
        r.impact = impact;
        return r;
    }
}
