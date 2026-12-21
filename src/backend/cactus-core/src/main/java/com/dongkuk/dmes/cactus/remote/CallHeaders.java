package com.dongkuk.dmes.cactus.remote;

import com.dongkuk.oasis.TraceConstants;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.MDC;

/**
 * MES 내부 BE 간 HTTP 호출의 공통 헤더 (2026-12-15, docs/guide/adr/0004).
 *
 * <p>보내는 쪽은 {@link #system(String)}·{@link #trace()} 로 헤더를 만들고, 받는 쪽은 {@code TxIdFilter} 가 {@link #safeTag}·{@link #safeText}·
 * {@link #safeDepth} 로 형식을 검사해 MDC 에 넣는다. 받는 쪽 검사는 인증 필터보다 먼저 돌기 때문에 추적 헤더는 로그와 호출 깊이 제한에만 쓰고
 * 권한·감사 사용자 판정에는 쓰지 않는다.
 */
public final class CallHeaders {

    /** 모듈 간 공유 키. */
    public static final String CLIENT_KEY = "X-Client-Key";
    /** 호출 주체. BE 간 호출은 {@code system:{모듈}}. */
    public static final String AUTH_USER = "X-Authenticated-User";
    /** 호출 주체 역할. BE 간 호출은 {@value #SYSTEM_ROLE}. */
    public static final String AUTH_ROLE = "X-Authenticated-Role";
    /** 호출 모듈의 txId. 대상 모듈은 자기 txId 를 새로 만들고 이 값은 parentTxId 로 로그에 남긴다. */
    public static final String TX_ID = "X-Tx-Id";
    /** 호출 모듈의 로그 태그(예: IJ4G). 대상 모듈은 뒤에 자기 태그를 붙인다(IJ4G:K9P2). */
    public static final String SERVICE_TAG = "X-Service-Tag";
    /** 호출 깊이. 화면 요청은 0, 다른 BE 를 거칠 때마다 1씩 는다. */
    public static final String CALL_DEPTH = "X-Call-Depth";
    /** 호출한 모듈과 서비스(예: mpp:orderPlan). 로그에만 쓴다. */
    public static final String CALLER = "X-Caller";
    /** 화면에서 요청한 원 사용자. 로그에만 쓴다(감사 컬럼은 {@link #AUTH_USER} 기준). */
    public static final String ORIGIN_USER = "X-Origin-User";

    public static final String SYSTEM_ROLE = "SYSTEM";

    /** 받는 쪽 MDC 키. */
    public static final String MDC_PARENT_TX_ID = "parentTxId";
    public static final String MDC_CALL_DEPTH = "callDepth";
    public static final String MDC_CALLER = "caller";
    public static final String MDC_ORIGIN_USER = "originUser";

    /** analog 의 serviceTag 추출식({@code [\w:]+})에 맞는 글자만 받는다. */
    private static final Pattern TAG = Pattern.compile("[A-Za-z0-9]{1,16}(:[A-Za-z0-9]{1,16}){0,15}");
    private static final Pattern TEXT = Pattern.compile("[A-Za-z0-9_.:@^\\-]{1,120}");
    private static final Pattern DEPTH = Pattern.compile("[0-9]{1,3}");
    /**
     * 주고받는 태그 길이 제한. 받은 태그 뒤에 요청 태그(5자)와 예약 작업 실행 태그(5자)가 더 붙어 {@code TB_MCM_JOB_RUN.SERVICE_TAG}(40자)에
     * 저장되므로 30자까지만 넘긴다.
     */
    static final int MAX_TAG_LENGTH = 30;

    private CallHeaders() {
    }

    /** 호출 주체({@code system:{module}}·{@value #SYSTEM_ROLE}). */
    public static Map<String, String> system(String module) {
        Map<String, String> h = new LinkedHashMap<>();
        h.put(AUTH_USER, principal(module));
        h.put(AUTH_ROLE, SYSTEM_ROLE);
        return h;
    }

    public static String principal(String module) {
        return "system:" + module;
    }

    /**
     * 지금 스레드의 로그 문맥(MDC)에서 만든 추적 헤더. txId 가 없거나 헤더에 실을 수 없는 글자면 새 UUID 를 쓴다. 로그 태그가 없는 스레드
     * (주기 점검 등)에서는 {@link #SERVICE_TAG} 를 빼고 보낸다.
     */
    public static Map<String, String> trace() {
        return trace(MDC.get("txId"));
    }

    /** {@link #trace()} 와 같고 txId 만 직접 준다(병렬 스레드에는 MDC txId 가 없어 감사 객체의 값을 쓴다). */
    public static Map<String, String> trace(String txId) {
        Map<String, String> h = new LinkedHashMap<>();
        String tx = safeText(txId);
        h.put(TX_ID, tx != null ? tx : UUID.randomUUID().toString());
        String tag = safeTag(shorten(MDC.get(TraceConstants.SERVICE_TAG)));
        if (tag != null) {
            h.put(SERVICE_TAG, tag);
        }
        return h;
    }

    /** 길면 뒤 태그부터 뺀다 — 처음 요청의 태그(맨 앞)가 남아야 전체 로그를 찾을 수 있다. */
    private static String shorten(String tag) {
        String t = tag;
        while (t != null && t.length() > MAX_TAG_LENGTH && t.indexOf(':') > 0) {
            t = t.substring(0, t.lastIndexOf(':'));
        }
        return t;
    }

    /** 형식에 맞는 로그 태그만 돌려준다. 아니면 null(받는 쪽은 새 태그를 만든다). */
    public static String safeTag(String value) {
        return value != null && value.length() <= MAX_TAG_LENGTH && TAG.matcher(value).matches() ? value : null;
    }

    /** 로그에 그대로 찍어도 되는 짧은 값만 돌려준다. 줄바꿈·공백·한글 등이 있으면 null. */
    public static String safeText(String value) {
        return value != null && TEXT.matcher(value).matches() ? value : null;
    }

    /** 호출 깊이. 없거나 숫자가 아니면 0. */
    public static int safeDepth(String value) {
        return value != null && DEPTH.matcher(value).matches() ? Integer.parseInt(value) : 0;
    }
}
