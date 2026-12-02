package com.dongkuk.dmes.mdm.common.rule.check.ledger;

import static com.dongkuk.dmes.mdm.common.support.MdmStrings.str;

import com.dongkuk.dmes.mdm.common.rule.ResolvedVar;
import com.dongkuk.dmes.mdm.common.rule.RuleAllowLists;
import com.dongkuk.dmes.mdm.common.rule.check.RuleCheckReport;
import com.dongkuk.dmes.mdm.common.rule.check.RuleSaveCheck;
import com.dongkuk.dmes.mdm.common.rule.check.RuleSaveContext;
import com.dongkuk.dmes.mdm.common.rule.check.RuleSaveIssueCode;
import com.dongkuk.dmes.mdm.entity.MdmRuleVar;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/**
 * 허용 값(2026-12-02) — 열에 허용 값 목록이 있으면 표 칸의 값이 그 목록 안이어야 한다. 밖이면 ERROR 로 저장을 막는다(입력 제한).
 * 조건 셀은 변수 값 리터럴(=·대소·구간 경계·IN·NOT IN 목록)을 보고, 무관·IS NULL·IS NOT NULL·CONTAINS·INSTR 은 값이 아니라 넘긴다.
 * 결과 Value 셀은 {@code val} 을 본다. 실행 때 들어오는 입력 값은 검사하지 않는다(표 입력만 제한).
 */
@Component
@Order(7)
public class AllowListCheck implements RuleSaveCheck {

    @Override
    public List<Map<String, Object>> check(RuleSaveContext ctx) {
        Map<Integer, List<String>> allowed = new HashMap<>();
        for (MdmRuleVar v : ctx.rawVars()) {
            List<String> list = RuleAllowLists.parse(v.getAllowList());
            if (!list.isEmpty()) {
                allowed.put(v.getVarId(), list);
            }
        }
        List<Map<String, Object>> out = new ArrayList<>();
        if (allowed.isEmpty()) {
            return out;
        }
        for (LedgerCells.Cell c : LedgerCells.cells(ctx)) {
            ResolvedVar var = c.var();
            List<String> list = allowed.get(var.varId());
            if (list == null) {
                continue;
            }
            List<String> values = "RESULT".equals(var.varKind()) ? resultValues(c.cell()) : LedgerCells.conditionValues(c.cell());
            for (String value : values) {
                if (!RuleAllowLists.contains(list, value, var.dataType())) {
                    out.add(RuleCheckReport.cellIssue(RuleSaveIssueCode.ALLOW_LIST_VALUE, RuleCheckReport.ERROR, c.row().rowId(), var,
                            "값 " + value + " 이(가) 허용 값(" + String.join(", ", list) + ") 밖이다"));
                }
            }
        }
        return out;
    }

    private static List<String> resultValues(Map<String, Object> cell) {
        String val = str(cell.get("val"));
        return val == null || val.isBlank() ? List.of() : List.of(val);
    }
}
