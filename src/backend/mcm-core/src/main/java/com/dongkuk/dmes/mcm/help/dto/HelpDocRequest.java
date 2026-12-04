package com.dongkuk.dmes.mcm.help.dto;

/**
 * helpDoc read·readIt 공용 요청(params, 설계 2026-12-04-help-docs §5). 사용자는 늘 인증 컨텍스트(요청에 userId 를 받지 않는다).
 * kind = index·find·card·section·doc. find 는 q, card·section·doc 은 ref 를 쓴다.
 */
public class HelpDocRequest {

    private String kind;
    private String ref;
    private String q;

    public HelpDocRequest() {}

    public String getKind() { return kind; }
    public void setKind(String kind) { this.kind = kind; }
    public String getRef() { return ref; }
    public void setRef(String ref) { this.ref = ref; }
    public String getQ() { return q; }
    public void setQ(String q) { this.q = q; }
}
