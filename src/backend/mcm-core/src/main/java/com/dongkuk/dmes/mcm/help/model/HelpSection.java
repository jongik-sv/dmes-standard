package com.dongkuk.dmes.mcm.help.model;

/** 절 하나. text = 제목 줄부터 같은 레벨 이상의 다음 제목 앞까지(아래 절 포함). 「개요」는 첫 제목 앞의 글. */
public record HelpSection(String title, String slug, int level, String text) {

    /** 화면에 보일 제목 — 링크 주소와 백틱·굵게 표시를 뺀다(생성기 plainTitle 과 같음). */
    public String plainTitle() {
        return title.replaceAll("\\[([^\\]]*)\\]\\([^)]*\\)", "$1").replaceAll("`|\\*\\*", "").strip();
    }
}
