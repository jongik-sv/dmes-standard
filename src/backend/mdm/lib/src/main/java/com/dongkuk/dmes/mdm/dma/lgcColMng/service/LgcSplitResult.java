package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer;
import com.dongkuk.dmes.mdm.dma.naming.Direction;
import com.dongkuk.dmes.mdm.dma.naming.MatchVia;
import com.dongkuk.dmes.mdm.dma.naming.NameComposition;
import com.dongkuk.dmes.mdm.dma.naming.NameToken;
import com.dongkuk.dmes.mdm.dma.naming.TermCandidate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 설명 하나의 분해 결과 → 기존 컬럼 행에 쓰는 값(순수). {@code SPLIT_JSON} 모양은 화면 분해 칩(D-003)이 읽는다.
 *
 * <pre>
 * { "mode": "FORWARD"|"REVERSE", "input": "코일ID", "logical": "코일 ID", "phys": "COIL_ID", "placeholder": false,
 *   "tokens": [ { "seq": 1, "surface": "코일", "word": "코일", "status": "MATCHED", "via": "NAME",
 *                 "termId": 12, "termName": "코일", "abbr": "COIL", "candId": null, "numeric": false }, … ] }
 * </pre>
 *
 * <p>{@code status} 는 분해 엔진 토큰 상태({@code MATCHED}·{@code SYNONYM}·{@code AMBIGUOUS}·{@code NO_ABBR}·{@code UNKNOWN})다.
 * {@code candId}(용어 대상 ID)는 P2 에서 채운다. P1 은 늘 null 이다. 설명이 없으면 기존 물리명을 역분해({@code REVERSE})한 가안이다(설계 §7.2).
 */
public record LgcSplitResult(Map<String, Object> json, String logical, String phys, boolean placeholder) {

    /** 상태 — 모르는 낱말이 있으면 용어 대기, 없으면 분해 끝. */
    public String state() {
        return LgcColRules.splitState(placeholder);
    }

    /** 분해 결과에서 만든다. */
    public static LgcSplitResult of(NameComposition c) {
        List<Map<String, Object>> tokens = new ArrayList<>(c.tokens().size());
        for (NameToken t : c.tokens()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("seq", t.seq());
            m.put("surface", t.surface());
            m.put("word", ColumnNameComposer.wordOf(t));
            m.put("status", t.status().name());
            m.put("via", viaOf(t));
            m.put("termId", t.selected() == null ? null : t.selected().termId());
            m.put("termName", t.selected() == null ? null : t.selected().termName());
            m.put("abbr", t.abbr());
            m.put("candId", null);
            // 숫자만 있는 토큰(엔진이 UNKNOWN 으로 돌려준다)은 용어가 필요한 낱말이 아니다 — 용어 대상으로 올리지 않는다(P2)
            m.put("numeric", isNumeric(t.surface()));
            tokens.add(m);
        }
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("mode", c.direction() == Direction.REVERSE ? "REVERSE" : "FORWARD");
        json.put("input", c.input());
        json.put("logical", c.logicalName());
        json.put("phys", c.physName());
        json.put("placeholder", c.placeholder());
        json.put("tokens", tokens);
        return new LgcSplitResult(json, c.logicalName(), c.physName(), c.placeholder());
    }

    /** 숫자만 있는 토큰인지. */
    public static boolean isNumeric(String surface) {
        return surface != null && !surface.isEmpty() && surface.chars().allMatch(Character::isDigit);
    }

    private static String viaOf(NameToken t) {
        if (t.selected() == null) {
            return null;
        }
        for (TermCandidate cand : t.candidates()) {
            if (cand.term() == t.selected()) {
                return cand.via().name();
            }
        }
        return MatchVia.NAME.name();
    }
}
