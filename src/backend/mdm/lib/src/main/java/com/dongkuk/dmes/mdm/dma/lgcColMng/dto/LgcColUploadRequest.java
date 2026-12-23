package com.dongkuk.dmes.mdm.dma.lgcColMng.dto;

import java.util.List;
import java.util.Map;

/**
 * {@code lgcColMng} action={@code upload}·{@code uploadType} 요청 — 브라우저가 읽은 시트 행을 묶음으로 나눠 보낸다(설계 §13).
 *
 * <p>첫 묶음은 {@code loadId} 를 비우고 보낸다. 응답의 {@code loadId} 를 다음 묶음에 그대로 싣는다. 마지막 묶음은 {@code last=true}.
 * 행은 머리 줄 이름을 키로 한 객체다(대소문자·앞뒤 빈칸 무시).
 */
public class LgcColUploadRequest {

    private Long loadId;
    private String fileName;
    /** 시트 머리 줄. 비면 행 키 전체로 머리 줄을 판단한다(XV-001). */
    private List<String> headers;
    private List<Map<String, Object>> rows;
    private Boolean last;
    /** upload 만 — 원천 시스템 이름(ERP 등, 10자까지). 비면 이미 올라온 같은 OWNER 의 값, 그것도 없으면 OWNER 로 정한다(2026-12-22). */
    private String srcSys;
    /** uploadType 만 — 타입 출처 {@code WIKI}·{@code DB}·{@code MANUAL}. 비면 {@code DB}. 행에 {@code TYPE_SRC} 가 있으면 그 값이 이긴다. */
    private String typeSrc;

    public Long getLoadId() { return loadId; }
    public String getFileName() { return fileName; }
    public List<String> getHeaders() { return headers; }
    public List<Map<String, Object>> getRows() { return rows; }
    public Boolean getLast() { return last; }
    public String getSrcSys() { return srcSys; }
    public String getTypeSrc() { return typeSrc; }

    public void setLoadId(Long v) { this.loadId = v; }
    public void setFileName(String v) { this.fileName = v; }
    public void setHeaders(List<String> v) { this.headers = v; }
    public void setRows(List<Map<String, Object>> v) { this.rows = v; }
    public void setLast(Boolean v) { this.last = v; }
    public void setSrcSys(String v) { this.srcSys = v; }
    public void setTypeSrc(String v) { this.typeSrc = v; }
}
