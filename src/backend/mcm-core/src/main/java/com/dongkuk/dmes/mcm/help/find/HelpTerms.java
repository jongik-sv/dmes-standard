package com.dongkuk.dmes.mcm.help.find;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** 찾기 글자 다듬기 — NFC·소문자, 글자·숫자·{@code _} 만 남긴다. */
final class HelpTerms {

    /** 어느 문서에나 있어 구별에 쓰지 못하는 말. */
    private static final Set<String> STOP = Set.of("어떻게", "어떡해", "어디", "어디서", "어디에", "어디에서", "무엇", "무엇을", "무슨", "뭐", "뭘", "왜",
            "언제", "누가", "어떤", "방법", "방법은", "방법을", "방법이", "알려줘", "알려주세요", "하려면", "하나요", "되나요", "있나요", "있어", "있어요",
            "싶어", "싶어요", "싶은데", "해줘", "해주세요", "하고", "하는", "합니다", "입니다", "인가요", "주세요", "그리고", "그럼", "보기", "하기", "다시", "한", "두", "이거", "그거",
            "수", "것", "할", "때", "그", "이", "저", "좀", "안", "못", "더", "내", "나", "중", "등", "및");
    /** 한 글자 낱말 뒤에서 떼는 조사. */
    private static final String PARTICLES = "을를은는이가에의로와과도만";

    private HelpTerms() {}

    static String normalize(String s) {
        return Normalizer.normalize(s, Normalizer.Form.NFC).toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}_]", "");
    }

    /** 묻는 말을 띄어쓰기로 나눈 낱말들(겹치는 것·쓸모없는 말 제외). */
    static List<String> of(String q) {
        Set<String> out = new LinkedHashSet<>();
        for (String raw : q.split("[\\s\\p{Z}]+")) {
            String t = normalize(raw);
            if (!t.isEmpty() && !STOP.contains(t)) out.add(t);
        }
        return new ArrayList<>(out);
    }

    /**
     * 낱말이 글에 맞은 정도 0~1. 들어 있으면 1, 아니면 두 글자씩 겹치는 비율의 절반(조사가 붙은 낱말).
     * 한 글자 낱말은 글의 낱말 하나와 똑같을 때만 맞은 것으로 본다.
     */
    static double match(String term, String text) {
        if (term.length() == 1) return hasWord(text, term) ? 1 : 0;
        String target = normalize(text);
        if (target.contains(term)) return 1;
        if (term.length() == 2) {
            return PARTICLES.indexOf(term.charAt(1)) >= 0 && hasWord(text, term.substring(0, 1)) ? 0.5 : 0;
        }
        int hit = 0;
        for (int i = 0; i + 2 <= term.length(); i++) {
            if (target.contains(term.substring(i, i + 2))) hit++;
        }
        double ratio = (double) hit / (term.length() - 1);
        // 조사는 뒤에 붙는다 — 앞 두 글자가 안 맞고 겹침도 적으면 어미(「에서」「하는」)만 우연히 맞은 것이다.
        boolean stem = target.contains(term.substring(0, 2));
        return stem || ratio >= 0.5 ? ratio / 2 : 0;
    }

    private static boolean hasWord(String text, String word) {
        for (String raw : text.split("[\\s\\p{Z}]+")) {
            if (normalize(raw).equals(word)) return true;
        }
        return false;
    }
}
