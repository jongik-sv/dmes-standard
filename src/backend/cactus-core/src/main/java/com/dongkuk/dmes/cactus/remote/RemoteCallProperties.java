package com.dongkuk.dmes.cactus.remote;

import com.dongkuk.dmes.cactus.oasis.CactusRequestConverter;
import com.dongkuk.oasis.exceptions.PropertyException;
import com.dongkuk.oasis.model.MultiInstanceType;
import com.dongkuk.oasis.model.Property;
import com.dongkuk.oasis.model.activity.SubServiceCallTask;
import java.time.Duration;
import java.util.Locale;
import java.util.Set;

/**
 * callActivity 에 적는 원격 호출 속성과 그 검사. 지금은 동기 조회만 된다 — 비동기({@code wait=false})와 실적 처리({@code mode=write})는
 * 인증·재전송 결정 뒤에 만든다(ADR 0004). 조용히 조회로 실행되지 않게 적으면 오류를 낸다.
 *
 * @param module  대상 모듈(소문자)
 * @param action  대상 action
 * @param timeout 응답 대기 시간. 없으면 null
 */
record RemoteCallProperties(String module, String action, Duration timeout) {

    static final String MODULE = "module";
    static final String ACTION = CactusRequestConverter.ACTION_KEY;
    static final String TIMEOUT = "timeout";
    static final String WAIT = "wait";
    static final String MODE = "mode";
    static final String CANCEL_ACTION = "cancelAction";
    static final Set<String> NAMES = Set.of(MODULE, ACTION, TIMEOUT, WAIT, MODE, CANCEL_ACTION);

    /** 병렬 게이트웨이가 50초에 기다리기를 그만둔다({@code CactusServiceStarterFactory}). 원격 호출이 그보다 먼저 끝나야 한다. */
    static final int MAX_TIMEOUT_SECONDS = 45;

    static RemoteCallProperties of(SubServiceCallTask task) {
        String module = value(task, MODULE);
        if (module == null || !module.matches("[A-Za-z][A-Za-z0-9]{0,19}")) {
            throw error(task, "module 값이 잘못됐습니다: " + module);
        }
        String action = value(task, ACTION);
        if (action == null) {
            throw error(task, "module 을 쓰면 action 이 필요합니다");
        }
        String wait = value(task, WAIT);
        if (wait != null && !"true".equalsIgnoreCase(wait)) {
            throw error(task, "비동기 호출(wait=" + wait + ")은 아직 지원하지 않습니다");
        }
        String mode = value(task, MODE);
        if ((mode != null && !"read".equalsIgnoreCase(mode)) || value(task, CANCEL_ACTION) != null) {
            throw error(task, "동기 실적 처리(mode=write, cancelAction)는 아직 지원하지 않습니다. 조회(mode=read)만 됩니다");
        }
        if (task.multiInstanceType() == MultiInstanceType.PARALLEL_MULTI_INSTANCE) {
            throw error(task, "병렬 반복에서는 다른 모듈을 부를 수 없습니다. 실패한 항목이 오류 없이 빠지므로 순차 반복을 씁니다");
        }
        return new RemoteCallProperties(module.toLowerCase(Locale.ROOT), action, timeout(task));
    }

    private static Duration timeout(SubServiceCallTask task) {
        String text = value(task, TIMEOUT);
        if (text == null) {
            return null;
        }
        if (!text.matches("[0-9]{1,3}") || Integer.parseInt(text) < 1 || Integer.parseInt(text) > MAX_TIMEOUT_SECONDS) {
            throw error(task, "timeout 은 1-" + MAX_TIMEOUT_SECONDS + " 초여야 합니다: " + text);
        }
        return Duration.ofSeconds(Integer.parseInt(text));
    }

    private static String value(SubServiceCallTask task, String name) {
        Property property = task.getProperty(name);
        return property == null || property.getValue() == null || property.getValue().isBlank() ? null : property.getValue().trim();
    }

    private static PropertyException error(SubServiceCallTask task, String message) {
        return new PropertyException(String.format("callActivity [%s](%s): %s", task.getId(), task.getName(), message));
    }
}
