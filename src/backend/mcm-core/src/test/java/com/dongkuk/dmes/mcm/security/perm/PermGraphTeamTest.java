package com.dongkuk.dmes.mcm.security.perm;

import com.dongkuk.dmes.mcm.security.perm.impl.DefaultPermResolver;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 4단계 M4 — PermGraph 의 길 나누기(개인 · 팀 소속 · 팀 표준)와 합친 userGroups, 초안 미리보기(applyChanges).
 *
 * <p>작성자: @jongik-sv
 * <p>작성일: 2026-12-01
 * <p>내용: 그룹 G1 → 역할 R1 → objA search, G2 → R2 → objB search. 팀 D1 표준 = G1.
 */
class PermGraphTeamTest {

    private static final LocalDate TODAY = LocalDate.now(ZoneId.of("Asia/Seoul"));
    private static final DefaultPermResolver RESOLVER = new DefaultPermResolver();

    private static PermGraph.TeamLink link(String id, String dept, String tp, LocalDateTime end) {
        return new PermGraph.TeamLink(id, dept, tp, TODAY.minusDays(30).atStartOfDay(), end);
    }

    private static PermGraph graph(Map<String, Set<String>> personal, Map<String, List<PermGraph.TeamLink>> teams,
                                   Map<String, Set<String>> depts) {
        return PermGraph.of(personal, teams, depts,
                Map.of("G1", Set.of("R1"), "G2", Set.of("R2")),
                Map.of(), Map.of(),
                Map.of("objA", new ObjMeta("objA", "mcm", "Y", List.of("search"), List.of(), null, null),
                        "objB", new ObjMeta("objB", "mcm", "Y", List.of("search"), List.of(), null, null)),
                Map.of("R1", Map.of("objA", new RolePerm("R1", "objA", List.of("search"), List.of(), null)),
                        "R2", Map.of("objB", new RolePerm("R2", "objB", List.of("search"), List.of(), null))),
                List.of());
    }

    @Test
    @DisplayName("옛 7칸 생성자 = 개인 소속만 — userGroups 와 personalGroups 가 같고 팀은 비어 있다")
    void legacyConstructorIsPersonalOnly() {
        PermGraph g = new PermGraph(Map.of("u", Set.of("G1")), Map.of(), Map.of(), Map.of(), Map.of(), Map.of(), List.of());

        assertThat(g.userGroups()).isEqualTo(Map.of("u", Set.of("G1")));
        assertThat(g.personalGroups()).isEqualTo(g.userGroups());
        assertThat(g.userTeams()).isEmpty();
        assertThat(g.deptGroups()).isEmpty();
        assertThat(g.via("u", "G1")).extracting(PermGraph.Via::kind).containsExactly(PermGraph.VIA_PERSONAL);
    }

    @Test
    @DisplayName("팀만 — 살아 있는 팀 소속의 팀 표준을 받는다")
    void teamOnly() {
        PermGraph g = graph(Map.of(), Map.of("u", List.of(link("UT1", "D1", "MAIN", null))), Map.of("D1", Set.of("G1")));

        assertThat(g.userGroups("u")).containsExactly("G1");
        assertThat(g.personalGroups("u")).isEmpty();
        assertThat(RESOLVER.actionsOf(g, "u")).containsOnlyKeys("objA");
        assertThat(g.via("u", "G1")).singleElement().satisfies(v -> {
            assertThat(v.kind()).isEqualTo(PermGraph.VIA_TEAM);
            assertThat(v.team().deptCd()).isEqualTo("D1");
        });
    }

    @Test
    @DisplayName("둘 다 — 개인 소속 USER_GRP DEL 미리보기 뒤에도 팀 표준으로 남는다")
    void bothKeepsGroupAfterPersonalDel() {
        PermGraph g = graph(Map.of("u", Set.of("G1", "G2")), Map.of("u", List.of(link("UT1", "D1", "MAIN", null))),
                Map.of("D1", Set.of("G1")));
        assertThat(g.via("u", "G1")).extracting(PermGraph.Via::kind)
                .containsExactly(PermGraph.VIA_PERSONAL, PermGraph.VIA_TEAM);

        PermGraph after = g.applyChanges(List.of(
                PermChange.link(PermChange.USER_GRP, "u", "G1", PermChange.DEL),
                PermChange.link(PermChange.USER_GRP, "u", "G2", PermChange.DEL)));

        assertThat(after.personalGroups("u")).isEmpty();
        assertThat(after.userGroups("u")).containsExactly("G1");
        assertThat(RESOLVER.actionsOf(after, "u")).containsOnlyKeys("objA");
        assertThat(g.userGroups("u")).as("원본 불변").containsExactlyInAnyOrder("G1", "G2");
    }

    @Test
    @DisplayName("DEPT_GRP ADD · DEL — 그 팀 소속 사람 모두에게 퍼지고, 개인 소속은 그대로 남는다")
    void deptGroupChange() {
        PermGraph g = graph(Map.of("p", Set.of("G1")),
                Map.of("u", List.of(link("UT1", "D1", "MAIN", null)), "p", List.of(link("UT2", "D1", "SUB", TODAY.plusDays(3).atStartOfDay()))),
                Map.of("D1", Set.of("G1")));

        PermGraph added = g.applyChanges(List.of(PermChange.link(PermChange.DEPT_GRP, "D1", "G2", PermChange.ADD)));
        assertThat(added.userGroups("u")).containsExactlyInAnyOrder("G1", "G2");
        assertThat(added.userGroups("p")).containsExactlyInAnyOrder("G1", "G2");

        PermGraph removed = g.applyChanges(List.of(PermChange.link(PermChange.DEPT_GRP, "D1", "G1", PermChange.DEL)));
        assertThat(removed.userGroups("u")).isEmpty();
        assertThat(removed.userGroups("p")).as("개인 소속은 남는다").containsExactly("G1");
        assertThat(removed.deptGroups("D1")).isEmpty();
    }

    @Test
    @DisplayName("USER_TEAM UPD — 종료일을 어제로 당기면 그 줄이 빠지고, 오늘로 당기면 오늘 끝까지 남는다")
    void userTeamEndChange() {
        PermGraph g = graph(Map.of(), Map.of("u", List.of(link("UT_PREV", "D1", "PREV", TODAY.plusDays(20).atStartOfDay()))),
                Map.of("D1", Set.of("G1")));

        PermGraph today = g.applyChanges(List.of(new PermChange(PermChange.USER_TEAM, "UT_PREV", "", PermChange.UPD,
                null, null, Map.of("endDate", TODAY.toString()))));
        assertThat(today.userGroups("u")).containsExactly("G1");
        assertThat(today.userTeams("u")).singleElement()
                .satisfies(t -> assertThat(t.end()).isEqualTo(TODAY.atStartOfDay()));

        PermGraph yesterday = g.applyChanges(List.of(new PermChange(PermChange.USER_TEAM, "UT_PREV", "", PermChange.UPD,
                null, null, Map.of("endDate", TODAY.minusDays(1).toString()))));
        assertThat(yesterday.userTeams("u")).isEmpty();
        assertThat(yesterday.userGroups("u")).isEmpty();
    }

    @Test
    @DisplayName("팀 표준이 없는 팀 소속 = 받는 그룹 없음(빈 표 = 지금과 같은 권한)")
    void teamWithoutStandard() {
        PermGraph g = graph(Map.of("u", Set.of("G2")), Map.of("u", List.of(link("UT1", "D9", "MAIN", null))), Map.of());

        assertThat(g.userGroups()).isEqualTo(Map.of("u", Set.of("G2")));
        assertThat(g.userTeams("u")).hasSize(1);
    }
}
