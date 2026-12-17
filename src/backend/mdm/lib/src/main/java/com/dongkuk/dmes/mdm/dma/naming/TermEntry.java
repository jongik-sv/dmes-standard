package com.dongkuk.dmes.mdm.dma.naming;

import java.util.List;

/**
 * 분해에 쓰는 용어 한 건(TB_MDM_TERM 의 필요한 칸만). synonymsJson·aliasesJson 은 DB 의 JSON 텍스트 그대로다.
 * {@code partIds} 는 구성 용어 ID(순서 있음) — 비어 있지 않으면 합성어다(D-172).
 */
public record TermEntry(Long termId, String termName, int senseNo, String definition, String context,
                        String engName, String engAbbr, String synonymsJson, String aliasesJson, List<Long> partIds) {

    public TermEntry {
        partIds = partIds == null ? List.of() : partIds.stream().filter(java.util.Objects::nonNull).toList();
    }

    /** 단일어(구성 용어 없음). */
    public TermEntry(Long termId, String termName, int senseNo, String definition, String context,
                     String engName, String engAbbr, String synonymsJson, String aliasesJson) {
        this(termId, termName, senseNo, definition, context, engName, engAbbr, synonymsJson, aliasesJson, List.of());
    }

    /** 구성 용어가 있는 합성어인지(D-172). */
    public boolean compound() {
        return !partIds.isEmpty();
    }
}
