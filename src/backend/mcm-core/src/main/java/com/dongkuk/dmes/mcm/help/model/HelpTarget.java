package com.dongkuk.dmes.mcm.help.model;

/** 주소로 찾은 것. section 이 null 이면 문서 전체, part 는 1부터. */
public record HelpTarget(HelpFolder folder, HelpDocument doc, HelpSection section, int part) {

    /** 조각 번호를 뺀 정식 주소. */
    public String ref() {
        return section == null ? doc.ref() : doc.ref() + "#" + section.slug();
    }
}
