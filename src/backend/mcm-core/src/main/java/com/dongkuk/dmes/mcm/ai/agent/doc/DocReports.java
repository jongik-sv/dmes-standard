package com.dongkuk.dmes.mcm.ai.agent.doc;

import com.dongkuk.dmes.mcm.ai.agent.report.Fact;
import com.dongkuk.dmes.mcm.ai.agent.report.ReportWriter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** 저장된 구성으로 문서를 만든다(예약 실행). 숫자와 문장은 서버가 채우고, 사내 모델이 응답하면 이번 값의 해석을 한 쪽 더한다. */
public class DocReports {

    /** @param rowCnt 조회한 행 수 합 @param analyzed 사내 모델의 해석이 들어갔는지 */
    public record Made(Map<String, Object> doc, int rowCnt, boolean analyzed) {}

    private final DocQueries queries;
    private final ReportWriter writer;

    public DocReports(DocQueries queries, ReportWriter writer) {
        this.queries = queries;
        this.writer = writer;
    }

    /** 조회하고 묶는다 — 담당자로 도는 구간({@code RunScope.asUser})에서 부른다. */
    public DocData query(DocPlan plan) {
        return queries.run(plan);
    }

    public Made make(DocPlan plan, DocData data, String asOf, String author, ReportWriter.CallListener listener) {
        List<Fact> facts = DocBuilder.facts(plan, data);
        ReportWriter.Written written = facts.isEmpty() ? null : writer.write(plan.title(), facts, listener);
        List<String> analysis = new ArrayList<>();
        if (written != null && written.written()) {
            analysis.addAll(written.summary());
            analysis.addAll(written.checks());
        }
        int rows = 0;
        for (DocData.Table t : data.all()) rows += t.rows().size();
        return new Made(DocBuilder.build(plan, data, asOf, author, analysis), rows, !analysis.isEmpty());
    }

    public String model() {
        return writer.model();
    }
}
