package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcCandClues.AbbrHint;
import com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcCandClues.HintKind;
import com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcCandClues.Row;
import com.dongkuk.dmes.mdm.dma.lgcColMng.service.LgcCandClues.RowClue;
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

    private static List<String> hints(List<Row> rows, String word, String wordAbbr) {
        return LgcCandClues.abbrHints(rows, word, wordAbbr, 5).stream().map(h -> h.kind() + ":" + h.abbr() + "(" + h.rows() + ")").toList();
    }

    private static RowClue clue(String col, String desc, int wordSeq, String word, String wordAbbr, Tok... toks) {
        return LgcCandClues.clue(new Row(col, desc, wordSeq, List.of(toks), 1), word, wordAbbr);
    }

    @Test
    void 링은_자리를_맞춘_SLV_하나이고_남은_조각은_싣지_않는다() {
        // COIL_SLV_WGT — 코일·중량이 고정점, 틈 「내경(아는 말, 컬럼명에 없음)·링」 에 조각 SLV 하나 → 링
        RowClue c = LgcCandClues.clue(ringRows().get(0), "링", null);
        assertEquals(HintKind.ALIGNED, c.kind());
        assertEquals("SLV", c.abbr());
        assertEquals(List.of(1), c.at());
        // EXIT_SD_SLV_CD — 출측·내경이 컬럼명에 없는 아는 말, 토큰 3 = 조각 3 → 차례로 하나씩
        assertEquals("SLV", LgcCandClues.clue(ringRows().get(1), "링", null).abbr());
        // GAL_CLR_SLV_IDIA — 내경이 둘, 뒤 내경을 IDIA 에 맞춰야 SLV 가 링 자리에 남는다
        RowClue g = LgcCandClues.clue(ringRows().get(2), "링", null);
        assertEquals("SLV", g.abbr());
        assertEquals(List.of(2), g.at());
        // SAMPLE_YN — 샘플(SMPL)이 SAMPLE 과 닮아 고정점, 남은 틈 「링·유무」 에 조각 YN 하나 → 누구 것인지 모른다
        RowClue s = LgcCandClues.clue(ringRows().get(3), "링", null);
        assertEquals(HintKind.LEFTOVER, s.kind());
        assertEquals(List.of("YN"), s.leftover());
        assertEquals(List.of(1), s.at());

        List<AbbrHint> h = LgcCandClues.abbrHints(ringRows(), "링", null, 5);
        assertEquals(1, h.size(), "자리를 맞춘 단서가 있으면 남은 조각(SAMPLE·YN)은 싣지 않는다: " + h);
        assertEquals("SLV", h.get(0).abbr());
        assertEquals(HintKind.ALIGNED, h.get(0).kind());
        assertEquals(10, h.get(0).rows(), "5 + 3 + 2 행");
        assertEquals(List.of("SAMPLE", "YN"), LgcCandClues.leftoverParts(ringRows().get(3)), "옛 계산이었다면 SAMPLE·YN 도 단서");
        assertEquals(List.of("COIL_SLV_WGT", "EXIT_SD_SLV_CD", "GAL_CLR_SLV_IDIA"), h.get(0).samples());
        assertEquals("ALIGNED", h.get(0).toMap().get("kind"));
    }

    /** 「Finish Coater …」 — FINISH 는 최종(FIN)의 동의어로 등록됐다. */
    private static List<Row> finishRows(boolean staleSplit) {
        Tok fin = staleSplit ? u(1, "Finish") : k(1, "Finish", "FIN");
        return List.of(
                new Row("FIN_COT_B", "Finish Coater B", 1, List.of(fin, u(2, "Coater"), u(3, "B")), 4),
                new Row("FIN_COT_TOP_HUE_CD_L2", "Finish Coater Top 색상코드 L2", 1,
                        List.of(fin, u(2, "Coater"), u(3, "Top"), k(4, "색상", "HUE"), k(5, "코드", "CD"), u(6, "L2")), 3),
                new Row("FIN_COT_BOT_VISCO", "Finish Coater Bot 점도", 1, List.of(fin, u(2, "Coater"), u(3, "Bot"), k(4, "점도", "VISCO")), 2));
    }

    @Test
    void FINISH_는_등록_약어_FIN_과_같고_COT_는_Coater_자리라_FINISH_단서가_아니다() {
        assertEquals(List.of("MATCHES_TERM:FIN(9)"), hints(finishRows(false), "FINISH", "FIN"));
        // 저장된 분해가 등록 전 것(Finish 모름)이어도 등록 약어로 본다
        assertEquals(List.of("MATCHES_TERM:FIN(9)"), hints(finishRows(true), "FINISH", "FIN"));
        RowClue c = LgcCandClues.clue(finishRows(true).get(0), "FINISH", "FIN");
        assertEquals(List.of(0), c.at());
        // Coater 쪽에서 보면 COT — Top·Bot·L2 는 표기 그대로 고정점이라 끼지 않는다
        assertEquals(List.of("ALIGNED:COT(9)"), hints(finishRows(false), "Coater", null));
        RowClue top = LgcCandClues.clue(finishRows(false).get(1), "Coater", null);
        assertEquals("COT", top.abbr());
        assertEquals(List.of(1), top.at());
        // 등록 약어를 모르면(옛 계산이라면 COT 가 첫째였다) FINISH 자리는 FIN — 자리 맞춤
        assertEquals(List.of("ALIGNED:FIN(9)"), hints(finishRows(true), "FINISH", null));
    }

    @Test
    void 나눈_낱말은_토큰마다_자리를_맞춰_잇는다() {
        // 「분위기압력」 을 분위기|압력 으로 나눈 뒤 — 전체(TOT)는 컬럼명에 ALL 로 쓰였다. 남은 조각 첫째 ALL 이 아니라 ATM_PRS
        Tok[] t = {k(1, "Std", "STD"), u(2, "1"), u(3, "Oven"), k(4, "전체", "TOT"), u(5, "분위기"), u(6, "압력"), u(7, "L2")};
        RowClue c = clue("STD1_OVEN_ALL_ATM_PRS_L2", "Std 1 Oven 전체분위기압력 L2", 5, "분위기압력", null, t);
        assertEquals(HintKind.ALIGNED, c.kind());
        assertEquals("ATM_PRS", c.abbr());
        // 이어진 토큰이 아니면 낱말 자리 없음 → 남은 조각
        assertEquals(HintKind.LEFTOVER, clue("A_B_C", "가 나 다", 1, "가다", null, u(1, "가"), u(2, "나"), u(3, "다")).kind());
    }

    @Test
    void 틈에_모르는_말_둘_조각_둘이면_차례로_하나씩() {
        // 코일 [가나 다라] 중량 → COIL [GN DR] WGT
        Tok[] t = {k(1, "코일", "COIL"), u(2, "가나"), u(3, "다라"), k(4, "중량", "WGT")};
        RowClue c = clue("COIL_GN_DR_WGT", "코일 가나 다라 중량", 3, "다라", null, t);
        assertEquals(HintKind.ALIGNED, c.kind());
        assertEquals("DR", c.abbr());
        assertEquals(List.of(2), c.at());
        assertEquals("GN", clue("COIL_GN_DR_WGT", "코일 가나 다라 중량", 2, "가나", null, t).abbr());
        // 모르는 말 하나에 조각 둘이면 조각을 이어 한 단서
        RowClue j = clue("COIL_TOP_HUE_WGT", "코일 상면색 중량", 2, "상면색", null, k(1, "코일", "COIL"), u(2, "상면색"), k(3, "중량", "WGT"));
        assertEquals("TOP_HUE", j.abbr());
        assertEquals(List.of(1, 2), j.at());
        // 아는 말이 컬럼명에서 닮은 약어(THCK ~ THK)로 쓰였으면 그 조각은 그 말 자리
        assertEquals("SLV", clue("COIL_THK_SLV", "코일두께링", 3, "링", null, k(1, "코일", "COIL"), k(2, "두께", "THCK"), u(3, "링")).abbr());
        // 닮지 않은 약어로 쓰였어도 토큰 수 = 조각 수면 차례로 하나씩
        assertEquals("SLV", LgcCandClues.clue(ringRows().get(1), "링", null).abbr());
        // 아는 말이 있고 토큰 수 ≠ 조각 수면 자리 불확실
        assertEquals(HintKind.LEFTOVER, clue("A_B_C_D", "가나다", 2, "나", null, k(1, "가", "X"), u(2, "나"), u(3, "다")).kind());
    }

    @Test
    void 같은_약어_고정점이_여럿이면_낱말_자리_뒤_고정점을_고른다() {
        // 「내경링종류구분」 SLV_KND_TP — 종류·구분 모두 TP. 뒤(구분)를 고정점으로 → 틈 「내경·링·종류」 에 조각 둘이라 자리 불확실
        RowClue c = clue("SLV_KND_TP", "내경링종류구분", 2, "링", null, k(1, "내경", "IDIA"), u(2, "링"), k(3, "종류", "TP"), k(4, "구분", "TP"));
        assertEquals(HintKind.LEFTOVER, c.kind(), "앞(종류)을 고르면 링 = KND 로 잘못 붙는다");
        // 낱말 표기가 조각과 같으면 그 고정점이 앞선다 — 「Ton 당길이」 UNT_LTH_TON
        RowClue t = clue("UNT_LTH_TON", "Ton 당길이", 1, "Ton", null, u(1, "Ton"), u(2, "당"), k(3, "길이", "LTH"));
        assertEquals(HintKind.ALIGNED, t.kind());
        assertEquals("TON", t.abbr());
        assertEquals(List.of(2), t.at());
    }

    @Test
    void 자리를_못_맞추면_남은_조각이고_자리_맞춘_단서가_없을_때만_싣는다() {
        // 모르는 말 셋에 조각 둘 — 누가 어느 조각인지 모른다
        Tok[] t = {k(1, "코일", "COIL"), u(2, "가"), u(3, "나"), u(4, "다")};
        RowClue c = clue("COIL_AB_CD", "코일가나다", 3, "나", null, t);
        assertEquals(HintKind.LEFTOVER, c.kind());
        assertEquals(List.of("AB", "CD"), c.leftover());
        assertEquals(List.of(1, 2), c.at());
        List<Row> rows = List.of(new Row("COIL_AB_CD", "코일가나다", 3, List.of(t), 2));
        List<AbbrHint> h = LgcCandClues.abbrHints(rows, "나", null, 5);
        assertEquals(List.of("LEFTOVER:AB(2)", "LEFTOVER:CD(2)"), hints(rows, "나", null));
        assertEquals("LEFTOVER", h.get(0).toMap().get("kind"));
        // 낱말 토큰을 못 찾으면 옛 계산(아는 약어를 뺀 남은 조각)
        RowClue old = LgcCandClues.clue(new Row("TP_TP_X_01", "구분구분", 0, List.of(k(1, "구분", "TP")), 1), "없음", null);
        assertEquals(List.of("TP", "X"), old.leftover());
        assertEquals(List.of("TP", "X"), LgcCandClues.leftoverParts(new Row("TP_TP_X_01", "구분구분", 0, List.of(k(1, "구분", "TP")), 1)));
        // 낱말 자리에 조각이 없으면(컬럼명에서 빠짐) 단서 없음
        assertNull(clue("COIL_WGT", "코일 링 중량", 2, "링", null, k(1, "코일", "COIL"), u(2, "링"), k(3, "중량", "WGT")).kind());
        assertNull(LgcCandClues.clue(new Row(null, "x", 0, List.of(), 1), "x", null).kind());
    }

    @Test
    void 끝_숫자와_L2_는_설명의_숫자_L2_토큰과_맞춰_뺀다() {
        // L2 는 표기 그대로 고정점 — 앞 틈의 WS_APR_NIP 이 WSAPRNIP 자리
        RowClue c = clue("FIN_COT_BOT_WS_APR_NIP_L2", "Finish Coater Bot WSAPRNIP L2", 4, "WSAPRNIP", null,
                k(1, "Finish", "FIN"), u(2, "Coater"), u(3, "Bot"), u(4, "WSAPRNIP"), u(5, "L2"));
        assertEquals("WS_APR_NIP", c.abbr());
        assertEquals(List.of(3, 4, 5), c.at());
        // 숫자 토큰 2 와 조각 끝 2 — P2 는 「P 2」 의 P 자리(표기 고정점), CD2 는 코드 CD 고정점
        assertEquals("PRS", clue("NIP_PRS_P2", "NIP Press P 2", 2, "Press", null, u(1, "NIP"), u(2, "Press"), u(3, "P"), u(4, "2")).abbr());
        assertEquals("DMD", clue("DMD_CD2", "수요가코드2", 1, "수요가", null, u(1, "수요가"), k(2, "코드", "CD"), u(3, "2")).abbr());
        // 조각 끝 숫자가 설명의 숫자 토큰과 같으면 뗀다 — SPD1 → SPD
        RowClue s = clue("FIN_TOP_APP_SPD1", "NO.1 FINISH TOP APPLICATOR SPEED", 6, "SPEED", null, k(1, "NO", "NO"), u(2, "1"),
                k(3, "FINISH", "FIN"), u(4, "TOP"), u(5, "APPLICATOR"), u(6, "SPEED"));
        assertEquals("SPD", s.abbr());
        assertEquals(List.of(3), s.at());
        // 숫자만인 조각은 단서가 아니다
        assertEquals("AB", clue("AB_01", "가 1", 1, "가", null, u(1, "가"), u(2, "1")).abbr());
    }

    @Test
    void 행_수가_같으면_먼저_나온_순이고_종류는_ALIGNED_가_앞() {
        String split = "{\"tokens\":[{\"seq\":1,\"surface\":\"수요가\",\"termId\":null,\"abbr\":null},"
                + "{\"seq\":2,\"surface\":\"코드\",\"termId\":3,\"abbr\":\"CD\"}]}";
        List<Tok> toks = LgcCandClues.tokensOf(split);
        assertEquals(2, toks.size());
        assertNull(toks.get(0).knownAbbr());
        assertEquals("CD", toks.get(1).knownAbbr());
        List<Row> rows = List.of(new Row("DMD_CD", "수요가코드", 0, toks, 1), new Row("DMD_CD2", "수요가코드2", 0, toks, 1),
                new Row("CUST_CD", "수요가 코드", 0, toks, 1), new Row("DMD_NO_1", "수요가 번호", 0, List.of(), 1));
        // DMD_CD2 — CD2 는 코드 CD 고정점(끝 숫자), 분해 없는 DMD_NO_1 은 낱말 자리를 몰라 남은 조각(자리 맞춘 단서가 있어 안 실림)
        assertEquals(List.of("ALIGNED:DMD(2)", "ALIGNED:CUST(1)"), hints(rows, "수요가", null));
        // 묶은 행(무게 3)은 같은 행 3개와 같다
        List<Row> grouped = List.of(new Row("A_X", "가", 0, List.of(), 1), new Row("B_Y", "나", 0, List.of(), 3));
        assertEquals(List.of("B", "Y", "A", "X"), LgcCandClues.abbrHints(grouped, "다", null, 5).stream().map(AbbrHint::abbr).toList());
        assertEquals(List.of("B"), LgcCandClues.abbrHints(grouped, "다", null, 1).stream().map(AbbrHint::abbr).toList());
        // ALIGNED·MATCHES_TERM 은 한 무리로 행 수 많은 순
        List<Row> mixed = List.of(new Row("FIN_X", "Finish 가", 1, List.of(k(1, "Finish", "FIN"), u(2, "가")), 5),
                new Row("FNSH_X", "Finish 가", 1, List.of(u(1, "Finish"), k(2, "가", "X")), 1));
        assertEquals(List.of("MATCHES_TERM:FIN(5)", "ALIGNED:FNSH(1)"), hints(mixed, "Finish", null)); // 두 종류는 한 무리로 행 수 순
        assertEquals(List.of(), LgcCandClues.tokensOf("깨진 JSON"));
    }

    @Test
    void 낱말이_끝말_용어로_끝나면_그_조각은_낱말_것이다() {
        // 「입고개수」 WHS_CNT — 입고 = IB 라 고정점이 없다. CNT 주인 「수」가 설명에 없다고 빼면 WHS 가 개수 단서가 됐다(2026-12-22)
        java.util.Map<String, java.util.Set<String>> owners = java.util.Map.of("CNT", java.util.Set.of("수"), "YN", java.util.Set.of("여부"));
        Row whs = new Row("WHS_CNT", "입고개수", 2, List.of(k(1, "입고", "IB"), u(2, "개수")), 5);
        assertEquals("CNT", LgcCandClues.clue(whs, "개수", null, owners).abbr());
        Row csm = new Row("CSM_CNT", "소모개수", 2, List.of(k(1, "소모", "CSM"), u(2, "개수")), 7);
        assertEquals("CNT", LgcCandClues.clue(csm, "개수", null, owners).abbr());
        assertEquals(List.of("ALIGNED:CNT(12)"), LgcCandClues.abbrHints(List.of(whs, csm), "개수", null, 5, owners).stream()
                .map(h -> h.kind() + ":" + h.abbr() + "(" + h.rows() + ")").toList());
    }

    @Test
    void 남은_조각은_아는_약어를_한_번씩만_뺀다() {
        Row r = new Row("TP_TP_X_01", "구분구분", 0, List.of(k(1, "구분", "TP")), 1);
        assertEquals(List.of("TP", "X"), LgcCandClues.leftoverParts(r));
        assertEquals(List.of("SLV"), LgcCandClues.leftoverParts(ringRows().get(0)));
        assertEquals(List.of(), LgcCandClues.leftoverParts(new Row(null, "x", 0, List.of(), 1)));
    }

    @Test
    void 설명이_빠뜨린_끝말_조각은_낱말_단서가_아니다() {
        // 「주간실행계획고정」 EXE_CFM_YN — 설명에 「여부」·「확정」이 없다. 사전을 모르면 끝 조각 YN 이 고정 자리에 붙는다
        Row exe = new Row("EXE_CFM_YN", "주간실행계획고정", 4,
                List.of(u(1, "주간"), k(2, "실행", "EXEC"), k(3, "계획", "PLN"), u(4, "고정")), 2);
        assertEquals("YN", LgcCandClues.clue(exe, "고정", null).abbr());
        // 사전이 YN = 여부, CFM = 확정이라 알면 설명에 없는 끝말 조각으로 보고 뺀다 → 자리 불확실
        java.util.Map<String, java.util.Set<String>> owners = java.util.Map.of("YN", java.util.Set.of("여부"), "CFM", java.util.Set.of("확정"),
                "USE", java.util.Set.of("사용"));
        RowClue c = LgcCandClues.clue(exe, "고정", null, owners);
        assertEquals(HintKind.LEFTOVER, c.kind());
        assertEquals(List.of("CFM", "YN"), c.leftover());
        // 「고정 여부」 PINNED_YN — 여부가 설명에 있어 고정점, 고정 = PINNED 그대로
        Row pin = new Row("PINNED_YN", "고정 여부", 1, List.of(u(1, "고정"), k(2, "여부", "YN")), 1);
        assertEquals("PINNED", LgcCandClues.clue(pin, "고정", null, owners).abbr());
        // 「사용」 USE_YN — 끝 YN 만 빼고 USE 가 사용 자리(낱말 자신의 약어 조각은 빼지 않는다)
        assertEquals("USE", LgcCandClues.clue(new Row("USE_YN", "사용", 1, List.of(u(1, "사용")), 1), "사용", null, owners).abbr());
        // 낱말이 그 용어 자신이면 빼지 않는다
        assertEquals("YN", LgcCandClues.clue(new Row("FIX_YN", "고정여부", 2, List.of(u(1, "고정"), u(2, "여부")), 1), "여부", null, owners)
                .abbr());
        // 옛 약어 단서 — 자리 맞춘 PINNED 가 앞, YN 은 사라진다
        assertEquals(List.of("ALIGNED:PINNED(1)"), LgcCandClues.abbrHints(List.of(exe, pin), "고정", null, 5, owners).stream()
                .map(h -> h.kind() + ":" + h.abbr() + "(" + h.rows() + ")").toList());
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
        // 넷째 칸 = 숫자 토큰 표시(JSON numeric)
        assertEquals(List.of(new Tok(1, "1", null, true), new Tok(2, "L2", null, false)),
                LgcTermCandStore.packedTokens("1\u001f1\u001f\u001ftrue\u001e2\u001fL2\u001f\u001ffalse"));
        assertEquals(true, LgcCandClues.tokensOf("{\"tokens\":[{\"seq\":1,\"surface\":\"7\",\"numeric\":true}]}").get(0).numeric());
        assertEquals(List.of(), LgcTermCandStore.packedTokens(null));
    }

    @Test
    void 직접_맞춘_행은_사람이_넣은_조각이_단서고_자동_단서보다_앞선다() {
        List<Tok> toks = List.of(u(1, "엠보싱"), u(2, "무늬"), k(3, "코드", "CD"));
        List<LgcAlign.Part> align = LgcAlign.parse("[{\"s\":\"엠보싱\",\"at\":[]},{\"s\":\"무늬\",\"at\":[0]},{\"s\":\"코드\",\"at\":[1]}]");
        Row manual = new Row("EBS_CD", "엠보싱 무늬코드", 2, toks, 1, align);
        assertEquals(HintKind.MANUAL, LgcCandClues.clue(manual, "무늬", null).kind());
        assertEquals("EBS", LgcCandClues.clue(manual, "무늬", null).abbr());
        assertNull(LgcCandClues.clue(manual, "엠보싱", null).kind(), "약어 없음이면 단서 없음");
        assertEquals("EBS", LgcCandClues.clue(manual, "엠보싱무늬", null).abbr(), "이어서 낱말이 되면 조각을 모은다");
        List<Row> rows = List.of(new Row("PTRN", "무늬", 1, List.of(u(1, "무늬")), 9), manual);
        assertEquals(List.of("EBS", "PTRN"), LgcCandClues.abbrHints(rows, "무늬", null, 5).stream().map(LgcCandClues.AbbrHint::abbr).toList());
        // 설명을 고쳐 낱말을 이은 글이 달라지면 쓰지 않는다
        assertNull(new Row("EBS_CD", "무늬코드", 1, toks, 1, align).align());
        assertNull(LgcAlign.parse("깨짐"));
    }

    @Test
    void 맞추기_처음_모습은_분해가_빠뜨린_글자도_넣어_이으면_설명과_같다() {
        Row r = new Row("BOTTOM_LEAK", "차량 하부누유", 0, List.of(k(1, "하부", "BOT"), u(2, "누유")), 1);
        List<LgcCandClues.AlignPart> parts = LgcCandClues.alignParts(r, java.util.Map.of());
        assertEquals(List.of("차량", "하부", "누유"), parts.stream().map(LgcCandClues.AlignPart::surface).toList());
        assertEquals("BOT", parts.get(1).abbr());
        long placed = parts.stream().flatMap(p -> p.at().stream()).count();
        assertEquals(placed, parts.stream().flatMap(p -> p.at().stream()).distinct().count(), "조각 하나는 한 낱말에만");
    }
}
