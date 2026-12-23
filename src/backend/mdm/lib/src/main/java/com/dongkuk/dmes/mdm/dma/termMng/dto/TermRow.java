package com.dongkuk.dmes.mdm.dma.termMng.dto;

import java.util.List;
import java.util.Map;

/** {@code termMng} 그리드/상세 행 — 기능설계서 §3.2 G-001~G-006, §4 D-001~D-011. */
public class TermRow {

    private Long termId;
    private String termName;
    private int senseNo;
    private String definition;
    private String context;
    private String engName;
    private String engAbbr;
    private List<String> synonyms;
    private List<String> aliases;
    private List<String> systems;
    private String stdBasis;
    /** 구성 용어 ID(순서 있음). 단일어는 빈 목록(D-172). */
    private List<Long> partIds = List.of();
    /** 구성 용어 표시 정보 — {@code termId, termName, senseNo, engName, engAbbr, compound, homonym}. {@code partIds} 순서. */
    private List<Map<String, Object>> parts = List.of();
    /** 같은 표기의 용어가 둘 이상(동음이의어)인지 — 화면이 의미 번호를 함께 보인다(D-172 결정 18). */
    private boolean homonym;
    /** 조회한 때의 값 지문 — 저장 요청의 {@code baseRev} 로 되돌려 받아 그사이 바뀌었는지 비교한다(2026-12-22). */
    private String rev;

    public Long getTermId() { return termId; }
    public String getTermName() { return termName; }
    public int getSenseNo() { return senseNo; }
    public String getDefinition() { return definition; }
    public String getContext() { return context; }
    public String getEngName() { return engName; }
    public String getEngAbbr() { return engAbbr; }
    public List<String> getSynonyms() { return synonyms; }
    public List<String> getAliases() { return aliases; }
    public List<String> getSystems() { return systems; }
    public String getStdBasis() { return stdBasis; }
    public List<Long> getPartIds() { return partIds; }
    public List<Map<String, Object>> getParts() { return parts; }
    public boolean isHomonym() { return homonym; }
    public String getRev() { return rev; }

    public void setTermId(Long v) { this.termId = v; }
    public void setTermName(String v) { this.termName = v; }
    public void setSenseNo(int v) { this.senseNo = v; }
    public void setDefinition(String v) { this.definition = v; }
    public void setContext(String v) { this.context = v; }
    public void setEngName(String v) { this.engName = v; }
    public void setEngAbbr(String v) { this.engAbbr = v; }
    public void setSynonyms(List<String> v) { this.synonyms = v; }
    public void setAliases(List<String> v) { this.aliases = v; }
    public void setSystems(List<String> v) { this.systems = v; }
    public void setStdBasis(String v) { this.stdBasis = v; }
    public void setPartIds(List<Long> v) { this.partIds = v; }
    public void setParts(List<Map<String, Object>> v) { this.parts = v; }
    public void setHomonym(boolean v) { this.homonym = v; }
    public void setRev(String v) { this.rev = v; }
}
