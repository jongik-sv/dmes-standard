package com.dongkuk.dmes.mdm.dma.naming;

import java.util.List;

/**
 * 분해 토큰(design.md §6.5). seq 는 1부터, surface 는 원 입력 글자, selected 는 고른 용어(UNKNOWN 이면 null),
 * abbr 은 고른 용어 약어 또는 {@code ***}.
 *
 * <p>number 는 용어 뒤에 붙은 숫자(숫자 또는 {N}, 없으면 null)다(2026-12-21 결정 — {N} 은 용어 사전에 두지 않고 컬럼명에만 쓴다).
 * 숫자는 따로 토큰이 되지 않는다: 「셀1」 은 용어 셀 토큰 하나이고 surface 「셀1」·abbr {@code CEL1} 이다. 이때 selected·candidates 는 이름·약어·
 * 별칭에 숫자를 붙인 사본이고 용어 ID 는 그대로다. 미등록 토큰의 abbr 은 숫자가 있어도 {@code ***} 다.
 */
public record NameToken(int seq, String surface, TokenStatus status, TermEntry selected, String abbr,
                        List<TermCandidate> candidates, String number) {

    /** 숫자 없는 토큰. */
    public NameToken(int seq, String surface, TokenStatus status, TermEntry selected, String abbr,
                     List<TermCandidate> candidates) {
        this(seq, surface, status, selected, abbr, candidates, null);
    }
}
