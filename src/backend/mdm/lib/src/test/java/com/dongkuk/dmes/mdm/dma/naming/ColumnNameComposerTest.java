package com.dongkuk.dmes.mdm.dma.naming;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * TSK-04-04 design.md §3.2 F1~F9·R1~R4 — 한국어 → 물리명 분해와 물리명 → 논리명 역분해(불변 규칙 I1~I8·I23).
 */
class ColumnNameComposerTest {

    private final ColumnNameComposer composer = new ColumnNameComposer(NamingFixtures.defaultDictionary());

    @Test
    void F1_띄어쓰기와_붙여_쓴_덩어리를_나눠_약어를_밑줄로_잇는다() {
        NameComposition c = composer.forward("원재료 코일두께");

        assertEquals(List.of("원재료", "코일", "두께"), surfaces(c));
        assertTrue(c.tokens().stream().allMatch(t -> t.status() == TokenStatus.MATCHED));
        assertEquals("RMTL_COIL_THK", c.physName());
        assertEquals("원재료 코일 두께", c.logicalName());
        assertFalse(c.placeholder());
        assertEquals(Direction.FORWARD, c.direction());
        assertEquals(List.of(1, 2, 3), c.tokens().stream().map(NameToken::seq).toList());
    }

    @Test
    void F2_미등록_토큰은_자리_표시자가_된다() {
        NameComposition c = composer.forward("원재료 코일두께 편차");

        NameToken last = c.tokens().get(3);
        assertEquals(TokenStatus.UNKNOWN, last.status());
        assertEquals("편차", last.surface());
        assertEquals("***", last.abbr());
        assertNull(last.selected());
        assertEquals("RMTL_COIL_THK_***", c.physName());
        assertEquals("원재료 코일 두께 편차", c.logicalName());
        assertTrue(c.placeholder());
    }

    @Test
    void F3_왼쪽부터_최장_일치() {
        NameComposition c = composer.forward("원재료코일");

        assertEquals(List.of("원재료", "코일"), surfaces(c));
        assertEquals("RMTL_COIL", c.physName());
    }

    @Test
    void F4_별칭은_입력한_말을_논리명에_남기고_물리명은_대표_용어_약어다() {
        // D-170 — 같은 용어를 익숙한 말로 부른다. 논리명은 입력한 말, 물리명은 대표 용어 약어 하나다.
        NameComposition c = composer.forward("원자재 두께");

        NameToken first = c.tokens().get(0);
        assertEquals(TokenStatus.SYNONYM, first.status());
        assertEquals("원자재", first.surface());
        assertEquals("원재료", first.selected().termName());
        assertEquals("원자재", ColumnNameComposer.wordOf(first));
        assertEquals("RMTL", first.abbr());
        assertEquals("원자재 두께", c.logicalName());
        assertEquals("RMTL_THK", c.physName());
    }

    @Test
    void F4b_동의어는_대표_용어로_바꾼다() {
        // 동의어는 다른 시스템의 말이다(2026-12-21) — 논리명에 남기지 않고 대표 용어 이름으로 바꾼다.
        NameComposition c = composer.forward("COILID 두께");

        NameToken first = c.tokens().get(0);
        assertEquals("COILID", first.surface());
        assertEquals("코일", ColumnNameComposer.wordOf(first));
        assertEquals("코일 두께", c.logicalName());
        assertEquals("COIL_THK", c.physName());
    }

    @Test
    void F4c_대표_용어와_미등록은_글자_그대로다() {
        NameComposition c = composer.forward("원재료 편차");

        assertEquals("원재료", ColumnNameComposer.wordOf(c.tokens().get(0)));
        assertEquals("편차", ColumnNameComposer.wordOf(c.tokens().get(1)));
    }

    @Test
    void F5_여러_용어의_별칭이면_AMBIGUOUS_이고_정렬_첫째를_고른다() {
        NameComposition c = composer.forward("배치");

        NameToken token = c.tokens().get(0);
        assertEquals(TokenStatus.AMBIGUOUS, token.status());
        assertEquals(List.of(3L, 4L), token.candidates().stream().map(x -> x.term().termId()).toList());
        assertEquals("코일", token.selected().termName());
        assertEquals("배치", c.logicalName(), "첫 후보가 별칭으로 걸렸으므로 입력한 말을 남긴다");
        assertEquals("COIL", c.physName());
        assertFalse(c.placeholder());
    }

    @Test
    void F5b_정렬은_via_다음_senseNo_다음_termId() {
        // via 순서는 NAME < ALIAS < SYNONYM(2026-12-21 — MES 안의 말이 다른 시스템 말보다 앞)
        TermDictionary dict = TermDictionary.of(List.of(
                new TermEntry(9L, "배치", 2, "d", null, null, "BAT2", null, null),
                new TermEntry(8L, "로트", 1, "d", null, null, "LOT", "[\"배치\"]", null),
                new TermEntry(7L, "배치", 1, "d", null, null, "BAT", null, null),
                new TermEntry(6L, "묶음", 1, "d", null, null, "BND", null, "[\"배치\"]")));

        NameToken token = new ColumnNameComposer(dict).forward("배치").tokens().get(0);

        assertEquals(List.of(7L, 9L, 6L, 8L), token.candidates().stream().map(x -> x.term().termId()).toList());
        assertEquals(7L, token.selected().termId());
    }

    @Test
    void F6_빈_사전에서도_예외_없이_모두_UNKNOWN() {
        NameComposition c = new ColumnNameComposer(TermDictionary.of(List.of())).forward("원재료 코일두께");

        assertEquals(List.of("원재료", "코일두께"), surfaces(c));
        assertTrue(c.tokens().stream().allMatch(t -> t.status() == TokenStatus.UNKNOWN));
        assertEquals("***_***", c.physName());
        assertTrue(c.placeholder());
    }

    @Test
    void F7_한글_영숫자_밖의_문자는_덩어리_구분자다() {
        NameComposition c = composer.forward("두께(mm)/코일");

        assertEquals(List.of("두께", "mm", "코일"), surfaces(c));
        assertEquals("THK_***_COIL", c.physName());
    }

    @Test
    void F8a_미등록_구간은_다음_표면형_시작_직전까지() {
        NameComposition c = composer.forward("편차두께");

        assertEquals(List.of("편차", "두께"), surfaces(c));
        assertEquals(TokenStatus.UNKNOWN, c.tokens().get(0).status());
        assertEquals(TokenStatus.MATCHED, c.tokens().get(1).status());
    }

    @Test
    void F8b_사전에_차만_있어도_한_글자_미등록은_붙은_한_글자_용어와_묶는다() {
        NameComposition c = new ColumnNameComposer(NamingFixtures.withCha()).forward("편차두께");

        assertEquals(List.of("편차", "두께"), surfaces(c));
        assertEquals(List.of(TokenStatus.UNKNOWN, TokenStatus.MATCHED),
                c.tokens().stream().map(NameToken::status).toList());
        assertEquals("***_THK", c.physName());
        assertEquals(List.of(1, 2), c.tokens().stream().map(NameToken::seq).toList());
    }

    @Test
    void F8c_근접_조도는_근_접으로_쪼개지_않는다() {
        NameComposition c = new ColumnNameComposer(NamingFixtures.withCha()).forward("두께차 근접 차");

        // 「두께차」 는 두께(두 글자)·차(한 글자) 모두 등록이라 그대로 둔다. 「근접」 은 근·접 모두 없어 한 덩어리, 홀로 선 「차」 는 등록.
        assertEquals(List.of("두께", "차", "근접", "차"), surfaces(c));
        assertEquals("THK_CHA_***_CHA", c.physName());
    }

    @Test
    void F8d_두_글자_넘는_용어에는_한_글자_미등록을_붙이지_않는다() {
        NameComposition c = composer.forward("두께편");

        assertEquals(List.of("두께", "편"), surfaces(c));
        assertEquals("THK_***", c.physName());
    }

    @Test
    void F8e_한_글자_용어_사이의_한_글자_미등록은_왼쪽과_묶는다() {
        List<int[]> merged = ColumnNameComposer.mergeSingleCharUnknown(
                List.of(new int[] {0, 1, 1}, new int[] {1, 2, 0}, new int[] {2, 3, 1}, new int[] {3, 5, 1}));

        assertEquals(List.of("0-2-0", "2-3-1", "3-5-1"), merged.stream().map(p -> p[0] + "-" + p[1] + "-" + p[2]).toList());
    }

    @Test
    void F10a_따옴표로_묶은_구간은_쪼개지_않고_미등록_하나다() {
        List<TermEntry> terms = new java.util.ArrayList<>(NamingFixtures.defaultTerms());
        terms.add(NamingFixtures.term(10L, "근", "SHF", null, null, null));
        NameComposition c = new ColumnNameComposer(TermDictionary.of(terms)).forward("\"근접\" 두께");

        assertEquals(List.of("근접", "두께"), surfaces(c));
        assertEquals(TokenStatus.UNKNOWN, c.tokens().get(0).status());
        assertEquals("***_THK", c.physName());
        assertEquals("근접 두께", c.logicalName());
    }

    @Test
    void F10b_사전_낱말을_이어_붙여도_따옴표_안이면_한_토큰() {
        NameComposition c = composer.forward("\"원재료코일\"두께");

        assertEquals(List.of("원재료코일", "두께"), surfaces(c));
        assertEquals(List.of(TokenStatus.UNKNOWN, TokenStatus.MATCHED),
                c.tokens().stream().map(NameToken::status).toList());
        assertEquals("***_THK", c.physName());
        assertEquals(List.of(1, 2), c.tokens().stream().map(NameToken::seq).toList());
    }

    @Test
    void F10c_따옴표_안이_사전_표면형이면_별칭도_찾는다() {
        NameComposition c = composer.forward("「원자재」 '두께'");

        assertEquals(List.of("원자재", "두께"), surfaces(c));
        assertEquals(TokenStatus.SYNONYM, c.tokens().get(0).status());
        assertEquals("원자재 두께", c.logicalName());
        assertEquals("RMTL_THK", c.physName());
    }

    @Test
    void F10d_닫히지_않은_따옴표와_빈_따옴표는_보통_글자처럼() {
        NameComposition c = composer.forward("\"\" 원재료 \"코일두께");

        assertEquals(List.of("원재료", "코일", "두께"), surfaces(c));
        assertEquals("RMTL_COIL_THK", c.physName());
    }

    @Test
    void F9_약어_없는_용어는_NO_ABBR_이고_자리_표시자() {
        NameComposition c = composer.forward("편성 두께");

        NameToken first = c.tokens().get(0);
        assertEquals(TokenStatus.NO_ABBR, first.status());
        assertEquals("편성", first.selected().termName());
        assertEquals("***", first.abbr());
        assertEquals("***_THK", c.physName());
        assertEquals("편성 두께", c.logicalName());
        assertTrue(c.placeholder());
    }

    @Test
    void 영문_덩어리는_대문자로_비교한다() {
        NameComposition c = composer.forward("coilid");

        assertEquals(TokenStatus.MATCHED, c.tokens().get(0).status());
        assertEquals("coilid", c.tokens().get(0).surface());
        assertEquals("COIL", c.physName());
    }

    @Test
    void R1_역분해() {
        NameComposition c = composer.reverse("RMTL_COIL_THK");

        assertEquals(Direction.REVERSE, c.direction());
        assertEquals(List.of("원재료", "코일", "두께"),
                c.tokens().stream().map(t -> t.selected().termName()).toList());
        assertEquals("원재료 코일 두께", c.logicalName());
        assertEquals("RMTL_COIL_THK", c.physName());
        assertFalse(c.placeholder());
    }

    @Test
    void R2_여러_조각_약어까지_최장_일치() {
        NameComposition c = composer.reverse("ANN_BATCH_ID");

        assertEquals(List.of("ANN_BATCH", "ID"), surfaces(c));
        assertEquals("소둔배치 아이디", c.logicalName());
    }

    @Test
    void R3_분해가_안_되는_조각은_자리_표시자() {
        NameComposition c = composer.reverse("RMTL_COIL_THK_DEV");

        NameToken last = c.tokens().get(3);
        assertEquals(TokenStatus.UNKNOWN, last.status());
        assertEquals("DEV", last.surface());
        assertEquals("원재료 코일 두께 ***", c.logicalName());
        assertEquals("RMTL_COIL_THK_DEV", c.physName());
        assertTrue(c.placeholder());
    }

    @Test
    void R4_대소문자와_앞뒤_공백을_정규화한다() {
        NameComposition c = composer.reverse(" rmtl_coil_thk ");

        assertEquals("원재료 코일 두께", c.logicalName());
        assertEquals("RMTL_COIL_THK", c.physName());
    }

    @Test
    void 빈_사전_역분해도_예외_없다() {
        NameComposition c = new ColumnNameComposer(TermDictionary.of(List.of())).reverse("CHARG");

        assertEquals("***", c.logicalName());
        assertTrue(c.placeholder());
    }

    /** 숙어 용어 — 여러 조각 약어를 가진 용어(고객사 = CUS_CMP)는 최장 일치로 한 덩어리로 잡히고, 역분해도 한 덩어리로 돌아온다. */
    @Test
    void F12_숙어_용어는_여러_조각_약어로_한_덩어리다() {
        TermDictionary withIdiom = TermDictionary.of(List.of(
                new TermEntry(1L, "고객", 1, "d", null, null, "CUS", null, null),
                new TermEntry(2L, "업체", 1, "d", null, null, "CMP", null, null),
                new TermEntry(3L, "고객사", 1, "d", null, null, "CUS_CMP", null, null),
                new TermEntry(4L, "번호", 1, "d", null, null, "NO", null, null)));
        ColumnNameComposer c = new ColumnNameComposer(withIdiom);

        NameComposition spaced = c.forward("고객사 번호");
        assertEquals("CUS_CMP_NO", spaced.physName());
        assertEquals("고객사 번호", spaced.logicalName());
        assertEquals(List.of("고객사", "번호"), surfaces(spaced));
        assertEquals("CUS_CMP_NO", c.forward("고객사번호").physName());
        // 풀어 쓴 이름도 물리명이 같다 — 컬럼 사전에서는 같은 컬럼이다(D-170 결정 2)
        assertEquals("CUS_CMP_NO", c.forward("고객 업체 번호").physName());
        assertEquals("고객사 번호", c.reverse("CUS_CMP_NO").logicalName());

        // 숙어 용어가 없으면 고객 + 미등록 「사」 다
        TermDictionary without = TermDictionary.of(withIdiom.all().stream().filter(t -> t.termId() != 3L).toList());
        NameComposition plain = new ColumnNameComposer(without).forward("고객사 번호");
        assertEquals(List.of("고객", "사", "번호"), surfaces(plain));
        assertTrue(plain.placeholder());
    }

    /** D-172 결정 13 — 띄어 쓴 덩어리가 통째로 합성어와 맞으면 합성어 하나다. 논리명은 입력한 그대로, 물리명은 합성어 약어. */
    @Test
    void F13_띄어_쓴_합성어는_덩어리가_통째로_맞을_때만_찾는다() {
        TermDictionary dict = TermDictionary.of(List.of(
                new TermEntry(1L, "작업", 1, "d", null, null, "WK", null, null),
                new TermEntry(2L, "사번", 1, "d", null, null, "UID", null, null),
                new TermEntry(3L, "작업자", 1, "d", null, null, "WRKR", null, null),
                new TermEntry(4L, "작업자사번", 1, "d", null, null, "WK_UID", null, null, List.of(1L, 2L)),
                new TermEntry(5L, "고객", 1, "d", null, null, "CUS", null, null),
                new TermEntry(6L, "업체", 1, "d", null, null, "CMP", null, null),
                new TermEntry(7L, "고객사", 1, "d", null, null, "CUS_CMP", null, null, List.of(5L, 6L)),
                new TermEntry(8L, "번호", 1, "d", null, null, "NO", null, null),
                new TermEntry(9L, "고객사번호", 1, "d", null, null, "CUS_CMP_NO", null, null, List.of(7L, 8L))));
        ColumnNameComposer c = new ColumnNameComposer(dict);

        NameComposition spaced = c.forward("작업자 사번");
        assertEquals(List.of("작업자 사번"), surfaces(spaced));
        assertEquals("WK_UID", spaced.physName());
        assertEquals("작업자 사번", spaced.logicalName());
        assertEquals(4L, spaced.tokens().get(0).selected().termId());

        NameComposition joined = c.forward("작업자사번");
        assertEquals("WK_UID", joined.physName());
        assertEquals("작업자사번", joined.logicalName());
        // 풀어 쓴 이름도 물리명이 같다 — 같은 컬럼(D-170 결정 2)
        assertEquals("WK_UID", c.forward("작업 사번").physName());
        // 덩어리 안을 잘라 맞추지 않는다 — 「고객 사번」은 고객 + 사번(고객사 + 번 아님)
        NameComposition other = c.forward("고객 사번");
        assertEquals(List.of("고객", "사번"), surfaces(other));
        assertEquals("CUS_UID", other.physName());
        // 뒤에 더 붙어도 합성어 덩어리는 그대로 찾는다
        NameComposition longer = c.forward("작업자 사번 번호");
        assertEquals(List.of("작업자 사번", "번호"), surfaces(longer));
        assertEquals("WK_UID_NO", longer.physName());
        assertEquals("작업자 사번 번호", longer.logicalName());
        // 합성어로 된 합성어 — 가장 많이 잇는 쪽을 먼저 본다
        NameComposition nested = c.forward("고객사 번호");
        assertEquals(List.of("고객사 번호"), surfaces(nested));
        assertEquals("CUS_CMP_NO", nested.physName());
        // 역분해는 가장 긴 약어 — 합성어 이름 그대로
        assertEquals("고객사번호", c.reverse("CUS_CMP_NO").logicalName());
    }

    /** 구성 용어가 없는 단일어는 띄어 쓴 덩어리를 잇지 않는다 — 합성어만 덩어리를 넘는다(결정 13). */
    @Test
    void F13b_단일어는_띄어_쓴_덩어리를_잇지_않는다() {
        TermDictionary dict = TermDictionary.of(List.of(
                new TermEntry(1L, "작업", 1, "d", null, null, "WK", null, null),
                new TermEntry(2L, "사번", 1, "d", null, null, "UID", null, null),
                new TermEntry(3L, "작업자", 1, "d", null, null, "WRKR", null, null),
                new TermEntry(4L, "작업자사번", 1, "d", null, null, "WRKRUID", null, null)));
        ColumnNameComposer c = new ColumnNameComposer(dict);
        assertEquals(List.of("작업자", "사번"), surfaces(c.forward("작업자 사번")));
        assertEquals("WRKR_UID", c.forward("작업자 사번").physName());
        assertEquals("WRKRUID", c.forward("작업자사번").physName());
    }

    private static List<String> surfaces(NameComposition c) {
        return c.tokens().stream().map(NameToken::surface).toList();
    }
}
