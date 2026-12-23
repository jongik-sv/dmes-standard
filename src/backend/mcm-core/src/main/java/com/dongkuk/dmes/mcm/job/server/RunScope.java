package com.dongkuk.dmes.mcm.job.server;

import com.dongkuk.dmes.cactus.security.context.UserContextHolder;
import com.dongkuk.dmes.cactus.security.context.UserInfo;
import com.dongkuk.oasis.logger.MDCTemplate;
import java.util.List;
import java.util.function.Supplier;
import org.slf4j.MDC;

/**
 * 요청 없이 도는 실행의 사용자와 로그 태그. mcm-core 는 cactus·oasis 를 직접 쓰지 않고 {@code mcm.job} 만 예외라(McmCoreArchitectureTest)
 * AI 예약({@code mcm.ai.agent})은 이 클래스를 거친다.
 */
public final class RunScope {

    private RunScope() {}

    /** 이 사용자로 실행한다. 끝나면(예외여도) 사용자를 지운다 — 작업자 스레드는 다음 실행에 다시 쓰인다. */
    public static <T> T asUser(String userId, Supplier<T> work) {
        UserContextHolder.set(new UserInfo(userId, userId, null, List.of()));
        try {
            return work.get();
        } finally {
            UserContextHolder.clear();
        }
    }

    /** 새 서비스 태그로 실행한다 — 로그 분석에서 실행 하나를 따로 찾게 한다. */
    public static void logged(String serviceId, String runId, Runnable work) {
        new MDCTemplate() {
            @Override
            public void process() {
                MDC.put("serviceId", serviceId);
                MDC.put("runId", runId);
                work.run();
            }
        }.mdc(null);
    }
}
