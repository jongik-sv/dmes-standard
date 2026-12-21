package com.dongkuk.dmes.mdm.dma.naming.legacy;

import java.util.List;

/**
 * 기존 컬럼 설명 다듬기(설계 §7.1).
 *
 * <p>자리 표시 — 엔진 레인 구현으로 바뀜. 지금은 앞뒤 빈칸만 지운다. 호출하는 쪽({@code lgcColMng} 의 {@code clean})이
 * 컴파일되도록 이름과 모양만 맞춘다.
 */
public final class LegacyDescCleaner {

    private LegacyDescCleaner() {
    }

    /** 다듬은 설명과 적용한 규칙 이름 목록. */
    public record CleanResult(String cleaned, List<String> appliedRules) {
    }

    /** 원문을 다듬는다. null 이면 null 을 돌려준다. */
    public static CleanResult clean(String raw) {
        return new CleanResult(raw == null ? null : raw.trim(), List.of());
    }
}
