package com.dongkuk.dmes.mdm.dmc.codeMng.dto;

/** {@code codeMng} action={@code search} 요청 — TSK-06-02 design.md §6.7. */
public class CodeMngSearchRequest {

    /** 마루 코드 ID(대소문자 무시)·이름 부분 일치. */
    private String keyword;
    /** 계산 상태(CREATED/INUSE/DEPRECATED). 비면 전체. */
    private String status;
    /** 보호 여부 — Y 보호 코드만, N 일반 코드만. 비면 전체. */
    private String protectYn;
    /** 사용 모듈 코드 하나 — 이 모듈이 지정된 코드만. 비면 전체. */
    private String moduleCd;

    public String getKeyword() { return keyword; }
    public String getStatus() { return status; }
    public String getProtectYn() { return protectYn; }
    public String getModuleCd() { return moduleCd; }

    public void setKeyword(String v) { this.keyword = v; }
    public void setStatus(String v) { this.status = v; }
    public void setProtectYn(String v) { this.protectYn = v; }
    public void setModuleCd(String v) { this.moduleCd = v; }
}
