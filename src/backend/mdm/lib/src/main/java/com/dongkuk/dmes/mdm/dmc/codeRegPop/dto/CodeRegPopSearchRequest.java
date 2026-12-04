package com.dongkuk.dmes.mdm.dmc.codeRegPop.dto;

/** {@code codeRegPop} action={@code search} — 비슷한 마루 코드를 찾는 키워드(컬럼 물리명·논리명 등). 비면 빈 목록. */
public class CodeRegPopSearchRequest {

    private String maruCodeId;
    private String maruCodeName;

    public String getMaruCodeId() { return maruCodeId; }
    public String getMaruCodeName() { return maruCodeName; }

    public void setMaruCodeId(String v) { this.maruCodeId = v; }
    public void setMaruCodeName(String v) { this.maruCodeName = v; }
}
