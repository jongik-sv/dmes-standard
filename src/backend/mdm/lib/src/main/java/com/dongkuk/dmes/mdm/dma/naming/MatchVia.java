package com.dongkuk.dmes.mdm.dma.naming;

/**
 * 표면형이 용어에 붙은 근거. 선언 순서가 후보 정렬 순서다(NAME < ALIAS < SYNONYM, 불변 규칙 I6).
 * 2026-12-21 — 별칭 = MES 안 같은 단어의 다른 말, 동의어 = 다른 시스템의 말. MES 안의 말을 먼저 둔다(전에는 NAME < SYNONYM < ALIAS 였고
 * 그때 동의어 칸에 있던 말이 지금 별칭 칸으로 옮겨졌으므로 정렬 결과는 같다, mdm V22).
 */
public enum MatchVia {
    NAME,
    ALIAS,
    SYNONYM
}
