package com.dongkuk.dmes.mcm.ai.agent.doc;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * 요청에 짚은 기간과 실제로 조회하는 기간이 같은지 견준다.
 * AI 가 「11월」 을 이번 달로 조회하고 글에는 11월이라고 적으면 틀린 보고서가 맞는 것처럼 보이므로, 서버가 날짜로 견주어 거절한다.
 */
final class DocPeriod {

    private DocPeriod() {}

    /** 뒤에 실행할 날이 이어지는 「12월 25일 7시에」 는 자료의 기간이 아니다. */
    private static final Pattern MONTH = Pattern.compile("(?:(\\d{4})\\s*년\\s*)?(?<!\\d)(?:(1[0-2]|0?[1-9])\\s*월?\\s*[~∼-]\\s*)?(?<!\\d)(1[0-2]|0?[1-9])\\s*월(?!\\s*\\d{1,2}\\s*일\\s*(?:에|오전|오후|아침|저녁|\\d{1,2}\\s*시))");
    private static final Pattern QUARTER = Pattern.compile("(?:(\\d{4})\\s*년\\s*)?(?<!\\d)([1-4])\\s*분기");
    private static final Pattern DAY = Pattern.compile("(?<!\\d)(\\d{4})[-./](\\d{1,2})(?:[-./](\\d{1,2}))?(?!\\d)");
    private static final Pattern LAST = Pattern.compile("지난\\s*달");
    private static final Pattern THIS = Pattern.compile("이번\\s*달|당월|금월");
    /** 짚은 달이 아닌 기간도 함께 조회하게 되는 말. */
    private static final Pattern WIDER = Pattern.compile("대비|비교|추이|증감|동월|동기|이후|부터|까지|최근|개월|작년|전년|올해|누적");

    record Span(LocalDate from, LocalDate to) {

        private static Span of(YearMonth a, YearMonth b) {
            return new Span(a.atDay(1), b.atEndOfMonth());
        }

        private Span with(Span o) {
            return o == null ? this : new Span(from.isBefore(o.from) ? from : o.from, to.isAfter(o.to) ? to : o.to);
        }

        boolean holds(Span o) {
            return !o.from.isBefore(from) && !o.to.isAfter(to);
        }

        @Override
        public String toString() {
            return (from.equals(LocalDate.MIN) ? "처음" : from) + "~" + (to.equals(LocalDate.MAX) ? "끝" : to);
        }
    }

    private static final Pattern SHORT_END = Pattern.compile("(?<!\\d)(\\d{4})([-./])(\\d{1,2})\\2(\\d{1,2})(\\s*(?:[~∼]|부터)\\s*)(\\d{1,2})\\2(\\d{1,2})(?![\\d./-])");

    /** 「2026-11-01 ~ 11-30」 의 뒤 날짜에 연도를 채운다. */
    private static String full(String text) {
        return SHORT_END.matcher(text).replaceAll("$1$2$3$2$4$5$1$2$6$2$7");
    }

    /** 글이 짚은 기간 전체. 짚지 않았으면 null. 연도가 없으면 오늘에서 가장 가까운 지난 때다. */
    static Span named(String text, LocalDate today) {
        if (text == null) return null;
        text = full(text);
        YearMonth now = YearMonth.from(today);
        Span span = null;
        for (Matcher m = MONTH.matcher(text); m.find(); ) {
            YearMonth to = year(m.group(1), Integer.parseInt(m.group(3)), now);
            YearMonth from = m.group(2) == null ? to : to.withMonth(Integer.parseInt(m.group(2)));
            span = Span.of(from.isAfter(to) ? from.minusYears(1) : from, to).with(span);
        }
        for (Matcher m = QUARTER.matcher(text); m.find(); ) {
            YearMonth from = year(m.group(1), Integer.parseInt(m.group(2)) * 3 - 2, now);
            span = Span.of(from, from.plusMonths(2)).with(span);
        }
        for (Matcher m = DAY.matcher(text); m.find(); ) {
            LocalDate day = DocPivot.date(m.group(1) + "-" + two(m.group(2)) + "-" + (m.group(3) == null ? "01" : two(m.group(3))));
            if (day != null) span = new Span(day, m.group(3) == null ? YearMonth.from(day).atEndOfMonth() : day).with(span);
        }
        if (LAST.matcher(text).find()) span = Span.of(now.minusMonths(1), now.minusMonths(1)).with(span);
        if (THIS.matcher(text).find()) span = Span.of(now, now).with(span);
        return span;
    }

    private static YearMonth year(String year, int month, YearMonth now) {
        if (year != null) return YearMonth.of(Integer.parseInt(year), month);
        YearMonth at = now.withMonth(month);
        return at.isAfter(now) ? at.minusYears(1) : at;
    }

    private static String two(String n) {
        return n.length() == 1 ? "0" + n : n;
    }

    /** @param texts 앞의 것이 우선한다(추가 프롬프트, 사용자가 확인한 프롬프트, 요청). 기간을 짚은 첫 글로 견준다 */
    static List<String> problems(DocPlan plan, DocSources.Session session, boolean repeats, List<String> texts) {
        LocalDate today = session.today();
        String text = texts.stream().filter(t -> named(t, today) != null).findFirst().orElse(null);
        if (text == null) return List.of();
        Span asked = named(text, today);
        YearMonth last = YearMonth.from(today).minusMonths(1);
        boolean lastMonth = asked.equals(Span.of(last, last));
        if (repeats && !movable(asked, today)) return List.of();
        List<String> out = new ArrayList<>();
        boolean any = false;
        for (DocPlan.Query q : plan.queries()) {
            DocSource source = session.source(q.source());
            Span span = queried(q, source, today);
            if (span == null) continue;
            if (asked.holds(span)) any = true;
            else out.add(q.id() + ": 요청한 기간은 " + asked + " 인데 " + span + " 을(를) 조회합니다. " + dateNames(source) + " 조건을 "
                    + (!repeats ? asked.from() + ", " + asked.to() : lastMonth ? "prevMonthStart, prevMonthEnd" : "monthStart, monthEnd") + " (으)로 고치세요");
        }
        return any && WIDER.matcher(text).find() ? List.of() : out;
    }

    /** 되풀이할 때 상대 날짜로 옮길 수 있는 달은 이번 달과 지난달뿐이다. */
    private static boolean movable(Span asked, LocalDate today) {
        YearMonth now = YearMonth.from(today);
        return asked.equals(Span.of(now, now)) || asked.equals(Span.of(now.minusMonths(1), now.minusMonths(1)));
    }

    private static final Pattern WRITTEN = Pattern.compile("(?<!\\d)(?<![\\d월]\\s?[~∼-]\\s?)(?:(\\d{4})\\s*년\\s*)?(?<!\\d)(1[0-2]|0?[1-9])\\s*월(?!\\s*[~∼-]\\s*\\d{1,2}\\s*월)(?:\\s*(\\d{1,2})\\s*일)?");

    /** 되풀이하는 보고서의 기간을 상대 날짜로 옮겨도 되는가 — 요청한 기간이 이번 달이나 지난달이거나, 기간을 말하지 않았을 때. */
    static boolean follows(LocalDate today, List<String> texts) {
        Span asked = texts.stream().map(t -> named(t, today)).filter(Objects::nonNull).findFirst().orElse(null);
        return asked == null || movable(asked, today);
    }

    /** 「지난달」·「이번 달」 이라고만 하고 정해진 달은 짚지 않은 말인가. */
    static boolean saidRelative(String text) {
        return (LAST.matcher(text).find() || THIS.matcher(text).find()) && !MONTH.matcher(text).find() && !QUARTER.matcher(text).find() && !DAY.matcher(text).find();
    }

    /** 글의 이번 달·지난달을 「이번 달」·「지난달」 로 바꾼다. 다른 달과 다른 날은 그대로 둔다. */
    static String relative(String text, LocalDate today) {
        if (text == null) return null;
        YearMonth now = YearMonth.from(today);
        String days = DAY.matcher(full(text)).replaceAll(m -> {
            LocalDate day = DocPivot.date(m.group(1) + "-" + two(m.group(2)) + "-" + (m.group(3) == null ? "01" : two(m.group(3))));
            String said = day == null ? null : said(YearMonth.from(day), m.group(3) == null ? null : day.getDayOfMonth(), now);
            return Matcher.quoteReplacement(said == null ? m.group() : said);
        });
        return WRITTEN.matcher(days).replaceAll(m -> {
            YearMonth month = year(m.group(1), Integer.parseInt(m.group(2)), now);
            String said = said(month, m.group(3) == null ? null : Integer.valueOf(m.group(3)), now);
            return Matcher.quoteReplacement(said == null ? m.group() : said);
        });
    }

    private static String said(YearMonth month, Integer day, YearMonth now) {
        String name = month.equals(now) ? "이번 달" : month.equals(now.minusMonths(1)) ? "지난달" : null;
        if (name == null || day == null) return name;
        return day == 1 ? name + " 1일" : day == month.lengthOfMonth() ? name + " 말일" : null;
    }

    /** 조건 값이 이번 달·지난달의 첫날이나 마지막 날이면 상대 날짜로 바꾼다. */
    static String relativeValue(String value, LocalDate today) {
        LocalDate day = DocPivot.date(value);
        if (day == null) return value;
        YearMonth now = YearMonth.from(today);
        if (day.equals(now.atDay(1))) return "monthStart";
        if (day.equals(now.atEndOfMonth())) return "monthEnd";
        if (day.equals(now.minusMonths(1).atDay(1))) return "prevMonthStart";
        return day.equals(now.minusMonths(1).atEndOfMonth()) ? "prevMonthEnd" : value;
    }

    /** 되풀이하는데 글에 정해진 달이 남은 곳 — 다음 달에 실행하면 「11월」 이라고 적힌 12월 보고서가 된다. */
    static List<String> dated(DocPlan plan, LocalDate today, List<String> texts) {
        if (!follows(today, texts)) return List.of();
        Map<String, String> all = new LinkedHashMap<>();
        all.put(plan.title(), "title");
        if (plan.subtitle() != null) all.putIfAbsent(plan.subtitle(), "subtitle");
        for (DocPlan.Page p : plan.pages()) {
            Stream.of(p.title(), p.lead()).filter(Objects::nonNull).forEach(t -> all.putIfAbsent(t, "글"));
            for (DocPlan.Block b : p.blocks()) {
                Stream.concat(Stream.of(b.title()), b.texts() == null ? Stream.of() : b.texts().stream()).filter(Objects::nonNull).forEach(t -> all.putIfAbsent(t, "글"));
                if (b.kpis() != null) b.kpis().stream().flatMap(k -> Stream.of(k.label(), k.note())).filter(Objects::nonNull).forEach(t -> all.putIfAbsent(t, "글"));
            }
        }
        plan.queries().stream().flatMap(q -> Stream.concat(Stream.of(q.title()), q.columns().stream().map(DocPlan.Column::label))).filter(Objects::nonNull).forEach(t -> all.putIfAbsent(t, "글"));
        plan.notes().forEach(t -> all.putIfAbsent(t, "글"));
        List<String> out = new ArrayList<>();
        all.forEach((t, where) -> {
            String bare = DocData.SLOT.matcher(t).replaceAll("");
            if (MONTH.matcher(bare).find() || QUARTER.matcher(bare).find() || DAY.matcher(bare).find()) out.add("되풀이하는 보고서인데 " + where + " 에 정해진 달이 남았습니다. 「지난달」 처럼 바꾸세요: " + t);
        });
        return out;
    }

    /** 이 조회가 다루는 날짜. 날짜 조건이 없는 자료면 null. */
    private static Span queried(DocPlan.Query q, DocSource source, LocalDate today) {
        Map<String, Object> given = source.resolve(q.params(), today);
        Span span = null;
        for (DocSource.Param p : source.params()) {
            if (!p.date()) continue;
            LocalDate from = day(given.getOrDefault(p.name(), p.defaultValue()), today);
            LocalDate to = p.toName() == null ? from : day(given.getOrDefault(p.toName(), p.toDefault()), today);
            if (span == null) span = new Span(LocalDate.MIN, LocalDate.MAX);
            if (from != null && from.isAfter(span.from())) span = new Span(from, span.to());
            if (to != null && to.isBefore(span.to())) span = new Span(span.from(), to);
        }
        for (DocPlan.Cond c : q.where()) {
            List<LocalDate> days = c.values().stream().map(v -> day(v, today)).toList();
            if (days.isEmpty() || days.contains(null)) continue;
            if (span == null) span = new Span(LocalDate.MIN, LocalDate.MAX);
            LocalDate min = days.stream().min(LocalDate::compareTo).orElseThrow();
            LocalDate max = days.stream().max(LocalDate::compareTo).orElseThrow();
            LocalDate from = switch (c.op()) {
                case "in", "gte" -> min;
                case "gt" -> min.plusDays(1);
                default -> LocalDate.MIN;
            };
            LocalDate to = switch (c.op()) {
                case "in", "lte" -> max;
                case "lt" -> max.minusDays(1);
                default -> LocalDate.MAX;
            };
            span = new Span(from.isAfter(span.from()) ? from : span.from(), to.isBefore(span.to()) ? to : span.to());
        }
        return span;
    }

    private static LocalDate day(Object v, LocalDate today) {
        return v == null || String.valueOf(v).isBlank() ? null : DocPivot.day(String.valueOf(v), today);
    }

    private static String dateNames(DocSource source) {
        List<String> names = source.params().stream().filter(DocSource.Param::date).map(p -> p.toName() == null ? p.name() : p.name() + ", " + p.toName()).toList();
        return names.isEmpty() ? "where 의 날짜" : "params 의 " + String.join(", ", names);
    }
}
