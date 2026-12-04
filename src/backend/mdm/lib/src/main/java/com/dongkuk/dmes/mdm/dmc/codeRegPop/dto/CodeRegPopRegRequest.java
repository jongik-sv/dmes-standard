package com.dongkuk.dmes.mdm.dmc.codeRegPop.dto;

/**
 * {@code codeRegPop} action={@code reg}·{@code confirm} 머리 — 코드값은 grids {@code items}(행마다 code·name·alterName·seq)로 받는다.
 * 원천은 MDM, 계층 칸 수는 0 으로 고정한다(나머지는 코드 관리에서).
 */
public class CodeRegPopRegRequest {

    private String maruCodeId;
    private String maruCodeName;
    private String description;
    /** 코드 값 길이(CODE_LEN). 비면 가장 긴 코드값 길이. */
    private Integer codeLen;

    public String getMaruCodeId() { return maruCodeId; }
    public String getMaruCodeName() { return maruCodeName; }
    public String getDescription() { return description; }
    public Integer getCodeLen() { return codeLen; }

    public void setMaruCodeId(String v) { this.maruCodeId = v; }
    public void setMaruCodeName(String v) { this.maruCodeName = v; }
    public void setDescription(String v) { this.description = v; }
    public void setCodeLen(Integer v) { this.codeLen = v; }
}
