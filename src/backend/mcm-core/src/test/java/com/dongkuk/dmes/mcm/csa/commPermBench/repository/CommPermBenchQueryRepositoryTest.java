/*
 * 작성자: perm-z2fix
 * 작성일: 2026-11-28
 * 내용: CommPermBenchQueryRepository 의 DB 없이 보는 부분 — 역할 칸 PERM_CNT 의 SYSADMIN 판정(z2 F3)
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.repository;

import com.dongkuk.dmes.mcm.csa.commPermBench.dto.PermBenchUserGroupsRow;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class CommPermBenchQueryRepositoryTest {

    @Test
    @DisplayName("rolePermCnt: SYSADMIN(별칭 ROLE_SYSADMIN·앞뒤 공백 포함)은 퍼미션 행 수와 상관없이 -1, 다른 역할은 행 수 그대로")
    void sysadminPermCntIsMinusOne() {
        assertThat(CommPermBenchQueryRepository.rolePermCnt("SYSADMIN", 0L)).isEqualTo(-1L);
        assertThat(CommPermBenchQueryRepository.rolePermCnt("SYSADMIN", 7L)).isEqualTo(-1L);
        assertThat(CommPermBenchQueryRepository.rolePermCnt("ROLE_SYSADMIN", 3L)).isEqualTo(-1L);
        assertThat(CommPermBenchQueryRepository.rolePermCnt(" SYSADMIN ", 3L)).isEqualTo(-1L);
        assertThat(CommPermBenchQueryRepository.rolePermCnt("R_VIEW", 2L)).isEqualTo(2L);
        assertThat(CommPermBenchQueryRepository.rolePermCnt("R_VIEW", 0L)).isZero();
        assertThat(CommPermBenchQueryRepository.rolePermCnt(null, 4L)).isEqualTo(4L);
    }

    @Test
    @DisplayName("folderCnts: 역할의 퍼미션 화면이 걸친 폴더를 겹침 없이 센다. 폴더를 모르는 화면은 안 센다")
    void folderCntsPerRole() {
        List<Object[]> rows = List.of(
                new Object[]{"R1", "O1"}, new Object[]{"R1", "O2"}, new Object[]{"R1", "O3"},
                new Object[]{"R2", "O_NO_MENU"});

        assertThat(CommPermBenchQueryRepository.folderCnts(rows, Map.of("O1", "F1", "O2", "F1", "O3", "F2")))
                .containsEntry("R1", 2)
                .containsEntry("R2", 0);
    }

    @Test
    @DisplayName("userGroups 행: 소속 기간은 yyyy-MM-dd, 없으면 null(상시)")
    void userGroupRowPeriod() {
        assertThat(new PermBenchUserGroupsRow("u1", "G1", null, LocalDateTime.of(2027, 2, 28, 0, 0), "팀 이동").toRow())
                .containsEntry("START_ACTIVE_DATE", null)
                .containsEntry("END_ACTIVE_DATE", "2027-02-28")
                .containsEntry("PERIOD_RSN", "팀 이동");
    }
}
