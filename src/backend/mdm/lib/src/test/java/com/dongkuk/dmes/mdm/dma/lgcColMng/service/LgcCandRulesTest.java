package com.dongkuk.dmes.mdm.dma.lgcColMng.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.dongkuk.dmes.mdm.dma.naming.TermDictionary;
import com.dongkuk.dmes.mdm.dma.naming.TermEntry;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 용어 대상 순수 규칙(설계 §8) — 모으기 낱말·반려 낱말 빼기·확정 값·자동 검사·추천 합성어·참고 사전 행. */
class LgcCandRulesTest {

    private static final TermDictionary DICT = TermDictionary.of(List.of(
            new TermEntry(1L, "시트", 1, "", null, "Sheet", "SHT", "[]", "[]"),
            new TermEntry(2L, "수", 1, "", null, "Count", "CNT", "[]", "[]"),
            new TermEntry(3L, "코드", 1, "", null, "Code", "CD", "[]", "[]"),
            new TermEntry(4L, "폭", 1, "", null, "Width", "WTH", "[]", "[]")));

    private static Map<String, Object> token(int seq, String surface, String status, String abbr, boolean numeric) {
        Map<String, Object> t = new LinkedHashMap<>();
        t.put("seq", seq);
        t.put("surface", surface);
        t.put("status", status);
        t.put("abbr", abbr);
        t.put("numeric", numeric);
        return t;
    }

    private static Map<String, Object> split(String mode, List<Map<String, Object>> tokens) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("mode", mode);
        m.put("tokens", tokens);
        return m;
    }

    @Test
    @DisplayName("모으기 — 정방향의 숫자 아닌 UNKNOWN 만, 대소문자 같은 낱말은 하나, 역방향은 안 모은다")
    void candWords() {
        Object s = split("FORWARD", List.of(token(1, "압연", "UNKNOWN", null, false), token(2, "코드", "MATCHED", "CD", false),
                token(3, "12", "UNKNOWN", null, true), token(4, "NO_ABBR말", "NO_ABBR", null, false), token(5, "Ab", "UNKNOWN", null, false),
                token(6, "AB", "UNKNOWN", null, false)));
        assertThat(LgcCandRules.candWords(s)).extracting(LgcCandRules.Word::surface).containsExactly("압연", "Ab");
        assertThat(LgcCandRules.candWords(split("REVERSE", List.of(token(1, "압연", "UNKNOWN", null, false))))).isEmpty();
        assertThat(LgcCandRules.candWords(null)).isEmpty();
    }

    @Test
    @DisplayName("반려 낱말 빼기 — 빈칸으로 나뉜 덩어리만, 대소문자 무시, 다 빠지면 null")
    void dropWords() {
        assertThat(LgcCandRules.dropWords("압연 코드 압연기", List.of("압연"))).isEqualTo("코드 압연기");
        assertThat(LgcCandRules.dropWords("ab 코드", List.of("AB"))).isEqualTo("코드");
        assertThat(LgcCandRules.dropWords("압연", List.of("압연"))).isNull();
        assertThat(LgcCandRules.dropWords("압연 코드", List.of())).isEqualTo("압연 코드");
    }

    @Test
    @DisplayName("확정 값 — 조치 대문자, 약어 대문자, 구성 약어는 A_B·쉼표·목록, 모르는 조치는 막음, 사람 수정 칸")
    void normalizeFixAndEdited() {
        Map<String, Object> raw = new HashMap<>();
        raw.put("action", "compound");
        raw.put("termName", " 시트수 ");
        raw.put("partAbbrs", "sht_cnt");
        Map<String, Object> fix = LgcCandRules.normalizeFix(raw);
        assertThat(fix).containsEntry("action", "COMPOUND").containsEntry("termName", "시트수")
                .containsEntry("partAbbrs", List.of("SHT", "CNT"));
        Map<String, Object> ai = new HashMap<>();
        ai.put("action", "COMPOUND");
        ai.put("termName", "시트수");
        ai.put("partAbbrs", List.of("SHT", "CNT"));
        assertThat(LgcCandRules.editedFields(fix, ai)).isEmpty();
        ai.put("termName", "시트 수");
        assertThat(LgcCandRules.editedFields(fix, ai)).containsExactly("termName");
        assertThatThrownBy(() -> LgcCandRules.normalizeFix(Map.of("action", "MAYBE"))).hasMessageContaining("조치는");
    }

    @Test
    @DisplayName("자동 검사 — 새 용어는 정의·약어 규칙이 막고, 사전·다른 대상과 약어 겹침은 경고")
    void checksNewTerm() {
        Map<String, Object> v = new HashMap<>();
        v.put("action", "NEW_TERM");
        v.put("termName", "압연");
        v.put("engAbbr", "CD");
        List<Map<String, Object>> c = LgcCandRules.checks(LgcCandRules.normalizeFix(v), DICT, Map.of("CD", 9L), 1L);
        assertThat(c).extracting(m -> m.get("code") + ":" + m.get("ok"))
                .containsExactly("TERM_NAME:true", "DEFINITION:false", "ABBR_RULE:true", "ABBR_DICT:false", "ABBR_CAND:false");
        assertThat(LgcCandRules.blocked(c)).isTrue();
        assertThat(LgcCandRules.failMessage(c)).contains("정의가 없습니다");

        v.put("definition", "강판을 눌러 펴는 일");
        v.put("engAbbr", "RL_X");
        c = LgcCandRules.checks(LgcCandRules.normalizeFix(v), DICT, Map.of(), 1L);
        assertThat(c).filteredOn(m -> "ABBR_RULE".equals(m.get("code"))).first().extracting(m -> m.get("ok")).isEqualTo(false);
    }

    @Test
    @DisplayName("자동 검사 — 별칭·동의어는 대표 용어가 사전에 있어야, 합성어는 구성 약어 2개 이상 모두 사전에, 조치 없으면 ACTION")
    void checksOthers() {
        Map<String, Object> alias = LgcCandRules.normalizeFix(Map.of("action", "ALIAS", "repTermId", "3"));
        assertThat(LgcCandRules.blocked(LgcCandRules.checks(alias, DICT, Map.of(), 1L))).isFalse();
        Map<String, Object> bad = LgcCandRules.normalizeFix(Map.of("action", "SYNONYM", "repTermId", 99));
        assertThat(LgcCandRules.blocked(LgcCandRules.checks(bad, DICT, Map.of(), 1L))).isTrue();
        Map<String, Object> comp = LgcCandRules.normalizeFix(Map.of("action", "COMPOUND", "termName", "시트수", "partAbbrs", "SHT_ZZZ"));
        assertThat(LgcCandRules.checks(comp, DICT, Map.of(), 1L)).filteredOn(m -> "PARTS".equals(m.get("code")))
                .first().extracting(m -> m.get("message")).asString().contains("ZZZ");
        assertThat(LgcCandRules.checks(null, DICT, Map.of(), 1L)).extracting(m -> m.get("code")).containsExactly("ACTION");
        assertThat(LgcCandRules.checks(LgcCandRules.normalizeFix(Map.of("action", "NOT_TERM")), DICT, Map.of(), 1L)).isEmpty();
    }

    @Test
    @DisplayName("추천 합성어 — 70% 이상 같은 약어 묶음이고 조각이 모두 사전 약어면 추천, 다른 모르는 낱말이 있는 행은 세지 않음")
    void compoundSuggest() {
        Object s1 = split("FORWARD", List.of(token(1, "시트수", "UNKNOWN", "*", false), token(2, "코드", "MATCHED", "CD", false)));
        Object s2 = split("FORWARD", List.of(token(1, "시트수", "UNKNOWN", "*", false)));
        Object s3 = split("FORWARD", List.of(token(1, "시트수", "UNKNOWN", "*", false), token(2, "모름", "UNKNOWN", "*", false)));
        List<LgcCandRules.SrcRow> rows = List.of(new LgcCandRules.SrcRow("시트수", "SHT_CNT_CD", s1),
                new LgcCandRules.SrcRow("시트수", "SHT_CNT2", s2), new LgcCandRules.SrcRow("시트수", "SHT_CNT", s2),
                new LgcCandRules.SrcRow("시트수", "X_SHT_CNT", s3));
        List<Map<String, Object>> out = LgcCandRules.compoundSuggest(rows, DICT, 0.7, 3);
        assertThat(out).hasSize(1);
        assertThat(out.get(0)).containsEntry("word", "시트수").containsEntry("abbrGroup", "SHT_CNT").containsEntry("hitRows", 3)
                .containsEntry("totalRows", 4);
        assertThat(LgcCandRules.compoundSuggest(rows, DICT, 0.8, 3)).isEmpty();
        assertThat(LgcCandRules.compoundSuggest(rows, DICT, 0.7, 5)).isEmpty();
    }

    @Test
    @DisplayName("참고 사전 행 — 제미나이 시트 머리 글자를 칸으로, 단어 없으면 건너뜀, 분류어 여부는 Y·N 만")
    void refRow() {
        Map<String, Object> raw = new LinkedHashMap<>();
        raw.put("한글 단어명", "압연");
        raw.put("영문 풀네임", "Rolling");
        raw.put("표준 약어", "rl");
        raw.put("도메인(카테고리)", "공정");
        raw.put("분류어 여부", "y");
        raw.put("금지어 / 유의어", "롤링, 압연작업");
        Map<String, String> r = LgcCandRules.refRow(raw);
        assertThat(r).containsEntry("WORD", "압연").containsEntry("ENG_NAME", "Rolling").containsEntry("CATEGORY", "공정")
                .containsEntry("CLASS_WORD_YN", "Y");
        assertThat(r.get("ABBR")).isEqualToIgnoringCase("RL");
        assertThat(LgcCandRules.refSynonyms("롤링, 압연작업")).containsExactly("롤링", "압연작업");
        assertThat(LgcCandRules.refRow(Map.of("영문 풀네임", "x"))).isNull();
    }
}
