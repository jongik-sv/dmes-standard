package com.dongkuk.dmes.mcm.adapter;

import com.dongkuk.dmes.cactus.mdm.MdmMasterCodes;
import com.dongkuk.dmes.mcm.widget.query.QueryCodeLookup;
import java.util.LinkedHashSet;
import java.util.Set;
import com.dongkuk.dmes.mdm.engine.code.CodeResolver.CodeListEntry;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

/**
 * 입력 조건 {@code codeGroup} 을 MDM 마루 코드로 확인한다(2026-12-05, 옛 {@code TB_SEC_CODE_ITEM} 조회 대체). {@code codeGroup} 은 마루 코드 ID 다.
 * 목록은 {@link MdmMasterCodes}(MDM 캐시)가 주고 따로 보관하지 않는다. mcm-core 는 cactus 에 의존하지 않으므로(McmCoreArchitectureTest)
 * 포트({@link QueryCodeLookup})는 mcm-core 에, 구현은 이 cactus 어댑터 패키지에 둔다.
 *
 * <p>실패 닫힘: MDM 을 받을 수 없거나 MDM 캐시가 꺼져 있으면({@code cactus.mdm.enabled=false}) 던진다. 실행은 {@code WidgetQueryExecutor.safeLookup},
 * 저장은 {@code QueryParams.requireCodeGroups} 가 안전한 문구로 바꾼다. 빈 집합·{@code false} 로 바꾸지 않는다 — 장애가 「없는 그룹」·「허용 안 된 값」으로 보이면 안 된다.
 */
@Service
public class MdmQueryCodeLookup implements QueryCodeLookup {

    /** 마루 코드 ID 길이 상한(TB_MDM_CODE.MARU_CODE_ID). 넘으면 MDM 에 묻지 않는다. */
    static final int MAX_ID_LEN = 50;

    private final ObjectProvider<MdmMasterCodes> codes;

    public MdmQueryCodeLookup(ObjectProvider<MdmMasterCodes> codes) {
        this.codes = codes;
    }

    /** 지금 적용 버전의 BASE 항목 코드. 없는 코드·DEPRECATED 는 빈 집합. */
    @Override
    public Set<String> items(String groupCd) {
        if (!wellFormed(groupCd)) return Set.of();
        Set<String> out = new LinkedHashSet<>();
        for (CodeListEntry e : codes().list(groupCd, null)) out.add(e.code());
        return Set.copyOf(out);
    }

    /** 코드가 있고, DEPRECATED 가 아니고, 지금 적용할 버전이 있는가 — 정의를 저장할 때만 부른다. */
    @Override
    public boolean groupExists(String groupCd) {
        return wellFormed(groupCd) && codes().usable(groupCd);
    }

    private static boolean wellFormed(String groupCd) {
        return groupCd != null && !groupCd.isBlank() && groupCd.length() <= MAX_ID_LEN;
    }

    private MdmMasterCodes codes() {
        MdmMasterCodes c = codes.getIfAvailable();
        if (c == null) throw new IllegalStateException("MDM 캐시가 꺼져 있어 코드 그룹을 확인할 수 없다(cactus.mdm.enabled=false)");
        return c;
    }
}
