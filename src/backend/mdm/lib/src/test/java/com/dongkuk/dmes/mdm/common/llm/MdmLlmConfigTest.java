package com.dongkuk.dmes.mdm.common.llm;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

/** mdm LLM 창구 설정(설계 §9.1) — 실제 서버는 부르지 않는다. */
class MdmLlmConfigTest {

    @Test
    void 꺼져_있으면_꺼진_창구() {
        MdmLlm llm = MdmLlmConfig.create(new MdmLlmProperties());
        assertFalse(llm.enabled());
        assertNull(llm.model());
        assertThrows(IllegalStateException.class, () -> llm.complete("s", "u"));
    }

    @Test
    void 켜도_주소나_모델이_비면_꺼진_창구() {
        MdmLlmProperties p = props();
        p.setModel(" ");
        assertFalse(MdmLlmConfig.create(p).enabled());
        MdmLlmProperties q = props();
        q.setBaseUrl("");
        assertFalse(MdmLlmConfig.create(q).enabled());
    }

    @Test
    void 켜고_주소_모델이_있으면_켜진_창구() {
        MdmLlmProperties p = props();
        p.setBatchSize(0);
        MdmLlm llm = MdmLlmConfig.create(p);
        assertTrue(llm.enabled());
        assertEquals("m1", llm.model());
        assertEquals(5, llm.batchSize(), "0 이하면 5");
        assertTrue(llm.noThinking());
    }

    @Test
    void 기본값과_키_숨김() {
        MdmLlmProperties p = new MdmLlmProperties();
        assertEquals(120, p.getTimeoutSec());
        assertEquals(2048, p.getMaxTokens());
        assertEquals(5, p.getBatchSize());
        p.setApiKey("secret-value");
        assertFalse(p.toString().contains("secret-value"));
    }

    private static MdmLlmProperties props() {
        MdmLlmProperties p = new MdmLlmProperties();
        p.setEnabled(true);
        p.setBaseUrl("http://127.0.0.1:9/v1");
        p.setModel("m1");
        return p;
    }
}
