package com.dongkuk.dmes.mdm.common.rule.check.ledger;

import static com.dongkuk.dmes.mdm.common.support.MdmStrings.str;

import com.dongkuk.dmes.mdm.common.rule.ResolvedVar;
import com.dongkuk.dmes.mdm.common.rule.RuleCodeDomains;
import com.dongkuk.dmes.mdm.common.rule.check.RuleCheckReport;
import com.dongkuk.dmes.mdm.common.rule.check.RuleSaveCheck;
import com.dongkuk.dmes.mdm.common.rule.check.RuleSaveContext;
import com.dongkuk.dmes.mdm.common.rule.check.RuleSaveIssueCode;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/**
 * 코드 참조(06:338, D-164) — 코드 변수(D-162)의 표 값이 그 마스터 코드에 있는지 본다. 카테고리 = 변수·컬럼의 코드 참조 카테고리(없으면 BASE).
 *
 * <ul>
 *   <li>조건 칸 {@code EQ}·{@code NE}·{@code IN}·{@code NOT_IN} 의 값과 결과 Value 칸의 {@code val} 을 본다. 무관·빈 칸(D-163)·IS NULL·
 *       CONTAINS·INSTR·대소·구간과 결과 식 칸은 보지 않는다</li>
 *   <li>어느 RELEASED 버전에도 없는 값 → {@code CODE_VALUE_UNKNOWN} 오류(저장 거부)</li>
 *   <li>RELEASED 버전에는 있지만 등록 시각에 고른 버전에는 없는 값(미래 적용·지난 코드) → {@code CODE_VALUE_MISSING} 경고.
 *       등록 시각 판정은 {@code MASTER(id, cate, key)} 와 같다</li>
 *   <li>{@code CODE_IN} 값이 그 마스터 코드의 카테고리가 아니면 거부한다(I16)</li>
 * </ul>
 * 해석기·카테고리·카테고리 목록은 {@link RuleCodeDomains} 에서 받는다 — 의사결정표 코드 칸 목록(view {@code codeOptions})과 같은 값을 본다(D-160).
 * 해석기는 검사 안에서만 만들고 빈으로 등록하지 않는다(D7, D-077).
 */
@Component
@Order(4)
public class CodeReferenceCheck implements RuleSaveCheck {

    private static final Set<String> VALUE_OPS = Set.of("EQ", "NE", "IN", "NOT_IN");

    private final RuleCodeDomains codeDomains;
    private final Clock clock;

    public CodeReferenceCheck(RuleCodeDomains codeDomains, Clock clock) {
        this.codeDomains = codeDomains;
        this.clock = clock;
    }

    @Override
    public List<Map<String, Object>> check(RuleSaveContext ctx) {
        List<Map<String, Object>> out = new ArrayList<>();
        LocalDateTime at = LocalDateTime.now(clock);
        Map<String, List<String>> catesByCode = new HashMap<>();
        Map<List<String>, RuleCodeDomains.Members> membersByCode = new HashMap<>();
        for (LedgerCells.Cell c : LedgerCells.cells(ctx)) {
            ResolvedVar var = c.var();
            String codeId = var.maruCodeId();
            if (codeId == null) {
                continue;
            }
            List<String> values;
            if ("RESULT".equals(var.varKind())) {
                values = LedgerCells.resultValues(c.cell());
            } else if (!"COND".equals(var.varKind())) {
                continue;
            } else if ("CODE_IN".equals(c.op())) {
                String cate = str(c.cell().get("left"));
                List<String> cates = catesByCode.computeIfAbsent(codeId, id -> codeDomains.cates(id).stream().map(RuleCodeDomains.Cate::cateId).toList());
                if (cate != null && !cates.contains(cate)) {
                    out.add(RuleCheckReport.cellIssue(RuleSaveIssueCode.CODE_CATE_MISSING, RuleCheckReport.ERROR, c.row().rowId(), var,
                            "카테고리 " + cate + " 이(가) 마스터 코드 " + codeId + " 에 없다"));
                }
                continue;
            } else if (VALUE_OPS.contains(c.op())) {
                values = LedgerCells.conditionValues(c.cell());
            } else {
                continue;
            }
            if (values.isEmpty()) {
                continue;
            }
            String cate = var.codeCateId();
            RuleCodeDomains.Members members = membersByCode.computeIfAbsent(Arrays.asList(codeId, cate), k -> codeDomains.members(codeId, cate, at));
            String target = codeId + (cate == null ? "" : "·" + cate);
            for (String value : values) {
                if (members.now().contains(value)) {
                    continue;
                }
                if (members.released().contains(value)) {
                    out.add(RuleCheckReport.cellIssue(RuleSaveIssueCode.CODE_VALUE_MISSING, RuleCheckReport.WARNING, c.row().rowId(), var,
                            "값 " + value + " 이(가) 마스터 코드 " + target + " 에 있지만 지금(" + at + ") 적용 중인 버전에는 없다"));
                } else {
                    out.add(RuleCheckReport.cellIssue(RuleSaveIssueCode.CODE_VALUE_UNKNOWN, RuleCheckReport.ERROR, c.row().rowId(), var,
                            "값 " + value + " 이(가) 마스터 코드 " + target + " 에 없다"));
                }
            }
        }
        return out;
    }
}
