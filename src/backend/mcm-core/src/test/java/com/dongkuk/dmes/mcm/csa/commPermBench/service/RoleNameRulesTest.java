/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: 역할 이름 금지어 경고(D23) 시험
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class RoleNameRulesTest {

    @Test
    @DisplayName("금지어와 끝 숫자를 모두 알리고, 평범한 이름·가운데 숫자는 통과")
    void check() {
        assertThat(RoleNameRules.check("출하 담당 복사 (신)2 ")).containsExactly("복사", "(신)", "2");
        assertThat(RoleNameRules.check("사본(옛)")).containsExactly("사본", "(옛)");
        assertThat(RoleNameRules.check("2공장 출하 담당")).isEmpty();
        assertThat(RoleNameRules.check(null)).isEmpty();
    }
}
