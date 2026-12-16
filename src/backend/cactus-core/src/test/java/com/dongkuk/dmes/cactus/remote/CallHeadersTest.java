package com.dongkuk.dmes.cactus.remote;

import static org.assertj.core.api.Assertions.assertThat;

import com.dongkuk.oasis.TraceConstants;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;

class CallHeadersTest {

    @AfterEach
    void clear() {
        MDC.clear();
    }

    @Test
    void 로그_문맥이_없으면_새_txId_만_만든다() {
        assertThat(CallHeaders.trace()).containsOnlyKeys(CallHeaders.TX_ID);
        assertThat(CallHeaders.trace().get(CallHeaders.TX_ID)).hasSize(36);
    }

    @Test
    void 지금_txId_와_태그를_넘긴다() {
        MDC.put("txId", "hong-M1-20261215-a1b");
        MDC.put(TraceConstants.SERVICE_TAG, "IJ4G:K9P2");

        assertThat(CallHeaders.trace()).containsEntry(CallHeaders.TX_ID, "hong-M1-20261215-a1b")
                .containsEntry(CallHeaders.SERVICE_TAG, "IJ4G:K9P2");
    }

    @Test
    void 긴_태그는_처음_태그를_남기고_줄인다() {
        MDC.put(TraceConstants.SERVICE_TAG, "AAAA:BBBB:CCCC:DDDD:EEEE:FFFF:GGGG:HHHH");

        assertThat(CallHeaders.trace().get(CallHeaders.SERVICE_TAG)).isEqualTo("AAAA:BBBB:CCCC:DDDD:EEEE:FFFF");
    }

    @Test
    void 한글_사용자_ID_가_든_txId_는_헤더에_싣지_않는다() {
        MDC.put("txId", "홍길동-M1");

        assertThat(CallHeaders.trace().get(CallHeaders.TX_ID)).hasSize(36);
    }
}
