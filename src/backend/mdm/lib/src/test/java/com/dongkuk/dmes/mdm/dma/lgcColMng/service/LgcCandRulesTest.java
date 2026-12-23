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

    private static final TermDictionary SURF = TermDictionary.of(List.of(
            new TermEntry(10L, "풀림", 1, "", null, "Release", "RLS", "[\"Anneal\"]", "[\"어닐링\"]"),
            new TermEntry(11L, "두께", 1, "", null, "Thickness", "THK", "[\"THK\"]", "[]")));

    @Test
    @DisplayName("확정 값 별칭·동의어 — 목록·쉼표 글을 다듬고, 용어명·겹친 말·별칭과 같은 동의어를 빼고, 상한·{N} 은 막는다")
    void normalizeFixSurfaces() {
        Map<String, Object> raw = new HashMap<>();
        raw.put("action", "new_term");
        raw.put("termName", "소둔");
        raw.put("aliases", List.of(" 어닐링 ", "소둔", "어닐링"));
        raw.put("synonyms", "ANN, Annealing, 어닐링");
        Map<String, Object> fix = LgcCandRules.normalizeFix(raw);
        assertThat(fix).containsEntry("aliases", List.of("어닐링")).containsEntry("synonyms", List.of("ANN", "Annealing"));
        // 옛 확정 값(칸 없음)은 빈 목록, 용어 아님은 비운다
        assertThat(LgcCandRules.normalizeFix(Map.of("action", "ALIAS"))).containsEntry("aliases", List.of()).containsEntry("synonyms", List.of());
        assertThat(LgcCandRules.normalizeFix(Map.of("action", "NOT_TERM", "aliases", List.of("가")))).containsEntry("aliases", List.of());

        List<String> eleven = new java.util.ArrayList<>();
        for (int i = 0; i < 11; i++) {
            eleven.add("말" + i);
        }
        assertThatThrownBy(() -> LgcCandRules.normalizeFix(Map.of("action", "NEW_TERM", "aliases", eleven))).hasMessageContaining("10개까지");
        assertThatThrownBy(() -> LgcCandRules.normalizeFix(Map.of("action", "NEW_TERM", "synonyms", List.of("A".repeat(101)))))
                .hasMessageContaining("100자까지");
        assertThatThrownBy(() -> LgcCandRules.normalizeFix(Map.of("action", "NEW_TERM", "synonyms", List.of("NO{N}"))))
                .hasMessageContaining("{N}");
    }

    @Test
    @DisplayName("유추 값 그대로 확인(accept) — 유추 값의 별칭·동의어가 확정 값으로 오고 사람 수정이 없다, 고치면 그 칸만 사람 수정")
    void acceptCopiesSurfaces() {
        Map<String, Object> ai = new LinkedHashMap<>();
        ai.put("word", "ANN");
        ai.put("action", "NEW_TERM");
        ai.put("termName", "소둔");
        ai.put("engAbbr", "ANN");
        ai.put("definition", "열처리");
        ai.put("aliases", List.of("어닐링"));
        ai.put("synonyms", List.of("ANN", "Annealing"));
        ai.put("partAbbrs", List.of());
        ai.put("checks", List.of());
        Map<String, Object> fix = LgcCandRules.normalizeFix(ai);
        assertThat(fix).containsEntry("aliases", List.of("어닐링")).containsEntry("synonyms", List.of("ANN", "Annealing"));
        assertThat(LgcCandRules.editedFields(fix, ai)).isEmpty();

        Map<String, Object> edited = new HashMap<>(ai);
        edited.put("synonyms", List.of("annealing", "ann")); // 순서·대소문자만 다르면 같은 값
        assertThat(LgcCandRules.editedFields(LgcCandRules.normalizeFix(edited), ai)).isEmpty();
        edited.put("aliases", List.of("어닐링", "풀림처리"));
        assertThat(LgcCandRules.editedFields(LgcCandRules.normalizeFix(edited), ai)).containsExactly("aliases");
    }

    @Test
    @DisplayName("등록 목록 — 한글 낱말은 별칭, 영문 낱말은 동의어로 합치고, 용어명·이미 있는 말은 넣지 않는다")
    void registerLists() {
        LgcCandRules.SurfaceLists latin = LgcCandRules.registerLists("ANN", "소둔", List.of("어닐링"), List.of("Annealing"));
        assertThat(latin.aliases()).containsExactly("어닐링");
        assertThat(latin.synonyms()).containsExactly("ANN", "Annealing");

        LgcCandRules.SurfaceLists hangul = LgcCandRules.registerLists("소둔처리", "소둔", List.of(), List.of("ANN"));
        assertThat(hangul.aliases()).containsExactly("소둔처리");
        assertThat(hangul.synonyms()).containsExactly("ANN");

        // 이미 동의어에 든 낱말·용어명과 같은 낱말은 다시 넣지 않는다, 동의어 중 별칭과 같은 말은 뺀다
        assertThat(LgcCandRules.registerLists("ann", "소둔", List.of(), List.of("ANN")).synonyms()).containsExactly("ANN");
        LgcCandRules.SurfaceLists same = LgcCandRules.registerLists("소둔", "소둔", List.of("풀림"), List.of("풀림", "ANN"));
        assertThat(same.aliases()).containsExactly("풀림");
        assertThat(same.synonyms()).containsExactly("ANN");
        // 합성어 직접 추가(낱말 없음)
        assertThat(LgcCandRules.registerLists(null, "매수", List.of(), List.of()).aliases()).isEmpty();
        assertThat(LgcCandRules.hasHangul("C형강")).isTrue();
        assertThat(LgcCandRules.hasHangul("Coil-2")).isFalse();
        assertThat(latin.warnings()).isEmpty();
    }

    @Test
    @DisplayName("등록 목록 조각 막기 — 한글 낱말이 용어명·사람이 넣은 별칭·동의어의 일부면 넣지 않고 안내, 영문 낱말은 그대로")
    void registerListsFragment() {
        LgcCandRules.SurfaceLists name = LgcCandRules.registerLists("용자", "사용자", List.of(), List.of());
        assertThat(name.aliases()).isEmpty();
        assertThat(name.warnings()).containsExactly("낱말 「용자」는 용어명 「사용자」 일부라 별칭에 넣지 않았습니다.");

        LgcCandRules.SurfaceLists alias = LgcCandRules.registerLists("용자", "USER", List.of("사용자"), List.of());
        assertThat(alias.aliases()).containsExactly("사용자");
        assertThat(alias.warnings()).containsExactly("낱말 「용자」는 별칭 「사용자」 일부라 별칭에 넣지 않았습니다.");

        LgcCandRules.SurfaceLists syn = LgcCandRules.registerLists("계량", "측정", List.of(), List.of("누계량"));
        assertThat(syn.aliases()).isEmpty();
        assertThat(syn.synonyms()).containsExactly("누계량");
        assertThat(syn.warnings()).singleElement().asString().contains("동의어 「누계량」");

        // 일부가 아닌 말·같은 말은 그대로(같은 말은 이미 있는 말이라 안내 없음), 영문 낱말은 긴 영문명의 앞 글자라도 동의어로 넣는다
        LgcCandRules.SurfaceLists other = LgcCandRules.registerLists("소둔처리", "소둔", List.of("풀림"), List.of());
        assertThat(other.aliases()).containsExactly("소둔처리", "풀림");
        assertThat(other.warnings()).isEmpty();
        assertThat(LgcCandRules.registerLists("사용자", "사용자", List.of(), List.of()).warnings()).isEmpty();
        assertThat(LgcCandRules.registerLists("ANN", "소둔", List.of(), List.of("Annealing")).synonyms()).containsExactly("ANN", "Annealing");
    }

    @Test
    @DisplayName("용어 대상 삭제 판정 — 등록 끝·나눔·걸린 행이 있으면 까닭, 아니면 null(반려·보류·확인함도 지울 수 있다)")
    void deleteBlock() {
        assertThat(LgcCandRules.deleteBlock("REGISTERED", 0)).isEqualTo("등록 끝");
        assertThat(LgcCandRules.deleteBlock("SPLIT", 0)).isEqualTo("나눔");
        assertThat(LgcCandRules.deleteBlock("REJECTED", 3)).isEqualTo("걸린 행 3");
        assertThat(LgcCandRules.deleteBlock("REGISTERED", 3)).isEqualTo("등록 끝");
        for (String s : List.of("NEW", "INFERRED", "CONFIRMED", "HOLD", "REJECTED")) {
            assertThat(LgcCandRules.deleteBlock(s, 0)).as(s).isNull();
        }
    }

    @Test
    @DisplayName("낱말 바꾸기 값 옮기기 계획 — 옛 낱말을 품은 새 낱말 하나, 없으면 하나뿐인 새 낱말, 값 없음·사전 낱말뿐·못 정함·나누기 값은 옮기지 않는다")
    void carryPlan() {
        LgcCandRules.CarryPlan p = LgcCandRules.carryPlan("용자", List.of("사용자"), "{\"a\":1}", "{\"b\":1}", "힌트", null, false);
        assertThat(p.willCarry()).isTrue();
        assertThat(p.target()).isEqualTo("사용자");
        assertThat(p.fields()).containsExactly("유추 값", "확정 값", "힌트");

        assertThat(LgcCandRules.carryPlan("누", List.of("누계", "량"), null, "{}", null, null, false).target()).isEqualTo("누계");
        assertThat(LgcCandRules.carryPlan("누", List.of("계량"), null, "{}", null, null, false).target()).isEqualTo("계량");
        assertThat(LgcCandRules.carryPlan("누", List.of("누계", "누적"), null, "{}", null, null, false).skip())
                .isEqualTo(LgcCandRules.CARRY_AMBIGUOUS);
        assertThat(LgcCandRules.carryPlan("누", List.of("계", "량"), null, "{}", null, null, false).skip())
                .isEqualTo(LgcCandRules.CARRY_AMBIGUOUS);
        assertThat(LgcCandRules.carryPlan("누", List.of(), null, "{}", null, null, false).skip()).isEqualTo(LgcCandRules.CARRY_NO_TARGET);
        assertThat(LgcCandRules.carryPlan("누", List.of("누계량"), null, null, " ", null, false).skip()).isEqualTo(LgcCandRules.CARRY_NO_VALUES);
        assertThat(LgcCandRules.carryPlan("누", List.of("누계량"), null, "{}", null, null, true).skip()).isEqualTo(LgcCandRules.CARRY_SPLIT);
    }

    @Test
    @DisplayName("값 옮기기 안내 글 — 미리 보기는 「옮깁니다」, 결과는 「옮겼습니다」, 일부 바꾸기는 복사, 새 낱말 값이 있으면 둔다")
    void carryNote() {
        LgcCandRules.CarryPlan p = LgcCandRules.carryPlan("용자", List.of("사용자"), null, "{}", null, null, false);
        assertThat(LgcCandRules.carryNote("용자", p, true, false, true, 0, false)).isEqualTo("확정 값을 새 낱말 「사용자」로 옮깁니다. 옛 낱말 「용자」는 지웁니다.");
        assertThat(LgcCandRules.carryNote("용자", p, true, false, true, 0, true)).isEqualTo("확정 값을 새 낱말 「사용자」로 옮겼습니다. 옛 낱말 「용자」는 지웠습니다.");
        LgcCandRules.CarryPlan q = LgcCandRules.carryPlan("누", List.of("누계량"), null, null, "누적", null, false);
        assertThat(LgcCandRules.carryNote("누", q, true, false, false, 2, true)).isEqualTo("힌트를 새 낱말 「누계량」에 복사했습니다. 「누」는 남은 2행에 그대로 뒀습니다.");
        assertThat(LgcCandRules.carryNote("누", q, true, false, true, 0, false)).contains("「누계량」으로 옮깁니다");
        assertThat(LgcCandRules.carryNote("용자", p, false, true, false, 0, true))
                .isEqualTo("새 낱말 「사용자」에 이미 유추 값·확정 값이 있어 그 값을 뒀습니다. 옛 낱말 「용자」의 확정 값은 옮기지 않았습니다. 옛 낱말 「용자」는 남겼습니다. 필요 없으면 반려하세요.");
        LgcCandRules.CarryPlan none = LgcCandRules.carryPlan("누", List.of("누계량"), null, null, null, null, false);
        assertThat(LgcCandRules.carryNote("누", none, false, false, true, 0, true)).isEqualTo("옛 낱말 「누」는 지웠습니다.");
        assertThat(LgcCandRules.carryNote("누", none, false, false, false, 0, true)).isEmpty();
    }

    @Test
    @DisplayName("자동 검사 — 별칭·동의어가 사전의 다른 용어 표기·별칭·동의어와 같으면 경고, 대표 용어·자기 용어는 뺀다")
    void checksSurfaceClash() {
        Map<String, Object> v = new HashMap<>();
        v.put("action", "NEW_TERM");
        v.put("termName", "소둔");
        v.put("engAbbr", "ANN");
        v.put("definition", "열처리");
        v.put("aliases", List.of("어닐링"));
        v.put("synonyms", List.of("thk", "Annealing"));
        List<Map<String, Object>> c = LgcCandRules.checks(LgcCandRules.normalizeFix(v), SURF, Map.of(), 1L);
        assertThat(c).filteredOn(m -> String.valueOf(m.get("code")).endsWith("_CLASH"))
                .extracting(m -> m.get("code") + ":" + m.get("ok") + ":" + m.get("level"))
                .containsExactly("ALIAS_CLASH:false:WARN", "SYNONYM_CLASH:false:WARN");
        assertThat(LgcCandRules.blocked(c)).isFalse();
        // 등록 끝 대상이 만든 용어(10)는 자기 것이라 겹침이 아니다
        List<Map<String, Object>> own = LgcCandRules.checks(LgcCandRules.normalizeFix(v), SURF, Map.of(), 1L, 10L);
        assertThat(own).filteredOn(m -> "ALIAS_CLASH".equals(m.get("code"))).extracting(m -> m.get("ok")).containsExactly(true);

        Map<String, Object> alias = new HashMap<>();
        alias.put("action", "ALIAS");
        alias.put("repTermId", 10L);
        alias.put("aliases", List.of("어닐링"));
        alias.put("synonyms", List.of("Anneal"));
        assertThat(LgcCandRules.checks(LgcCandRules.normalizeFix(alias), SURF, Map.of(), 1L))
                .filteredOn(m -> String.valueOf(m.get("code")).endsWith("_CLASH")).extracting(m -> m.get("ok")).containsExactly(true, true);
        // 목록이 비면 겹침 검사를 내지 않는다
        assertThat(LgcCandRules.checks(LgcCandRules.normalizeFix(Map.of("action", "ALIAS", "repTermId", 10L)), SURF, Map.of(), 1L))
                .extracting(m -> m.get("code")).containsExactly("REP_TERM");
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
                .containsExactly("TERM_NAME:true", "DEFINITION:false", "ABBR_RULE:true", "NAME_DUP:true", "ABBR_DICT:false", "ABBR_PEER:true",
                        "ABBR_CAND:false");
        assertThat(LgcCandRules.blocked(c)).isTrue();
        assertThat(LgcCandRules.dupBlocked(c)).isTrue();
        assertThat(LgcCandRules.failMessage(c)).contains("정의가 없습니다");

        v.put("definition", "강판을 눌러 펴는 일");
        v.put("engAbbr", "RL_X");
        c = LgcCandRules.checks(LgcCandRules.normalizeFix(v), DICT, Map.of(), 1L);
        assertThat(c).filteredOn(m -> "ABBR_RULE".equals(m.get("code"))).first().extracting(m -> m.get("ok")).isEqualTo(false);
    }

    @Test
    @DisplayName("자동 검사 — 확인함 대상(등록 전 용어)도 등록 용어처럼 겹침·대표를 본다")
    void checksPeers() {
        LgcCandRules.Peer annealing = LgcCandRules.peerOf(120L, "소둔", Map.of("action", "NEW_TERM", "termName", "소둔", "engAbbr", "ANN",
                "engName", "Annealing", "aliases", List.of("어닐링")));
        LgcCandRules.Peer anAlias = LgcCandRules.peerOf(119L, "ANN", Map.of("action", "ALIAS", "termName", "소둔"));
        List<LgcCandRules.Peer> peers = List.of(annealing, anAlias);
        assertThat(annealing.repCapable()).isTrue();
        assertThat(anAlias.repCapable()).isFalse();

        // 같은 약어·같은 용어명 → 겹침(경고·dup), 등록은 멈춘다
        Map<String, Object> v = new HashMap<>(Map.of("action", "NEW_TERM", "termName", "소둔", "engAbbr", "ANN", "definition", "열처리",
                "engName", "annealing", "aliases", List.of("어닐링")));
        List<Map<String, Object>> c = LgcCandRules.checks(LgcCandRules.normalizeFix(v), DICT, Map.of(), 7L, null, peers);
        assertThat(c).filteredOn(m -> !Boolean.TRUE.equals(m.get("ok"))).extracting(m -> (String) m.get("code"))
                .containsExactly("NAME_DUP", "ABBR_PEER", "ENG_NAME", "ALIAS_CLASH");
        assertThat(LgcCandRules.blocked(c)).isFalse();
        assertThat(LgcCandRules.dupBlocked(c)).isTrue();
        assertThat(LgcCandRules.dupMessage(c)).contains("확인함 대상 「소둔」");
        // 자기 자신은 상대가 아니다
        assertThat(LgcCandRules.dupBlocked(LgcCandRules.checks(LgcCandRules.normalizeFix(v), DICT, Map.of(), 120L, null, peers))).isFalse();
        // 의미 번호가 다르면 이름 겹침 아님
        v.put("senseNo", 2);
        v.put("engAbbr", "ANL");
        assertThat(LgcCandRules.dupBlocked(LgcCandRules.checks(LgcCandRules.normalizeFix(v), DICT, Map.of(), 7L, null, peers))).isFalse();

        // 대표가 확인함 대상 — repCandId 또는 용어명으로 찾는다
        Map<String, Object> a = LgcCandRules.normalizeFix(Map.of("action", "ALIAS", "repCandId", 120));
        assertThat(a.get("repCandId")).isEqualTo(120L);
        List<Map<String, Object>> ac = LgcCandRules.checks(a, DICT, Map.of(), 119L, null, peers);
        assertThat(LgcCandRules.blocked(ac)).isFalse();
        assertThat(ac).filteredOn(m -> "REP_TERM".equals(m.get("code"))).first().extracting(m -> m.get("message")).asString()
                .contains("소둔 (ANN)").contains("등록 전");
        assertThat(LgcCandRules.blocked(LgcCandRules.checks(LgcCandRules.normalizeFix(Map.of("action", "ALIAS", "termName", "소둔")), DICT,
                Map.of(), 119L, null, peers))).isFalse();
        // 대표가 별칭 대상이면 막는다, 사전 용어 이름이면 그 용어
        assertThat(LgcCandRules.blocked(LgcCandRules.checks(LgcCandRules.normalizeFix(Map.of("action", "ALIAS", "repCandId", 119)), DICT,
                Map.of(), 5L, null, peers))).isTrue();
        assertThat(LgcCandRules.blocked(LgcCandRules.checks(LgcCandRules.normalizeFix(Map.of("action", "ALIAS", "termName", "코드")), DICT,
                Map.of(), 5L, null, peers))).isFalse();
        // 대표 용어 ID 가 있으면 repCandId 는 버린다
        assertThat(LgcCandRules.normalizeFix(Map.of("action", "ALIAS", "repTermId", 3, "repCandId", 120)).get("repCandId")).isNull();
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
    @DisplayName("합성어 구성 용어 — 사전·확인함 대상만으로 낱말 전체를 나누고, 빈틈이 있으면 빈 목록, 확인함 구성 용어는 등록 전 안내")
    void compoundParts() {
        TermDictionary dict = TermDictionary.of(List.of(new TermEntry(2L, "방법", 1, "", null, "Method", "MTH", "[\"법\"]", "[]"),
                new TermEntry(3L, "시트", 1, "", null, "Sheet", "SHT", "[]", "[]")));
        List<LgcCandRules.Peer> peers = List.of(LgcCandRules.peerOf(10L, "결정",
                LgcCandRules.normalizeFix(Map.of("action", "NEW_TERM", "termName", "결정", "engAbbr", "DCS", "definition", "정함"))));
        List<LgcCandRules.CompoundPart> parts = LgcCandRules.compoundParts("결정법", dict, peers);
        assertThat(parts).extracting(LgcCandRules.CompoundPart::piece).containsExactly("결정", "법");
        assertThat(parts).extracting(LgcCandRules.CompoundPart::abbr).containsExactly("DCS", "MTH");
        assertThat(parts).extracting(LgcCandRules.CompoundPart::registered).containsExactly(false, true);
        assertThat(LgcCandRules.compoundParts("모름법", dict, peers)).isEmpty();
        assertThat(LgcCandRules.compoundParts("시트", dict, peers)).as("낱말 전체가 한 용어면 나누지 않는다").isEmpty();

        Map<String, Object> fix = LgcCandRules.normalizeFix(Map.of("action", "COMPOUND", "termName", "결정법", "partAbbrs", "DCS_MTH"));
        List<Map<String, Object>> checks = LgcCandRules.checks(fix, dict, Map.of(), 1L, null, peers);
        assertThat(LgcCandRules.blocked(checks)).isFalse();
        assertThat(checks).filteredOn(m -> "PARTS".equals(m.get("code"))).first().extracting(m -> m.get("message")).asString()
                .contains("결정 (DCS)").contains("등록 전");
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

    @Test
    @DisplayName("참고 사전 행 — 유니업 용어집 머리 글자: 구분 = System, 약어 = Identifier, 영문명 「Required」 는 버림")
    void refRowUniup() {
        Map<String, Object> raw = new LinkedHashMap<>();
        raw.put("System", "MES");
        raw.put("Chain-Korean", "MES공통");
        raw.put("Standard word", "전적재");
        raw.put("Full name", "BeforeLoad");
        raw.put("Identifier", "BF_LD");
        raw.put("Word classification", "보조어");
        Map<String, String> r = LgcCandRules.refRow(raw);
        assertThat(r).containsEntry("WORD", "전적재").containsEntry("ENG_NAME", "BeforeLoad").containsEntry("CATEGORY", "MES");
        assertThat(r.get("ABBR")).isEqualToIgnoringCase("BF_LD");
        Map<String, Object> erp = new LinkedHashMap<>(Map.of("System", "ERP", "Standard word", "물리시험", "Full name", "Required"));
        assertThat(LgcCandRules.refRow(erp)).doesNotContainKey("ENG_NAME").containsEntry("CATEGORY", "ERP");
    }

    @Test
    @DisplayName("덩어리 나누기 — 덮지 못한 조각만 모으고, 덮인 조각이 없으면 덩어리 그대로, 숫자는 무시")
    void uncoveredWords() {
        var p = (java.util.function.BiFunction<String, Boolean, com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer.ChunkPiece>)
                (s, cov) -> new com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer.ChunkPiece(s, cov, false);
        var digit = new com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer.ChunkPiece("1", false, true);
        assertThat(LgcCandRules.uncoveredWords("수지구분전면1", List.of(p.apply("수지", false), p.apply("구분", true), p.apply("전면", true), digit)))
                .containsExactly("수지");
        assertThat(LgcCandRules.uncoveredWords("탈지약품", List.of(p.apply("탈지약품", false)))).containsExactly("탈지약품");
        assertThat(LgcCandRules.uncoveredWords("구분1", List.of(p.apply("구분", true), digit))).isEmpty();
        // 모으기 — 모르는 덩어리를 조각으로 펼치고 같은 순번
        Map<String, Object> split = Map.of("mode", "FORWARD", "tokens", List.of(
                Map.of("seq", 1, "surface", "코일", "status", "MATCHED"),
                Map.of("seq", 2, "surface", "수지구분전면1", "status", "UNKNOWN")));
        assertThat(LgcCandRules.candWords(split, w -> List.of("수지", "약품"))).containsExactly(
                new LgcCandRules.Word("수지", 2), new LgcCandRules.Word("약품", 2));
        assertThat(LgcCandRules.candWords(split)).containsExactly(new LgcCandRules.Word("수지구분전면1", 2));
    }

    @Test
    @DisplayName("덩어리 나누기 — 조각 검증(이은 글자 = 낱말, 2개 이상)과 나눔 규칙 적용(숫자는 앞 조각에 붙임)")
    void splitPartsAndRules() {
        assertThat(LgcCandRules.splitParts("수지구분전면1", List.of(" 수지", "구분", "", "전면", "1"))).containsExactly("수지", "구분", "전면", "1");
        assertThat(LgcCandRules.splitParts("AbcDef", List.of("abc", "DEF"))).containsExactly("abc", "DEF");
        assertThatThrownBy(() -> LgcCandRules.splitParts("수지구분", List.of("수지", "구"))).hasMessageContaining("낱말과 다릅니다");
        assertThatThrownBy(() -> LgcCandRules.splitParts("수지구분", List.of("수지구분"))).hasMessageContaining("2개 이상");
        Map<String, List<String>> rules = Map.of("수지구분전면1", List.of("수지", "구분", "전면", "1"));
        assertThat(LgcCandRules.applySplits("코일 수지구분전면1 두께", rules)).isEqualTo("코일 수지 구분 전면1 두께");
        assertThat(LgcCandRules.applySplits("코일 수지구분전면12", rules)).isEqualTo("코일 수지구분전면12");
        assertThat(LgcCandRules.applySplits("코일", Map.of())).isEqualTo("코일");
        assertThat(LgcCandRules.applySplits(null, rules)).isNull();
        // 나눔 다음에 반려 낱말 빼기
        assertThat(LgcCandRules.dropWords(LgcCandRules.applySplits("수지구분전면1 두께", rules), List.of("수지"))).isEqualTo("구분 전면1 두께");
    }

    @Test
    void 용어_대상_낱말_앞뒤_숫자는_뗀다() {
        assertThat(LgcCandRules.stripEdgeDigits("전면1")).isEqualTo("전면");
        assertThat(LgcCandRules.stripEdgeDigits("SET12")).isEqualTo("SET");
        assertThat(LgcCandRules.stripEdgeDigits("2코트")).isEqualTo("코트");
        assertThat(LgcCandRules.stripEdgeDigits("L2")).isEqualTo("L2");
        assertThat(LgcCandRules.stripEdgeDigits("소둔")).isEqualTo("소둔");
        assertThat(LgcCandRules.uncoveredWords("전면1", List.of(
                new com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer.ChunkPiece("전면1", false, false)))).containsExactly("전면");
    }

    // ── 낱말 바꾸기(2026-12-21) ─────────────────────────────────────

    @Test
    @DisplayName("낱말 바꾸기 — 새 낱말 다듬기(「/」·빈칸·대소문자), 걸린 설명에 있어야 하고 하나는 옛 낱말과 겹쳐야 한다")
    void renameWords() {
        List<String> cmts = List.of("소모누계량 조정", "입고누계량", "누적 시간");
        assertThat(LgcCandRules.renameWords("누", List.of(" 누계량 "), cmts)).containsExactly("누계량");
        assertThat(LgcCandRules.renameWords("누", List.of("누계/량"), cmts)).containsExactly("누계", "량");
        assertThat(LgcCandRules.renameWords("누", List.of("누계", "누계", "량"), cmts)).containsExactly("누계", "량");
        assertThatThrownBy(() -> LgcCandRules.renameWords("누", List.of(" "), cmts)).hasMessageContaining("바꿀 낱말");
        assertThatThrownBy(() -> LgcCandRules.renameWords("누", null, cmts)).hasMessageContaining("바꿀 낱말");
        assertThatThrownBy(() -> LgcCandRules.renameWords("누", List.of("누"), cmts)).hasMessageContaining("지금 낱말과 같은");
        assertThatThrownBy(() -> LgcCandRules.renameWords("누", List.of("누/계량"), cmts)).hasMessageContaining("지금 낱말과 같은");
        assertThatThrownBy(() -> LgcCandRules.renameWords("누", List.of("누계율"), cmts)).hasMessageContaining("설명에 없는");
        assertThatThrownBy(() -> LgcCandRules.renameWords("누", List.of("12"), List.of("누12"))).hasMessageContaining("숫자");
        // 량 하나만 — 「누」 를 품지도 겹치지도 않는다
        assertThatThrownBy(() -> LgcCandRules.renameWords("누", List.of("량"), cmts)).hasMessageContaining("겹치는 말");
        // 설명 안에서 겹치기만 해도 된다(모누 — 「소모누계량」 에서 누와 겹침)
        assertThat(LgcCandRules.renameWords("누", List.of("모누"), cmts)).containsExactly("모누");
        assertThat(LgcCandRules.overlapsIn("소모누계량", "누계", "누")).isTrue();
        assertThat(LgcCandRules.overlapsIn("소모누계량", "계량", "누")).isFalse();
    }

    @Test
    @DisplayName("낱말 바꾸기 — 추가 낱말 토큰(CANDIDATE)도 모으고, 덩어리 조각의 추가 낱말 조각도 모은다")
    void candidateTokensAndExtraPieces() {
        Map<String, Object> split = Map.of("mode", "FORWARD", "tokens", List.of(
                Map.of("seq", 1, "surface", "소모", "status", "MATCHED"),
                Map.of("seq", 2, "surface", "누계량", "status", "CANDIDATE"),
                Map.of("seq", 3, "surface", "1", "status", "UNKNOWN", "numeric", true)));
        assertThat(LgcCandRules.candWords(split, w -> List.of("펼침"))).containsExactly(new LgcCandRules.Word("누계량", 2));
        var somo = new com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer.ChunkPiece("소모", false, false, false);
        var extra = new com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer.ChunkPiece("누계량", true, false, true);
        var dict = new com.dongkuk.dmes.mdm.dma.naming.ColumnNameComposer.ChunkPiece("계량", true, false, false);
        assertThat(LgcCandRules.uncoveredWords("소모누계량", List.of(somo, extra))).containsExactly("소모", "누계량");
        assertThat(LgcCandRules.uncoveredWords("누계량계량", List.of(extra, dict))).containsExactly("누계량");
    }

    @Test
    @DisplayName("긴 용어명 — 용어명이 낱말을 품은 더 긴 말이면 WORD_IN_TERM 경고(새 용어·합성어만)")
    void wordInLongerTerm() {
        assertThat(LgcCandRules.wordInLongerTerm("재", "재처리")).isTrue();
        assertThat(LgcCandRules.wordInLongerTerm("재", "재 처리")).isTrue();
        assertThat(LgcCandRules.wordInLongerTerm("ann", "ANNEAL")).isTrue();
        assertThat(LgcCandRules.wordInLongerTerm("재처리", "재처리")).isFalse();
        assertThat(LgcCandRules.wordInLongerTerm("소둔", "어닐링")).isFalse();
        assertThat(LgcCandRules.wordInLongerTerm(null, "재처리")).isFalse();
        Map<String, Object> fix = new HashMap<>();
        fix.put("action", "NEW_TERM");
        fix.put("termName", "재처리");
        fix.put("engAbbr", "RPROC");
        fix.put("definition", "다시 처리");
        List<Map<String, Object>> checks = LgcCandRules.checks("재", fix, DICT, Map.of(), 1L, null);
        Map<String, Object> w = checks.stream().filter(c -> "WORD_IN_TERM".equals(c.get("code"))).findFirst().orElseThrow();
        assertThat(w.get("level")).isEqualTo("WARN");
        assertThat(w.get("message")).isEqualTo(
                "낱말 「재」 와 용어명 「재처리」 가 다릅니다. 등록하면 「재처리」 가 든 행만 바뀌고, 「재」 는 나머지 행에 남습니다.");
        assertThat(LgcCandRules.blocked(checks)).isFalse();
        assertThat(LgcCandRules.checks("재처리", fix, DICT, Map.of(), 1L, null)).noneMatch(c -> "WORD_IN_TERM".equals(c.get("code")));
        fix.put("action", "ALIAS");
        assertThat(LgcCandRules.checks("재", fix, DICT, Map.of(), 1L, null)).noneMatch(c -> "WORD_IN_TERM".equals(c.get("code")));
    }

    @Test
    @DisplayName("나누기 조치 — 조각만 두고, 조각 2개 미만이나 이은 글자가 다르면 검사가 막는다")
    void splitFix() {
        Map<String, Object> fix = LgcCandRules.normalizeFix(Map.of("action", "split", "termName", "x",
                "parts", List.of(Map.of("word", "전주문"), Map.of("word", "칼 라"))));
        assertThat(fix.get("action")).isEqualTo("SPLIT");
        assertThat(fix.get("parts")).isEqualTo(List.of("전주문", "칼라"));
        assertThat(fix.get("termName")).isNull();
        assertThat(LgcCandRules.partWords("a / b/")).containsExactly("a", "b");
        assertThat(LgcCandRules.partsJoin("전주문칼라", List.of("전주문", "칼라"))).isTrue();
        assertThat(LgcCandRules.partsJoin("전주문칼라", List.of("전주문칼라"))).isFalse();
        assertThat(LgcCandRules.checks("전주문칼라", fix, DICT, Map.of(), 1L, null))
                .singleElement().satisfies(c -> assertThat(c).containsEntry("code", "SPLIT_PARTS").containsEntry("ok", true));
        assertThat(LgcCandRules.checks("전주문색상", fix, DICT, Map.of(), 1L, null))
                .singleElement().satisfies(c -> assertThat(c).containsEntry("ok", false).containsEntry("level", "BLOCK"));
        Map<String, Object> one = LgcCandRules.normalizeFix(Map.of("action", "SPLIT", "parts", "전주문칼라"));
        assertThat(LgcCandRules.blocked(LgcCandRules.checks("전주문칼라", one, DICT, Map.of(), 1L, null))).isTrue();
        Map<String, Object> ai = new HashMap<>(Map.of("action", "SPLIT", "parts", List.of("전주문", "칼라")));
        assertThat(LgcCandRules.editedFields(fix, ai)).isEmpty();
        ai.put("parts", List.of("전", "주문칼라"));
        assertThat(LgcCandRules.editedFields(fix, ai)).containsExactly("parts");
    }
}
