package com.dongkuk.dmes.mdm.dma.termMng.service;

import com.dongkuk.dmes.mdm.dma.termMng.dto.ReencodeBatchRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * 기동 직후 재인코딩 — 지금 모델로 만들지 않은 용어 벡터를 뒤에서 다시 만든다({@code mdm.embedding.reencode-on-start}, 기본 꺼짐).
 *
 * <p>모델(KURE-v1 ↔ KURE-v3)을 바꿔 켜면 저장된 벡터가 모두 옛 모델 것이라 의미 추천이 빈 목록이 된다. 사람이 용어 관리
 * [재인코딩 배치 실행] 을 누르지 않아도 되게 같은 배치({@link TermMngService#reencodeBatch})를 돈다. 로컬 {@code be-run.sh} 가 켠다.
 * 바꿀 행이 없으면 바로 끝난다.
 *
 * <p>같은 DB 를 쓰는 서버들이 서로 다른 모델로 이 값을 켜면 나중에 켠 쪽이 벡터를 자기 모델로 바꾼다. 그래서 운영 기본은 끈다.
 */
@Component
@ConditionalOnProperty(name = "mdm.embedding.reencode-on-start", havingValue = "true")
public class TermReencodeOnStart {

    private static final Logger log = LoggerFactory.getLogger(TermReencodeOnStart.class);
    private static final int CHUNK = 100;

    private final TermMngService service;

    public TermReencodeOnStart(TermMngService service) {
        this.service = service;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void onApplicationReady() {
        Thread t = new Thread(this::run, "term-reencode-on-start");
        t.setDaemon(true);
        t.start();
    }

    /** 남은 것이 없을 때까지 돈다. 한 묶음에서 한 건도 못 바꾸면 멈춘다(끝없이 돌지 않게). 실패해도 서버는 그대로 둔다. */
    void run() {
        long start = System.nanoTime();
        int total = 0;
        try {
            ReencodeBatchRequest request = new ReencodeBatchRequest();
            request.setChunkSize(CHUNK);
            while (true) {
                var result = service.reencodeBatch(request);
                int processed = result.get("processed") instanceof Number n ? n.intValue() : 0;
                total += processed;
                if (Boolean.TRUE.equals(result.get("done")) || processed == 0) {
                    break;
                }
            }
            if (total > 0) {
                log.info("[termReencodeOnStart] 지금 모델로 용어 {}건을 다시 계산했다({}초)", total, (System.nanoTime() - start) / 1_000_000_000L);
            }
        } catch (RuntimeException e) {
            log.warn("[termReencodeOnStart] {}건 뒤에 멈췄다 — 용어 관리 [재인코딩 배치 실행] 으로 이어 할 수 있다", total, e);
        }
    }
}
