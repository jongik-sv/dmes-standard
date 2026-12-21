package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcCandClues.AbbrHint;
import com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcCandClues.Row;
import com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcCandClues.Tok;
import java.util.List;
import org.junit.jupiter.api.Test;

/** 용어 대상 단서(옛 약어·주변 말·낱말 자리) 순수 계산. */
class LgcCandCluesTest {

    private static Tok k(int seq, String surface, String abbr) {
        return new Tok(seq, surface, abbr);
    }

    private static Tok u(int seq, String surface) {
        return new Tok(seq, surface, null);
    }

    /** 「링」 예 — 내경 = IDIA 가 용어라 「내경|링」 으로 잘렸다. */
    private static List<Row> ringRows() {
        return List.of(
                new Row("COIL_SLV_WGT", "코일내경링중량", 3, List.of(k(1, "코일", "COIL"), k(2, "내경", "IDIA"), u(3, "링"), k(4, "중량", "WGT")), 5),
                new Row("EXIT_SD_SLV_CD", "출측내경링코드", 3,
                        List.of(k(1, "출측", "EXTSID"), k(2, "내경", "IDIA"), u(3, "링"), k(4, "코드", "CD")), 3),
                new Row("GAL_CLR_SLV_IDIA", "도금칼라내경링내경", 4,
                        List.of(k(1, "도금", "GAL"), k(2, "칼라", "CLR"), k(3, "내경", "IDIA"), u(4, "링"), k(5, "내경", "IDIA")), 2),
                new Row("SAMPLE_YN", "샘플링유무", 2, List.of(k(1, "샘플", "SMPL"), u(2, "링"), u(3, "유무")), 1));
    }

    @Test
    void 옛_약어_단서는_아는_약어를_뺀_조각을_행_수로_센다() {
        List<AbbrHint> h = LgcCandClues.abbrHints(ringRows(), 5);
        assertEquals("SLV", h.get(0).abbr());
        assertEquals(10, h.get(0).rows(), "5 + 3 + 2 행");
        assertEquals(List.of("COIL_SLV_WGT", "EXIT_SD_SLV_CD", "GAL_CLR_SLV_IDIA"), h.get(0).samples());
        assertEquals(List.of("SLV", "EXIT", "SD", "SAMPLE", "YN"), h.stream().map(AbbrHint::abbr).toList());
        assertEquals(List.of("EXIT_SD_SLV_CD"), h.get(1).samples());
        assertEquals(List.of("SLV"), LgcCandClues.abbrHints(ringRows(), 1).stream().map(AbbrHint::abbr).toList());
    }

    @Test
    void 행_수가_같으면_먼저_나온_순이고_무게_1이면_유추_입력과_같은_순서() {
        String split = "{\"tokens\":[{\"seq\":1,\"surface\":\"수요가\",\"termId\":null,\"abbr\":null},"
                + "{\"seq\":2,\"surface\":\"코드\",\"termId\":3,\"abbr\":\"CD\"}]}";
        List<Tok> toks = LgcCandClues.tokensOf(split);
        assertEquals(2, toks.size());
        assertNull(toks.get(0).knownAbbr());
        assertEquals("CD", toks.get(1).knownAbbr());
        List<Row> rows = List.of(new Row("DMD_CD", "수요가코드", 0, toks, 1), new Row("DMD_CD2", "수요가코드2", 0, toks, 1),
                new Row("CUST_CD", "수요가 코드", 0, toks, 1), new Row("DMD_NO_1", "수요가 번호", 0, List.of(), 1));
        assertEquals(List.of("DMD", "CD2", "CUST", "NO"), LgcCandClues.abbrHints(rows, 5).stream().map(AbbrHint::abbr).toList());
        // 묶은 행(무게 3)은 같은 행 3개와 같다
        List<Row> grouped = List.of(new Row("A_X", "가", 0, List.of(), 1), new Row("B_Y", "나", 0, List.of(), 3));
        assertEquals(List.of("B", "Y", "A", "X"), LgcCandClues.abbrHints(grouped, 5).stream().map(AbbrHint::abbr).toList());
        assertEquals(List.of(), LgcCandClues.tokensOf("깨진 JSON"));
    }

    @Test
    void 한_행의_단서_조각은_아는_약어를_한_번씩만_뺀다() {
        Row r = new Row("TP_TP_X_01", "구분구분", 0, List.of(k(1, "구분", "TP")), 1);
        assertEquals(List.of("TP", "X"), LgcCandClues.hintParts(r));
        assertEquals(List.of("SLV"), LgcCandClues.hintParts(ringRows().get(0)));
        assertEquals(List.of(), LgcCandClues.hintParts(new Row(null, "x", 0, List.of(), 1)));
    }

    @Test
    void 주변_말은_앞뒤_토큰을_이은_설명_글_중_행이_가장_많은_것() {
        assertEquals("내경링", LgcCandClues.context(ringRows(), "링"), "내경링 10행 > 링중량 5행");
        // 띄어쓰기는 설명 그대로, 숫자 토큰은 이웃으로 보지 않는다
        List<Row> rows = List.of(new Row("COIL_DEV", "코일 편차", 2, List.of(k(1, "코일", "COIL"), u(2, "편차")), 2),
                new Row("DEV_1", "편차 1", 1, List.of(u(1, "편차"), u(2, "1")), 5));
        assertEquals("코일 편차", LgcCandClues.context(rows, "편차"));
        assertNull(LgcCandClues.context(List.of(new Row("DEV", "편차", 1, List.of(u(1, "편차")), 1)), "편차"));
        // 분해 자리를 못 찾으면 표기를 잇는다
        assertEquals("내경링", LgcCandClues.context(List.of(new Row("X", null, 2, List.of(k(1, "내경", "IDIA"), u(2, "링")), 1)), "링"));
    }

    @Test
    void 낱말_자리는_분해_토큰_자리_없으면_처음_나온_자리() {
        // 「도금칼라내경링내경」 — 링은 4번째 토큰
        Row g = ringRows().get(2);
        assertArrayEquals(new int[] {6, 7}, LgcCandClues.wordSpan(g.desc(), g.tokens(), g.wordSeq(), "링"));
        // 순번이 0(사람이 넣은 대상)이면 표기가 같은 첫 토큰
        List<Tok> toks = List.of(u(1, "링크"), k(2, "내경", "IDIA"), u(3, "링"));
        assertArrayEquals(new int[] {4, 5}, LgcCandClues.wordSpan("링크내경링", toks, 0, "링"));
        // 분해가 없으면 처음 나온 자리(대소문자 무시)
        assertArrayEquals(new int[] {3, 6}, LgcCandClues.wordSpan("AB dev x", List.of(), 0, "DEV"));
        assertNull(LgcCandClues.wordSpan("코일", List.of(), 0, "링"));
        assertNull(LgcCandClues.wordSpan(null, List.of(), 0, "링"));
    }

    @Test
    void 묶은_토큰_글을_푼다() {
        String packed = "1\u001f코일\u001fCOIL\u001e2\u001f링\u001f";
        List<Tok> t = LgcTermCandStore.packedTokens(packed);
        assertEquals(List.of(new Tok(1, "코일", "COIL"), new Tok(2, "링", null)), t);
        assertEquals(List.of(), LgcTermCandStore.packedTokens(null));
    }
}
