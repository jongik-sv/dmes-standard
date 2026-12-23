package com.dongkuk.dmes.mdm.dma.naming;

import com.dongkuk.dmes.mdm.common.support.MdmJsonLists;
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

    /**
     * 뒤에 숫자를 붙인 사본(표기·영문명·약어·동의어·별칭). 용어 ID 는 그대로라 TERM_IDS 에는 원래 용어가 들어간다.
     * {@code index} 면 끝에 띄어 쓴 순번이다 — 「두께」·THK + 1 → 「두께 1」·THK_1, 아니면 붙인다 — 「셀」·CEL + 1 → 「셀1」·CEL1.
     */
    public TermEntry withNumber(String number, boolean index) {
        String tail = index ? " " + number : number;
        String abbr = engAbbr == null || engAbbr.isBlank() ? engAbbr : engAbbr.trim() + (index ? "_" : "") + number;
        return new TermEntry(termId, termName + tail, senseNo, definition, context, engName == null ? null : engName + " " + number,
                abbr, tailed(synonymsJson, tail), tailed(aliasesJson, tail), partIds);
    }

    private static String tailed(String json, String tail) {
        List<String> words = TermDictionary.parseSurfaces(json);
        return words.isEmpty() ? null : MdmJsonLists.writeStrings(words.stream().map(w -> w + tail).toList());
    }
}
