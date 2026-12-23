package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

import java.util.List;
import java.util.Map;

/**
 * {@code lgcColMng} action={@code refUpload} 요청 — 참고 단어 사전 행 묶음(기능설계서 B-106). 화면이 엑셀을 읽어 [2,000]행씩 보낸다.
 * 첫 묶음({@code first})이 그 출처({@code srcName})의 행을 모두 지우고 다시 넣는다.
 *
 * <p>행 열쇠는 {@code WORD}·{@code ENG_NAME}·{@code ABBR}·{@code CATEGORY}·{@code CLASS_WORD_YN}·{@code SYNONYMS} 이다. 「냉연 표준
 * 단어 사전(제미나이)」 시트 {@code MDM_Word_Dictionary} 의 머리 글자(한글 단어명·영문 풀네임·표준 약어·도메인(카테고리)·분류어 여부·
 * 금지어 / 유의어)도 받는다.
 */
public class LgcRefUploadRequest {

    private String srcName;
    private List<Map<String, Object>> rows;
    private Boolean first;
    private Boolean last;

    public String getSrcName() { return srcName; }
    public List<Map<String, Object>> getRows() { return rows; }
    public Boolean getFirst() { return first; }
    public Boolean getLast() { return last; }

    public void setSrcName(String v) { this.srcName = v; }
    public void setRows(List<Map<String, Object>> v) { this.rows = v; }
    public void setFirst(Boolean v) { this.first = v; }
    public void setLast(Boolean v) { this.last = v; }
}
