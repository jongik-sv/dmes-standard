package com.dongkuk.dmes.mdm.repository;

import com.dongkuk.dmes.mdm.entity.MdmColumn;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * {@code TB_MDM_COLUMN} JPA Repository(TSK-04-01 design.md §2, D3 — 조립·분기 로직 없음, 선언만).
 *
 * <p>{@link JpaSpecificationExecutor} 는 컬럼 검색의 DB 1차 거르기(ColumnSearchPrefilter)가 쓴다.
 */
public interface MdmColumnRepository extends JpaRepository<MdmColumn, Long>, JpaSpecificationExecutor<MdmColumn> {

    /**
     * D-172 결정 14 — TERM_IDS(JSON 숫자 배열)에 이 용어 ID 가 든 컬럼. 옛 데이터는 {@code [568, 562]} 처럼 띄어 쓴 것이 섞여 있어
     * 문자열 LIKE 대신 JSON 조건으로 정확히 찾는다(12 가 112 에 걸리지 않게). TERM_IDS 에는 인덱스가 없어 어느 쪽이든 전체를 읽는다.
     */
    @Query(value = "SELECT * FROM TB_MDM_COLUMN WHERE JSON_EXISTS(TERM_IDS, '$[*]?(@ == $tid)' PASSING :termId AS \"tid\")",
            nativeQuery = true)
    List<MdmColumn> findUsingTermId(@Param("termId") long termId);

    /** TSK-04-04 — 논리명 유일성 검사(MDM019). */
    Optional<MdmColumn> findByColumnName(String columnName);

    /** TSK-04-04 — 표준 물리명 유일성 검사(MDM019)·역분해 중복 목록. */
    Optional<MdmColumn> findByPhysName(String physName);

    /** 룰 세트 편집 부하 — 여러 물리명을 한 번에(이름은 그대로 비교한다, {@link #findByPhysName} 과 같은 일치). */
    List<MdmColumn> findByPhysNameIn(Collection<String> physNames);

    /** D-174 — 용어 변경으로 바뀌는 컬럼 논리명의 겹침 검사. 여러 논리명을 한 번에({@link #findByColumnName} 과 같은 일치). */
    List<MdmColumn> findByColumnNameIn(Collection<String> columnNames);

    /** 룰 화면 자동완성 후보(varCandidates) 한 줄 — 유효 타입이 있는 컬럼의 물리명·표시명만. */
    interface VarCandidateRow {
        String getPhysName();

        String getLabelMid();

        String getLabelLong();
    }

    /**
     * TSK-08-03 — 룰 화면 자동완성 후보(varCandidates) 전체, 물리명 순. 룰을 열 때마다 사전 전체(7,900건)를 읽으므로 엔티티가 아니라 쓰는
     * 칸만 읽는다(2026-12-04). 유효 타입이 있는 컬럼만 — 도메인이 있거나 기본 타입(DATA_TYPE)이 있다.
     */
    @Query("""
            select c.physName as physName, c.labelMid as labelMid, c.labelLong as labelLong
              from MdmColumn c
             where c.physName is not null and (c.domainId is not null or trim(c.dataType) is not null)
             order by c.physName asc""")
    List<VarCandidateRow> findVarCandidates();

    /**
     * 컬럼 목록 첫 조회 상한(화면 성능 가이드 R1) — 논리명→ID 순서로 앞쪽 {@code pageable} 크기만큼의 ID 만 DB 가 골라 준다.
     * 정렬 키(COLUMN_NAME)는 유일 인덱스 {@code UX_TB_MDM_COLUMN_NAME} 이 덮어 인덱스 순서대로 앞쪽만 읽는다(SQLite 시절 실행 계획
     * {@code SCAN ... USING COVERING INDEX}). 순서는 DB 콜레이션을 따르므로 방언마다 한글·영문 대소문자 순서가 다를 수 있다
     * (2026-10-05 사용자 결정 — 받아들인다).
     */
    @Query("select c.columnId from MdmColumn c order by c.columnName asc, c.columnId asc")
    List<Long> findIdsOrderByColumnName(Pageable pageable);
}
