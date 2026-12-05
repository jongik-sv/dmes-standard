package com.dongkuk.dmes.mcm.widget.query;

import java.util.Set;

/**
 * 입력 조건 {@code codeGroup} 이 가리키는 공통코드 그룹 조회 포트(스펙 2026-10-10-custom-report-v2-design §3.1).
 * 구현(mcm/lib {@code adapter.MdmQueryCodeLookup})은 MDM 마루 코드(캐시)를 읽는다 — {@code codeGroup} 은 마루 코드 ID 다.
 */
public interface QueryCodeLookup {

    /** 그룹의 지금 쓰는 항목 코드. 그룹이 없으면 빈 집합. */
    Set<String> items(String groupCd);

    /** 그룹이 있고 사용 중인가 — 정의를 저장할 때만 확인한다. */
    boolean groupExists(String groupCd);
}
