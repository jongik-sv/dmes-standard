package com.dongkuk.dmes.mdm.dma.termMng.service;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

/** 기동 직후 재인코딩 — 끝날 때까지 돌고, 못 바꾸면 멈추고, 설정을 켰을 때만 뜬다. */
class TermReencodeOnStartTest {

    private final TermMngService service = mock(TermMngService.class);

    private static Map<String, Object> result(int processed, boolean done) {
        return Map.of("enabled", true, "processed", processed, "remaining", done ? 0 : 1, "done", done);
    }

    @Test
    void 남은_것이_없을_때까지_돈다() {
        when(service.reencodeBatch(any())).thenReturn(result(100, false), result(100, false), result(40, true));
        new TermReencodeOnStart(service).run();
        verify(service, times(3)).reencodeBatch(any());
    }

    @Test
    void 한_건도_못_바꾸면_멈춘다() {
        when(service.reencodeBatch(any())).thenReturn(result(0, false));
        new TermReencodeOnStart(service).run();
        verify(service, times(1)).reencodeBatch(any());
    }

    @Test
    void 실패해도_예외를_밖으로_내지_않는다() {
        when(service.reencodeBatch(any())).thenThrow(new IllegalStateException("DB"));
        assertDoesNotThrow(() -> new TermReencodeOnStart(service).run());
    }

    @Test
    void 설정을_켰을_때만_뜬다() {
        ApplicationContextRunner runner = new ApplicationContextRunner()
                .withBean(TermMngService.class, () -> service).withUserConfiguration(TermReencodeOnStart.class);
        runner.run(c -> assertEquals(0, c.getBeansOfType(TermReencodeOnStart.class).size()));
        runner.withPropertyValues("mdm.embedding.reencode-on-start=true")
                .run(c -> assertEquals(1, c.getBeansOfType(TermReencodeOnStart.class).size()));
    }
}
