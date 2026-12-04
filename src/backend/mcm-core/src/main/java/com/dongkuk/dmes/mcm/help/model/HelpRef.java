package com.dongkuk.dmes.mcm.help.model;

import java.text.Normalizer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 주소 글자 나누기 — {@code <base>[/<doc>][#<slug>][~<n>]}. path 는 base 와 doc 을 나누기 전 글자. */
record HelpRef(String path, String slug, int part) {

    private static final Pattern SHAPE = Pattern.compile("([^#~]+)(?:#([^#~]+))?(?:~([1-9]\\d{0,3}))?");

    /** 모양이 틀리면 null. */
    static HelpRef parse(String ref) {
        Matcher m = SHAPE.matcher(Normalizer.normalize(ref.trim(), Normalizer.Form.NFC));
        if (!m.matches()) return null;
        return new HelpRef(m.group(1), m.group(2), m.group(3) == null ? 1 : Integer.parseInt(m.group(3)));
    }
}
