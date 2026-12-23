package com.dongkuk.dmes.mcm.ai.agent.service;

import com.dongkuk.dmes.mcm.job.def.CronSpec;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * AI 예약의 일정 — 반복 종류·요일·일자·시각, 또는 사용자가 정한 crontab 식(「직접 설정」). 나머지 종류의 식은 여기서 만든다.
 * 「한 번」 은 일·월을 숫자로 고정한 식이다. 식에는 연도가 없어 연도는 다음 실행 시각(NEXT_RUN_AT)에서 얻고, 판정이 한 회차를 처리하면서 예약을 끈다.
 *
 * @param repeatTp   DAILY 매일 · WEEKDAY 평일 · WEEKLY 매주 요일 · MONTHLY 매월 일자 · ONCE 한 번 · CRON 직접 설정
 * @param days       WEEKLY 의 요일(1=월 … 7=일, 오름차순). 나머지는 빈 목록
 * @param dayOfMonth MONTHLY 의 일자(1~28). 나머지는 null
 * @param time       실행 시각. CRON 은 null
 * @param runDate    ONCE 의 실행 날짜. 나머지는 null
 * @param expr       CRON 의 정규화한 식. 나머지는 null
 */
public record ScheduleSpec(String repeatTp, List<Integer> days, Integer dayOfMonth, LocalTime time, LocalDate runDate, String expr) {

    public static final String ONCE = "ONCE";
    public static final String DIRECT = "CRON";
    /** 실행할 때마다 조회와 AI 호출이 일어난다. */
    static final int MIN_GAP_MIN = 60;

    private static final DateTimeFormatter HM = DateTimeFormatter.ofPattern("HH:mm").withResolverStyle(ResolverStyle.STRICT);
    private static final String[] DOW = {"", "월", "화", "수", "목", "금", "토", "일"};
    private static final Pattern CRON = Pattern.compile("^(\\d{1,2}) (\\d{1,2}) (\\*|\\d{1,2}) \\* (\\*|1-5|[1-7](?:,[1-7])*)$");
    /** 29~31일은 없는 달이 있어 그 달의 보고서가 빠진다. */
    static final int MAX_DAY = 28;

    private static final Pattern CRON_ONCE = Pattern.compile("^(\\d{1,2}) (\\d{1,2}) (\\d{1,2}) (\\d{1,2}) \\*$");

    /** 반복 일정. */
    public static ScheduleSpec of(String repeatTp, String days, Integer dayOfMonth, String time) {
        return of(repeatTp, days, dayOfMonth, time, null, null);
    }

    /** 입력을 검사해 만든다. 문구는 사용자에게 그대로 보인다. {@code runDate} 는 ONCE 의 날짜(yyyy-MM-dd), {@code expr} 은 CRON 의 식이다. */
    public static ScheduleSpec of(String repeatTp, String days, Integer dayOfMonth, String time, String runDate, String expr) {
        String tp = repeatTp == null ? "" : repeatTp.strip().toUpperCase(java.util.Locale.ROOT);
        if (DIRECT.equals(tp)) return direct(expr);
        LocalTime t;
        try {
            t = LocalTime.parse(time == null ? "" : time.strip(), HM);
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("실행 시각을 HH:mm 형식으로 입력해 주세요(예: 07:00)");
        }
        return switch (tp) {
            case "DAILY", "WEEKDAY" -> new ScheduleSpec(tp, List.of(), null, t, null, null);
            case "WEEKLY" -> new ScheduleSpec(tp, parseDays(days), null, t, null, null);
            case ONCE -> new ScheduleSpec(tp, List.of(), null, t, parseDate(runDate), null);
            case "MONTHLY" -> {
                if (dayOfMonth == null || dayOfMonth < 1 || dayOfMonth > MAX_DAY) {
                    throw new IllegalArgumentException("매월 실행하는 날짜는 1~" + MAX_DAY + "일이어야 합니다");
                }
                yield new ScheduleSpec(tp, List.of(), dayOfMonth, t, null, null);
            }
            default -> throw new IllegalArgumentException("반복은 한 번·매일·평일·매주·매월·직접 설정 중 하나여야 합니다");
        };
    }

    /** 직접 설정 — 식을 검사한다. 「한 번」 과 같은 모양(분·시·일·월 고정)은 한 회차 뒤 예약이 꺼지므로 받지 않는다. */
    private static ScheduleSpec direct(String expr) {
        CronSpec cron = CronSpec.parse(expr);
        if (cron.fixedDate()) throw new IllegalArgumentException("날짜 하나만 실행하려면 반복에서 「한 번」을 선택해 주세요");
        long gap = cron.minGap().toMinutes();
        if (gap < MIN_GAP_MIN) throw new IllegalArgumentException("AI 예약은 " + MIN_GAP_MIN + "분 이상 간격으로 실행해야 합니다(지금 최소 " + gap + "분)");
        return new ScheduleSpec(DIRECT, List.of(), null, null, null, cron.expression());
    }

    private static LocalDate parseDate(String raw) {
        try {
            return LocalDate.parse(raw == null ? "" : raw.strip());
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("한 번 실행할 날짜를 yyyy-MM-dd 형식으로 입력해 주세요(예: 2026-12-24)");
        }
    }

    private static List<Integer> parseDays(String days) {
        TreeSet<Integer> out = new TreeSet<>();
        for (String d : (days == null ? "" : days).split(",")) {
            if (d.isBlank()) continue;
            if (!d.strip().matches("[1-7]")) throw new IllegalArgumentException("요일 값은 1(월)~7(일)이어야 합니다");
            out.add(Integer.parseInt(d.strip()));
        }
        if (out.isEmpty()) throw new IllegalArgumentException("매주 실행할 요일을 하나 이상 선택해 주세요");
        return List.copyOf(out);
    }

    public boolean once() {
        return ONCE.equals(repeatTp);
    }

    /**
     * {@code now} 뒤의 첫 실행 시각. 「한 번」 은 고른 날짜여야 한다 — 식에 연도가 없어, 지난 시각을 그대로 저장하면 다음 해에 실행된다.
     */
    public LocalDateTime firstRun(LocalDateTime now) {
        LocalDateTime next = cron().next(now);
        if (once()) {
            LocalDateTime at = runDate.atTime(time);
            if (!at.isAfter(now)) throw new IllegalArgumentException("실행 일시가 지났습니다. 지금보다 뒤의 날짜와 시각을 입력해 주세요");
            if (!at.equals(next)) throw new IllegalArgumentException("한 번 실행은 1년 안의 날짜만 예약할 수 있습니다");
        }
        return next;
    }

    public CronSpec cron() {
        if (expr != null) return CronSpec.parse(expr);
        if (once()) return CronSpec.parse(time.getMinute() + " " + time.getHour() + " " + runDate.getDayOfMonth() + " " + runDate.getMonthValue() + " *");
        String dom = dayOfMonth == null ? "*" : dayOfMonth.toString();
        String dow = switch (repeatTp) {
            case "WEEKDAY" -> "1-5";
            case "WEEKLY" -> String.join(",", days.stream().map(String::valueOf).toList());
            default -> "*";
        };
        return CronSpec.parse(time.getMinute() + " " + time.getHour() + " " + dom + " * " + dow);
    }

    /** 저장된 식을 되돌린다. 읽을 수 없으면 null. 「한 번」 의 연도는 {@code nextRunAt} 에서 얻는다. */
    public static ScheduleSpec fromCron(String expr, LocalDateTime nextRunAt) {
        Matcher once = CRON_ONCE.matcher(expr == null ? "" : expr);
        if (!once.matches()) return fromCron(expr);
        if (nextRunAt == null || nextRunAt.getMonthValue() != Integer.parseInt(once.group(4)) || nextRunAt.getDayOfMonth() != Integer.parseInt(once.group(3))) return null;
        return new ScheduleSpec(ONCE, List.of(), null, LocalTime.of(Integer.parseInt(once.group(2)), Integer.parseInt(once.group(1))), nextRunAt.toLocalDate(), null);
    }

    /** 반복 일정의 식을 되돌린다. 매일·평일·매주·매월로 나타낼 수 없으면 직접 설정이다. 「한 번」 의 식은 null 이다. */
    public static ScheduleSpec fromCron(String expr) {
        ScheduleSpec simple = simple(expr);
        if (simple != null) return simple;
        try {
            return direct(expr);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static ScheduleSpec simple(String expr) {
        Matcher m = CRON.matcher(expr == null ? "" : expr);
        if (!m.matches()) return null;
        String time = String.format("%02d:%02d", Integer.parseInt(m.group(2)), Integer.parseInt(m.group(1)));
        try {
            if (!"*".equals(m.group(3))) return "*".equals(m.group(4)) ? of("MONTHLY", null, Integer.valueOf(m.group(3)), time) : null;
            if ("*".equals(m.group(4))) return of("DAILY", null, null, time);
            return "1-5".equals(m.group(4)) ? of("WEEKDAY", null, null, time) : of("WEEKLY", m.group(4), null, time);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    /** 실행 시각(HH:mm). 직접 설정이면 null. */
    public String timeText() {
        return time == null ? null : HM.format(time);
    }

    public String describe() {
        if (expr != null) return cron().describe();
        String at = " " + timeText();
        return switch (repeatTp) {
            case "WEEKDAY" -> "평일" + at;
            case "WEEKLY" -> {
                List<String> names = new ArrayList<>();
                for (int d : days) names.add(DOW[d]);
                yield "매주 " + String.join("·", names) + at;
            }
            case "MONTHLY" -> "매월 " + dayOfMonth + "일" + at;
            case ONCE -> "한 번 " + runDate + "(" + DOW[runDate.getDayOfWeek().getValue()] + ")" + at;
            default -> "매일" + at;
        };
    }
}
