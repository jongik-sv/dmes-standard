package com.dongkuk.dmes.cactus.remote;

import java.time.Duration;
import java.util.List;
import java.util.Map;

/**
 * 다른 BE 서비스 호출 한 건.
 *
 * @param module        대상 모듈(예: mdm)
 * @param service       대상 BPMN 서비스 ID
 * @param action        대상 action. URL 경로로만 보낸다
 * @param params        단일 값(요청 {@code params})
 * @param grids         행 목록(요청 {@code grids})
 * @param menuId        화면(메뉴) ID. 없으면 null
 * @param callerService 호출한 서비스 ID(로그용). 없으면 null
 * @param originUser    화면에서 요청한 원 사용자(로그용). 없으면 null
 * @param txId          호출 모듈의 txId. 없으면 null
 * @param depth         대상 모듈이 받을 호출 깊이
 * @param timeout       응답 대기 시간. null 이면 기본값
 */
public record RemoteCall(String module, String service, String action,
                         Map<String, Object> params, Map<String, List<Map<String, Object>>> grids,
                         String menuId, String callerService, String originUser, String txId, int depth,
                         Duration timeout) {
}
