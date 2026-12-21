package com.dongkuk.dmes.mdm.common.naming;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;

/** 숫자 자리 {N} 저장 규칙(2026-12-18). */
class NumberSlotRulesTest {

    private static String problem(String name, String abbr, String... synonyms) {
        return NamingRules.numberSlotProblem(name, abbr, List.of(synonyms), List.of());
    }

    @Test
    void 틀_용어는_표기와_약어에_한_번씩() {
        assertNull(problem("{N}번", "NO{N}", "{N}번째"));
        assertNull(problem("속성{N}", "ATTR{N}"));
        assertNull(problem("방향", "DIR", "향"), "보통 용어는 그대로");
        assertEquals("표기와 약어에 {N} 을 함께 넣거나 둘 다 빼세요.", problem("{N}번", "NO"));
        assertEquals("표기와 약어에 {N} 을 함께 넣거나 둘 다 빼세요.", problem("번", "NO{N}"));
        assertEquals("숫자 틀 용어는 약어가 필요합니다(예: 「{N}번」 → NO{N}).", problem("{N}번", null));
        assertEquals("숫자 자리 {N} 은 용어 하나에 한 번만 씁니다.", problem("{N}번{N}", "NO{N}"));
    }

    @Test
    void 중괄호는_N_모양만() {
        assertEquals("숫자 자리는 {N} 으로만 씁니다(「{n}번」).", problem("{n}번", "NO{n}"));
        assertEquals("숫자 자리는 {N} 으로만 씁니다(「NO{1}」).", problem("번", "NO{1}"));
    }

    @Test
    void 틀_모양_규칙() {
        assertEquals("{N} 만으로는 용어가 될 수 없습니다. 앞이나 뒤에 말을 붙이세요(예: {N}번).", problem("{N}", "N{N}"));
        assertEquals("{N} 바로 앞뒤에는 숫자를 둘 수 없습니다(「레벨2{N}」).", problem("레벨2{N}", "L{N}"));
    }

    @Test
    void 동의어는_틀_여부를_따른다() {
        assertEquals("숫자 틀 용어의 동의어·별칭에도 {N} 을 한 번 넣으세요(「번째」).", problem("{N}번", "NO{N}", "번째"));
        assertEquals("{N} 은 숫자 틀 용어에만 씁니다(「{N}향」). 표기와 약어에도 {N} 을 넣으세요.", problem("방향", "DIR", "{N}향"));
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
