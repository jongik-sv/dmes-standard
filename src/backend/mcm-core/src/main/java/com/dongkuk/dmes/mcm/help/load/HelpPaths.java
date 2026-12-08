package com.dongkuk.dmes.mcm.help.load;

import java.util.regex.Pattern;

/** 읽는 파일의 자리 — {@code screen/{모듈}/{OBJECT_ID}}·{@code widget/{유형}}·{@code flow/{업무}} 의 user·it·gen 문서. */
final class HelpPaths {

    static final String FOLDER = "(?:screen/([^/]+)/([^/]+)|widget/([^/]+)|flow/([^/]+))";
    static final String FILE = "(user(?:-[^/.]+)?|it(?:-[^/.]+)?|ai\\.gen|it\\.gen)\\.md";
    static final Pattern DOC = Pattern.compile(FOLDER + "/" + FILE);
    /** 담당자 원문 — help/ 바로 아래(「기본」·모듈별 담당자). */
    static final String CONTACTS = "contacts.md";
    /** 클래스패스 주소 끝에서 help/ 아래 경로를 뽑는다. */
    static final Pattern DOC_URL = Pattern.compile(".*/help/(" + FOLDER + "/" + FILE + "|contacts\\.md)");

    /** 읽을 파일인가(help/ 기준 경로). */
    static boolean wanted(String path) {
        return CONTACTS.equals(path) || DOC.matcher(path).matches();
    }

    private HelpPaths() {}
}
