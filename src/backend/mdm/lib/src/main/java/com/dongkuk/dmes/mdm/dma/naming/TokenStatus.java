package com.dongkuk.dmes.mdm.dma.naming;

/**
 * 분해 토큰 상태(design.md §6.5). UNKNOWN·NO_ABBR 은 물리명에서 {@code ***} 자리가 된다.
 * CANDIDATE 는 이관 분해에서 등록 전 용어 대상(추가 낱말)으로 찾은 토큰이다({@link ComposeOptions}). 등록 용어가 아니다.
 */
public enum TokenStatus {
    MATCHED,
    SYNONYM,
    AMBIGUOUS,
    NO_ABBR,
    UNKNOWN,
    CANDIDATE
}
