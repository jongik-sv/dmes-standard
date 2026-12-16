package com.dongkuk.dmes.cactus.remote;

import com.dongkuk.dmes.cactus.common.BusinessException;
import com.dongkuk.dmes.cactus.common.ErrorCode;
import com.dongkuk.dmes.cactus.common.ResponseCodeAware;
import com.dongkuk.dmes.cactus.web.response.ErrorDetail;
import java.util.List;

/**
 * 다른 BE 서비스가 오류로 응답했다. 대상 모듈의 오류 코드·문구·상세를 그대로 싣고 있어 화면에는 로컬 호출과 같은 오류가 나간다
 * ({@code CactusResponseConverter} 가 {@link ResponseCodeAware} 를 먼저 본다).
 *
 * <p>대상 모듈의 예외 클래스는 전달되지 않는다. BPMN Error Boundary Event 로 잡으려면 이 클래스(연결 실패·시간 초과만 나누려면 하위 클래스)를
 * 지정한다.
 */
public class RemoteServiceException extends BusinessException implements ResponseCodeAware {

    private final String responseCode;

    public RemoteServiceException(String responseCode, String message, List<ErrorDetail> errors) {
        super(ErrorCode.SERVICE_EXECUTION_ERROR, message, errors);
        this.responseCode = responseCode;
    }

    @Override
    public String responseCode() {
        return responseCode;
    }
}
