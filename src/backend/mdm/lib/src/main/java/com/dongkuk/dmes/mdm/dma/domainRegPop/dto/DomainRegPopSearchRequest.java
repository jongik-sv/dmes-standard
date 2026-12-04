package com.dongkuk.dmes.mdm.dma.domainRegPop.dto;

/** {@code domainRegPop} action={@code search} — 컬럼 꼬리 용어(도메인명 후보)·꼬리 약어(표준명 후보). 둘 다 비어도 된다. */
public class DomainRegPopSearchRequest {

    private String domainName;
    private String stdName;

    public String getDomainName() { return domainName; }
    public String getStdName() { return stdName; }

    public void setDomainName(String v) { this.domainName = v; }
    public void setStdName(String v) { this.stdName = v; }
}
