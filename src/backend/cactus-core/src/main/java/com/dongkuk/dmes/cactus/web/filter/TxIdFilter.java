package com.dongkuk.dmes.cactus.web.filter;

import com.dongkuk.dmes.cactus.remote.CallHeaders;
import com.dongkuk.oasis.logger.MDCTemplate;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.MDC;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;

/**
 * 요청 진입 시 OASIS MDCTemplate으로 service_tag와 임시 txId를 MDC에 설정한다.
 *
 * <p>OASIS MDCTemplate이 설정하는 값:
 * <ul>
 *   <li>{@code service_tag}: 랜덤 4자리 — OASIS 서브서비스 호출 시 자동 체이닝
 *       (예: "a7f3" → "a7f3:x2b1" → "a7f3:x2b1:k9m2")</li>
 * </ul>
 *
 * <p>이 필터가 추가로 설정하는 값:
 * <ul>
 *   <li>{@code txId}: 임시 UUID 8자리 — OasisServiceExecutor에서 정식 txId로 교체됨</li>
 * </ul>
 *
 * <p>다른 BE 가 부른 요청이면({@link CallHeaders}) 호출 모듈의 로그 태그 뒤에 자기 태그를 붙이고("a7f3" → "a7f3:x2b1"), 호출 모듈의 txId·
 * 호출 깊이·호출 서비스·원 사용자를 MDC 에 둔다. 인증 전에 도는 필터라 형식이 맞는 값만 받고 로그·호출 깊이 제한에만 쓴다.
 *
 * <p>요청 완료 시 MDCTemplate.finally에서 MDC 전체를 클리어한다.
 *
 * <p>등록 위치: cactus {@code CactusWebSecurityAutoConfiguration#txIdFilterRegistration} 이
 * 보안 필터 체인(FilterChainProxy) 바깥의 servlet 필터로 등록한다
 * ({@code Ordered.HIGHEST_PRECEDENCE + 10}). 각 모듈 SecurityConfig 는 이 필터를
 * SecurityFilterChain 에 추가하지 않는다. FilterChainProxy 가 체인 시작 전에 남기는
 * "Securing ..." 로그에도 service_tag 가 붙게 하기 위해서다.
 */
public class TxIdFilter extends OncePerRequestFilter {

    /** MDC에 저장할 트랜잭션 ID 키 */
    static final String TX_ID_KEY = "txId";

    /**
     * OASIS MDCTemplate으로 전체 요청을 감싸서 service_tag를 설정하고,
     * 내부에서 임시 txId를 MDC에 추가한다.
     */
    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {

        new MDCTemplate() {
            @Override
            public void process() {
                MDC.put(TX_ID_KEY, UUID.randomUUID().toString().substring(0, 8));
                putIfPresent(CallHeaders.MDC_PARENT_TX_ID, CallHeaders.safeText(request.getHeader(CallHeaders.TX_ID)));
                putIfPresent(CallHeaders.MDC_CALLER, CallHeaders.safeText(request.getHeader(CallHeaders.CALLER)));
                putIfPresent(CallHeaders.MDC_ORIGIN_USER, CallHeaders.safeText(request.getHeader(CallHeaders.ORIGIN_USER)));
                int depth = CallHeaders.safeDepth(request.getHeader(CallHeaders.CALL_DEPTH));
                if (depth > 0) {
                    MDC.put(CallHeaders.MDC_CALL_DEPTH, String.valueOf(depth));
                }
                try {
                    filterChain.doFilter(request, response);
                } catch (ServletException | IOException e) {
                    throw new RuntimeException(e);
                }
            }
        }.mdc(CallHeaders.safeTag(request.getHeader(CallHeaders.SERVICE_TAG)));
    }

    private static void putIfPresent(String key, String value) {
        if (value != null) {
            MDC.put(key, value);
        }
    }
}
