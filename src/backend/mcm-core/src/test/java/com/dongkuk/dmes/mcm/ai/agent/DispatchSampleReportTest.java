package com.dongkuk.dmes.mcm.ai.agent;

import static org.assertj.core.api.Assertions.assertThat;

import com.dongkuk.dmes.mcm.ai.agent.report.DispatchSampleReport;
import com.dongkuk.dmes.mcm.ai.agent.report.Fact;
import com.dongkuk.dmes.mcm.ai.agent.report.ReportRows;
import com.dongkuk.dmes.mcm.widget.query.WidgetQueryResult;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** [견본] 배차정보 조회 보고서의 숫자 계산. 견본 자료 전체의 값은 UserQuerySamplesOraTest 가 뷰를 조회해 확인한다. */
class DispatchSampleReportTest {

    private static final LocalDate D = LocalDate.of(2026, 12, 22);
    private final DispatchSampleReport report = new DispatchSampleReport();

    private static Map<String, Object> car(String status, String kind, String vendor, String day, String sample) {
        return Map.of("SMTL_ALC_PRG_NM", status, "RGS_UI_NM", kind, "SMTL_SLP_NM", vendor, "ALC_CAR_DD", day, "SAMPLE_YN", sample);
    }

    @Test
    @DisplayName("상태·구분·업체별로 센다. 대상일과 상관없이 견본 기간을 한 번만 조회한다")
    void counts() {
        WidgetQueryResult rows = new WidgetQueryResult(List.of(), List.of(car("확정", "일반", "가", "2026-11-03", "Y"), car("확정", "요약", "가", "2026-11-04", "N"),
                car("완료", "반출", "나", "2026-11-04", "")), false);
        ReportRows all = new ReportRows(Map.of(D, rows));
        Map<String, String> f = report.facts(D, all).stream().collect(Collectors.toMap(Fact::key, Fact::text));
        assertThat(f).containsEntry("car_cnt", "3건").containsEntry("confirm_cnt", "2건").containsEntry("done_cnt", "1건").containsEntry("vendor_cnt", "2곳")
                .containsEntry("general_cnt", "1건").containsEntry("summary_cnt", "1건").containsEntry("out_cnt", "1건").containsEntry("sample_cnt", "1건")
                .containsEntry("top_vendor", "가").containsEntry("top_vendor_cnt", "2건").containsEntry("top_day", "2026-11-04").containsEntry("top_day_cnt", "2건");
        assertThat(f.keySet()).containsAll(report.headline());
        assertThat(report.ready(D, all)).isTrue();
        assertThat(report.dates(D)).containsExactly(D);
        assertThat(report.params(D)).containsEntry("fromDt", "2026-11-01").containsEntry("toDt", "2026-11-24");
    }
}
