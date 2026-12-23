package com.dongkuk.dmes.mcm.ai.agent;

import static org.assertj.core.api.Assertions.assertThat;

import com.dongkuk.dmes.mcm.ai.agent.report.Fact;
import com.dongkuk.dmes.mcm.ai.agent.report.JobRunDailyReport;
import com.dongkuk.dmes.mcm.ai.agent.report.ReportRows;
import com.dongkuk.dmes.mcm.widget.query.WidgetQueryResult;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** [견본] 보고서의 숫자 계산. */
class JobRunDailyReportTest {

    private static final LocalDate D = LocalDate.of(2026, 12, 22);
    private final JobRunDailyReport report = new JobRunDailyReport();

    private static WidgetQueryResult rows(String... jobAndStatus) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (String s : jobAndStatus) out.add(Map.of("JOB_ID", s.split(":")[0], "STATUS", s.split(":")[1]));
        return new WidgetQueryResult(List.of("JOB_ID", "STATUS"), out, false);
    }

    private Map<String, String> facts(WidgetQueryResult today, WidgetQueryResult before) {
        return report.facts(D, new ReportRows(Map.of(D, today, D.minusDays(1), before))).stream().collect(Collectors.toMap(Fact::key, Fact::text));
    }

    @Test
    @DisplayName("대상일의 건수와 전일 대비를 계산한다. 시간 초과는 실패에 넣는다")
    void counts() {
        Map<String, String> f = facts(rows("a:OK", "a:FAIL", "b:TIMEOUT", "a:TIMEOUT", "c:SKIP"), rows("a:OK", "a:OK"));
        assertThat(f).containsEntry("base_date", "12월 22일").containsEntry("run_cnt", "5건").containsEntry("ok_cnt", "1건").containsEntry("fail_cnt", "3건")
                .containsEntry("skip_cnt", "1건").containsEntry("job_cnt", "3개").containsEntry("run_diff", "실행 3건 증가").containsEntry("fail_diff", "실패 3건 증가")
                .containsEntry("top_fail_job", "a").containsEntry("top_fail_cnt", "2건");
        assertThat(f.keySet()).containsAll(report.headline());
    }

    @Test
    @DisplayName("실패가 없으면 실패 작업을 넣지 않는다. 차이가 없으면 변동 없음")
    void noFail() {
        Map<String, String> f = facts(rows("a:OK"), rows("b:OK"));
        assertThat(f).containsEntry("run_diff", "실행 변동 없음").doesNotContainKeys("top_fail_job", "top_fail_cnt");
    }

    @Test
    @DisplayName("대상일 자료가 없으면 마감 전으로 본다")
    void ready() {
        assertThat(report.ready(D, new ReportRows(Map.of(D, rows(), D.minusDays(1), rows("a:OK"))))).isFalse();
        assertThat(report.dates(D)).containsExactly(D, D.minusDays(1));
        assertThat(report.params(D)).containsEntry("fromDt", "2026-12-22").containsEntry("toDt", "2026-12-22");
    }
}
