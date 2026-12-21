package com.dongkuk.dmes.cactus.audit;

import com.dongkuk.oasis.audit.Audit;

/**
 * 감사 정보. OasisServiceExecutor가 요청마다 생성하여 AuditHolder에 저장한다.
 * CactusAuditListener(JPA)와 CactusMybatisAuditInterceptor(MyBatis)가
 * 이 정보를 꺼내 감사 컬럼에 세팅한다.
 *
 * @param userId    사용자 ID (UserContextHolder에서)
 * @param menuId    메뉴(화면) ID (CactusRequest.meta.menuId에서) — DB C/U_PGM_ID
 * @param serviceId 서비스 ID (OasisServiceExecutor 파라미터에서) — DB C/U_SVC_ID
 * @param txId      이 요청의 txId. 다른 BE 를 부를 때 넘긴다(DB 에는 쓰지 않는다). 모르면 null
 * @param callDepth BE 간 호출 깊이. 화면 요청·예약 작업은 0
 * @param originUser 처음 화면에서 요청한 사용자. 다른 BE 를 거쳐도 바뀌지 않는다. 로그에만 쓴다. 모르면 null
 */
public record CactusAudit(String userId, String menuId, String serviceId, String txId, int callDepth,
                          String originUser) implements Audit {

    /** txId·호출 깊이 없이 만든다. */
    public CactusAudit(String userId, String menuId, String serviceId) {
        this(userId, menuId, serviceId, null, 0, userId);
    }
}
