package com.dongkuk.dmes.mcm.adapter;

import com.dongkuk.dmes.cactus.mdm.MdmMasterCodes;
import com.dongkuk.dmes.mcm.common.code.MasterCodeLookup;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;
import com.dongkuk.dmes.mdm.engine.code.CodeResolver.CodeListEntry;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;

/**
 * 마스터 코드 칸(위젯 분류 {@code WIDGET_CTG}·맞춤 레포트 분류 {@code USRQ_CTG} 등)의 저장 값을 MDM 마스터 코드로 확인한다(2026-12-14).
 * 목록은 {@link MdmMasterCodes}(MDM 캐시)가 주고 따로 보관하지 않는다. 포트({@link MasterCodeLookup})는 mcm-core 에 있다.
 *
 * <p>실패 닫힘: MDM 을 받을 수 없으면({@code MdmUnavailableException}) 그대로 던지고, MDM 캐시가 꺼져 있으면({@code cactus.mdm.enabled=false})
 * {@link IllegalStateException} 을 던진다. 저장 쪽 {@code MasterCodeCheck} 가 안전한 문구로 바꾼다. {@code false}·빈 집합으로 바꾸지 않는다.
 */
@Service
public class MdmMasterCodeLookup implements MasterCodeLookup {

    /** 마스터 코드 ID 길이 상한(TB_MDM_CODE.MARU_CODE_ID). 넘으면 MDM 에 묻지 않는다. */
    static final int MAX_ID_LEN = 50;

    private final ObjectProvider<MdmMasterCodes> codes;

    public MdmMasterCodeLookup(ObjectProvider<MdmMasterCodes> codes) {
        this.codes = codes;
    }

    /** 값이 지금 적용 버전의 BASE 항목에 있는가. 코드 ID 형식이 틀리거나 값이 비면 MDM 에 묻지 않고 {@code false}. */
    @Override
    public boolean isValid(String codeId, String value) {
        if (value == null || value.isBlank()) return false;
        return items(codeId).contains(value);
    }

    /** 지금 적용 버전의 BASE 항목 코드. 없는 코드·DEPRECATED 는 빈 집합. */
    @Override
    public Set<String> items(String codeId) {
        if (!wellFormed(codeId)) return Set.of();
        Set<String> out = new LinkedHashSet<>();
        for (CodeListEntry e : codes().list(codeId, null)) out.add(e.code());
        return Set.copyOf(out);
    }

    @Override
    public Map<String, String> names(String codeId) {
        if (!wellFormed(codeId)) return Map.of();
        Map<String, String> out = new LinkedHashMap<>();
        for (CodeListEntry e : codes().list(codeId, null)) out.put(e.code(), e.name() == null || e.name().isBlank() ? e.code() : e.name());
        return out;
    }

    private static boolean wellFormed(String codeId) {
        return codeId != null && !codeId.isBlank() && codeId.length() <= MAX_ID_LEN;
    }

    private MdmMasterCodes codes() {
        MdmMasterCodes c = codes.getIfAvailable();
        if (c == null) throw new IllegalStateException("MDM 캐시가 꺼져 있어 마스터 코드를 확인할 수 없다(cactus.mdm.enabled=false)");
        return c;
    }
}
