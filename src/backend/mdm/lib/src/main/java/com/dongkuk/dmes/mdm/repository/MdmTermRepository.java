package com.dongkuk.dmes.mdm.repository;

import com.dongkuk.dmes.mdm.entity.MdmTerm;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * {@code TB_MDM_TERM} JPA Repository(TSK-04-01 design.md §2, D3 — 조립·분기 로직 없음, 선언만).
 *
 * <p>{@code findByTermNameAndSenseNo}(I6 중복 판정)·{@code findByEngAbbrIgnoreCase}(I8 경고 판정, 대소문자 무시 — 2026-10 F3)는
 * TSK-04-02 가 추가한 파생 쿼리다. {@link JpaSpecificationExecutor} 는 용어 검색의 DB 1차 거르기(TermSearchPrefilter)가 쓴다.
 */
public interface MdmTermRepository extends JpaRepository<MdmTerm, Long>, JpaSpecificationExecutor<MdmTerm> {

    Optional<MdmTerm> findByTermNameAndSenseNo(String termName, int senseNo);

    List<MdmTerm> findByEngAbbrIgnoreCase(String engAbbr);

    /** TSK-04-04 — 용어 인라인 등록 (표기, 의미 번호) 중복 검사(MDM020). */
    boolean existsByTermNameAndSenseNo(String termName, int senseNo);

    /** D-172 — 합성어(구성 용어가 있는 용어)만. 구성 용어 순환·같은 구성·약어 연쇄·삭제 거부 판정에 쓴다. */
    List<MdmTerm> findByPartTermIdsIsNotNull();

    /** D-172 결정 18 — 주어진 표기 가운데 의미가 둘 이상인(동음이의어) 표기. 구성 용어에 의미 번호를 보일지 정한다. IN 1,000 개 안으로 부른다. */
    @Query("select t.termName from MdmTerm t where t.termName in :names group by t.termName having count(t) > 1")
    List<String> findHomonymNames(@Param("names") Collection<String> names);

    /** TSK-04-04 — 다음 의미 번호 계산. */
    List<MdmTerm> findByTermName(String termName);

    /**
     * 컬럼 저장의 용어 ID 존재 검사 — 행마다 {@code existsById} 하던 것을 IN 한 번으로 묶는다. 있는 ID 만 돌려준다(순서·중복 없음 보장 안 함).
     * 엔티티를 읽지 않고 ID 만 읽는다. 호출부가 Oracle IN 1,000 개 제한 안으로 나눠 부른다.
     */
    @Query("select t.termId from MdmTerm t where t.termId in :ids")
    List<Long> findExistingTermIds(@Param("ids") Collection<Long> ids);
}
