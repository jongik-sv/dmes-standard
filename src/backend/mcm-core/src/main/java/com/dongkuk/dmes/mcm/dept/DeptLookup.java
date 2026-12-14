package com.dongkuk.dmes.mcm.dept;

/**
 * 부서 조회 포트 — 부서 원장은 MDM 마루 코드 {@value #CODE_ID} 다(2026-12-14, 옛 MCM 표 TB_MCM_DEPT_INFO 대체, mdm V17).
 * 구현(mcm/lib {@code adapter.MdmDeptLookup})은 MDM 캐시에서 지금 적용 버전의 항목을 읽는다. mcm-core 는 cactus 에 의존하지 않으므로
 * (McmCoreArchitectureTest) 포트는 여기, 구현은 mcm/lib 어댑터 패키지에 둔다. 시험은 {@link #of} 로 고정 목록을 준다.
 *
 * <p>항목 칸 대응: CODE = 부서 코드, NAME = 부서 이름, ALTER_NAME = 영문 이름, ATTR01 = 상위 부서 코드(최상위는 빈 값), SEQ = 순서.
 *
 * <p><b>실패 처리</b>는 호출자가 고른다.
 * <ul>
 *   <li>{@link #snapshot()} — MDM 을 읽을 수 없으면 {@link DeptUnavailableException}(업무 예외, 한국어 문구). 부서가 「있는지」 판정이
 *       결과를 바꾸는 곳(저장 검사, 팀 표준 NOMASTER 판정, 부서 고르기)에 쓴다. 장애가 「없는 부서」로 보이면 안 된다.</li>
 *   <li>{@link #snapshotOrEmpty()} — 읽을 수 없으면 빈 목록. 이름만 붙이는 곳(목록의 부서 이름, 홈 위젯·챗봇 문맥)에 쓴다.
 *       호출자는 이름이 없으면 코드를 그대로 보인다.</li>
 * </ul>
 * 인사 연동(HR 이벤트)은 이 포트를 쓰지 않는다 — DEPT 에 없는 코드도 그대로 받는다.
 */
public interface DeptLookup {

    /** 부서 마루 코드 ID. */
    String CODE_ID = "DEPT";

    /** 지금 적용 버전의 부서 전체(SEQ → 코드 순). 읽을 수 없으면 {@link DeptUnavailableException}. */
    Depts snapshot();

    /** {@link #snapshot()} 과 같되, 읽을 수 없으면 빈 목록(이름 표시 전용). */
    default Depts snapshotOrEmpty() {
        try {
            return snapshot();
        } catch (DeptUnavailableException e) {
            return Depts.EMPTY;
        }
    }

    /** 고정 목록 — 시험·MDM 이 꺼진 구성용. */
    static DeptLookup of(Depts depts) {
        return () -> depts;
    }
}
