package com.dongkuk.dmes.mdm.dma.naming;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * 숫자 틀 용어(2026-12-18 결정) — 표기·약어의 {N} 자리에 숫자를 채운다: 「{N}번」(NO{N}) → 1번 = NO1, 12번째 = NO12.
 * 고정 용어가 같은 길이면 먼저다(레벨2 = L2). 컬럼 사전 틀 논리명의 {N} 은 그대로 둔다(NO{N}_DIR).
 */
class NumberTemplateTest {

    private static final TermEntry NO = new TermEntry(20L, "{N}번", 1, "몇 번째", null, "No. {N}", "NO{N}", "[\"{N}번째\"]", null);
    private static final TermEntry DIR = new TermEntry(21L, "방향", 1, "d", null, "Direction", "DIR", null, null);
    private static final TermEntry ATTR = new TermEntry(22L, "속성{N}", 1, "d", null, "Attribute {N}", "ATTR{N}", null, null);
    private static final TermEntry NAME = new TermEntry(23L, "명", 1, "d", null, "Name", "NM", "[\"이름\"]", null);
    private static final TermEntry L2 = new TermEntry(24L, "레벨2", 1, "d", null, "Level 2", "L2", "[\"L2\"]", null);
    private static final TermEntry LEVEL = new TermEntry(25L, "레벨{N}", 1, "d", null, "Level {N}", "LV{N}", null, null);
    private static final TermEntry CELL = new TermEntry(26L, "셀", 1, "d", null, "Cell", "CEL", null, null);

    private final ColumnNameComposer composer = new ColumnNameComposer(TermDictionary.of(List.of(NO, DIR, ATTR, NAME, L2, LEVEL, CELL)));

    @Test
    void 숫자_틀은_숫자를_채운_약어와_표기를_쓴다() {
        NameComposition c = composer.forward("1번 방향");

        NameToken first = c.tokens().get(0);
        assertEquals(TokenStatus.MATCHED, first.status());
        assertEquals(20L, first.selected().termId(), "TERM_IDS 에는 틀 용어가 들어간다");
        assertEquals("1번", first.selected().termName());
        assertEquals("NO1", first.abbr());
        assertEquals("NO1_DIR", c.physName());
        assertEquals("1번 방향", c.logicalName());
        assertFalse(c.placeholder());
    }

    @Test
    void 숫자_틀_동의어는_입력한_말을_남긴다() {
        NameComposition c = composer.forward("12번째 방향");

        assertEquals(TokenStatus.SYNONYM, c.tokens().get(0).status());
        assertEquals("NO12_DIR", c.physName());
        assertEquals("12번째 방향", c.logicalName());
    }

    @Test
    void 입력의_숫자_자리는_틀_그대로_둔다() {
        NameComposition c = composer.forward("{N}번 방향");

        assertEquals("NO{N}_DIR", c.physName());
        assertEquals("{N}번 방향", c.logicalName());
        assertFalse(c.placeholder());
    }

    @Test
    void 고정_용어가_같은_길이면_먼저다() {
        assertEquals("L2_DIR", composer.forward("레벨2 방향").physName());
        assertEquals("LV23_DIR", composer.forward("레벨23 방향").physName(), "숫자 틀이 더 길면 틀이다");
        assertEquals("L2_DIR", composer.forward("L2 방향").physName());
    }

    @Test
    void 띄어_쓴_숫자는_틀에_맞으면_앞_덩어리와_붙인다() {
        NameComposition c = composer.forward("속성 01 이름");

        assertEquals("ATTR01_NM", c.physName(), "앞자리 0 은 그대로다(ATTR%02d)");
        assertEquals("속성01 이름", c.logicalName());
        assertEquals("NO3_DIR", composer.forward("3 번 방향").physName(), "뒤 덩어리와도 붙인다");
    }

    @Test
    void 컬럼_하나에_숫자_자리가_여럿일_수_있다() {
        assertEquals("NO1_ATTR02_NM", composer.forward("1번 속성02 이름").physName());
        assertEquals("NO{N}_ATTR{N}_NM", composer.forward("{N}번 속성{N} 이름").physName());
    }

    @Test
    void 틀이_없는_숫자는_예전처럼_모르는_자리다() {
        NameComposition c = composer.forward("셀1 방향");

        assertEquals("***_DIR", c.physName(), "한 글자 용어 + 한 글자 미등록은 묶는다(I3b) — 셀{N} 틀을 등록해야 CEL1");
        assertTrue(c.placeholder());
        ColumnNameComposer plain = new ColumnNameComposer(TermDictionary.of(List.of(DIR)));
        assertEquals("***_DIR", plain.forward("1번 방향").physName());
    }

    @Test
    void 역분해는_숫자_틀_약어를_찾는다() {
        assertEquals("1번 방향", composer.reverse("NO1_DIR").logicalName());
        assertEquals("{N}번 방향", composer.reverse("NO{N}_DIR").logicalName());
        assertEquals("속성01 명", composer.reverse("ATTR01_NM").logicalName());
        assertEquals("레벨2 방향", composer.reverse("L2_DIR").logicalName());
        assertEquals("레벨7 방향", composer.reverse("LV7_DIR").logicalName());
        assertTrue(composer.reverse("NOX_DIR").placeholder(), "숫자가 아니면 틀이 아니다");
    }

    @Test
    void 실제_물리명에서_사전_틀_물리명을_만든다() {
        ColumnNameComposer.PhysTemplate t = composer.physTemplate("no1_dir");
        assertEquals("NO{N}_DIR", t.phys());
        assertEquals(List.of("1"), t.numbers());
        assertNull(t.index());

        ColumnNameComposer.PhysTemplate array = composer.physTemplate("ATTR01_NM_3");
        assertEquals("ATTR{N}_NM", array.phys());
        assertEquals(List.of("01"), array.numbers());
        assertEquals("3", array.index(), "끝 숫자 조각은 배열 첨자다");

        assertEquals("L2_DIR", composer.physTemplate("L2_DIR").phys(), "고정 약어는 그대로");
        assertEquals("1번 방향", ColumnNameComposer.fillNumbers("{N}번 방향", List.of("1"), null));
        assertEquals("방향 3", ColumnNameComposer.fillNumbers("방향", List.of(), "3"));
    }

    @Test
    void 숫자_틀은_표면형_약어_색인에_넣지_않는다() {
        TermDictionary dict = TermDictionary.of(List.of(NO, DIR));

        assertTrue(dict.candidates("N번").isEmpty(), "{N} 의 중괄호를 지운 N번 으로 색인하지 않는다");
        assertNull(dict.byAbbr("NO{N}"));
        assertEquals(20L, dict.byAbbrNumber("NO15").template().termId());
        assertEquals("15", dict.byAbbrNumber("no15").number());
    }
}
