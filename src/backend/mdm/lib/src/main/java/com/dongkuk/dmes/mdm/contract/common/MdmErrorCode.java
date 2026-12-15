package com.dongkuk.dmes.mdm.contract.common;

import com.dongkuk.dmes.cactus.common.ErrorCode;

/**
 * mdm 공통 오류 코드(design.md D7). 코드 {@code MDMnnn}, 의미 HTTP 상태, 운반용 cactus {@link ErrorCode}, 기본 메시지.
 *
 * <p>던질 때는 {@code MdmErrors.of}·{@code raw}·{@code invalid} 를 거친다 — OASIS {@code meta.code} 가 {@code MDMnnn} 이 된다
 * (2026-10-05). {@code BusinessException(code.transport(), …)} 를 직접 만들면 {@code meta.code} 가 운반용 코드(E010 등)가 된다. OASIS 경로는 HTTP 상태 대신 {@code meta.code} 로 돌려주므로 httpStatus 는 의미 상태다 —
 * 표현 방식은 TSK-01-03 이 확정한다. 원천 인용 메시지(MDM001 04:305, MDM007 04:299)는 원천 문구 그대로다.
 */
public enum MdmErrorCode {

    ROW_VERSION_CONFLICT("MDM001", 409, ErrorCode.BUSINESS_ERROR, "다른 사용자가 수정했습니다. 다시 불러오세요"),
    NOT_DRAFT("MDM002", 409, ErrorCode.BUSINESS_ERROR, "DRAFT 상태에서만 할 수 있습니다"),
    NOT_DRAFT_OWNER("MDM003", 403, ErrorCode.ACCESS_DENIED, "DRAFT 소유자만 할 수 있습니다"),
    DRAFT_ALREADY_OWNED("MDM004", 409, ErrorCode.BUSINESS_ERROR, "다른 사용자가 선점한 DRAFT 입니다"),
    HANDOVER_TARGET_NOT_STEWARD("MDM005", 400, ErrorCode.INVALID_VALUE, "넘겨받는 사람은 담당자 역할이 있어야 합니다"),
    UNAPPLIED_VERSION_EXISTS("MDM006", 409, ErrorCode.BUSINESS_ERROR, "미적용 버전이 있어 새 버전을 만들 수 없습니다"),
    MULTIPLE_UNAPPLIED_VERSIONS("MDM007", 409, ErrorCode.BUSINESS_ERROR, "미적용 버전이 2개입니다. 하나를 삭제하세요"),
    APPLY_FROM_NOT_AFTER_PREVIOUS("MDM008", 400, ErrorCode.INVALID_VALUE,
            "적용 시작 일시는 직전 확정 버전의 적용 시작 일시보다 뒤여야 합니다"),
    TRANSITION_NOT_ALLOWED("MDM009", 409, ErrorCode.BUSINESS_ERROR, "허용되지 않는 상태 전이입니다"),
    CONFIRM_CHECK_FAILED("MDM010", 400, ErrorCode.BUSINESS_ERROR, "확정 검사를 통과하지 못했습니다"),
    MARU_ID_NAMESPACE_CONFLICT("MDM011", 400, ErrorCode.DUPLICATE_DATA, "마스터 코드·마스터 데이터에 같은 ID 가 있습니다"),
    RESERVED_CATEGORY("MDM012", 400, ErrorCode.BUSINESS_ERROR, "예약 카테고리 BASE 는 편집·삭제할 수 없습니다"),
    /** TSK-01-03 D3 — 확정·선점은 담당자(MDM_STEWARD) 역할만 할 수 있다. */
    STEWARD_ROLE_REQUIRED("MDM013", 403, ErrorCode.ACCESS_DENIED, "담당자 역할이 있어야 할 수 있습니다"),
    /** TSK-01-03 D3 — 확정 검사 경고가 있는데 확인(warningsAcknowledged) 없이 확정을 요청했다. */
    CONFIRM_WARNINGS_NOT_ACKNOWLEDGED("MDM014", 409, ErrorCode.BUSINESS_ERROR, "확정 검사 경고를 확인한 뒤 다시 확정하세요"),
    /** TSK-04-03 D9 — 도메인 저장 검사(거부 조건 R01~R10·보충 S01~S06)를 통과하지 못했다. 세부는 이슈 코드로 싣는다. */
    DOMAIN_SAVE_REJECTED("MDM015", 400, ErrorCode.BUSINESS_ERROR, "도메인 저장 검사를 통과하지 못했습니다"),
    /** TSK-04-04 D1 — 컬럼 저장·용어 인라인 등록은 표준 관리자(MDM_STD_ADMIN) 역할만 할 수 있다. */
    STD_ADMIN_ROLE_REQUIRED("MDM016", 403, ErrorCode.ACCESS_DENIED, "표준 관리자 역할이 있어야 할 수 있습니다"),
    /** TSK-04-04 I12 — 미등록 용어 자리({@code ***})가 남은 컬럼은 저장할 수 없다. */
    NAME_PLACEHOLDER_REMAINS("MDM017", 400, ErrorCode.INVALID_VALUE, "미등록 용어(***)가 남아 있어 저장할 수 없습니다"),
    /** TSK-04-04 I13 — 한 시스템 안 같은 필드명의 두 번째 등록. */
    SYSTEM_FIELD_ALREADY_MAPPED("MDM018", 409, ErrorCode.DUPLICATE_DATA,
            "한 시스템 안에서 필드명 하나는 컬럼 하나에만 붙일 수 있습니다"),
    /** TSK-04-04 — 같은 논리명 또는 표준 물리명의 컬럼이 이미 있다. */
    COLUMN_DUPLICATED("MDM019", 409, ErrorCode.DUPLICATE_DATA, "같은 논리명 또는 물리명의 컬럼이 이미 있습니다"),
    /** TSK-04-04 I18 — 같은 (표기, 의미 번호) 또는 영문 약어(대소문자 무시)의 용어가 이미 있다. */
    TERM_DUPLICATED("MDM020", 409, ErrorCode.DUPLICATE_DATA, "같은 표기·의미 번호 또는 영문 약어의 용어가 이미 있습니다"),
    /** TSK-04-04 — 형식·길이·존재 검사 실패. 어느 칸인지는 message 의 상세로 싣는다. */
    INVALID_INPUT("MDM021", 400, ErrorCode.INVALID_VALUE, "입력값이 올바르지 않습니다"),
    /** TSK-06-03 D5 — 코드 행 저장 검사(콤마·공백·계층·라벨 없는 attr·구간 겹침)를 통과하지 못했다. 세부는 이슈 코드로 싣는다. */
    CODE_SAVE_REJECTED("MDM022", 400, ErrorCode.BUSINESS_ERROR, "코드 저장 검사를 통과하지 못했습니다"),
    /** TSK-06-03 D5 — RELEASED 코드 행의 경미 수정 거부(EXTERNAL·RELEASED 아님·DRAFT 가 같은 키를 고침). */
    CODE_PATCH_REJECTED("MDM023", 409, ErrorCode.BUSINESS_ERROR, "경미 수정을 할 수 없습니다"),
    /** TSK-08-06 D8 — 룰 세트 저장·되살리기 검사(순서·순환·입력 출처·룰 존재)에 거부가 있다. 세부는 이슈 코드로 싣는다. */
    RULE_SET_SAVE_REJECTED("MDM024", 400, ErrorCode.BUSINESS_ERROR, "룰 세트 저장 검사를 통과하지 못했습니다"),
    /**
     * TSK-02-01 D4-1 / ADR-0002 D8-1·D8-11 — 확정 취소(미래 적용 RELEASED → DRAFT) 대상이 아니다.
     *
     * <p>적용 시각이 이미 지난 버전을 되돌리면 조회 해석이 과거로 되감기고, 배포·수신이 아직 보류 상태라 되돌림의 정합을
     * 이룰 감시점이 없다.
     */
    CONFIRM_CANCEL_NOT_ALLOWED("MDM025", 409, ErrorCode.BUSINESS_ERROR, "이미 적용된 버전은 확정 취소할 수 없습니다"),
    /**
     * 룰 세트 흐름도 2단계 P-D9(spec §9.1-9) — 원장에 저장된 룰 정의(행 셀·AST·FLOW_JSON)를 읽을 수 없다. 입력 오류(MDM021)가 아니라 저장 데이터
     * 손상이라 의미 상태는 500 이다. {@code StoredDefinitionException} 만 이 코드로 바꾼다.
     */
    STORED_DEFINITION_CORRUPT("MDM026", 500, ErrorCode.BUSINESS_ERROR, "저장된 룰 정의를 읽을 수 없습니다"),

    /**
     * MDM 메타 캐시(spec 2026-10-02-mdm-meta-cache-design §3.4 force) — 화면 삭제·재등록은 모든 모듈·인스턴스 캐시를 지우는 강제 기록이라
     * 시스템 관리자만 한다. BFF 권한(1차)과 별도로 서비스가 요청 역할을 다시 본다.
     */
    SYSADMIN_ROLE_REQUIRED("MDM027", 403, ErrorCode.ACCESS_DENIED, "시스템 관리자만 할 수 있습니다"),

    /**
     * D-144 3단계 Ruling P3-22 — 헤더 확정을 취소하면 그 헤더를 쌓은 RELEASED(현재·미래) 전문 버전이 적용 구간에서 합성되지 않는다(쌓은
     * 헤더에 그 시각 RELEASED 가 없어진다). 메타 피드가 그 전문 키 전체를 failed 로 내지 않게 원장에서 막는다 — 걸리는 전문 ID·버전을
     * 문구와 이슈 행에 싣고, 그 전문 버전의 확정을 먼저 취소하도록 안내한다.
     */
    CONFIRM_CANCEL_BREAKS_LAYOUTS("MDM028", 409, ErrorCode.BUSINESS_ERROR, "이 헤더를 쌓은 전문 버전을 합성할 수 없게 되어 확정 취소할 수 없습니다"),

    /**
     * ERD 도구 단계 0 — 모델 ID 에 해당하는 ERD 모델(또는 그 버전)이 없다. 운반은 다른 업무 오류와 같은 BUSINESS_ERROR 로 하고 404 는
     * 의미 상태로만 둔다(OASIS 응답은 meta.code=MDM029). 실시간 채널(ErdStreamController)만 이 코드를 HTTP 404 로 바꾼다.
     */
    ERD_MODEL_NOT_FOUND("MDM029", 404, ErrorCode.BUSINESS_ERROR, "ERD 모델이 없습니다");

    private final String code;
    private final int httpStatus;
    private final ErrorCode transport;
    private final String defaultMessage;

    MdmErrorCode(String code, int httpStatus, ErrorCode transport, String defaultMessage) {
        this.code = code;
        this.httpStatus = httpStatus;
        this.transport = transport;
        this.defaultMessage = defaultMessage;
    }

    /** mdm 오류 코드(MDMnnn). cactus {@code ErrorDetail.code} 에 싣는다. */
    public String code() {
        return code;
    }

    /** 의미 HTTP 상태. OASIS 경로는 이 값을 HTTP 상태로 쓰지 않는다. */
    public int httpStatus() {
        return httpStatus;
    }

    /** 운반용 cactus 오류 코드({@code BusinessException} 첫 인자). */
    public ErrorCode transport() {
        return transport;
    }

    public String defaultMessage() {
        return defaultMessage;
    }
}
