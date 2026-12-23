package com.dongkuk.dmes.mcm.ai.agent.report;

import com.dongkuk.dmes.mcm.widget.query.WidgetQueryResult;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** 날짜별 조회 결과. */
public record ReportRows(Map<LocalDate, WidgetQueryResult> byDate) {

    public List<Map<String, Object>> of(LocalDate date) {
        WidgetQueryResult r = byDate.get(date);
        return r == null ? List.of() : r.rows();
    }
}
