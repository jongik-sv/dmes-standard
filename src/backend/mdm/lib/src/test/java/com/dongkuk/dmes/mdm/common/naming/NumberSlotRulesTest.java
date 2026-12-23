package com.dongkuk.dmes.mdm.common.naming;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;

/** 숫자 자리 {N} 저장 규칙(2026-12-21 — 용어에는 넣지 않고 컬럼명에만 쓴다). */
class NumberSlotRulesTest {

    private static String problem(String name, String abbr, String... synonyms) {
        return NamingRules.numberSlotProblem(name, abbr, List.of(synonyms), List.of());
    }

    @Test
    void 용어에는_숫자_자리를_넣지_않는다() {
        assertNull(problem("방향", "DIR", "향"));
        assertNull(problem("레벨2", "L2"), "숫자가 든 용어는 된다");
        for (String bad : new String[] {problem("셀{N}", "CEL"), problem("셀", "CEL{N}"), problem("셀", "CEL", "세포{N}"), problem("셀{n}", "CEL"),
                NamingRules.numberSlotProblem("셀", "CEL", List.of(), List.of("칸{N}"))}) {
            assertTrue(bad.startsWith("숫자 자리 {N} 은 용어에 넣을 수 없습니다"), bad);
        }
    }

    @Test
    void 이름_끝_숫자() {
        assertEquals("{N}", NamingRules.trailingNumber("CEL{N}"));
        assertEquals("12", NamingRules.trailingNumber("CEL12"));
        assertNull(NamingRules.trailingNumber("CEL{N}_DIR"));
    }

    @Test
    void 컬럼_사전_물리명은_숫자_자리를_허용하고_룰_ID_는_그대로() {
        assertTrue(NamingRules.COLUMN_PHYS_NAME.matcher("NO{N}_DIR").matches());
        assertTrue(NamingRules.COLUMN_PHYS_NAME.matcher("NO{N}_ATTR{N}_NM").matches());
        assertTrue(NamingRules.COLUMN_PHYS_NAME.matcher("ROLE_ID").matches());
        assertFalse(NamingRules.COLUMN_PHYS_NAME.matcher("{N}COT").matches(), "영문으로 시작");
        assertFalse(NamingRules.COLUMN_PHYS_NAME.matcher("NO{n}").matches());
        assertFalse(NamingRules.STD_PHYS_NAME.matcher("NO{N}").matches());
        assertEquals(2, NamingRules.slotCount("{N}번 속성{N}"));
    }
}
