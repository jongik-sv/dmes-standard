package com.dongkuk.dmes.mcm.common.code;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * 마스터 코드 칸 저장 검사(2026-12-14). 빈 값은 검사하지 않는다. 없는 값은 {@link ErrorCode#INVALID_VALUE} 로 거절한다.
 * 확인할 수 없으면(포트가 없거나 조회가 던짐) 저장하지 않는다 — 장애를 「올바른 값」이나 「없는 값」으로 보지 않는다.
 */
public final class MasterCodeCheck {

    /** MDM 을 받을 수 없거나 포트가 연결되지 않았을 때 사용자 문구. 원인은 서버 로그에만 남긴다. */
    public static final String MSG_UNAVAILABLE = "마스터 코드를 확인할 수 없어 저장하지 않았습니다. 잠시 뒤 다시 시도하세요";

    private static final Logger LOG = LoggerFactory.getLogger(MasterCodeCheck.class);

    private MasterCodeCheck() {
    }

    /**
     * {@code value} 가 마스터 코드 {@code codeId} 의 항목인지 확인한다.
     *
     * @param lookup 포트 — null 이면 확인할 수 없으므로 거절한다(값이 있을 때만)
     * @param label  문구에 쓰는 칸 이름(예: 「위젯 분류」)
     * @param value  공백을 걷어 낸 값 — null 이면 검사하지 않는다
     */
    public static void require(MasterCodeLookup lookup, String codeId, String label, String value) {
        if (value == null || value.isBlank()) return;
        boolean valid;
        if (lookup == null) {
            LOG.warn("마스터 코드 확인 포트가 없음 code={}", codeId);
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, MSG_UNAVAILABLE);
        }
        try {
            valid = lookup.isValid(codeId, value);
        } catch (BusinessException e) {
            throw e;
        } catch (RuntimeException e) {
            LOG.warn("마스터 코드 확인 실패 code={} 원인={}", codeId, e.toString());
            throw new BusinessException(ErrorCode.BUSINESS_ERROR, MSG_UNAVAILABLE);
        }
        if (!valid) throw new BusinessException(ErrorCode.INVALID_VALUE, label + " 코드가 올바르지 않습니다: " + value);
    }
}
