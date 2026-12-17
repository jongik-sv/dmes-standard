package com.dongkuk.dmes.mdm.dma.support;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

/**
 * 인코딩 입력 형식 — term-embedding.md §2(결정 7, 2026-12-17): {@code "{표기} ({영문명})"}. 정의는 넣지 않는다.
 * 값은 strip 하고, 영문명이 비면 {@code " ({영문명})"} 를 뺀다. 저장 벡터와 추천 질의가 같은 형식을 쓴다.
 */
class TermEncodingInputTest {

    @Test
    void 표기와_영문명이_모두_있으면_표기_괄호_영문명() {
        assertEquals("실평량 (ActualWeightAmount)", TermWriter.buildEncodingInput(" 실평량 ", " ActualWeightAmount "));
    }

    @Test
    void 영문명이_비면_표기만() {
        assertEquals("반제품", TermWriter.buildEncodingInput("반제품", " "));
        assertEquals("반제품", TermWriter.buildEncodingInput("반제품", ""));
        assertEquals("코일", TermWriter.buildEncodingInput("코일", null));
    }
}
