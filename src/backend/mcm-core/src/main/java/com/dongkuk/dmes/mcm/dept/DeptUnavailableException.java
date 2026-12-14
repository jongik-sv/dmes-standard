package com.dongkuk.dmes.mcm.dept;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;

/** 부서 기준 정보(MDM 마루 코드 DEPT)를 읽을 수 없다 — MDM 장애·캐시 꺼짐. 화면에는 {@link #MESSAGE} 가 보인다. */
public class DeptUnavailableException extends BusinessException {

    public static final String MESSAGE = "부서 기준 정보(MDM 마스터코드 DEPT)를 읽을 수 없습니다. 잠시 뒤 다시 하세요.";

    public DeptUnavailableException(Throwable cause) {
        super(ErrorCode.BUSINESS_ERROR, MESSAGE);
        if (cause != null) initCause(cause);
    }
}
