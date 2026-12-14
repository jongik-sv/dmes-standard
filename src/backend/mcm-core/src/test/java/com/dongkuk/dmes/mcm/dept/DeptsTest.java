package com.dongkuk.dmes.mcm.dept;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** {@link Depts}·{@link DeptLookup} — 이름 대체(코드 그대로), 찾기 규칙, 상위 사슬, MDM 장애 때 표시 전용 빈 목록. */
class DeptsTest {

    private final Depts depts = new FakeDeptLookup()
            .with("DEPT_001", "경영지원본부")
            .with("DEPT_002", "정보기술팀", "DEPT_001")
            .with("DEPT_003", "생산관리팀", "DEPT_001")
            .with("X01", "QA Lab")
            .with("NONAME", " ")
            .snapshot();

    @Test
    @DisplayName("이름 — DEPT 에 없는 코드(IT)는 nameOrCode 가 코드 그대로, nameOrNull 은 null, names 는 마스터코드만 담는다")
    void names() {
        assertThat(depts.nameOrCode("DEPT_002")).isEqualTo("정보기술팀");
        assertThat(depts.nameOrCode("IT")).isEqualTo("IT");
        assertThat(depts.nameOrCode("NONAME")).isEqualTo("NONAME");
        assertThat(depts.nameOrCode(null)).isNull();
        assertThat(depts.nameOrNull("IT")).isNull();
        assertThat(depts.names(List.of("DEPT_001", "IT"))).containsOnlyKeys("DEPT_001");
        assertThat(depts.names()).containsKey("NONAME").doesNotContainKey("IT");
        assertThat(depts.exists("IT")).isFalse();
        assertThat(depts.exists("DEPT_003")).isTrue();
    }

    @Test
    @DisplayName("찾기 — search 는 코드 앞부분·이름 포함, searchPrefix 는 코드·이름 앞부분, 둘 다 마스터코드 순서·대소문자 무시")
    void search() {
        assertThat(depts.search("dept_00", 0)).extracting(Depts.Dept::code).containsExactly("DEPT_001", "DEPT_002", "DEPT_003");
        assertThat(depts.search("관리", 0)).extracting(Depts.Dept::code).containsExactly("DEPT_003");
        assertThat(depts.search("qa l", 0)).extracting(Depts.Dept::code).containsExactly("X01");
        assertThat(depts.search(null, 2)).hasSize(2);
        assertThat(depts.searchPrefix("관리", 0)).isEmpty();
        assertThat(depts.searchPrefix("생산", 0)).extracting(Depts.Dept::code).containsExactly("DEPT_003");
        assertThat(depts.codesWhoseNameContains("팀")).containsExactly("DEPT_002", "DEPT_003");
        assertThat(depts.codesWhoseNameContains(" ")).isEmpty();
    }

    @Test
    @DisplayName("상위 사슬 — 자기부터 위로, DEPT 에 없는 코드는 자기만, 빈 코드는 빈 목록")
    void chain() {
        assertThat(depts.chain("DEPT_002")).containsExactly("DEPT_002", "DEPT_001");
        assertThat(depts.chain("IT")).containsExactly("IT");
        assertThat(depts.chain(" ")).isEmpty();
    }

    @Test
    @DisplayName("MDM 장애 — snapshot 은 알 수 있는 오류, snapshotOrEmpty 는 빈 목록(표시 전용)")
    void unavailable() {
        FakeDeptLookup down = new FakeDeptLookup().with("D1", "a").down();
        assertThatThrownBy(down::snapshot).isInstanceOf(DeptUnavailableException.class)
                .hasMessage(DeptUnavailableException.MESSAGE);
        assertThat(down.snapshotOrEmpty().all()).isEmpty();
        assertThat(down.snapshotOrEmpty().nameOrCode("D1")).isEqualTo("D1");
    }

    @Test
    @DisplayName("부서 고르기 응답 줄 모양 {deptCd, deptNm, upperDeptCd}")
    void pickerRows() {
        assertThat(Depts.pickerRows(depts.searchPrefix("DEPT_002", 1)))
                .containsExactly(java.util.Map.of("deptCd", "DEPT_002", "deptNm", "정보기술팀", "upperDeptCd", "DEPT_001"));
    }
}
