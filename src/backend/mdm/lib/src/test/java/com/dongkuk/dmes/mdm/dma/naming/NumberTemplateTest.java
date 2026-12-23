package com.dongkuk.dmes.mdm.dma.naming;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/**
 * 용어 뒤 숫자·{N}(2026-12-21 결정) — {N} 은 용어 사전에 두지 않고 컬럼명에서 용어 뒤에 붙인다: 셀{N} → CEL{N}, 셀1 → CEL1.
 * 끝에 띄어 쓴 숫자는 순번이다: 두께 1 → THK_1. 숫자가 든 용어(레벨2 = L2)가 먼저다.
 */
class NumberTemplateTest {

    private static TermEntry term(long id, String name, String abbr, String aliases, Long... parts) {
        return new TermEntry(id, name, 1, "d", null, name, abbr, null, aliases, List.of(parts));
    }

    private static final TermEntry COIL = term(1, "코일", "COIL", "[\"강판(MES)\"]");
    private static final TermEntry WGT = term(2, "중량", "WGT", null);
    private static final TermEntry CELL = term(3, "셀", "CEL", null);
    private static final TermEntry L2 = term(4, "레벨2", "L2", null);
    private static final TermEntry NO = term(5, "번호", "NO", null);
    private static final TermEntry DIR = term(6, "방향", "DIR", null);
    private static final TermEntry WORKER = term(7, "작업자", "WRK", null);
    private static final TermEntry UID = term(8, "사번", "UID", null);
    private static final TermEntry WORKER_UID = term(9, "작업자사번", "WRK_UID", null, 7L, 8L);
    private static final TermEntry NO_ABBR = term(10, "비고", null, null);
    private static final TermEntry WORK1 = new TermEntry(11L, "작업", 1, "d", null, "Work", "WK", null, null);
    private static final TermEntry WORK2 = new TermEntry(12L, "작업", 2, "d", null, "Job", "JOB", null, null);

    private final ColumnNameComposer composer = new ColumnNameComposer(TermDictionary.of(
            List.of(COIL, WGT, CELL, L2, NO, DIR, WORKER, UID, WORKER_UID, NO_ABBR, WORK1, WORK2)));

    private String phys(String logical) {
        return composer.forward(logical).physName();
    }

    @Test
    void 용어_뒤_숫자는_그_용어_약어에_붙인다() {
        NameComposition c = composer.forward("코일{N}중량");

        assertEquals("COIL{N}_WGT", c.physName());
        assertEquals("코일{N} 중량", c.logicalName());
        assertFalse(c.placeholder());
        assertEquals(2, c.tokens().size(), "숫자는 따로 토큰이 되지 않는다 — TERM_IDS 는 코일·중량 둘");
        NameToken first = c.tokens().get(0);
        assertEquals(1L, first.selected().termId());
        assertEquals("{N}", first.number());
        assertEquals("코일{N}", first.surface());
        assertEquals("COIL{N}", first.abbr());
        assertNull(c.tokens().get(1).number());
        assertEquals("COIL1", phys("코일1"));
        assertEquals("COIL{N}", phys("코일{N}"));
        assertEquals("CEL1_DIR", phys("셀1 방향"), "한 글자 용어 뒤 한 자리 숫자도 붙인다");
        assertEquals("NO{N}_DIR", phys("번호{N} 방향"));
        assertEquals("COIL01_WGT", phys("코일01 중량"), "앞자리 0 은 그대로다");
    }

    @Test
    void 가운데_띄어_쓴_숫자는_앞_용어에_붙이고_끝에_띄어_쓴_숫자는_순번이다() {
        assertEquals("COIL{N}_WGT", phys("코일 {N} 중량"));
        assertEquals("코일1 중량", composer.forward("코일 1 중량").logicalName());
        assertEquals("COIL_WGT_{N}", phys("코일 중량 {N}"));
        assertEquals("COIL_WGT_1", phys("코일 중량 1"));
        assertEquals("코일 중량 1", composer.forward("코일 중량 1").logicalName());
        assertEquals("COIL_WGT1", phys("코일 중량1"), "붙여 쓰면 끝에서도 약어에 붙인다");
        assertEquals("CEL{N}_WGT_{N}", phys("셀{N} 중량 {N}"));
    }

    @Test
    void 논리명을_다시_분해해도_같은_물리명이다() {
        for (String in : List.of("코일{N}중량", "코일 {N} 중량", "코일 중량 {N}", "코일 중량1", "셀1 방향", "강판2 중량", "작업자 사번 3", "레벨2 {N}")) {
            NameComposition c = composer.forward(in);
            assertEquals(c.physName(), composer.forward(c.logicalName()).physName(), in);
        }
        for (String p : List.of("COIL1", "COIL_1", "COIL{N}_WGT", "COIL_WGT_{N}", "CEL12_DIR", "L2_DIR")) {
            assertEquals(p, composer.forward(composer.reverse(p).logicalName()).physName(), p);
        }
    }

    @Test
    void 숫자가_든_용어가_먼저이고_숫자_중간에서_자르지_않는다() {
        assertEquals("L2_DIR", phys("레벨2 방향"));
        assertEquals("L2_{N}", phys("레벨2 {N}"));
        NameComposition c = composer.forward("레벨23");
        assertTrue(c.placeholder(), "L2 + 3 이 아니다");
        assertEquals("레벨", c.tokens().get(0).surface().replace(c.tokens().get(0).number(), ""));
        assertTrue(composer.forward("레벨2 {N} 방향").placeholder(), "L2{N} 은 L21 과 섞여 만들지 않는다");
    }

    @Test
    void 앞에_용어가_없는_숫자는_모르는_자리다() {
        assertEquals("***_COIL", phys("{N}번 코일"));
        assertEquals("***_COIL", phys("1 코일"));
        assertTrue(composer.forward("코일1차").placeholder(), "뒤에 모르는 말이 붙은 숫자는 앞 용어에 붙이지 않는다");
        assertEquals("COIL", composer.forward("코일1차").tokens().get(0).abbr());
    }

    @Test
    void 미등록_낱말의_숫자는_떼어_둔다() {
        NameToken t = composer.forward("압연롤{N} 방향").tokens().get(0);
        assertEquals(TokenStatus.UNKNOWN, t.status());
        assertEquals("압연롤{N}", t.surface());
        assertEquals("{N}", t.number(), "용어 등록은 숫자를 뗀 압연롤 로 한다");
        assertEquals("***", t.abbr());
        assertEquals("***_DIR", phys("압연롤{N} 방향"));
        NameToken noAbbr = composer.forward("비고1").tokens().get(0);
        assertEquals(TokenStatus.NO_ABBR, noAbbr.status());
        assertEquals("***", noAbbr.abbr());
        assertEquals("H2SO4", composer.forward("H2SO4").tokens().get(0).surface(), "숫자가 섞인 말은 자르지 않는다");
        assertNull(composer.forward("H2SO4").tokens().get(0).number());
    }

    @Test
    void 따옴표_묶음에도_숫자를_붙인다() {
        for (String in : List.of("\"압연롤{N}\" 방향", "\"압연롤\"{N} 방향")) {
            NameToken t = composer.forward(in).tokens().get(0);
            assertEquals("압연롤{N}", t.surface(), in);
            assertEquals("{N}", t.number(), in);
        }
        assertEquals("COIL{N}", phys("\"코일\"{N}"));
        assertNull(composer.forward("\"압연1\"").tokens().get(0).number(), "따옴표 안 보통 숫자는 묶은 그대로다");
    }

    @Test
    void 합성어와_별칭과_동음이의어도_숫자를_지킨다() {
        NameComposition spaced = composer.forward("작업자 사번1");
        assertEquals("WRK_UID1", spaced.physName());
        assertEquals(List.of(9L), spaced.tokens().stream().map(t -> t.selected().termId()).toList());
        assertEquals("작업자 사번1", spaced.logicalName());
        assertEquals("WRK_UID_2", phys("작업자 사번 2"));

        NameComposition alias = composer.forward("강판1 중량");
        assertEquals("강판1 중량", alias.logicalName(), "별칭은 입력한 말 그대로");
        assertEquals("COIL1_WGT", alias.physName());
        assertEquals(List.of("강판1"), TermDictionary.aliasWords(alias.tokens().get(0).candidates().get(0).term()));

        NameToken work = composer.forward("작업{N} 방향").tokens().get(0);
        assertEquals(TokenStatus.AMBIGUOUS, work.status());
        assertEquals(List.of("WK{N}", "JOB{N}"), work.candidates().stream().map(c -> c.term().engAbbr()).toList());
        assertEquals("작업{N}", work.candidates().get(1).term().termName());
    }

    @Test
    void 역분해는_약어_뒤_숫자와_끝_순번을_푼다() {
        assertEquals("셀1 방향", composer.reverse("CEL1_DIR").logicalName());
        assertEquals("셀{N} 방향", composer.reverse("cel{n}_dir").logicalName());
        assertEquals("코일 중량 3", composer.reverse("COIL_WGT_3").logicalName());
        assertEquals("레벨2 방향", composer.reverse("L2_DIR").logicalName());
        assertTrue(composer.reverse("CELX_DIR").placeholder());
        assertTrue(composer.reverse("COIL_1_WGT").placeholder(), "가운데 숫자 조각은 순번이 아니다");
    }

    @Test
    void 실제_물리명에서_사전에서_찾을_이름을_만든다() {
        assertEquals(List.of("CEL1_DIR", "CEL{N}_DIR"), names("cel1_dir"));
        assertEquals(List.of("COIL_WGT_3", "COIL_WGT_{N}", "COIL_WGT"), names("COIL_WGT_3"));
        assertEquals(List.of("CEL1_WGT_3", "CEL1_WGT_{N}", "CEL{N}_WGT_{N}", "CEL1_WGT", "CEL{N}_WGT"), names("CEL1_WGT_3"));
        assertEquals(List.of("L2_DIR"), names("L2_DIR"));
        ColumnNameComposer.PhysTemplate last = composer.physTemplates("CEL1_WGT_3").get(4);
        assertEquals(List.of("1"), last.numbers());
        assertEquals("3", last.index());
        assertEquals("셀1 중량 3", ColumnNameComposer.fillNumbers("셀{N} 중량", last.numbers(), last.index()));
    }

    private List<String> names(String phys) {
        return composer.physTemplates(phys).stream().map(ColumnNameComposer.PhysTemplate::phys).toList();
    }

    @Test
    void 이관_분해는_숫자를_따로_둔다() {
        NameComposition c = composer.forward("코일 중량1", ComposeOptions.migration(Map.of()));
        assertEquals(List.of("코일", "중량", "1"), c.tokens().stream().map(NameToken::surface).toList());
        assertEquals(TokenStatus.UNKNOWN, c.tokens().get(2).status());
        assertTrue(composer.reverse("CEL1_DIR", ComposeOptions.migration(Map.of())).placeholder(), "역분해도 같다");
    }

    @Test
    void 숫자가_붙은_꼬리도_도메인을_추천한다() {
        List<DomainEntry> domains = List.of(new DomainEntry(1L, "중량", "WGT"), new DomainEntry(2L, "중량1", "WGT1"));
        assertEquals(1L, DomainSuggester.recommended(DomainSuggester.suggest("COIL_WGT{N}", domains)).domainId());
        assertEquals(1L, DomainSuggester.recommended(DomainSuggester.suggest("COIL_WGT_3", domains)).domainId());
        assertEquals(2L, DomainSuggester.recommended(DomainSuggester.suggest("COIL_WGT1", domains)).domainId(), "그대로 맞는 것이 먼저");
    }

    @Test
    void 옛_숫자_틀_용어는_색인하지_않는다() {
        TermDictionary dict = TermDictionary.of(List.of(term(20, "{N}번", "NO{N}", null), DIR));
        assertTrue(dict.candidates("N번").isEmpty());
        assertNull(dict.byAbbr("NO{N}"));
        assertEquals("***_DIR", new ColumnNameComposer(dict).forward("1번 방향").physName());
    }
}
