package com.dongkuk.dmes.mcm.common.code;

import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * 마루 코드(MDM) 값 확인 포트(2026-12-14) — 위젯 분류({@code WIDGET_CTG})·맞춤 레포트 분류({@code USRQ_CTG})처럼 마루 코드 값을 담는 칸을
 * 저장할 때 서버에서 값을 확인한다. mcm-core 는 cactus 에 의존하지 않으므로(McmCoreArchitectureTest) 포트는 여기에,
 * 구현(mcm/lib {@code adapter.MdmMasterCodeLookup})은 cactus 어댑터 패키지에 둔다.
 *
 * <p>실패 닫힘: MDM 을 받을 수 없으면 구현은 던진다. {@code false}·빈 집합으로 바꾸지 않는다 — 장애가 「없는 코드」로 보이면 안 된다.
 * 호출자는 {@link MasterCodeCheck} 로 확인한다.
 */
public interface MasterCodeLookup {

    /** 마루 코드 {@code codeId} 의 지금 쓰는 항목(BASE)에 {@code value} 가 있는가. 없는 코드·DEPRECATED 는 {@code false}. */
    boolean isValid(String codeId, String value);

    /** 마루 코드 {@code codeId} 의 지금 쓰는 항목 코드(BASE). 없는 코드·DEPRECATED 는 빈 집합. */
    Set<String> items(String codeId);

    /** 지금 쓰는 항목의 코드 → 이름. 이름을 주지 않는 구현이면 코드가 곧 이름이다. */
    default Map<String, String> names(String codeId) {
        return items(codeId).stream().collect(Collectors.toMap(c -> c, c -> c));
    }
}
