package com.dongkuk.dmes.mdm.dma.naming;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.mdm.dma.naming.ColumnRenamePlanner.ColumnRow;
import com.dongkuk.dmes.mdm.dma.naming.ColumnRenamePlanner.NewTerm;
import com.dongkuk.dmes.mdm.dma.naming.ColumnRenamePlanner.Outcome;
import com.dongkuk.dmes.mdm.dma.naming.ColumnRenamePlanner.Result;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** D-174 — 용어 변경에 따른 컬럼 새 이름 계산(바뀌기 전 사전으로 분해 → TERM_IDS 대조 → 바뀐 자리만 교체). */
class ColumnRenamePlannerTest {

    private static TermEntry term(long id, String name, int sense, String abbr, String aliases, String synonyms, List<Long> parts) {
        return new TermEntry(id, name, sense, null, null, null, abbr, synonyms, aliases, parts);
    }

    private static final TermDictionary DICT = TermDictionary.of(List.of(
            term(1, "작업", 1, "WK", "[\"작업원\"]", null, null),
            term(2, "사번", 1, "UID", null, null, null),
            term(3, "일자", 1, "DD", null, "[\"날짜(ERP)\"]", null),
            term(4, "지시", 1, "INST", null, null, null),
            term(5, "레벨", 1, "LVL", null, null, null),
            term(6, "작업", 2, "JOB", null, null, null),
            term(7, "공급", 1, "SUPY", null, null, null),
            term(8, "업체", 1, "CMP", null, null, null),
            term(9, "공급업체", 1, "SUPY_CMP", null, null, List.of(7L, 8L)),
            term(10, "코드", 1, "CD", null, null, null),
            term(11, "작업자사번", 1, "WK_UID", null, null, List.of(1L, 2L))));

    private final ColumnRenamePlanner planner = new ColumnRenamePlanner(DICT);

    private Result plan(String name, String phys, List<Long> ids, Map<Long, NewTerm> changes) {
        return planner.plan(new ColumnRow(100L, name, phys, ids), changes);
    }

    @Test
    void 용어명이_바뀌면_붙여_쓴_논리명도_그_자리만_바꾼다() {
        Result r = plan("지시일자", "INST_DD", List.of(4L, 3L), Map.of(3L, new NewTerm("날짜", "DT")));
        assertEquals(Outcome.RENAMED, r.outcome());
        assertEquals("지시날짜", r.newColumnName());
        assertEquals("INST_DT", r.newPhysName());
        // 띄어쓰기·기호는 그대로
        Result spaced = plan("지시 (일자)", "INST_DD", List.of(4L, 3L), Map.of(3L, new NewTerm("날짜", "DD")));
        assertEquals("지시 (날짜)", spaced.newColumnName());
        assertEquals("INST_DD", spaced.newPhysName());
    }

    @Test
    void 별칭으로_입력한_말은_그대로_두고_물리명만_바꾼다() {
        Result r = plan("작업원 사번", "WK_UID", List.of(1L, 2L), Map.of(1L, new NewTerm("작업자", "WRK")));
        assertEquals(Outcome.RENAMED, r.outcome());
        assertEquals("작업원 사번", r.newColumnName());
        assertEquals("WRK_UID", r.newPhysName());
    }

    @Test
    void 용어_뒤_숫자는_그대로_다시_붙인다() {
        Result r = plan("작업 레벨2", "WK_LVL2", List.of(1L, 5L), Map.of(5L, new NewTerm("단계", "STEP")));
        assertEquals(Outcome.RENAMED, r.outcome());
        assertEquals("작업 단계2", r.newColumnName());
        assertEquals("WK_STEP2", r.newPhysName());
        // {N} 과 끝 순번도 그대로
        Result slot = plan("작업 레벨{N}", "WK_LVL{N}", List.of(1L, 5L), Map.of(5L, new NewTerm("단계", "STEP")));
        assertEquals("작업 단계{N}", slot.newColumnName());
        assertEquals("WK_STEP{N}", slot.newPhysName());
        Result index = plan("작업 레벨 3", "WK_LVL_3", List.of(1L, 5L), Map.of(5L, new NewTerm("단계", "STEP")));
        assertEquals("작업 단계 3", index.newColumnName());
        assertEquals("WK_STEP_3", index.newPhysName());
        // 펼친 합성어 — 숫자는 마지막 구성 용어에 붙는다
        Result parts = plan("공급업체{N} 코드", "SUPY_CMP{N}_CD", List.of(7L, 8L, 10L), Map.of(8L, new NewTerm("업체", "CO")));
        assertEquals("공급업체{N} 코드", parts.newColumnName());
        assertEquals("SUPY_CO{N}_CD", parts.newPhysName());
    }

    @Test
    void 동음이의어는_TERM_IDS_의_의미로_고른다() {
        Result r = plan("작업 코드", "JOB_CD", List.of(6L, 10L), Map.of(1L, new NewTerm("작업", "WRK"), 6L, new NewTerm("작업", "JB")));
        assertEquals("JB_CD", r.newPhysName());
        assertEquals("작업 코드", r.newColumnName());
    }

    @Test
    void 합성어_약어가_연쇄로_바뀌면_그_합성어를_쓰는_컬럼도_바뀐다() {
        Result r = plan("작업자사번 코드", "WK_UID_CD", List.of(11L, 10L), Map.of(1L, new NewTerm("작업", "WRK"),
                11L, new NewTerm("작업자사번", "WRK_UID")));
        assertEquals(Outcome.RENAMED, r.outcome());
        assertEquals("작업자사번 코드", r.newColumnName());
        assertEquals("WRK_UID_CD", r.newPhysName());
        // 띄어 쓴 합성어(결정 13)도 한 조각으로 잡는다
        Result spaced = plan("작업자 사번", "WK_UID", List.of(11L), Map.of(11L, new NewTerm("작업자사번", "WRK_UID")));
        assertEquals("작업자 사번", spaced.newColumnName());
        assertEquals("WRK_UID", spaced.newPhysName());
    }

    @Test
    void 컬럼을_만든_뒤_등록된_합성어는_구성_용어_칸들과_맞춘다() {
        // 지금 사전은 「공급업체」 하나로 분해하지만 TERM_IDS 는 구성 용어(공급·업체)다
        Result r = plan("공급업체 코드", "SUPY_CMP_CD", List.of(7L, 8L, 10L), Map.of(8L, new NewTerm("업체", "CO")));
        assertEquals(Outcome.RENAMED, r.outcome());
        assertEquals("공급업체 코드", r.newColumnName());
        assertEquals("SUPY_CO_CD", r.newPhysName());
    }

    @Test
    void 컬럼을_만든_뒤_더_긴_단일어가_등록되면_TERM_IDS_용어로_맞춘다() {
        // 「지시일자」 단일어(구성 용어 없음)가 나중에 등록돼 지금 분해는 TERM_IDS(지시·일자)와 다르다 → 용어 ID 대조로 맞춘다
        List<TermEntry> terms = new java.util.ArrayList<>(DICT.all());
        terms.add(term(12, "지시일자", 1, "IDT", null, null, null));
        ColumnRenamePlanner later = new ColumnRenamePlanner(TermDictionary.of(terms));
        Result r = later.plan(new ColumnRow(100L, "지시일자 코드", "INST_DD_CD", List.of(4L, 3L, 10L)),
                Map.of(3L, new NewTerm("날짜", "DT")));
        assertEquals(Outcome.RENAMED, r.outcome());
        assertEquals("지시날짜 코드", r.newColumnName());
        assertEquals("INST_DT_CD", r.newPhysName());
        // 별칭·붙은 숫자도 용어 ID 대조로 맞춘다
        Result alias = later.plan(new ColumnRow(101L, "지시일자 작업원 레벨3", "INST_DD_WK_LVL3", List.of(4L, 3L, 1L, 5L)),
                Map.of(1L, new NewTerm("작업자", "WRK"), 5L, new NewTerm("단계", "STEP")));
        assertEquals("지시일자 작업원 단계3", alias.newColumnName());
        assertEquals("INST_DD_WRK_STEP3", alias.newPhysName());
        // 물리명이 맞지 않으면 여전히 자동 변경 불가(첫 방법의 까닭)
        Result hand = later.plan(new ColumnRow(102L, "지시일자 코드", "INSTR_DD_CD", List.of(4L, 3L, 10L)),
                Map.of(3L, new NewTerm("날짜", "DT")));
        assertEquals(Outcome.FAILED, hand.outcome());
        assertEquals("1번째 조각 「지시일자」이(가) 용어 ID 4 와 맞지 않습니다", hand.reason());
    }

    @Test
    void 손으로_고친_물리명과_어긋난_용어_ID_는_자동_변경_불가() {
        Result hand = plan("지시 일자", "INSTR_DD", List.of(4L, 3L), Map.of(3L, new NewTerm("일자", "DT")));
        assertEquals(Outcome.FAILED, hand.outcome());
        assertEquals("물리명이 용어 약어로 다시 만든 값(INST_DD)과 다릅니다", hand.reason());
        assertNull(hand.newPhysName());

        Result wrongId = plan("지시 일자", "INST_DD", List.of(4L, 2L), Map.of(3L, new NewTerm("일자", "DT")));
        assertEquals(Outcome.FAILED, wrongId.outcome());
        assertEquals("2번째 조각 「일자」이(가) 용어 ID 2 와 맞지 않습니다", wrongId.reason());

        Result none = plan("지시 일자", "INST_DD", List.of(), Map.of(3L, new NewTerm("일자", "DT")));
        assertEquals("용어 ID(TERM_IDS)가 없습니다", none.reason());

        Result unknown = plan("지시 뭔가", "INST_XX", List.of(4L, 3L), Map.of(4L, new NewTerm("지시", "ORD")));
        assertEquals(Outcome.FAILED, unknown.outcome());
    }

    @Test
    void 바뀐_자리가_이름에_영향이_없으면_그대로다() {
        // 동의어로 입력한 말은 그대로 두고 약어도 같으면 바뀌지 않는다
        Result r = plan("지시 날짜", "INST_DD", List.of(4L, 3L), Map.of(3L, new NewTerm("일자2", "DD")));
        assertEquals(Outcome.UNCHANGED, r.outcome());
        assertTrue(r.reason() == null);
    }
}
