package com.dongkuk.dmes.mcm.help.model;

import java.util.List;

/**
 * 도움말 문서 하나(md 파일 하나, 카드 제외).
 *
 * @param doc       확장자를 뺀 파일 이름({@code user}, {@code user-operator}, {@code it}, {@code it.gen} …)
 * @param ref       정식 주소({@code ruleEdit}, {@code ruleEdit/user-operator}, {@code jobSchedMng/it})
 * @param questions 시험 질문 문구
 * @param body      머리 정보와 생성 표시 줄을 뺀 글
 */
public record HelpDocument(HelpAudience audience, String doc, String ref, String name, String desc, List<String> keywords,
                           List<String> terms, List<String> questions, String body, List<HelpSection> sections) {

    private static final String GEN_SUFFIX = " — 소스·서비스·권한";
    private static final String GEN_DESC = "자동으로 찾은 화면 소스·서비스·테이블·허용 동작입니다";

    /** 자동 생성 문서({@code it.gen.md})인가. */
    public boolean generated() {
        return doc.endsWith(".gen");
    }

    /** 자동 생성 문서에 화면 이름을 붙인다. 생성 문서끼리 같은 말이라 찾기는 {@link #searchName()} 만 본다. */
    public HelpDocument generatedFor(String screenName) {
        return new HelpDocument(audience, doc, ref, screenName + GEN_SUFFIX, GEN_DESC, keywords, terms, questions, body, sections);
    }

    public String searchName() {
        return generated() && name.endsWith(GEN_SUFFIX) ? name.substring(0, name.length() - GEN_SUFFIX.length()) : name;
    }

    public String searchDesc() {
        return generated() ? "" : desc;
    }

    public HelpSection section(String slug) {
        for (HelpSection s : sections) {
            if (s.slug().equals(slug)) return s;
        }
        return null;
    }
}
