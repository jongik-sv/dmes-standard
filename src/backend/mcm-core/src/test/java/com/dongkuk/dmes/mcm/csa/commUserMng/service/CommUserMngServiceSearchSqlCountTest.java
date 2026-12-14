package com.dongkuk.dmes.mcm.csa.commUserMng.service;

import com.dongkuk.dmes.mcm.csa.commUserMng.dto.CommUserMngSearchRequest;
import com.dongkuk.dmes.mcm.csa.commUserMng.support.SqlStatementCounter;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import jakarta.persistence.EntityManagerFactory;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 성능 근거 — {@link CommUserMngService#searchCmUser} 의 부서명 조회 수(perf-mcm.md P1).
 *
 * <p>사용자 6명이 부서 3개(있는 부서 D01, 사용 안 함 부서 D02, 없는 부서 D99)를 쓰고 1명은 부서가 없다.
 * 부서 원장은 2026-12-14 부터 MDM 마루 코드 DEPT 다(옛 TB_MCM_DEPT_INFO 는 mcmapuser V48 에서 지웠다). 그래서 부서 이름에 MCM DB SQL 을
 * 쓰지 않고, MDM 부서 목록은 행 수·부서 수와 무관하게 한 번 읽는다. 결과 값은 {@link CommUserMngServiceSearchTest} 가 고정하므로
 * 여기서는 이름 부착만 짧게 확인한다.
 */
class CommUserMngServiceSearchSqlCountTest extends CommUserMngJpaTestBase {

    @Autowired EntityManagerFactory emf;

    static LocalDateTime day(int dayOfMonth) {
        return LocalDateTime.of(2026, 1, dayOfMonth, 0, 0);
    }

    @Test
    @DisplayName("사용자 6명·부서 3개(없는 부서·사용 안 함 부서 포함) — 부서 목록 읽기 1회, 부서용 SQL 없음")
    void deptLookupIsOneSnapshot() {
        fx.dept("D01", "생산팀", "Y");
        fx.dept("D02", "폐지팀", "N");
        fx.user("U1", "D01", day(1));
        fx.user("U2", "D01", day(2));
        fx.user("U3", "D02", day(3));
        fx.user("U4", "D99", day(4));
        fx.user("U5", "D99", day(5));
        fx.user("U6", null, day(6));

        SqlStatementCounter.requireNoJdbcBatching(emf);
        SqlStatementCounter sql = SqlStatementCounter.INSTANCE;
        sql.reset();
        int before = fx.depts().snapshots();
        Map<String, Object> out = inTx(() -> service.searchCmUser(new CommUserMngSearchRequest()));
        List<String> seen = sql.statements();

        List<Map<String, Object>> main = grid(out, "ds_main");
        assertThat(main).extracting(r -> r.get("DEPT_NM"))
                .containsExactly("생산팀", "생산팀", "D02", "D99", "D99", null);
        assertThat(fx.depts().snapshots() - before).as("부서 목록 읽기 수").isEqualTo(1);
        assertThat(sql.count("select", "DEPT_INFO")).as("옛 부서 표 SELECT — %s", seen).isZero();
    }

    @Test
    @DisplayName("부서 코드가 모두 비어 있으면 부서 목록을 읽지 않는다")
    void noDeptCodeNoSnapshot() {
        fx.user("U1", null, day(1));
        fx.user("U2", " ", day(2));

        int before = fx.depts().snapshots();
        inTx(() -> service.searchCmUser(new CommUserMngSearchRequest()));

        assertThat(fx.depts().snapshots() - before).isZero();
    }
}
