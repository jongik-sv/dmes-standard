package com.dongkuk.dmes.cactus.remote;

import java.util.List;
import java.util.Map;

/**
 * 다른 BE 서비스의 성공 응답.
 *
 * @param txId  대상 모듈의 txId
 * @param data  단일 값 결과
 * @param grids 목록 결과
 */
public record RemoteResult(String txId, Map<String, Object> data, Map<String, List<Map<String, Object>>> grids) {
}
