package com.dongkuk.dmes.mdm.common.rule.check;

/**
 * 저장 시 검사 이슈 코드(TSK-08-04 design §6.2). 분석기 코드({@code RuleIssueCode})와 이름이 겹치지 않는다 — 화면 {@code sameIssues} 는
 * 분석기 코드만 견준다(I26).
 */
public enum RuleSaveIssueCode {
    LIMIT_EXCEEDED,
    TYPE_LITERAL,
    OP_NOT_ALLOWED,
    RANGE_OP_PLACE,
    RANGE_IN_EXPR,
    BOUND_EMPTY,
    BOUND_EQUAL,
    BOUND_ORDER,
    LIST_EMPTY,
    LIST_TOO_LONG,
    PATTERN_NOT_STRING,
    PATTERN_TOO_MANY_PERCENT,
    PATTERN_TOO_LONG,
    PATTERN_DATE_WILDCARD,
    TEXT_EMPTY,
    TEXT_TOO_LONG,
    TEXT_DATE_DOMAIN,
    /** REGEXP·NOT REGEXP 값의 문법이 틀렸거나 쓸 수 없는 문법이다(D-167). */
    REGEXP_INVALID,
    INCOMPLETE_COND,
    INCOMPLETE_RESULT,
    GENERATE_FAILED,
    EXPR_PARSE,
    /** {@code ExpressionChecker} 의 문제(함수·예약 변수·MASTER 인자·정규식). 종류는 message 앞에 적는다. */
    EXPR_PROBLEM,
    EXPR_UNKNOWN_VAR,
    EXPR_DERIVE_ORDER,
    /** 분석기가 예외를 던졌다(design §7.12) — 조용히 통과시키지 않고 저장을 막는다. */
    ANALYSIS_FAILED,
    MASTER_TARGET_MISSING,
    MASTER_CATE_MISSING,
    MASTER_ATTR_LABEL_MISSING,
    /** 코드 변수 값이 마루 코드에 있지만 등록 시각에 적용 중인 버전에는 없다(미래·지난 코드, WARNING, D-164). */
    CODE_VALUE_MISSING,
    /** 코드 변수 값이 마루 코드의 어느 RELEASED 버전에도 없다(ERROR, D-164). */
    CODE_VALUE_UNKNOWN,
    CODE_CATE_MISSING,
    /** 열 허용 값 밖의 칸 값(2026-12-02, ERROR). */
    ALLOW_LIST_VALUE,
    DOMAIN_RANGE,
    REQUIRED_NULL_CHECK,
    SET_ORDER,
    SET_CYCLE,
    SET_DUP_RESULT,
    SET_IF_SIBLING,
    SET_PAR_SIBLING,
    /**
     * 이 룰 정의로 그 룰을 담은 세트의 겉모양이 바뀌어 그 세트를 부르는 세트에 없던 거부가 생긴다(하위 세트 spec §6.3, Ruling 11 문구
     * "세트 {S} 를 부르는 세트 {P}: …"). 룰 DRAFT 저장은 WARNING, 룰 확정 검사는 ERROR.
     */
    SET_CALLER_BROKEN,
    CONTRACT_CHANGED,
    EXPR_TYPE_BY_CASE,
    /**
     * 적중 정책을 바꾼 표 저장에서 저장된 열 설정이 새 정책과 어긋남(D-133). 이름과 문구는 열 설정 검사({@code RuleColumnsService},
     * 화면 {@code column-draft.ts})와 같다 — 집계는 COLLECT, 순위는 PRIORITY, 결과 열 그룹은 FIRST·UNIQUE 에서만.
     */
    AGG_COLLECT,
    PRIO_PRIORITY,
    GRP_POLICY
}
