package com.dongkuk.dmes.cactus.security.permission;

import java.util.Set;

/** 사용자의 권한키를 주는 곳. 운영은 mcm({@link McmPermissionKeySource}). */
@FunctionalInterface
public interface PermissionKeySource {

    /**
     * @return 권한키({@code module/objId/action}, 소문자). 전체 권한이면 {@code "*"} 하나. 쓸 수 없는 계정이면 빈 집합
     * @throws RuntimeException 받지 못했을 때(연결 실패·시간 초과·서버 오류)
     */
    Set<String> load(String userId, String roles);
}
