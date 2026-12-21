package com.dongkuk.dmes.mdm.dma.naming;

import com.dongkuk.dmes.mdm.common.naming.NamingRules;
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

    /** 표기에 숫자 자리 {N} 이 든 숫자 틀 용어인지(2026-12-18). */
    public boolean numberTemplate() {
        return NamingRules.hasSlot(termName);
    }

    /**
     * 숫자 틀 용어의 {N} 을 숫자로 채운 사본(표기·영문명·약어·동의어·별칭). 용어 ID 는 그대로라 TERM_IDS 에는 틀 용어가 들어간다.
     * 숫자가 {N} 이면(컬럼 사전 틀 논리명) 그대로다.
     */
    public TermEntry withNumber(String number) {
        return new TermEntry(termId, fill(termName, number), senseNo, definition, context, fill(engName, number),
                fill(engAbbr, number), fill(synonymsJson, number), fill(aliasesJson, number), partIds);
    }

    private static String fill(String s, String number) {
        return s == null ? null : s.replace(NamingRules.NUMBER_SLOT, number);
    }
}
