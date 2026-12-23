package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer;
import com.dongkuk.dmes.mdm.dma.naming.Direction;
import com.dongkuk.dmes.mdm.dma.naming.MatchVia;
import com.dongkuk.dmes.mdm.dma.naming.NameComposition;
import com.dongkuk.dmes.mdm.dma.naming.NameToken;
import com.dongkuk.dmes.mdm.dma.naming.TermCandidate;
import com.dongkuk.dmes.mdm.dma.naming.TokenStatus;
import com.dongkuk.dmes.mdm.common.naming.NamingRules;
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
        boolean forward = c.direction() != Direction.REVERSE;
        String phys = forward ? dedupPhys(c.tokens()) : c.physName();
        // 등록 전 용어 대상(CANDIDATE)은 확인함 약어가 있어도 사전 용어가 아니다 — 행은 용어 대기로 남긴다(2026-12-22)
        boolean placeholder = c.placeholder() || c.tokens().stream().anyMatch(t -> t.status() == TokenStatus.CANDIDATE);
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("mode", forward ? "FORWARD" : "REVERSE");
        json.put("input", c.input());
        json.put("logical", c.logicalName());
        json.put("phys", phys);
        json.put("placeholder", placeholder);
        json.put("tokens", tokens);
        return new LgcSplitResult(json, c.logicalName(), phys, placeholder);
    }

    /** 낱말마다 따로 분해한 결과를 하나로 잇는다(직접 맞춤) — 토큰 순번을 다시 매긴다. */
    static LgcSplitResult join(String input, List<NameComposition> parts) {
        List<NameToken> tokens = new ArrayList<>();
        List<String> logical = new ArrayList<>();
        boolean placeholder = false;
        for (NameComposition c : parts) {
            for (NameToken t : c.tokens()) {
                tokens.add(new NameToken(tokens.size() + 1, t.surface(), t.status(), t.selected(), t.abbr(), t.candidates()));
            }
            logical.add(c.logicalName());
            placeholder |= c.placeholder();
        }
        return of(new NameComposition(Direction.FORWARD, input, tokens, String.join(" ", logical), dedupPhys(tokens), placeholder));
    }

    /**
     * 정방향 물리명 — 토큰 약어를 {@code _} 로 잇되, 바로 앞 토큰과 약어가 같으면 한 번만 쓴다(동음 반복 제거, 2026-12-22).
     * 「ANN 소둔」 {@code ANN_ANN} → {@code ANN}, 「종류 구분」 {@code TP_TP} → {@code TP}. 자리 표시 {@code ***} 는 줄이지 않는다.
     * 논리명·토큰은 그대로 둔다.
     */
    static String dedupPhys(List<NameToken> tokens) {
        List<String> out = new ArrayList<>(tokens.size());
        String prev = null;
        for (NameToken t : tokens) {
            String a = t.abbr();
            if (a != null && a.equals(prev) && !NamingRules.PLACEHOLDER.equals(a)) {
                continue;
            }
            out.add(a);
            prev = a;
        }
        return String.join("_", out);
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
