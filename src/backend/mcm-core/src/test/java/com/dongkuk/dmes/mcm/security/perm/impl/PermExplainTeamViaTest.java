package com.dongkuk.dmes.mcm.security.perm.impl;

import com.dongkuk.dmes.mcm.security.perm.Explain;
import com.dongkuk.dmes.mcm.security.perm.ExplainPath;
import com.dongkuk.dmes.mcm.security.perm.ObjMeta;
import com.dongkuk.dmes.mcm.security.perm.PermChange;
import com.dongkuk.dmes.mcm.security.perm.PermExplainService;
import com.dongkuk.dmes.mcm.security.perm.PermGraph;
import com.dongkuk.dmes.mcm.security.perm.PermGraphLoader;
import com.dongkuk.dmes.mcm.security.perm.RolePerm;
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
 * 4단계 M4 — 설명(explain) 허용 경로의 받은 길: 「개인 소속」 · 「팀 {팀 이름} 표준(주 · 보조 · 이전 ~MM/DD)」.
 *
 * <p>작성자: @jongik-sv
 * <p>작성일: 2026-12-01
 */
class PermExplainTeamViaTest {

    private static final LocalDate TODAY = LocalDate.now(ZoneId.of("Asia/Seoul"));
    private static final LocalDateTime PREV_END = TODAY.plusDays(10).atStartOfDay();

    /** u: 개인 G1 + MAIN D1(생산1팀, 표준 G1) + PREV D2(이름 없음, 표준 G1 · G2). */
    private static PermGraph graph() {
        return PermGraph.of(
                Map.of("u", Set.of("G1")),
                Map.of("u", List.of(
                        new PermGraph.TeamLink("UT_M", "D1", "MAIN", TODAY.minusDays(5).atStartOfDay(), null),
                        new PermGraph.TeamLink("UT_P", "D2", "PREV", TODAY.minusDays(90).atStartOfDay(), PREV_END))),
                Map.of("D1", Set.of("G1"), "D2", Set.of("G1", "G2")),
                Map.of("G1", Set.of("R1"), "G2", Set.of("R2")),
                Map.of(), Map.of(),
                Map.of("objA", new ObjMeta("objA", "mcm", "Y", List.of("search", "save"), List.of(), null, null)),
                Map.of("R1", Map.of("objA", new RolePerm("R1", "objA", List.of("search"), List.of(), null)),
                        "R2", Map.of("objA", new RolePerm("R2", "objA", List.of("save"), List.of(), null))),
                List.of());
    }

    private static PermExplainService service(PermGraph g) {
        PermGraphLoader loader = new PermGraphLoader() {
            @Override public PermGraph loadForUsers(Set<String> userIds) { return g; }
            @Override public PermGraph loadAll() { return g; }
        };
        return new PermExplainService(loader, new DefaultPermResolver()) {
            @Override
            protected Map<String, String> deptNames(Set<String> deptCds) {
                return Map.of("D1", "생산1팀");
            }
        };
    }

    @Test
    @DisplayName("허용 경로마다 받은 길 — 개인 먼저, 그다음 팀(이름 없으면 코드), PREV 는 종료일")
    void viaLabels() {
        Explain e = service(graph()).explain("u", "objA", null);

        String mmdd = String.format("%02d/%02d", PREV_END.getMonthValue(), PREV_END.getDayOfMonth());
        assertThat(e.paths()).extracting(ExplainPath::roleGroupId).containsExactly("G1", "G2");
        assertThat(e.paths().get(0).via()).extracting(ExplainPath.Via::label)
                .containsExactly("개인 소속", "팀 생산1팀 표준(주)", "팀 D2 표준(이전 ~" + mmdd + ")");
        assertThat(e.paths().get(1).via()).singleElement().satisfies(v -> {
            assertThat(v.kind()).isEqualTo(PermGraph.VIA_TEAM);
            assertThat(v.deptCd()).isEqualTo("D2");
            assertThat(v.deptNm()).isNull();
            assertThat(v.teamTp()).isEqualTo("PREV");
            assertThat(v.end()).isEqualTo(PREV_END);
        });
    }

    @Test
    @DisplayName("초안 — 개인 소속을 빼도 팀 표준 길로 남고, 길 목록에서 개인이 빠진다")
    void draftKeepsTeamPath() {
        Explain e = service(graph()).explain("u", "objA",
                List.of(PermChange.link(PermChange.USER_GRP, "u", "G1", PermChange.DEL)));

        assertThat(e.paths().get(0).roleGroupId()).isEqualTo("G1");
        assertThat(e.paths().get(0).via()).extracting(ExplainPath.Via::kind)
                .containsExactly(PermGraph.VIA_TEAM, PermGraph.VIA_TEAM);
    }

    @Test
    @DisplayName("라벨 모양 — 보조는 종료일, 주는 종료일이 있을 때만")
    void labelShapes() {
        LocalDateTime end = LocalDateTime.of(2026, 3, 5, 0, 0);
        assertThat(PermExplainService.teamLabel("품질팀", "Q1", "SUB", end)).isEqualTo("팀 품질팀 표준(보조 ~03/05)");
        assertThat(PermExplainService.teamLabel(null, "Q1", "MAIN", null)).isEqualTo("팀 Q1 표준(주)");
        assertThat(PermExplainService.teamLabel(" ", "Q1", "MAIN", end)).isEqualTo("팀 Q1 표준(주 ~03/05)");
    }
}
