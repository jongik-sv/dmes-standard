package com.dongkuk.dmes.mdm.dma.erdEdit.standard;

import com.dongkuk.dmes.mdm.dma.erdEdit.model.ErdColumn;
import com.dongkuk.dmes.mdm.dma.erdEdit.model.ErdModel;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** 컬럼 표준 판정(스펙 2.1-3). 저장하지 않고 읽을 때 계산한다. 도메인 타입 비교는 {@link ErdTypeMapping#sameType} 이 한다(S2-3). */
public final class ErdStandardJudge {

    private ErdStandardJudge() {
    }

    public static Map<String, ErdColumnStatus> judge(ErdModel m, ErdDictionary d) {
        return judge(m, d, m.columns.keySet());
    }

    public static Map<String, ErdColumnStatus> judge(ErdModel m, ErdDictionary d, Collection<String> columnIds) {
        Map<String, Set<String>> typesByPhys = new HashMap<>();
        for (ErdColumn c : m.columns.values()) {
            typesByPhys.computeIfAbsent(c.phys, k -> new HashSet<>()).add(typeKey(c));
        }
        Map<String, ErdColumnStatus> out = new LinkedHashMap<>();
        for (String id : columnIds) {
            ErdColumn c = m.columns.get(id);
            if (c == null) continue;
            ErdColumnStatus s;
            // 숫자·순번 — CEL1_THK 는 사전 CEL{N}_THK, COIL_ID_3 은 사전 COIL_ID(또는 COIL_ID_{N}) 로 판정한다
            List<String> keys = d.lookupPhys(c.phys);
            if (d.columnPhys.contains(c.phys) || keys.stream().anyMatch(d.columnPhys::contains)) s = ErdColumnStatus.OK;
            else if (d.aliasPhys.contains(c.phys) || keys.stream().anyMatch(d.aliasPhys::contains)) s = ErdColumnStatus.ALIAS;
            else if (d.reverse(keys.get(keys.size() - 1)).placeholder()) s = ErdColumnStatus.MISS;
            else s = ErdColumnStatus.NEW;
            if (c.domainId != null) {
                var dom = d.domain(c.domainId);
                if (dom.isPresent() && !ErdTypeMapping.sameType(c, dom.get().dataType(), dom.get().length(), dom.get().scale())) {
                    s = s.worse(ErdColumnStatus.DOMAIN);
                }
            }
            if (typesByPhys.getOrDefault(c.phys, Set.of()).size() > 1) s = s.worse(ErdColumnStatus.TYPE);
            out.put(id, s);
        }
        return out;
    }

    static String typeKey(ErdColumn c) {
        return c.dataType + "(" + c.length + "," + c.scale + ")";
    }
}
