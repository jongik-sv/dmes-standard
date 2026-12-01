package com.dongkuk.dmes.mcm.security.perm;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * {@link PermGraph#applyChanges} 의 역할·그룹 메타와 소속 기간 반영 시험.
 *
 * <p>작성자: @jongik-sv
 * <p>작성일: 2026-11-30
 */
class PermGraphApplyTest {

    private static final LocalDate TODAY = LocalDate.now();

    private static PermGraph base() {
        return new PermGraph(Map.of("u1", Set.of("G1")), Map.of(), Map.of("R1", new RoleMeta("R1", "Y", null, null)),
                Map.of(), Map.of(), Map.of(), List.of());
    }

    private static PermChange change(String tp, String key1, String key2, String op, String... kv) {
        Map<String, String> attrs = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            attrs.put(kv[i], kv[i + 1]);
        }
        return new PermChange(tp, key1, key2, op, null, null, attrs);
    }

    @Test
    @DisplayName("ROLE ADD·ROLEGROUP ADD 는 쓰는 메타를 더하고 ROLE UPD 는 useTp 만 바꾼다(원본 불변)")
    void roleAndGroupMeta() {
        PermGraph before = base();
        PermGraph after = before.applyChanges(List.of(
                change(PermChange.ROLE, "R_NEW", "", PermChange.ADD, "roleNm", "새 역할"),
                change(PermChange.ROLEGROUP, "G_NEW", "", PermChange.ADD, "roleGroupNm", "새 그룹"),
                change(PermChange.ROLE, "R1", "", PermChange.UPD, "useTp", "N"),
                change(PermChange.ROLE, "R_NONE", "", PermChange.UPD, "useTp", "N")));

        assertThat(after.roles().get("R_NEW")).isEqualTo(new RoleMeta("R_NEW", "Y", null, null));
        assertThat(after.groups().get("G_NEW")).isEqualTo(new GroupMeta("G_NEW", "Y", null, null));
        assertThat(after.roles().get("R1").useTp()).isEqualTo("N");
        assertThat(after.roles()).doesNotContainKey("R_NONE");
        assertThat(before.roles()).containsOnlyKeys("R1");
        assertThat(before.roles().get("R1").useTp()).isEqualTo("Y");
        assertThat(before.groups()).isEmpty();
    }

    @Test
    @DisplayName("ROLEGROUP UPD 는 그룹 useTp 만 바꾸고(기간 유지) 없는 그룹·useTp 없는 UPD 는 그대로(원본 불변)")
    void groupUseTp() {
        LocalDateTime start = TODAY.minusDays(3).atStartOfDay();
        PermGraph before = new PermGraph(Map.of("u1", Set.of("G1")), Map.of("G1", Set.of("R1")),
                Map.of("R1", new RoleMeta("R1", "Y", null, null)),
                Map.of("G1", new GroupMeta("G1", "Y", start, null), "G2", new GroupMeta("G2", "Y", null, null)),
                Map.of(), Map.of(), List.of());
        PermGraph after = before.applyChanges(List.of(
                change(PermChange.ROLEGROUP, "G1", "", PermChange.UPD, "useTp", "N"),
                change(PermChange.ROLEGROUP, "G2", "", PermChange.UPD, "roleGroupNm", "이름만"),
                change(PermChange.ROLEGROUP, "G_NONE", "", PermChange.UPD, "useTp", "N")));

        assertThat(after.groups().get("G1")).isEqualTo(new GroupMeta("G1", "N", start, null));
        assertThat(after.groups().get("G2").useTp()).isEqualTo("Y");
        assertThat(after.groups()).doesNotContainKey("G_NONE");
        assertThat(before.groups().get("G1").useTp()).isEqualTo("Y");
    }

    @Test
    @DisplayName("USER_GRP ADD 는 기간이 지금 유효할 때만 링크를 둔다(종료일 당일 포함, 미래 시작 제외)")
    void addWithPeriod() {
        PermGraph after = base().applyChanges(List.of(
                change(PermChange.USER_GRP, "u1", "G_TODAY", PermChange.ADD, "endDate", TODAY.toString()),
                change(PermChange.USER_GRP, "u1", "G_FUTURE", PermChange.ADD,
                        "startDate", TODAY.plusDays(1).toString()),
                change(PermChange.USER_GRP, "u1", "G1", PermChange.ADD,
                        "endDate", TODAY.minusDays(1).toString())));

        assertThat(after.userGroups().get("u1")).containsExactly("G_TODAY");
    }

    @Test
    @DisplayName("USER_GRP UPD 는 지난 종료일이면 링크를 빼고, 빈 종료일·새 종료일이면 되살린다")
    void updatePeriod() {
        PermGraph ended = base().applyChanges(List.of(
                change(PermChange.USER_GRP, "u1", "G1", PermChange.UPD, "endDate", TODAY.minusDays(1).toString())));
        assertThat(ended.userGroups()).doesNotContainKey("u1");

        PermGraph revived = ended.applyChanges(List.of(
                change(PermChange.USER_GRP, "u1", "G1", PermChange.UPD, "endDate", ""),
                change(PermChange.USER_GRP, "u1", "G2", PermChange.UPD, "endDate", TODAY.plusMonths(1).toString())));
        assertThat(revived.userGroups().get("u1")).containsExactly("G1", "G2");
    }

    @Test
    @DisplayName("기간 판정: 자정 종료 = 그날 끝까지, 시각 있는 종료 = 그 시각까지")
    void active() {
        LocalDateTime day = LocalDateTime.of(2026, 11, 30, 0, 0);
        assertThat(UserGroupPeriod.active(null, day, day.plusHours(23))).isTrue();
        assertThat(UserGroupPeriod.active(null, day, day.plusDays(1))).isFalse();
        assertThat(UserGroupPeriod.active(null, day.plusHours(9), day.plusHours(10))).isFalse();
        assertThat(UserGroupPeriod.active(day, null, day.minusSeconds(1))).isFalse();
    }
}
