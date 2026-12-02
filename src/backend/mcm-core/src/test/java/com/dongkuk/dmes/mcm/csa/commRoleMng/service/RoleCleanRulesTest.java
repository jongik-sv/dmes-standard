/*
 * 작성자: @jongik-sv
 * 작성일: 2026-12-02
 * 내용: RoleCleanRules 순수 단위 시험 — 권한 지문 같음/다름 · 분기 경계(KST) · 사유 길이 · 진행률
 */
package com.dongkuk.dmes.mcm.csa.commRoleMng.service;

import com.dongkuk.dmes.mcm.security.perm.RolePerm;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class RoleCleanRulesTest {

    private static RolePerm rp(String obj, List<String> btn, String data) {
        return new RolePerm("R", obj, btn, List.of(), data);
    }

    @Test
    void permFp_ignores_order_and_data_perm_but_sees_token_change() {
        String a = RoleCleanRules.permFp(Map.of("O1", rp("O1", List.of("search", "save"), "D1"), "O2", rp("O2", List.of("search"), null)));
        String b = RoleCleanRules.permFp(Map.of("O2", rp("O2", List.of("search"), "D9"), "O1", rp("O1", List.of("save", "search"), null)));
        String c = RoleCleanRules.permFp(Map.of("O1", rp("O1", List.of("search"), "D1"), "O2", rp("O2", List.of("search"), null)));
        assertThat(a).hasSize(64).matches("[0-9a-f]{64}").isEqualTo(b);
        assertThat(c).isNotEqualTo(a);
        assertThat(RoleCleanRules.permFp(Map.of())).hasSize(64);
    }

    @Test
    void quarter_boundaries() {
        assertThat(RoleCleanRules.quarter(LocalDateTime.of(2026, 12, 31, 23, 59, 59))).isEqualTo("2026-Q4");
        assertThat(RoleCleanRules.quarter(LocalDateTime.of(2027, 1, 1, 0, 0))).isEqualTo("2027-Q1");
        assertThat(RoleCleanRules.quarter(LocalDateTime.of(2026, 3, 31, 23, 59))).isEqualTo("2026-Q1");
        assertThat(RoleCleanRules.quarter(LocalDateTime.of(2026, 4, 1, 0, 0))).isEqualTo("2026-Q2");
        assertThat(RoleCleanRules.quarterStart(LocalDateTime.of(2026, 11, 15, 9, 0))).isEqualTo(LocalDateTime.of(2026, 10, 1, 0, 0));
        assertThat(RoleCleanRules.quarterEnd(LocalDateTime.of(2026, 11, 15, 9, 0))).isEqualTo(LocalDateTime.of(2027, 1, 1, 0, 0));
    }

    @Test
    void reason_and_progress() {
        assertThat(RoleCleanRules.reasonOk("네 글자임")).isTrue();
        assertThat(RoleCleanRules.reasonOk("넷글자다")).isFalse();
        assertThat(RoleCleanRules.reasonOk(null)).isFalse();
        assertThat(RoleCleanRules.reasonOk("가".repeat(1000))).isTrue();
        assertThat(RoleCleanRules.reasonOk("가".repeat(1001))).isFalse();
        assertThat(RoleCleanRules.progressPct(0, 0)).isEqualTo(100);
        assertThat(RoleCleanRules.progressPct(3, 1)).isEqualTo(25);
    }
}
