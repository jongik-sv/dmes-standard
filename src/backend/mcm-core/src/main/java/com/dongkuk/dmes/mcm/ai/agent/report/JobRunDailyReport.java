package com.dongkuk.dmes.mcm.ai.agent.report;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * [견본] 예약 작업 실행 보고서 — 맞춤 레포트 「[견본] 예약 작업 실행 이력」(SAMPLE_JOB_RUN_HIST)을 하루씩 조회한다.
 * 생산일보의 조회 원본이 정해지기 전에 등록부터 결과까지의 흐름을 확인하는 양식이다.
 */
public class JobRunDailyReport implements AgentReport {

    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("M월 d일");

    @Override public String id() { return "jobRunDaily"; }
    @Override public String name() { return "[견본] 예약 작업 실행 보고서"; }
    @Override public String description() { return "전날 DMES 예약 작업이 몇 건 실행·성공·실패했는지와 그 전날과의 비교"; }
    @Override public String queryId() { return "SAMPLE_JOB_RUN_HIST"; }
    @Override public List<String> headline() { return List.of("run_cnt", "ok_cnt", "fail_cnt", "skip_cnt"); }

    @Override
    public Map<String, Object> params(LocalDate date) {
        return Map.of("fromDt", date.toString(), "toDt", date.toString());
    }

    @Override
    public List<Fact> facts(LocalDate baseDate, ReportRows rows) {
        List<Map<String, Object>> today = rows.of(baseDate);
        List<Map<String, Object>> before = rows.of(baseDate.minusDays(1));
        long run = today.size();
        long fail = count(today, "FAIL") + count(today, "TIMEOUT");
        long prevRun = before.size();
        long prevFail = count(before, "FAIL") + count(before, "TIMEOUT");

        List<Fact> out = new ArrayList<>();
        out.add(new Fact("base_date", "대상일", DATE.format(baseDate)));
        out.add(new Fact("prev_date", "비교일(전일)", DATE.format(baseDate.minusDays(1))));
        out.add(new Fact("run_cnt", "실행 건수", cnt(run)));
        out.add(new Fact("ok_cnt", "정상 건수", cnt(count(today, "OK"))));
        out.add(new Fact("fail_cnt", "실패 건수(시간 초과 포함)", cnt(fail)));
        out.add(new Fact("skip_cnt", "건너뜀 건수", cnt(count(today, "SKIP"))));
        out.add(new Fact("job_cnt", "실행된 작업 종류", cntOf(today.stream().map(r -> r.get("JOB_ID")).distinct().count(), "개")));
        out.add(new Fact("run_diff", "실행 건수 전일 대비", diff("실행", run - prevRun)));
        out.add(new Fact("fail_diff", "실패 건수 전일 대비", diff("실패", fail - prevFail)));
        topFailed(today).ifPresent(e -> {
            out.add(new Fact("top_fail_job", "실패가 가장 많은 작업", e.getKey()));
            out.add(new Fact("top_fail_cnt", "그 작업의 실패 건수", cnt(e.getValue())));
        });
        return out;
    }

    private static java.util.Optional<Map.Entry<String, Long>> topFailed(List<Map<String, Object>> rows) {
        Map<String, Long> byJob = new LinkedHashMap<>();
        for (Map<String, Object> r : rows) {
            Object st = r.get("STATUS");
            if ("FAIL".equals(st) || "TIMEOUT".equals(st)) byJob.merge(String.valueOf(r.get("JOB_ID")), 1L, Long::sum);
        }
        return byJob.entrySet().stream().max(Map.Entry.<String, Long>comparingByValue()
                .thenComparing(Map.Entry.comparingByKey(Comparator.reverseOrder())));
    }

    private static long count(List<Map<String, Object>> rows, String status) {
        return rows.stream().filter(r -> status.equals(r.get("STATUS"))).count();
    }

    private static String cnt(long n) {
        return cntOf(n, "건");
    }

    private static String cntOf(long n, String unit) {
        return String.format("%,d", n) + unit;
    }

    /** 대상과 방향까지 넣는다 — AI 가 두 비교 값을 한 문장에 쓰면 어느 건수의 증감인지 알 수 없게 된다. */
    private static String diff(String what, long d) {
        return what + (d == 0 ? " 변동 없음" : " " + cnt(Math.abs(d)) + (d > 0 ? " 증가" : " 감소"));
    }
}
