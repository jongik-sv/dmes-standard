package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.mdm.dma.naming.Direction;
import com.dongkuk.dmes.mdm.dma.naming.NameComposition;
import com.dongkuk.dmes.mdm.dma.naming.NameToken;
import com.dongkuk.dmes.mdm.dma.naming.TokenStatus;
import java.util.List;
import org.junit.jupiter.api.Test;

/** 분해 결과 → 행 값: 동음 반복 제거·확인함 가안 약어(2026-12-22). */
class LgcSplitResultTest {

    private static NameToken t(int seq, String surface, TokenStatus st, String abbr) {
        return new NameToken(seq, surface, st, null, abbr, List.of());
    }

    private static NameComposition fwd(boolean placeholder, NameToken... toks) {
        List<NameToken> list = List.of(toks);
        String phys = String.join("_", list.stream().map(NameToken::abbr).toList());
        return new NameComposition(Direction.FORWARD, "x", list, "x", phys, placeholder);
    }

    @Test
    void 이어진_같은_약어는_한_번만_쓴다() {
        LgcSplitResult r = LgcSplitResult.of(fwd(false, t(1, "종류", TokenStatus.MATCHED, "TP"), t(2, "구분", TokenStatus.MATCHED, "TP"),
                t(3, "코드", TokenStatus.MATCHED, "CD")));
        assertEquals("TP_CD", r.phys());
        assertEquals("TP_CD", r.json().get("phys"));
        // 떨어져 있으면 그대로, *** 는 줄이지 않는다
        assertEquals("TP_CD_TP", LgcSplitResult.dedupPhys(List.of(t(1, "a", TokenStatus.MATCHED, "TP"), t(2, "b", TokenStatus.MATCHED, "CD"),
                t(3, "c", TokenStatus.MATCHED, "TP"))));
        assertEquals("***_***", LgcSplitResult.dedupPhys(List.of(t(1, "a", TokenStatus.UNKNOWN, "***"), t(2, "b", TokenStatus.UNKNOWN, "***"))));
    }

    @Test
    void 확인함_약어로_잘린_토큰은_약어를_쓰되_행은_용어_대기() {
        // 「ANN 소둔 Base 번호」 — ANN(별칭)·소둔(새 용어) 모두 확인함 ANN → ANN_BASE_NO, 사전 용어가 아니라 용어 대기
        LgcSplitResult r = LgcSplitResult.of(fwd(false, t(1, "ANN", TokenStatus.CANDIDATE, "ANN"), t(2, "소둔", TokenStatus.CANDIDATE, "ANN"),
                t(3, "Base", TokenStatus.MATCHED, "BASE"), t(4, "번호", TokenStatus.MATCHED, "NO")));
        assertEquals("ANN_BASE_NO", r.phys());
        assertTrue(r.placeholder());
        assertEquals(LgcColRules.splitState(true), r.state());
        assertFalse(LgcSplitResult.of(fwd(false, t(1, "코일", TokenStatus.MATCHED, "COIL"))).placeholder());
    }
}
