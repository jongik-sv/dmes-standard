/*
 * 작성자: @jongik-sv
 * 작성일: 2026-11-30
 * 내용: PermChangeValidator 2단계 검사 시험 — 새 TP parse·같은 초안 참조·ID 중복·SYSADMIN·역할 값·소속 기간
 */
package com.dongkuk.dmes.mcm.csa.commPermBench.service;

import com.dongkuk.dmes.mcm.security.perm.PermChange;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class PermChangeValidatorTest {

    private final Set<String> exists = new HashSet<>(Set.of("USER:u1", "GROUP:G1", "GROUP:G_ADM", "ROLE:R1"));
    private final Set<String> sensitive = new HashSet<>();
    private final List<PermChangeLookup.DatedMember> dated = new java.util.ArrayList<>();

    private final PermChangeValidator validator = new PermChangeValidator(new PermChangeLookup() {
        @Override public Map<String, ObjAllowed> objectAllowed(Collection<String> ids) {
            Map<String, ObjAllowed> out = new LinkedHashMap<>();
            ids.forEach(id -> out.put(id, new ObjAllowed(List.of("find"), List.of())));
            return out;
        }
        @Override public Map<String, Set<String>> rolesOfGroups(Collection<String> ids) {
            return Map.of("G_ADM", Set.of("SYSADMIN"));
        }
        @Override public Set<String> existing(Target kind, Collection<String> ids) {
            Set<String> out = new HashSet<>();
            ids.stream().filter(id -> exists.contains(kind + ":" + id)).forEach(out::add);
            return out;
        }
        @Override public Set<String> takenIds(Target kind, Collection<String> ids) {
            Set<String> out = new HashSet<>();
            ids.stream().filter(id -> exists.stream().anyMatch((kind + ":" + id)::equalsIgnoreCase)).forEach(out::add);
            return out;
        }
        @Override public List<DatedMember> datedMembers(Collection<String> ids) {
            return dated.stream().filter(m -> ids.contains(m.roleGroupId())).toList();
        }
        @Override public boolean currentUserIsSysadmin() {
            return true;
        }
        @Override public Set<String> rolesWithSysadminOnlyObjects() {
            return sensitive;
        }
    });

    private static Map<String, Object> row(String tp, String k1, String k2, String op, String... pairs) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("TP", tp);
        m.put("KEY1", k1);
        m.put("KEY2", k2);
        m.put("OP", op);
        for (int i = 0; i < pairs.length; i += 2) {
            m.put(pairs[i], pairs[i + 1]);
        }
        return m;
    }

    private static Map<String, Object> newRole(String id, String... pairs) {
        Map<String, Object> m = row("ROLE", id, "", "ADD", "ROLE_NM", "출하 담당", "ROLE_DESC", "출하 지시를 조회하고 확정한다");
        for (int i = 0; i < pairs.length; i += 2) {
            m.put(pairs[i], pairs[i + 1]);
        }
        return m;
    }

    private void fails(Map<String, Object> row, String message) {
        assertThatThrownBy(() -> validator.validate(List.of(row))).hasMessage(message);
    }

    @Test
    @DisplayName("parse: 평평한 칸을 attrs 로 모으고, USER_GRP UPD 의 빈 endDate 는 남긴다")
    void parseAttrs() {
        List<PermChange> out = PermChangeValidator.parse(List.of(
                newRole("R2", "ROLE_KIND_TP", "A", "EXCEPT_RSN", "", "USE_TP", "N", "END_DATE", "2027-01-01"),
                row("USER_GRP", "u1", "G1", "UPD", "END_DATE", "", "PERIOD_RSN", "팀 이동", "START_DATE", "2027-01-01")));
        assertThat(out.get(0).key2()).isEmpty();
        assertThat(out.get(0).attrs()).containsOnlyKeys("roleNm", "roleDesc", "roleKindTp");
        assertThat(out.get(1).attrs()).containsExactly(Map.entry("endDate", ""), Map.entry("periodRsn", "팀 이동"));
    }

    @Test
    @DisplayName("없앤 역할: RETIRE_TP·INTO_ROLE_IDS 를 attrs 로 모으고, useTp=N·대신 역할(자기 아님) 없으면 PERM_BAD_VALUE")
    void retireAttrs() {
        List<PermChange> out = validator.validate(List.of(
                row("ROLE", "R1", "", "UPD", "USE_TP", "N", "RETIRE_TP", "SPLIT", "INTO_ROLE_IDS", "R2,R3")));
        assertThat(out.get(0).attrs()).containsEntry("retireTp", "SPLIT").containsEntry("intoRoleIds", "R2,R3");
        validator.validate(List.of(row("ROLE", "R1", "", "UPD", "USE_TP", "N")));

        String error = "PERM_BAD_VALUE: role:R1 retireTp";
        fails(row("ROLE", "R1", "", "UPD", "RETIRE_TP", "MERGE", "INTO_ROLE_IDS", "R2"), error);
        fails(row("ROLE", "R1", "", "UPD", "USE_TP", "Y", "RETIRE_TP", "MERGE", "INTO_ROLE_IDS", "R2"), error);
        fails(row("ROLE", "R1", "", "UPD", "USE_TP", "N", "RETIRE_TP", "MERGE"), error);
        fails(row("ROLE", "R1", "", "UPD", "USE_TP", "N", "RETIRE_TP", "MERGE", "INTO_ROLE_IDS", " , "), error);
        fails(row("ROLE", "R1", "", "UPD", "USE_TP", "N", "RETIRE_TP", "SPLIT", "INTO_ROLE_IDS", "R2,R1"), error);
        fails(row("ROLE", "R1", "", "UPD", "USE_TP", "N", "RETIRE_TP", "DROP", "INTO_ROLE_IDS", "R2"), error);
    }

    @Test
    @DisplayName("parse: 허용하지 않는 OP·KEY2 조합은 PERM_BAD_VALUE")
    void parseRejects() {
        for (Map<String, Object> r : List.of(
                row("ROLE", "R1", "", "DEL"),
                row("ROLEGROUP", "G2", "", "DEL"),
                row("GRP_ROLE", "G1", "R1", "UPD"),
                row("ROLE", "R2", "x", "ADD"),
                row("USER_GRP", "u1", "", "ADD"))) {
            assertThatThrownBy(() -> PermChangeValidator.parse(List.of(r))).hasMessageStartingWith("PERM_BAD_VALUE: ");
        }
    }

    @Test
    @DisplayName("APPLY: 같은 요청이 만드는 역할·그룹을 참조할 수 있고, 만들지 않는 것은 NOT_FOUND")
    void sameDraftReference() {
        List<PermChange> changes = PermChangeValidator.parse(List.of(
                newRole("R2"),
                row("ROLEGROUP", "G2", "", "ADD", "ROLE_GROUP_NM", "출하 그룹"),
                row("GRP_ROLE", "G2", "R2", "ADD"),
                row("USER_GRP", "u1", "G2", "ADD"),
                row("ROLE_OBJ", "R2", "OBJ1", "ADD", "BTN_PERM", "find")));
        validator.check(changes, PermChangeValidator.Mode.APPLY);
        assertThatThrownBy(() -> validator.check(changes.subList(2, 3), PermChangeValidator.Mode.APPLY))
                .hasMessage("NOT_FOUND: 변경 대상이 없습니다: group:G2");
        assertThatThrownBy(() -> validator.validate(List.of(newRole("R3"), row("ROLE", "R3", "", "UPD", "USE_TP", "N"))))
                .hasMessageStartingWith("PERM_BAD_VALUE: ");
    }

    @Test
    @DisplayName("새 ID 가 DB 나 같은 요청에 대소문자만 달라도 있으면 PERM_DUP_ID")
    void duplicateIds() {
        fails(newRole("r1"), "PERM_DUP_ID: role:r1");
        fails(row("ROLEGROUP", "g1", "", "ADD", "ROLE_GROUP_NM", "그룹"), "PERM_DUP_ID: group:g1");
        assertThatThrownBy(() -> validator.validate(List.of(newRole("R9"), newRole("r9"))))
                .hasMessage("PERM_DUP_ID: role:r9");
    }

    @Test
    @DisplayName("SYSADMIN ID 로 새 역할, SYSADMIN·민감 역할 수정은 시스템 관리자도 PERM_FORBIDDEN")
    void sysadminRole() {
        exists.add("ROLE:SYSADMIN");
        fails(newRole("sysadmin"), "PERM_FORBIDDEN: role:sysadmin");
        fails(row("ROLE", "SYSADMIN", "", "UPD", "USE_TP", "N"), "PERM_FORBIDDEN: role:SYSADMIN");
        sensitive.add("R_DB");
        fails(row("ROLE", "R_DB", "", "UPD", "ROLE_KIND_TP", "A"), "PERM_FORBIDDEN: role:R_DB");
        // 같은 초안이 SYSADMIN 전용 오브젝트를 주는 역할도 같다
        assertThatThrownBy(() -> validator.validate(List.of(
                row("ROLE_OBJ", "R1", "dbViewer", "ADD", "BTN_PERM", "find"),
                row("ROLE", "R1", "", "UPD", "USE_TP", "N")))).hasMessage("PERM_FORBIDDEN: role:R1");
    }

    @Test
    @DisplayName("역할·그룹 값: 목적 10자 미만·이름 빔·종류·ID 30자 초과·바꿀 칸 없음")
    void masterValues() {
        fails(newRole("R2", "ROLE_DESC", "아홉글자짜리목적글"), "PERM_BAD_VALUE: role:R2 roleDesc");
        fails(newRole("R2", "ROLE_NM", " "), "PERM_BAD_VALUE: role:R2 roleNm");
        fails(newRole("R2", "ROLE_KIND_TP", "C"), "PERM_BAD_VALUE: role:R2 roleKindTp");
        String longId = "R".repeat(31);
        fails(newRole(longId), "PERM_BAD_VALUE: role:" + longId + " roleId");
        fails(row("ROLE", "R1", "", "UPD"), "PERM_BAD_VALUE: role:R1 attrs");
        fails(row("ROLE", "R1", "", "UPD", "ROLE_NM", ""), "PERM_BAD_VALUE: role:R1 roleNm");
        fails(row("ROLEGROUP", "G2", "", "ADD"), "PERM_BAD_VALUE: group:G2 roleGroupNm");
        validator.validate(List.of(newRole("R2", "ROLE_DESC", "열 글자인 목적 글")));
        validator.validate(List.of(row("ROLE", "R1", "", "UPD", "EXCEPT_RSN", "")));
    }

    @Test
    @DisplayName("ROLEGROUP UPD: 보낸 칸만 attrs 로, 바꿀 칸 없음·빈 이름·빈 설명·길이·useTp 값은 PERM_BAD_VALUE")
    void roleGroupUpd() {
        List<PermChange> out = validator.validate(List.of(
                row("ROLEGROUP", "G1", "", "UPD", "ROLE_GROUP_NM", "생산 그룹", "ROLE_GROUP_DESC", "생산 담당", "USE_TP", "N")));
        assertThat(out.get(0).attrs()).containsExactly(Map.entry("roleGroupNm", "생산 그룹"),
                Map.entry("roleGroupDesc", "생산 담당"), Map.entry("useTp", "N"));
        validator.validate(List.of(row("ROLEGROUP", "G1", "", "UPD", "USE_TP", "Y")));
        // ADD 는 USE_TP 를 읽지 않는다(넣을 때 늘 Y)
        assertThat(PermChangeValidator.parse(List.of(row("ROLEGROUP", "G2", "", "ADD", "ROLE_GROUP_NM", "x", "USE_TP", "N")))
                .get(0).attrs()).containsOnlyKeys("roleGroupNm");

        fails(row("ROLEGROUP", "G1", "", "UPD"), "PERM_BAD_VALUE: group:G1 attrs");
        fails(row("ROLEGROUP", "G1", "", "UPD", "ROLE_GROUP_NM", ""), "PERM_BAD_VALUE: group:G1 roleGroupNm");
        fails(row("ROLEGROUP", "G1", "", "UPD", "ROLE_GROUP_NM", "가".repeat(101)), "PERM_BAD_VALUE: group:G1 roleGroupNm");
        fails(row("ROLEGROUP", "G1", "", "UPD", "ROLE_GROUP_DESC", ""), "PERM_BAD_VALUE: group:G1 roleGroupDesc");
        fails(row("ROLEGROUP", "G1", "", "UPD", "ROLE_GROUP_DESC", "가".repeat(301)), "PERM_BAD_VALUE: group:G1 roleGroupDesc");
        fails(row("ROLEGROUP", "G1", "", "UPD", "USE_TP", "X"), "PERM_BAD_VALUE: group:G1 useTp");
        validator.validate(List.of(row("ROLEGROUP", "G1", "", "UPD", "ROLE_GROUP_DESC", "가".repeat(300))));
    }

    @Test
    @DisplayName("ROLEGROUP UPD: APPLY 는 DB 에 있는 그룹만(같은 요청의 ADD 와 함께 쓰면 V-008 중복)")
    void roleGroupUpdTarget() {
        List<PermChange> missing = PermChangeValidator.parse(List.of(row("ROLEGROUP", "G9", "", "UPD", "USE_TP", "N")));
        assertThatThrownBy(() -> validator.check(missing, PermChangeValidator.Mode.APPLY))
                .hasMessage("NOT_FOUND: 변경 대상이 없습니다: group:G9");
        validator.check(PermChangeValidator.parse(List.of(row("ROLEGROUP", "G1", "", "UPD", "USE_TP", "N"))),
                PermChangeValidator.Mode.APPLY);
        assertThatThrownBy(() -> validator.validate(List.of(
                row("ROLEGROUP", "G9", "", "ADD", "ROLE_GROUP_NM", "새 그룹"),
                row("ROLEGROUP", "G9", "", "UPD", "USE_TP", "N")))).hasMessageStartingWith("PERM_BAD_VALUE: 같은 변경이 두 번");
    }

    @Test
    @DisplayName("ROLEGROUP UPD: SYSADMIN 역할이 든 그룹(같은 초안의 GRP_ROLE ADD 포함)을 사용 안 함 = PERM_FORBIDDEN, 이름 변경·다시 사용은 통과")
    void roleGroupUpdSysadmin() {
        fails(row("ROLEGROUP", "G_ADM", "", "UPD", "USE_TP", "N"),
                "PERM_FORBIDDEN: group:G_ADM 시스템관리자 역할이 든 그룹은 사용 안 함으로 바꿀 수 없습니다");
        assertThatThrownBy(() -> validator.validate(List.of(
                row("GRP_ROLE", "G1", "SYSADMIN", "ADD"),
                row("ROLEGROUP", "G1", "", "UPD", "USE_TP", "N")))).hasMessageStartingWith("PERM_FORBIDDEN: group:G1 ");
        validator.validate(List.of(row("ROLEGROUP", "G_ADM", "", "UPD", "ROLE_GROUP_NM", "관리자")));
        validator.validate(List.of(row("ROLEGROUP", "G_ADM", "", "UPD", "USE_TP", "Y")));
        validator.validate(List.of(row("ROLEGROUP", "G1", "", "UPD", "USE_TP", "N")));
    }

    @Test
    @DisplayName("소속 기간: 종료일은 오늘~+3개월, 종료일·UPD 는 사유 필수")
    void periods() {
        String today = LocalDate.now().toString();
        String max = LocalDate.now().plusMonths(3).toString();
        validator.validate(List.of(row("USER_GRP", "u1", "G1", "ADD")));
        validator.validate(List.of(row("USER_GRP", "u1", "G1", "ADD", "END_DATE", today, "PERIOD_RSN", "지원")));
        validator.validate(List.of(row("USER_GRP", "u1", "G1", "UPD", "END_DATE", max, "PERIOD_RSN", "이동")));
        validator.validate(List.of(row("USER_GRP", "u1", "G1", "UPD", "END_DATE", "", "PERIOD_RSN", "복귀")));
        for (Map<String, Object> r : List.of(
                row("USER_GRP", "u1", "G1", "ADD", "END_DATE", LocalDate.now().minusDays(1).toString(), "PERIOD_RSN", "x"),
                row("USER_GRP", "u1", "G1", "ADD", "END_DATE", LocalDate.now().plusMonths(3).plusDays(1).toString(), "PERIOD_RSN", "x"),
                row("USER_GRP", "u1", "G1", "ADD", "END_DATE", "2027/01/01", "PERIOD_RSN", "x"),
                row("USER_GRP", "u1", "G1", "ADD", "END_DATE", today),
                row("USER_GRP", "u1", "G1", "ADD", "START_DATE", max, "END_DATE", today, "PERIOD_RSN", "x"),
                row("USER_GRP", "u1", "G1", "UPD", "END_DATE", ""),
                row("USER_GRP", "u1", "G1", "UPD"))) {
            fails(r, "PERM_PERIOD: user:u1,group:G1");
        }
    }

    @Test
    @DisplayName("시스템관리자 그룹(같은 초안의 GRP_ROLE 포함) 소속은 종료일 금지, 상시로 되돌림은 통과")
    void sysadminMembershipNoEndDate() {
        String end = LocalDate.now().plusMonths(1).toString();
        List<PermChange> upd = PermChangeValidator.parse(List.of(
                row("USER_GRP", "u1", "G_ADM", "UPD", "END_DATE", end, "PERIOD_RSN", "x")));
        for (PermChangeValidator.Mode mode : PermChangeValidator.Mode.values()) {
            assertThatThrownBy(() -> validator.check(upd, mode))
                    .hasMessage("PERM_FORBIDDEN: user:u1,group:G_ADM 시스템관리자 소속은 기한을 둘 수 없습니다");
        }
        assertThatThrownBy(() -> validator.validate(List.of(
                row("GRP_ROLE", "G1", "SYSADMIN", "ADD"),
                row("USER_GRP", "u1", "G1", "ADD", "END_DATE", end, "PERIOD_RSN", "x"))))
                .hasMessageStartingWith("PERM_FORBIDDEN: user:u1,group:G1 ");
        validator.validate(List.of(row("USER_GRP", "u1", "G_ADM", "UPD", "END_DATE", "", "PERIOD_RSN", "x")));
    }

    @Test
    @DisplayName("기한 있는 소속이 있는 그룹에는 SYSADMIN 을 붙일 수 없다 — 같은 초안에서 빼거나 상시로 되돌리면 통과")
    void sysadminGrantToDatedGroup() {
        exists.add("ROLE:SYSADMIN");
        dated.add(new PermChangeLookup.DatedMember("u1", "G1", false, true));
        Map<String, Object> grant = row("GRP_ROLE", "G1", "SYSADMIN", "ADD");
        List<PermChange> changes = PermChangeValidator.parse(List.of(grant));
        for (PermChangeValidator.Mode mode : PermChangeValidator.Mode.values()) {
            assertThatThrownBy(() -> validator.check(changes, mode))
                    .hasMessageStartingWith("PERM_FORBIDDEN: group:G1 기한 있는 소속이 있는 그룹에는 시스템관리자 역할을 줄 수 없습니다");
        }
        validator.validate(List.of(grant, row("USER_GRP", "u1", "G1", "DEL")));
        validator.validate(List.of(grant, row("USER_GRP", "u1", "G1", "UPD", "END_DATE", "", "PERIOD_RSN", "상시")));
    }

    @Test
    @DisplayName("시스템관리자 그룹 소속은 미래 시작일도 금지")
    void sysadminMembershipNoStartDate() {
        fails(row("USER_GRP", "u1", "G_ADM", "ADD", "START_DATE", LocalDate.now().plusMonths(1).toString()),
                "PERM_FORBIDDEN: user:u1,group:G_ADM 시스템관리자 소속은 기한을 둘 수 없습니다");
    }

    @Test
    @DisplayName("USER_GRP UPD 의 endDate 없음 = 상시로 되돌림(사유만 있으면 통과)")
    void updWithoutEndDate() {
        validator.validate(List.of(row("USER_GRP", "u1", "G1", "UPD", "PERIOD_RSN", "복귀")));
    }

    @Test
    @DisplayName("startDate·endDate 형식 오류는 SAVE·APPLY 둘 다 PERM_PERIOD")
    void dateFormat() {
        for (Map<String, Object> r : List.of(
                row("USER_GRP", "u1", "G1", "ADD", "START_DATE", "20270101"),
                row("USER_GRP", "u1", "G1", "ADD", "START_DATE", "+10000-01-01"),
                row("USER_GRP", "u1", "G1", "UPD", "END_DATE", "2027-02-30", "PERIOD_RSN", "x"))) {
            List<PermChange> changes = PermChangeValidator.parse(List.of(r));
            for (PermChangeValidator.Mode mode : PermChangeValidator.Mode.values()) {
                assertThatThrownBy(() -> validator.check(changes, mode)).hasMessage("PERM_PERIOD: user:u1,group:G1");
            }
        }
    }
}
