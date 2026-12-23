package com.dongkuk.dmes.mcm.ai.agent.report;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * [견본] 배차정보 조회 보고서 — 맞춤 레포트 「[견본] 배차정보 조회」(SAMPLE_DISPATCH_INQ)로 화면의 견본 자료를 조회한다.
 * 자료의 기간이 정해져 있어 대상일과 상관없이 같은 기간을 조회한다. 배차 원천이 정해지면 대상일로 조회하는 양식을 따로 만든다.
 */
public class DispatchSampleReport implements AgentReport {

    private static final String FROM = "2026-11-01";
    private static final String TO = "2026-11-24";

    @Override public String id() { return "dispatchSample"; }
    @Override public String name() { return "[견본] 배차정보 조회 보고서"; }
    @Override public String description() { return "배차정보 조회 화면의 견본 자료(" + FROM + "~" + TO + ")로 만든 배차 건수·상태·업체별 집계와 배차 목록. 실제 배차 자료가 아님"; }
    @Override public String queryId() { return "SAMPLE_DISPATCH_INQ"; }
    @Override public List<String> headline() { return List.of("car_cnt", "confirm_cnt", "vendor_cnt", "top_vendor_cnt"); }

    @Override
    public List<LocalDate> dates(LocalDate baseDate) {
        return List.of(baseDate);
    }

    @Override
    public Map<String, Object> params(LocalDate date) {
        return Map.of("fromDt", FROM, "toDt", TO);
    }

    @Override
    public List<Fact> facts(LocalDate baseDate, ReportRows rows) {
        List<Map<String, Object>> cars = rows.of(baseDate);
        List<Fact> out = new ArrayList<>();
        out.add(new Fact("period", "조회 기간(견본 자료)", FROM + "~" + TO));
        out.add(new Fact("car_cnt", "배차 건수", cnt(cars.size())));
        out.add(new Fact("confirm_cnt", "확정 건수", cnt(count(cars, "SMTL_ALC_PRG_NM", "확정"))));
        out.add(new Fact("done_cnt", "완료 건수", cnt(count(cars, "SMTL_ALC_PRG_NM", "완료"))));
        out.add(new Fact("general_cnt", "구분 「일반」 건수", cnt(count(cars, "RGS_UI_NM", "일반"))));
        out.add(new Fact("summary_cnt", "구분 「요약」 건수", cnt(count(cars, "RGS_UI_NM", "요약"))));
        out.add(new Fact("out_cnt", "구분 「반출」 건수", cnt(count(cars, "RGS_UI_NM", "반출"))));
        out.add(new Fact("sample_cnt", "샘플링을 요청한 건수", cnt(count(cars, "SAMPLE_YN", "Y"))));
        Map<String, Long> byVendor = group(cars, r -> r.get("SMTL_SLP_NM"));
        out.add(new Fact("vendor_cnt", "공급(반출)업체 수", String.format("%,d곳", byVendor.size())));
        top(byVendor).ifPresent(e -> {
            out.add(new Fact("top_vendor", "배차가 가장 많은 업체", e.getKey()));
            out.add(new Fact("top_vendor_cnt", "배차가 가장 많은 업체의 건수", cnt(e.getValue())));
        });
        top(group(cars, r -> r.get("ALC_CAR_DD"))).ifPresent(e -> {
            out.add(new Fact("top_day", "배차가 가장 많은 입(출)문 예정일", e.getKey()));
            out.add(new Fact("top_day_cnt", "그 날의 배차 건수", cnt(e.getValue())));
        });
        return out;
    }

    private static Map<String, Long> group(List<Map<String, Object>> rows, Function<Map<String, Object>, Object> key) {
        return rows.stream().map(key).filter(v -> v != null && !String.valueOf(v).isBlank()).collect(Collectors.groupingBy(String::valueOf, Collectors.counting()));
    }

    /** 건수가 같으면 이름이 앞서는 것 — 같은 자료로 늘 같은 보고서를 만든다. */
    private static java.util.Optional<Map.Entry<String, Long>> top(Map<String, Long> counts) {
        return counts.entrySet().stream().max(Map.Entry.<String, Long>comparingByValue().thenComparing(Map.Entry.comparingByKey(Comparator.reverseOrder())));
    }

    private static long count(List<Map<String, Object>> rows, String column, String value) {
        return rows.stream().filter(r -> value.equals(r.get(column))).count();
    }

    private static String cnt(long n) {
        return String.format("%,d건", n);
    }
}
