package com.dongkuk.dmes.mcm.help.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class HelpPartsTest {

    private static final String REF = "jobSchedMng#작업-만들기";

    @Test
    void 상한_이하면_한_조각() {
        assertThat(HelpParts.split("가".repeat(2000), REF, 2000)).containsExactly("가".repeat(2000));
    }

    @Test
    void 줄_단위로_나누고_모든_조각이_상한_이하다() {
        String text = IntStream.range(0, 300).mapToObj(i -> i + " 줄입니다 " + "가".repeat(i % 40)).collect(Collectors.joining("\n"));
        List<String> parts = HelpParts.split(text, REF, 2000);
        assertThat(parts.size()).isGreaterThan(2);
        StringBuilder back = new StringBuilder();
        for (int i = 0; i < parts.size(); i++) {
            assertThat(parts.get(i).length()).isLessThanOrEqualTo(2000);
            boolean last = i == parts.size() - 1;
            String pointer = "\n이어서: " + REF + "~" + (i + 2);
            if (last) assertThat(parts.get(i)).doesNotContain("이어서:");
            else assertThat(parts.get(i)).endsWith(pointer);
            back.append(last ? parts.get(i) : parts.get(i).substring(0, parts.get(i).length() - pointer.length()) + "\n");
        }
        assertThat(back.toString()).isEqualTo(text);
    }

    @Test
    void 긴_한_줄은_글자_수로_자르고_짝_글자를_가르지_않는다() {
        String text = "😀".repeat(2500);
        List<String> parts = HelpParts.split(text, "a#b", 2000);
        String back = parts.stream().map(p -> p.contains("\n") ? p.substring(0, p.indexOf('\n')) : p).collect(Collectors.joining());
        assertThat(back).isEqualTo(text);
        assertThat(parts).allSatisfy(p -> {
            assertThat(p.length()).isLessThanOrEqualTo(2000);
            assertThat(Character.isHighSurrogate(p.charAt(0)) || p.charAt(0) == '이').isTrue();
        });
    }

    @Test
    void 카드는_줄에서_자르고_주소를_남긴다() {
        String clipped = HelpParts.clip("- 줄\n".repeat(400), "a/it.gen", 1000);
        assertThat(clipped.length()).isLessThanOrEqualTo(1000);
        assertThat(clipped).endsWith("- 줄\n이어서: a/it.gen");
    }
}
