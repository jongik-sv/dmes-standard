package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

/**
 * {@code lgcColMng} action={@code search} 요청(기능설계서 §3.1·§6.2). COLUMN_NAME 하나에 한 행으로 묶어 쪽 단위로 돌려준다.
 *
 * <p>BPMN serviceTask 의 {@code dto} 속성이 이 FQCN 을 가리키고 요청 봉투의 {@code params} 가 이 타입으로 바인딩된다.
 * getter/setter 일반 클래스다(record·Lombok 없음).
 */
public class LgcColSearchRequest {

    /** S-001 원천 시스템 — {@code MES}·{@code APS}. 비우거나 {@code ALL} 이면 전체. 행 조건이다(묶음 값도 이 행으로만 센다). */
    private String srcSys;
    /** S-002 테이블 묶음 — {@code M47}·{@code APS} 처럼 TB_ 뒤 첫 조각. 비우거나 {@code ALL} 이면 전체. 행 조건이다. */
    private String tblGrp;
    /** S-003 테이블명 부분 일치(대소문자 무시) — 이 테이블을 쓰는 컬럼만. */
    private String tableName;
    /** S-004 COLUMN_NAME·설명 원문·다듬은 설명 부분 일치(대소문자 무시). */
    private String keyword;
    /** S-005 분해 결과 — {@code ALL}·{@code TERM_ONLY}·{@code WITH_CAND}·{@code UNKNOWN}·{@code NO_DESC}. */
    private String splitFilter;
    /** S-006 상태 탭 — {@code ALL}, 처리 상태 코드 하나, 또는 {@code MIXED}(상태 섞임). 묶음 상태(가장 덜 된 상태)로 거른다. */
    private String procStat;
    /** 등록 대상 — {@code Y}(대상 행이 하나라도 있는 묶음)·{@code N}(대상 행이 없는 묶음). 비면 전체. */
    private String regTarget;
    /** 맵핑 상태 — {@code UNMAPPED}(맵핑 없음)·{@code DRAFT}·{@code CONFIRMED}·{@code MIXED}(사전 컬럼 여럿). 비거나 ALL 이면 전체. */
    private String mapStat;
    /** 쪽 번호(1부터). 비면 1. */
    private Integer page;
    /** 한 쪽 행 수. 비면 200, 최대 1000. */
    private Integer pageSize;

    public String getSrcSys() { return srcSys; }
    public String getTblGrp() { return tblGrp; }
    public String getTableName() { return tableName; }
    public String getKeyword() { return keyword; }
    public String getSplitFilter() { return splitFilter; }
    public String getProcStat() { return procStat; }
    public String getRegTarget() { return regTarget; }
    public String getMapStat() { return mapStat; }
    public Integer getPage() { return page; }
    public Integer getPageSize() { return pageSize; }

    public void setSrcSys(String v) { this.srcSys = v; }
    public void setTblGrp(String v) { this.tblGrp = v; }
    public void setTableName(String v) { this.tableName = v; }
    public void setKeyword(String v) { this.keyword = v; }
    public void setRegTarget(String v) { this.regTarget = v; }
    public void setMapStat(String v) { this.mapStat = v; }
    public void setSplitFilter(String v) { this.splitFilter = v; }
    public void setProcStat(String v) { this.procStat = v; }
    public void setPage(Integer v) { this.page = v; }
    public void setPageSize(Integer v) { this.pageSize = v; }
}
