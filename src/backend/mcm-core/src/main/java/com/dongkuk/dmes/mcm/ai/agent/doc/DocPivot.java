package com.dongkuk.dmes.mcm.ai.agent.doc;

import com.dongkuk.dmes.mcm.common.exception.BusinessException;
import com.dongkuk.dmes.mcm.common.exception.ErrorCode;
import com.dongkuk.dmes.mcm.widget.query.QueryParams;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.DateTimeException;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 검증된 조회의 행을 구성이 정한 대로 거르고 묶고 센다. 계산은 모두 여기서 하고 AI 는 방법만 고른다.
 * 한 행 안에서 열끼리 곱하는 계산(수량 × 단가)은 하지 않는다 — 업무 계산은 조회를 만든 사람이 열로 넣는다.
 */
final class DocPivot {

    private DocPivot() {}

    /** 보고서에 싣는 행. 넘으면 뒤를 자르고 잘렸다고 표시한다. */
    static final int MAX_ROWS = 200;
    /** 자료에 「기타」 라는 구분이 따로 있을 수 있어 다른 말을 쓴다. */
    static final String REST = "그 외";
    static final String BLANK = "(미입력)";
    private static final Pattern DAY = Pattern.compile("((?:19|20)\\d{2})(-?)(\\d{2})\\2(\\d{2})(?:[T ](\\d{2}):(\\d{2}).*)?");
    private static final Pattern UNIT_KEY = Pattern.compile("(^|_)(UNT|UNIT|UOM)(_|$)");
    /** 단위가 있어야 뜻이 정해지는 수. 금액과 건수는 아니다. */
    private static final Pattern QUANTITY = Pattern.compile("수량|중량|무게|길이|물량|재고|량$");
    private static final Pattern MONEY = Pattern.compile("금액|단가|비용|원가|율$|률$");
    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    static BusinessException invalid(String message) {
        return new BusinessException(ErrorCode.INVALID_VALUE, message);
    }

    /** 날짜 글자({@code 2026-11-01}, {@code 20261101}, 뒤에 시각이 붙어도 된다). 날짜가 아니면 null. */
    static LocalDate date(String raw) {
        Matcher m = DAY.matcher(raw == null ? "" : raw.strip());
        if (!m.matches()) return null;
        try {
            return LocalDate.of(Integer.parseInt(m.group(1)), Integer.parseInt(m.group(3)), Integer.parseInt(m.group(4)));
        } catch (DateTimeException e) {
            return null;
        }
    }

    /** 날짜 글자나 상대 날짜({@code today}, {@code -7d}, {@code prevMonthStart} …)를 날짜로. 둘 다 아니면 null. */
    static LocalDate day(String raw, LocalDate today) {
        String v = raw == null ? "" : raw.strip();
        if (v.isEmpty()) return null;
        LocalDate relative = "today".equals(v) ? today : "yesterday".equals(v) ? today.minusDays(1) : QueryParams.relativeDate(v, today);
        return relative != null ? relative : date(v);
    }

    /** 열마다 숫자·날짜·글자. 값이 하나도 없는 열은 뺀다. */
    static Map<String, String> kinds(DocSources.Fetched data) {
        Map<String, String> out = new HashMap<>();
        for (DocSource.Field f : data.fields()) {
            List<Object> values = data.rows().stream().map(r -> r.get(f.key())).filter(Objects::nonNull).toList();
            if (values.isEmpty()) continue;
            out.put(f.key(), values.stream().allMatch(Number.class::isInstance) ? "숫자" : values.stream().allMatch(v -> date(String.valueOf(v)) != null) ? "날짜" : "글자, 값 " + new HashSet<>(values).size() + "가지");
        }
        return out;
    }

    static DocData.Table table(DocPlan.Query q, DocSources.Fetched data, LocalDate today) {
        Set<String> known = new LinkedHashSet<>(data.fields().stream().map(DocSource.Field::key).toList());
        for (String key : used(q)) {
            if (!known.contains(key)) throw invalid("「" + data.source().name() + "」 에 없는 열입니다: " + key + ". 쓸 수 있는 열: " + String.join(", ", known));
        }
        List<Map<String, Object>> rows = filter(data.rows(), q.where(), today);
        List<DocPlan.Column> dims = q.columns().stream().filter(c -> c.agg() == null).toList();
        boolean list = dims.size() == q.columns().size();
        Units units = Units.of(data, rows);

        List<Group> groups = new ArrayList<>();
        if (list) for (Map<String, Object> r : rows) groups.add(new Group(cut(dims, r), List.of(r)));
        else if (dims.isEmpty()) groups.add(new Group(Map.of(), rows));
        else {
            Map<Map<String, Object>, List<Map<String, Object>>> by = new LinkedHashMap<>();
            for (Map<String, Object> r : rows) {
                Map<String, Object> name = cut(dims, r);
                name.replaceAll((k, v) -> v == null || String.valueOf(v).isBlank() ? BLANK : v);
                by.computeIfAbsent(name, k -> new ArrayList<>()).add(r);
            }
            by.forEach((k, v) -> groups.add(new Group(k, v)));
        }
        Map<String, BigDecimal> totals = new HashMap<>();
        for (DocPlan.Column c : q.columns()) if (c.part()) totals.put(c.of(), number(aggregate(q.column(c.of()), rows, units, today)));
        for (Group g : groups) calculate(q, g, totals, units, today);
        sort(q, groups);

        int limit = q.limit() == null ? MAX_ROWS : Math.min(q.limit(), MAX_ROWS);
        List<Group> shown = new ArrayList<>(groups.size() <= limit ? groups : groups.subList(0, limit));
        if (q.rest() && !list && !dims.isEmpty() && groups.size() > limit) {
            Map<String, Object> name = new HashMap<>();
            name.put(dims.get(0).key(), REST);
            Group rest = new Group(name, groups.subList(limit, groups.size()).stream().flatMap(g -> g.rows.stream()).toList());
            calculate(q, rest, totals, units, today);
            shown.add(rest);
        }
        cumulate(q, shown, totals);
        return new DocData.Table(q, shown.stream().map(g -> ordered(q, g)).toList(), q.limit() == null && groups.size() > limit, units.mixed(q));
    }

    /** 조회 화면의 합계 줄과 견줄 값 — 조회를 만든 사람이 합계를 내기로 정한 열만. */
    static List<String> totals(DocSources.Fetched data) {
        Units units = Units.of(data, data.rows());
        List<String> out = new ArrayList<>();
        for (DocSource.Field f : data.fields()) {
            if (!f.sum() || units.blended(f.key(), data.rows())) continue;
            BigDecimal sum = data.rows().stream().map(r -> DocData.number(r.get(f.key()))).filter(Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add);
            out.add(f.label() + " 합계 " + new DecimalFormat("#,##0.##", DecimalFormatSymbols.getInstance(Locale.ROOT)).format(sum));
        }
        return out;
    }

    private static final class Group {
        final Map<String, Object> values;
        final List<Map<String, Object>> rows;

        Group(Map<String, Object> names, List<Map<String, Object>> rows) {
            this.values = new HashMap<>(names);
            this.rows = rows;
        }
    }

    private static Set<String> used(DocPlan.Query q) {
        Set<String> out = new LinkedHashSet<>();
        q.where().forEach(w -> out.add(w.col()));
        for (DocPlan.Column c : q.columns()) {
            c.where().forEach(w -> out.add(w.col()));
            if (c.agg() == null) out.add(c.from());
            else if (!c.derived() && c.of() != null) out.add(c.of());
        }
        return out;
    }

    // ── 거르기 ───────────────────────────────────────────────────────

    private static List<Map<String, Object>> filter(List<Map<String, Object>> rows, List<DocPlan.Cond> conds, LocalDate today) {
        return conds.isEmpty() ? rows : rows.stream().filter(r -> conds.stream().allMatch(c -> matches(r.get(c.col()), c, today))).toList();
    }

    private static boolean matches(Object cell, DocPlan.Cond c, LocalDate today) {
        boolean none = cell == null || String.valueOf(cell).isBlank();
        return switch (c.op()) {
            case "empty" -> none;
            case "notEmpty" -> !none;
            case "in" -> !none && c.values().stream().anyMatch(v -> compare(cell, v, today) == 0);
            case "notIn" -> none || c.values().stream().noneMatch(v -> compare(cell, v, today) == 0);
            case "contains" -> !none && c.values().stream().anyMatch(String.valueOf(cell)::contains);
            case "gt" -> !none && compare(cell, c.values().get(0), today) > 0;
            case "gte" -> !none && compare(cell, c.values().get(0), today) >= 0;
            case "lt" -> !none && compare(cell, c.values().get(0), today) < 0;
            case "lte" -> !none && compare(cell, c.values().get(0), today) <= 0;
            default -> throw invalid("쓸 수 없는 비교입니다: " + c.op());
        };
    }

    /** 숫자는 숫자로, 날짜는 날 단위로, 나머지는 글자로 견준다. */
    private static int compare(Object cell, String value, LocalDate today) {
        BigDecimal b = DocData.number(value);
        if (cell instanceof Number && b != null) return DocData.number(cell).compareTo(b);
        LocalDate c = date(String.valueOf(cell));
        LocalDate d = c == null ? null : day(value, today);
        return d != null ? c.compareTo(d) : String.valueOf(cell).strip().compareTo(value.strip());
    }

    // ── 묶기 ─────────────────────────────────────────────────────────

    private static Map<String, Object> cut(List<DocPlan.Column> dims, Map<String, Object> row) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (DocPlan.Column c : dims) out.put(c.key(), shown(row.get(c.from()), c.unit()));
        return out;
    }

    private static Object shown(Object cell, String unit) {
        if (cell == null || cell instanceof Number && unit == null) return cell;
        String s = String.valueOf(cell).strip();
        LocalDate d = date(s);
        if (unit == null) return d != null && s.length() > 10 ? time(s, d) : s;
        if (d == null) throw invalid("날짜가 아닌 열은 " + unit + " 단위로 묶을 수 없습니다");
        return switch (unit) {
            case "year" -> s.substring(0, 4);
            case "month" -> d.toString().substring(0, 7);
            case "week" -> d.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).toString();
            default -> d.toString();
        };
    }

    /** 시각이 0시면 날짜만, 아니면 분까지. */
    private static String time(String s, LocalDate d) {
        Matcher m = DAY.matcher(s);
        return !m.matches() || m.group(5) == null || "00:00".equals(m.group(5) + ":" + m.group(6)) ? d.toString() : d + " " + m.group(5) + ":" + m.group(6);
    }

    // ── 세기 ─────────────────────────────────────────────────────────

    private static void calculate(DocPlan.Query q, Group g, Map<String, BigDecimal> totals, Units units, LocalDate today) {
        for (DocPlan.Column c : q.columns()) if (c.agg() != null && !c.derived()) g.values.put(c.key(), aggregate(c, g.rows, units, today));
        for (DocPlan.Column c : q.columns()) {
            if (!c.derived() || "cumshare".equals(c.agg())) continue;
            BigDecimal a = number(g.values.get(c.of()));
            BigDecimal b = "share".equals(c.agg()) ? totals.get(c.of()) : number(g.values.get(c.by()));
            g.values.put(c.key(), a == null || b == null ? null : "diff".equals(c.agg()) ? a.subtract(b) : divide(a, b, "share".equals(c.agg()) || "pct".equals(c.fmt())));
        }
    }

    private static Object aggregate(DocPlan.Column c, List<Map<String, Object>> all, Units units, LocalDate today) {
        List<Map<String, Object>> rows = filter(all, c.where(), today);
        if ("count".equals(c.agg())) return BigDecimal.valueOf(c.of() == null ? rows.size() : rows.stream().filter(r -> r.get(c.of()) != null).count());
        List<Object> values = rows.stream().map(r -> r.get(c.of())).filter(Objects::nonNull).toList();
        if ("distinct".equals(c.agg())) return BigDecimal.valueOf(values.stream().map(String::valueOf).distinct().count());
        if (List.of("min", "max").contains(c.agg()) && values.stream().noneMatch(Number.class::isInstance)) {
            Comparator<String> order = Comparator.naturalOrder();
            return values.stream().map(v -> String.valueOf(shown(v, null))).reduce((x, y) -> (order.compare(x, y) > 0) == "max".equals(c.agg()) ? x : y).orElse(null);
        }
        List<BigDecimal> numbers = new ArrayList<>();
        for (Object v : values) {
            BigDecimal n = DocData.number(v);
            if (n == null) throw invalid("숫자가 아닌 열은 더할 수 없습니다: " + c.of());
            numbers.add(n);
        }
        // 단위가 다른 수량을 더한 값은 뜻이 없다 — 틀린 수를 보이지 않고 비운다.
        if (units.blended(c.of(), rows)) return null;
        BigDecimal sum = numbers.stream().reduce(BigDecimal.ZERO, BigDecimal::add);
        return switch (c.agg()) {
            case "sum" -> sum;
            case "avg" -> numbers.isEmpty() ? null : sum.divide(BigDecimal.valueOf(numbers.size()), 4, RoundingMode.HALF_UP);
            case "min" -> numbers.stream().min(BigDecimal::compareTo).orElse(null);
            default -> numbers.stream().max(BigDecimal::compareTo).orElse(null);
        };
    }

    private static BigDecimal divide(BigDecimal a, BigDecimal b, boolean percent) {
        return b.signum() == 0 ? null : (percent ? a.multiply(HUNDRED) : a).divide(b, 4, RoundingMode.HALF_UP);
    }

    private static void cumulate(DocPlan.Query q, List<Group> groups, Map<String, BigDecimal> totals) {
        for (DocPlan.Column c : q.columns()) {
            if (!"cumshare".equals(c.agg())) continue;
            BigDecimal total = totals.get(c.of());
            BigDecimal run = BigDecimal.ZERO;
            for (Group g : groups) {
                BigDecimal v = number(g.values.get(c.of()));
                run = v == null ? run : run.add(v);
                g.values.put(c.key(), total == null ? null : divide(run, total, true));
            }
        }
    }

    private static void sort(DocPlan.Query q, List<Group> groups) {
        DocPlan.Column time = q.columns().stream().filter(c -> c.unit() != null).findFirst().orElse(null);
        String by = q.sort() != null ? q.sort().by() : time == null ? null : time.key();
        if (by == null) return;
        Comparator<Object> order = (a, b) -> a instanceof Number && b instanceof Number ? number(a).compareTo(number(b)) : String.valueOf(a).compareTo(String.valueOf(b));
        groups.sort(Comparator.comparing((Group g) -> g.values.get(by), Comparator.nullsLast(q.sort() != null && q.sort().desc() ? order.reversed() : order)));
    }

    private static Map<String, Object> ordered(DocPlan.Query q, Group g) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (DocPlan.Column c : q.columns()) out.put(c.key(), g.values.get(c.key()));
        return out;
    }

    private static BigDecimal number(Object v) {
        return v instanceof String ? null : DocData.number(v);
    }

    /** 수량의 단위 — 단위 열이 있는 자료에서 단위가 섞였는지 본다. 단위 열이 없으면 늘 섞이지 않은 것으로 본다. */
    private record Units(String unitKey, Set<String> quantities, List<Map<String, Object>> rows) {

        static Units of(DocSources.Fetched data, List<Map<String, Object>> rows) {
            String unit = data.fields().stream().filter(f -> UNIT_KEY.matcher(f.key()).find() || f.label().endsWith("단위")).map(DocSource.Field::key).findFirst().orElse(null);
            Set<String> quantities = new LinkedHashSet<>();
            for (DocSource.Field f : data.fields()) if (QUANTITY.matcher(f.label()).find() && !MONEY.matcher(f.label()).find()) quantities.add(f.key());
            return new Units(unit, quantities, rows);
        }

        boolean blended(String key, Collection<Map<String, Object>> some) {
            return unitKey != null && quantities.contains(key) && some.stream().filter(r -> r.get(key) != null).map(r -> String.valueOf(r.get(unitKey))).distinct().count() > 1;
        }

        /** 단위가 여럿인 수량을 담은 열. 한 차트에 함께 그리면 안 된다. */
        Set<String> mixed(DocPlan.Query q) {
            Set<String> out = new LinkedHashSet<>();
            for (DocPlan.Column c : q.columns()) {
                String key = c.agg() == null ? c.from() : c.derived() ? null : c.of();
                if (key != null && !Set.of("count", "distinct").contains(String.valueOf(c.agg())) && blended(key, rows)) out.add(c.key());
            }
            return out;
        }
    }
}
