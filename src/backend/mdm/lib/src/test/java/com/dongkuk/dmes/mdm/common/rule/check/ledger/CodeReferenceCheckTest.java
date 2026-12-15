package com.dongkuk.dmes.mdm.common.rule.check.ledger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.dongkuk.dmes.mdm.common.rule.ResolvedVar;
import com.dongkuk.dmes.mdm.common.rule.RuleAnalysisInputMapper.StoredRow;
import com.dongkuk.dmes.mdm.common.rule.RuleCellsCodec;
import com.dongkuk.dmes.mdm.common.rule.RuleCodeDomains;
import com.dongkuk.dmes.mdm.common.rule.check.RuleSaveContext;
import com.dongkuk.dmes.mdm.common.rule.check.RuleSaveTarget;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeCateItemRow;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeCateRow;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeHeader;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeItemRow;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeRows;
import com.dongkuk.dmes.mdm.engine.spi.CodeLookup.CodeVersionRow;
import org.junit.jupiter.api.Test;

/**
 * 코드 참조 검사(D-164) — 어느 RELEASED 버전에도 없는 값은 오류, 있지만 등록 시각 버전에 없는 값은 경고, 결과 Value 칸도 본다.
 *
 * <p>마스터 코드 PROC_CD: 1.000 RELEASED(2024-01-01 ~ 2026-07-01)·1.001 RELEASED(2026-07-01 ~)·2.000 DRAFT. 코드 1P·82(1.000~),
 * OLD(1.000 만), 2P(1.001~), DR(2.000 DRAFT 만). 카테고리 BASE(REGEX .*)·MAJOR(TABLE: 1P 1.000~, 2P 1.001~).
 */
class CodeReferenceCheckTest {

    private static final BigDecimal V1 = new BigDecimal("1.000");
    private static final BigDecimal V1_1 = new BigDecimal("1.001");
    private static final BigDecimal V2 = new BigDecimal("2.000");
    private static final BigDecimal OPEN = new BigDecimal("9999.000");
    private static final LocalDateTime OPEN_END = LocalDateTime.of(9999, 12, 31, 0, 0);
    /** 1.000 이 고르는 때 — 2P 는 아직(미래), OLD 는 지금 있다. */
    private static final LocalDateTime JUNE = LocalDateTime.of(2026, 6, 15, 0, 0);
    /** 1.001 이 고르는 때 — OLD 는 지났다. */
    private static final LocalDateTime AUGUST = LocalDateTime.of(2026, 8, 1, 0, 0);

    /** 원장 대신 PROC_CD 행을 돌려주는 코드 도메인. 원장 읽기 횟수를 센다. */
    private static final class FakeDomains extends RuleCodeDomains {
        int reads;

        FakeDomains() {
            super(null);
        }

        @Override
        protected CodeLookup lookup() {
            return id -> {
                reads++;
                return "PROC_CD".equals(id) ? Optional.of(procCd()) : Optional.empty();
            };
        }

        @Override
        public List<Cate> cates(String maruCodeId) {
            return "PROC_CD".equals(maruCodeId) ? List.of(new Cate("BASE", "전체"), new Cate("MAJOR", "주요 공정")) : List.of();
        }
    }

    private static CodeRows procCd() {
        return new CodeRows(new CodeHeader("PROC_CD", "INUSE"),
                List.of(new CodeVersionRow(V1, "RELEASED", LocalDateTime.of(2024, 1, 1, 0, 0), LocalDateTime.of(2026, 7, 1, 0, 0)),
                        new CodeVersionRow(V1_1, "RELEASED", LocalDateTime.of(2026, 7, 1, 0, 0), OPEN_END),
                        new CodeVersionRow(V2, "DRAFT", null, null)),
                List.of(item("1P", V1, OPEN), item("82", V1, OPEN), item("OLD", V1, V1_1), item("2P", V1_1, OPEN), item("DR", V2, OPEN)),
                List.of(new CodeCateRow("BASE", V1, OPEN, "REGEX", ".*", "CODE"), new CodeCateRow("MAJOR", V1, OPEN, "TABLE", null, null)),
                List.of(new CodeCateItemRow("MAJOR", "1P", V1, OPEN), new CodeCateItemRow("MAJOR", "2P", V1_1, OPEN)));
    }

    private static CodeItemRow item(String code, BigDecimal from, BigDecimal to) {
        return new CodeItemRow(code, from, to, code, null, 1, Arrays.asList(new String[5]), Arrays.asList(new String[10]));
    }

    private static ResolvedVar codeCond(int id, String disp, String cate) {
        return new ResolvedVar(id, "COND", disp, id, "V" + id, false, null, "STRING", null, false, "PROC_CD", cate, null, null, "DECLARED", null);
    }

    private static ResolvedVar codeResult(int id, String disp) {
        return new ResolvedVar(id, "RESULT", disp, id, "R" + id, false, null, "STRING", null, false, "PROC_CD", null, null, null, "DECLARED", null);
    }

    private static Map<String, Object> cell(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) {
            m.put((String) kv[i], kv[i + 1]);
        }
        return m;
    }

    /** 행 하나 — var_id 와 셀을 번갈아 받는다. */
    private static StoredRow row(int rowId, Object... varCells) {
        Map<Integer, Map<String, Object>> cells = new LinkedHashMap<>();
        for (int i = 0; i < varCells.length; i += 2) {
            @SuppressWarnings("unchecked")
            Map<String, Object> c = (Map<String, Object>) varCells[i + 1];
            cells.put((Integer) varCells[i], c);
        }
        return new StoredRow(rowId, rowId, "NORMAL", RuleCellsCodec.write(cells));
    }

    private static List<Map<String, Object>> check(FakeDomains domains, LocalDateTime now, List<ResolvedVar> vars, StoredRow... rows) {
        CodeReferenceCheck check = new CodeReferenceCheck(domains, Clock.fixed(now.atZone(ZoneId.systemDefault()).toInstant(), ZoneId.systemDefault()));
        return check.check(new RuleSaveContext("R", BigDecimal.ONE, "DECISION", "FIRST", List.of(), vars, List.of(rows), List.of(), RuleSaveTarget.TABLE));
    }

    /** 이슈마다 "코드 severity 행" 한 줄. */
    private static List<String> lines(List<Map<String, Object>> issues) {
        List<String> out = new ArrayList<>();
        issues.forEach(i -> out.add(i.get("code") + " " + i.get("severity") + " " + i.get("rowIds")));
        return out;
    }

    @Test
    void 어느_RELEASED_버전에도_없는_조건_값은_오류고_미래_코드는_경고다() {
        ResolvedVar v = codeCond(1, "1", null);

        List<Map<String, Object>> issues = check(new FakeDomains(), JUNE, List.of(v),
                row(1, 1, cell("op", "EQ", "left", "ZZ")),
                row(2, 1, cell("op", "IN", "list", List.of("1P", "2P"))),
                row(3, 1, cell("op", "NOT_IN", "list", List.of("82", "DR"))),
                row(4, 1, cell("op", "NE", "left", "1P")));

        assertEquals(List.of("CODE_VALUE_UNKNOWN ERROR [1]", "CODE_VALUE_MISSING WARNING [2]", "CODE_VALUE_UNKNOWN ERROR [3]"), lines(issues),
                "ZZ(없음)·DR(DRAFT 에만) 오류, 2P(1.001 부터) 경고, 1P·82 통과");
        assertTrue(String.valueOf(issues.get(0).get("message")).contains("값 ZZ 이(가) 마스터 코드 PROC_CD 에 없다"), issues.toString());
        assertTrue(String.valueOf(issues.get(1).get("message")).contains("적용 중인 버전에는 없다"), issues.toString());
    }

    @Test
    void 지난_코드는_경고다() {
        List<Map<String, Object>> issues = check(new FakeDomains(), AUGUST, List.of(codeCond(1, "Equal", null)),
                row(1, 1, cell("op", "EQ", "left", "OLD")),
                row(2, 1, cell("op", "EQ", "left", "2P")));

        assertEquals(List.of("CODE_VALUE_MISSING WARNING [1]"), lines(issues), "OLD 는 1.000 에만 있다 — 지금(1.001)은 없지만 등록된 코드");
    }

    @Test
    void 카테고리가_있으면_그_카테고리에_든_적이_있는지_본다() {
        List<Map<String, Object>> issues = check(new FakeDomains(), JUNE, List.of(codeCond(1, "1", "MAJOR")),
                row(1, 1, cell("op", "EQ", "left", "1P")),
                row(2, 1, cell("op", "EQ", "left", "2P")),
                row(3, 1, cell("op", "EQ", "left", "82")));

        assertEquals(List.of("CODE_VALUE_MISSING WARNING [2]", "CODE_VALUE_UNKNOWN ERROR [3]"), lines(issues),
                "82 는 코드에는 있지만 MAJOR 에 든 적이 없다");
        assertTrue(String.valueOf(issues.get(1).get("message")).contains("PROC_CD·MAJOR"), issues.toString());
    }

    @Test
    void 결과_Value_칸도_보고_식_칸과_빈_값은_넘긴다() {
        ResolvedVar r = codeResult(9, "Value");
        ResolvedVar e = codeResult(10, "Expression");

        List<Map<String, Object>> issues = check(new FakeDomains(), JUNE, List.of(r, e),
                row(1, 9, cell("val", "ZZ"), 10, cell("expr", "\"ZZ\"")),
                row(2, 9, cell("val", "2P")),
                row(3, 9, cell("val", "1P")),
                row(4, 9, cell("val", "")));

        assertEquals(List.of("CODE_VALUE_UNKNOWN ERROR [1]", "CODE_VALUE_MISSING WARNING [2]"), lines(issues));
        assertEquals(9, issues.get(0).get("varId"));
    }

    @Test
    void 무관_빈_칸과_값이_아닌_op_는_보지_않는다() {
        FakeDomains domains = new FakeDomains();
        List<Map<String, Object>> issues = check(domains, JUNE, List.of(codeCond(1, "1", null)),
                row(1, 1, cell("op", "NA")),
                row(2),
                row(3, 1, cell("op", "IS_NULL")),
                row(4, 1, cell("op", "CONTAINS", "left", "ZZ")));

        assertTrue(issues.isEmpty(), issues.toString());
        assertEquals(0, domains.reads, "볼 값이 없으면 원장을 읽지 않는다");
    }

    @Test
    void CODE_IN_카테고리_검사는_그대로다() {
        List<Map<String, Object>> issues = check(new FakeDomains(), JUNE, List.of(codeCond(1, "1", null)),
                row(1, 1, cell("op", "CODE_IN", "left", "NOPE")),
                row(2, 1, cell("op", "CODE_IN", "left", "MAJOR")));

        assertEquals(List.of("CODE_CATE_MISSING ERROR [1]"), lines(issues));
    }

    @Test
    void 같은_마루_코드_카테고리는_원장을_한_번만_읽는다() {
        FakeDomains domains = new FakeDomains();
        check(domains, JUNE, List.of(codeCond(1, "1", null), codeResult(9, "Value")),
                row(1, 1, cell("op", "EQ", "left", "ZZ"), 9, cell("val", "ZZ")),
                row(2, 1, cell("op", "IN", "list", List.of("1P", "QQ")), 9, cell("val", "2P")));

        assertEquals(1, domains.reads);
    }
}
