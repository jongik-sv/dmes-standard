package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

/**
 * {@code lgcColMng} 사전 용어 찾기 요청({@code termLookup}, 기능설계서 §6.2). 용어 대상 상세의 「대표 용어」 고르기가 KURE 후보 밖의 용어를
 * 찾을 때 쓴다. {@code keyword} 는 용어명·약어·영문명·별칭·동의어에서 찾는다(대소문자 무시). {@code limit} 은 기본 20, 최대 50.
 */
public class LgcTermLookupRequest {

    private String keyword;
    private Integer limit;

    public LgcTermLookupRequest() {
        // 바인딩용
    }

    public LgcTermLookupRequest(String keyword, Integer limit) {
        this.keyword = keyword;
        this.limit = limit;
    }

    public String getKeyword() { return keyword; }
    public Integer getLimit() { return limit; }

    public void setKeyword(String v) { this.keyword = v; }
    public void setLimit(Integer v) { this.limit = v; }
}
