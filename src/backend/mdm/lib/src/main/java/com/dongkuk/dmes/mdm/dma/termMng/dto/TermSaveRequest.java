package com.dongkuk.dmes.mdm.dma.termMng.dto;

/**
 * {@code termMng} action={@code save} 요청 — 기능설계서 §4 D-001~D-011. {@code termId} 없으면 신규.
 *
 * <p><b>{@code synonyms}/{@code aliases}/{@code systems} 는 배열이 아니라 콤마 구분 문자열이다</b>
 * (D-006·D-009·D-010 "TextBox, 콤마 구분 → 배열 직렬화"). OASIS {@code CactusRequestConverter} 가
 * {@code params} 의 각 값을 {@code TypedObject}(제네릭 타입 힌트 없음)로 감싸므로, 배열(JSON list) 값을
 * 그대로 {@code params} 에 실으면 "Generic type. You must explicitly specify the type" 로 죽는다(실측
 * 확인 — {@code grids} 가 아니면 배열을 절대 못 받는다, mls {@code noticeMgmt} 의 save 가 배열 파라미터를
 * 안 쓰는 이유와 같다). 배열 직렬화는 서버({@link com.dongkuk.dmes.mdm.dma.termMng.service.TermMngService})
 * 가 콤마로 split 해서 한다 — 화면은 원본 텍스트를 그대로 보낸다.
 *
 * <p><b>{@code aliasOf} 가 오면 새 용어를 만들지 않는다</b>(결정 8 [별칭으로 등록], 2026-12-17 · 2026-12-21 동의어 → 별칭) — {@code termName} 을 용어
 * {@code aliasOf} 의 별칭 끝에 더하기만 하고 다른 칸은 보지 않는다. 같은 {@code save} 동작(권한)으로 하는 이유: 용어 하나를
 * 고치는 일이라 저장 권한과 같고, 새 동작 이름을 두면 권한 카탈로그·mcm 마이그레이션이 함께 바뀌어야 한다.
 */
public class TermSaveRequest {

    private Long termId;
    private String termName;
    private Integer senseNo;
    private String definition;
    private String context;
    private String engName;
    private String engAbbr;
    private String synonyms;
    private String aliases;
    private String systems;
    private String stdBasis;
    /** [별칭으로 등록] 대상 용어 ID — 오면 {@code termName} 을 그 용어의 별칭으로 더하기만 한다(결정 8, 2026-12-21 별칭으로). */
    private Long aliasOf;
    /**
     * 구성 용어 ID, 쉼표 구분(예 {@code "12,34"}, 순서 있음). 있으면 합성어로 저장하고 영문 약어는 구성 용어 약어를 {@code _} 로 이어 서버가
     * 채운다 — 요청의 {@code engAbbr} 는 쓰지 않는다(D-172 결정 10). 비우면 단일어.
     */
    private String partIds;
    /**
     * 약어가 바뀌어 영향받는 합성어·컬럼이 있을 때 사람이 목록을 확인했는지(결정 14). 아니면 서버는 저장하지 않고 {@code saved=false} 와
     * {@code impact} 를 돌려준다. 화면은 목록을 보인 뒤 참으로 다시 보낸다.
     */
    private Boolean impactConfirmed;
    /**
     * 화면이 조회한 때의 값 지문({@code TermRow.rev}). 오면 지금 값과 비교해 다르면 저장을 거절한다 — 오래 열어 둔 화면이 그사이 다른 화면에서
     * 넣은 별칭을 지우지 않게(2026-12-22). 비우면 비교하지 않는다(용어 대상 등록처럼 서버가 방금 읽은 값으로 저장하는 경우).
     */
    private String baseRev;

    public Long getTermId() { return termId; }
    public String getTermName() { return termName; }
    public Integer getSenseNo() { return senseNo; }
    public String getDefinition() { return definition; }
    public String getContext() { return context; }
    public String getEngName() { return engName; }
    public String getEngAbbr() { return engAbbr; }
    public String getSynonyms() { return synonyms; }
    public String getAliases() { return aliases; }
    public String getSystems() { return systems; }
    public String getStdBasis() { return stdBasis; }
    public Long getAliasOf() { return aliasOf; }
    public String getPartIds() { return partIds; }
    public Boolean getImpactConfirmed() { return impactConfirmed; }
    public String getBaseRev() { return baseRev; }

    public void setTermId(Long v) { this.termId = v; }
    public void setTermName(String v) { this.termName = v; }
    public void setSenseNo(Integer v) { this.senseNo = v; }
    public void setDefinition(String v) { this.definition = v; }
    public void setContext(String v) { this.context = v; }
    public void setEngName(String v) { this.engName = v; }
    public void setEngAbbr(String v) { this.engAbbr = v; }
    public void setSynonyms(String v) { this.synonyms = v; }
    public void setAliases(String v) { this.aliases = v; }
    public void setSystems(String v) { this.systems = v; }
    public void setStdBasis(String v) { this.stdBasis = v; }
    public void setAliasOf(Long v) { this.aliasOf = v; }
    public void setPartIds(String v) { this.partIds = v; }
    public void setImpactConfirmed(Boolean v) { this.impactConfirmed = v; }
    public void setBaseRev(String v) { this.baseRev = v; }
}
