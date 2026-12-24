package com.dongkuk.dmes.mcm.ai.agent.doc;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.function.UnaryOperator;
import java.util.regex.Pattern;

/**
 * AI 가 만든 보고서 구성(설계 2026-12-23-ai-scheduled-tasks §12). 어떤 검증된 조회를 어떤 조건으로 불러 어떻게 묶을지와 쪽·블록만 있고, 조회문과 자료의 값은 없다.
 * 숫자 자리는 {@code {{조회.열}}} 이다. 예약에 저장했다가 실행할 때마다 이 구성으로 조회해 문서를 만든다.
 */
public record DocPlan(String title, String subtitle, List<Query> queries, List<Page> pages, List<String> notes) {

    /** 예약의 보고서 양식 ID — 고정 양식({@code AgentReport})이 아니라 이 구성으로 만든다는 표시. */
    public static final String REPORT_ID = "AI_DOC";
    public static final String REPORT_NAME = "AI가 구성하는 보고서";

    static final int MAX_JSON = 60_000;
    static final int MAX_QUERIES = 10;
    static final int MAX_CONDS = 8;
    static final int MAX_VALUES = 50;
    static final int MAX_COLUMNS = 20;
    static final int MAX_PAGES = 8;
    static final int MAX_BLOCKS = 4;
    static final int MAX_KPI = 6;
    static final int MAX_TEXTS = 8;
    static final int MAX_TEXT = 400;
    static final int MAX_TITLE = 100;
    public static final Set<String> FORMATS = Set.of("int", "dec1", "dec2", "pct", "text", "date");
    static final Set<String> CHARTS = Set.of("bar", "hbar", "stacked", "line", "pie", "doughnut");
    /** 행을 세는 방법. {@link #DERIVED} 는 이렇게 센 열 둘을 견준다. */
    static final Set<String> AGGS = Set.of("count", "distinct", "sum", "avg", "min", "max");
    static final Set<String> DERIVED = Set.of("share", "cumshare", "ratio", "diff");
    static final Set<String> UNITS = Set.of("day", "week", "month", "year");
    static final Set<String> OPS = Set.of("in", "notIn", "gt", "gte", "lt", "lte", "contains", "empty", "notEmpty");
    private static final Pattern ID = Pattern.compile("[A-Za-z][A-Za-z0-9_]{0,39}");
    private static final Pattern SOURCE = Pattern.compile("report/[A-Za-z0-9_-]{1,60}");
    private static final ObjectMapper JSON = new ObjectMapper();

    /** 자료의 열 하나를 거르는 조건. 날짜 값은 상대 날짜({@code prevMonthStart} 등)도 된다. */
    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public record Cond(String col, String op, List<String> values) {}

    /**
     * 결과의 열 하나. {@code agg} 가 없으면 자료의 열({@code from}) 그대로이고, 센 열과 함께 있으면 묶는 기준이 된다.
     *
     * @param unit  날짜 열을 묶는 단위(day·week·month·year)
     * @param of    세는 자료의 열. {@link #derived()} 면 이 조회의 다른 열
     * @param by    ratio·diff 의 견줄 열
     * @param where 이 열만 따로 거르는 조건
     */
    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public record Column(String key, String label, String fmt, String from, String unit, String agg, String of, String by, List<Cond> where) {
        boolean numeric() {
            return !"text".equals(fmt) && !"date".equals(fmt);
        }

        boolean derived() {
            return agg != null && DERIVED.contains(agg);
        }

        /** 전체에서 차지하는 비율인가. */
        boolean part() {
            return "share".equals(agg) || "cumshare".equals(agg);
        }
    }

    public record Sort(String by, boolean desc) {}

    /**
     * 검증된 조회 하나를 불러 묶는 방법.
     *
     * @param source 자료({@link DocSource#id()}) @param params 조회 조건 @param rest limit 밖을 「그 외」 한 행으로 묶을지
     */
    @JsonInclude(JsonInclude.Include.NON_EMPTY)
    public record Query(String id, String title, String source, Map<String, List<String>> params, List<Cond> where, List<Column> columns, Sort sort, Integer limit,
                        boolean rest) {
        Column column(String key) {
            return columns.stream().filter(c -> c.key().equalsIgnoreCase(key)).findFirst().orElse(null);
        }
    }

    public record Kpi(String label, String value, String unit, String note) {}

    /** 저장할 글에서는 AI 가 쓰는 모양과 같게 {@code texts}·{@code kpis} 를 {@code items} 하나로 적는다({@link #toJson}). */
    private static ObjectNode toNode(Block b) {
        ObjectNode n = JSON.valueToTree(b);
        n.remove(List.of("texts", "kpis"));
        if ("text".equals(b.type())) n.set("items", JSON.valueToTree(b.texts()));
        if ("kpi".equals(b.type())) n.set("items", JSON.valueToTree(b.kpis()));
        return n;
    }

    /** 블록 하나. 종류({@code text}·{@code kpi}·{@code chart}·{@code table})에 쓰지 않는 칸은 비어 있다. */
    public record Block(String type, String title, List<String> texts, List<Kpi> kpis, String chart, String query, String x, List<String> series,
                        List<String> columns, Integer maxRows) {}

    public record Page(String title, String lead, List<Block> blocks) {}

    /** 구성이 규칙에 맞지 않는다. {@link #problems()} 는 AI 에게 돌려줄 문장이다. */
    public static class Invalid extends RuntimeException {
        private final transient List<String> problems;

        Invalid(List<String> problems) {
            super(String.join(" / ", problems));
            this.problems = List.copyOf(problems);
        }

        public List<String> problems() {
            return problems;
        }
    }

    Query query(String id) {
        return queries.stream().filter(q -> q.id().equals(id)).findFirst().orElse(null);
    }

    /** JSON 글 → 구성. 모양이 틀리면 고칠 것을 모두 모아 {@link Invalid} 로 던진다. */
    public static DocPlan parse(String json) {
        if (json == null || json.isBlank()) throw new Invalid(List.of("보고서 구성이 비어 있습니다"));
        if (json.length() > MAX_JSON) throw new Invalid(List.of("보고서 구성이 너무 깁니다"));
        JsonNode root;
        try {
            root = JSON.readTree(json);
        } catch (JsonProcessingException e) {
            throw new Invalid(List.of("JSON 형식이 아닙니다"));
        }
        if (root == null || !root.isObject()) throw new Invalid(List.of("JSON 객체가 아닙니다"));
        return new Reader().read(root);
    }

    public String toJson() {
        ObjectNode root = JSON.valueToTree(this);
        for (int i = 0; i < pages.size(); i++) {
            ArrayNode blocks = ((ObjectNode) root.path("pages").get(i)).putArray("blocks");
            for (Block block : pages.get(i).blocks()) blocks.add(toNode(block));
        }
        return root.toString();
    }

    /** 쪽을 모두 다시 쓰라고 해도 고친 쪽만 오는 때가 있다 — 줄었으면 제목이 같은 쪽만 바꾸고 나머지는 그대로 둔다. */
    private static List<JsonNode> pages(JsonNode before, JsonNode change) {
        List<JsonNode> out = new ArrayList<>();
        before.forEach(out::add);
        List<JsonNode> fixed = new ArrayList<>();
        change.forEach(fixed::add);
        if (fixed.size() >= out.size()) return fixed;
        for (JsonNode page : fixed) {
            for (int i = 0; i < out.size(); i++) if (out.get(i).path("title").asText().equals(page.path("title").asText())) out.set(i, page);
        }
        return out;
    }

    /**
     * 고친 부분만 온 답을 앞 구성에 합친다. {@code queries} 는 id 로 바꿔 넣고(없으면 더함), 다른 칸은 온 것만 통째로 바꾼다.
     */
    static String merge(String before, String patch) {
        try {
            JsonNode a = JSON.readTree(before);
            JsonNode b = JSON.readTree(patch);
            if (!(a instanceof ObjectNode base) || !(b instanceof ObjectNode change)) return patch;
            Map<String, JsonNode> queries = new LinkedHashMap<>();
            for (JsonNode q : base.path("queries")) queries.put(q.path("id").asText(), q);
            for (JsonNode q : change.path("queries")) queries.put(q.path("id").asText(), q);
            List<JsonNode> pages = pages(base.path("pages"), change.path("pages"));
            for (Map.Entry<String, JsonNode> e : change.properties()) base.set(e.getKey(), e.getValue());
            base.putArray("pages").addAll(pages);
            // 고칠 때마다 조회가 새로 생긴다 — 어느 쪽에서도 쓰지 않게 된 조회는 버린다.
            String used = base.path("pages").toString() + base.path("notes");
            queries.values().removeIf(q -> !used.contains("\"" + q.path("id").asText() + "\"") && !used.contains("{{" + q.path("id").asText()));
            base.putArray("queries").addAll(queries.values());
            return base.toString();
        } catch (JsonProcessingException e) {
            return patch;
        }
    }

    private static final Pattern SLOT = Pattern.compile("\\{\\{[^{}]*}}");
    private static final Pattern DIGITS = Pattern.compile("\\d[\\d,.]*");

    /**
     * 양식 고정 — 쪽·차트·표·열은 그대로 두고 조회 조건과 글만 바꾼 구성을 만든다. AI 는 바꿀 것만 답하고
     * ({@code {"title":…,"subtitle":…,"queries":[{"id","params","where"}],"texts":[{"from","to"}]}}) 끼워 넣는 일은 여기서 하므로 모양이 달라질 수 없다.
     *
     * @param saidNumbers 새 글에 써도 되는 숫자(사용자가 말한 것). 그 밖의 숫자는 지어낸 값일 수 있어 받지 않는다
     */
    String adjusted(JsonNode change, Set<String> saidNumbers) {
        List<String> problems = new ArrayList<>();
        ObjectNode root;
        try {
            root = (ObjectNode) JSON.readTree(toJson());
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
        for (String field : List.of("title", "subtitle")) {
            String to = change.path(field).asText("").strip();
            if (!to.isEmpty() && !to.equals(root.path(field).asText())) replaceText(root, root.path(field).asText(""), to, saidNumbers, problems, true);
            if (!to.isEmpty()) root.put(field, to);
        }
        for (JsonNode q : change.path("queries")) {
            boolean found = false;
            for (JsonNode mine : root.path("queries")) {
                if (!mine.path("id").asText().equals(q.path("id").asText())) continue;
                found = true;
                change((ObjectNode) mine, q);
            }
            if (!found) problems.add("없는 조회입니다. 새 조회를 만들 수 없습니다: " + q.path("id").asText());
        }
        // 제목을 title 과 texts 에 두 번 적어도 한 번만 바꾼다.
        Set<String> done = new LinkedHashSet<>();
        for (String field : List.of("title", "subtitle")) if (!change.path(field).asText("").isBlank()) done.add(String.valueOf("title".equals(field) ? title : subtitle));
        for (JsonNode t : change.path("texts")) if (!done.contains(t.path("from").asText("").strip())) replaceText(root, t.path("from").asText("").strip(), t.path("to").asText("").strip(), saidNumbers, problems, false);
        if (!problems.isEmpty()) throw new Invalid(problems);
        return root.toString();
    }

    /** 되풀이할 구성 — 이번 달·지난달로 고정한 조건은 상대 날짜로, 글의 「11월」 은 「지난달」 로 바꾼다. 규칙이 정해진 일이라 AI 에게 맡기지 않는다. */
    DocPlan relative(LocalDate today) {
        try {
            ObjectNode root = (ObjectNode) JSON.readTree(toJson());
            for (JsonNode q : root.path("queries")) {
                eachText(q.path("params"), v -> DocPeriod.relativeValue(v, today));
                values(q.path("where"), today);
                for (JsonNode c : q.path("columns")) {
                    values(c.path("where"), today);
                    if (c.path("label").isTextual()) ((ObjectNode) c).put("label", DocPeriod.relative(c.path("label").asText(), today));
                }
                if (q.path("title").isTextual()) ((ObjectNode) q).put("title", DocPeriod.relative(q.path("title").asText(), today));
            }
            for (String field : List.of("title", "subtitle")) if (root.path(field).isTextual()) root.put(field, DocPeriod.relative(root.path(field).asText(), today));
            eachText(root.path("pages"), v -> DocPeriod.relative(v, today));
            eachText(root.path("notes"), v -> DocPeriod.relative(v, today));
            return parse(root.toString());
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private static void values(JsonNode where, LocalDate today) {
        for (JsonNode w : where) {
            for (String field : List.of("value", "values")) {
                if (w.path(field).isTextual()) ((ObjectNode) w).put(field, DocPeriod.relativeValue(w.path(field).asText(), today));
                else eachText(w.path(field), v -> DocPeriod.relativeValue(v, today));
            }
        }
    }

    private static void eachText(JsonNode n, UnaryOperator<String> to) {
        if (n instanceof ObjectNode o) {
            for (Map.Entry<String, JsonNode> e : List.copyOf(o.properties())) {
                if (e.getValue().isTextual()) o.put(e.getKey(), to.apply(e.getValue().asText()));
                else eachText(e.getValue(), to);
            }
        } else if (n instanceof ArrayNode a) {
            for (int i = 0; i < a.size(); i++) {
                if (a.get(i).isTextual()) a.set(i, JSON.getNodeFactory().textNode(to.apply(a.get(i).asText())));
                else eachText(a.get(i), to);
            }
        }
    }

    /** 답에 없는 조건은 그대로 둔다 — 기간만 바꾸라고 했는데 구분 조건을 빠뜨리면 전혀 다른 숫자가 된다. */
    private static void change(ObjectNode mine, JsonNode to) {
        if (to.path("params").isObject()) {
            ObjectNode params = mine.path("params") instanceof ObjectNode o ? o : mine.putObject("params");
            to.path("params").properties().forEach(e -> params.set(e.getKey(), e.getValue()));
        }
        if (to.path("where").isArray() && !to.path("where").isEmpty()) {
            Set<String> cols = new LinkedHashSet<>();
            to.path("where").forEach(w -> cols.add(DocSource.upper(w.path("col").asText())));
            ArrayNode where = JSON.createArrayNode();
            for (JsonNode w : mine.path("where")) if (!cols.contains(DocSource.upper(w.path("col").asText()))) where.add(w);
            to.path("where").forEach(where::add);
            mine.set("where", where);
        }
    }

    /** 「지난달 1일」, 「1순위」 — 자료의 숫자가 아니다. */
    private static final Pattern DAY_OR_RANK = Pattern.compile("(?<!\\d)\\d{1,2}\\s*(?:일|순위|위)");

    private static void replaceText(ObjectNode root, String from, String to, Set<String> saidNumbers, List<String> problems, boolean checkOnly) {
        if (from.isEmpty() && !checkOnly || to.isEmpty()) return;
        if (!found(SLOT, from).equals(found(SLOT, to))) problems.add("글의 {{자리}} 는 바꿀 수 없습니다: " + from);
        String plainFrom = SLOT.matcher(from).replaceAll("");
        List<String> known = found(DIGITS, plainFrom).stream().map(DocLint::digits).toList();
        for (String n : found(DIGITS, DAY_OR_RANK.matcher(SLOT.matcher(to).replaceAll("")).replaceAll(""))) {
            String d = DocLint.digits(n);
            if (!known.contains(d) && !saidNumbers.contains(d)) problems.add("글에 숫자를 새로 쓸 수 없습니다: " + to);
        }
        if (!checkOnly && swap(root, from, to) == 0) problems.add("지금 구성에 없는 글입니다. from 에는 지금 글을 그대로 쓰세요: " + from);
    }

    private static List<String> found(Pattern p, String text) {
        return p.matcher(text).results().map(java.util.regex.MatchResult::group).sorted().toList();
    }

    /** 글 칸만 바꾼다. 조회 방법·id·열 이름·차트 종류는 건드리지 않는다. 바꾼 수를 돌려준다. */
    private static int swap(JsonNode n, String from, String to) {
        int count = 0;
        if (n instanceof ObjectNode o) {
            for (Map.Entry<String, JsonNode> e : List.copyOf(o.properties())) {
                if (Set.of("source", "params", "where", "sort", "from", "unit", "agg", "of", "by", "id", "key", "fmt", "type", "chart", "query", "x", "series").contains(e.getKey())) continue;
                if (e.getValue().isTextual() && e.getValue().asText().equals(from)) {
                    o.put(e.getKey(), to);
                    count++;
                } else count += swap(e.getValue(), from, to);
            }
        } else if (n instanceof ArrayNode a) {
            for (int i = 0; i < a.size(); i++) {
                if (a.get(i).isTextual() && a.get(i).asText().equals(from)) {
                    a.set(i, JSON.getNodeFactory().textNode(to));
                    count++;
                } else count += swap(a.get(i), from, to);
            }
        }
        return count;
    }

    /** 조건에 적힌 정해진 날짜. 되풀이하면 늘 같은 기간만 조회한다. */
    public List<String> fixedDates() {
        TreeSet<String> out = new TreeSet<>();
        values().stream().map(DocPivot::date).filter(java.util.Objects::nonNull).forEach(d -> out.add(d.toString()));
        return List.copyOf(out);
    }

    /** 실행하는 달에 따라 기간이 옮겨 가는 구성인가. 이런 구성의 글에 「11월」 이라고 적으면 다음 달에는 틀린 글이 된다. */
    boolean rolls() {
        return fixedDates().isEmpty() && values().stream().anyMatch(v -> v.matches("(?:prevMonth|month)(?:Start|End)"));
    }

    private List<String> values() {
        List<String> out = new ArrayList<>();
        for (Query q : queries) {
            q.params().values().forEach(out::addAll);
            q.where().forEach(c -> out.addAll(c.values()));
            q.columns().forEach(c -> c.where().forEach(w -> out.addAll(w.values())));
        }
        return out;
    }

    /** 화면과 확인 카드에 보일 쪽 목록 — 「한눈에 보기: 핵심 수치, 막대 차트」. */
    public List<String> outline() {
        return pages.stream().map(p -> p.title() + ": " + String.join(", ", p.blocks().stream().map(DocPlan::blockName).distinct().toList())).toList();
    }

    private static String blockName(Block b) {
        return switch (b.type()) {
            case "kpi" -> "핵심 수치";
            case "text" -> "설명";
            case "table" -> "표";
            default -> switch (b.chart()) {
                case "line" -> "추이 차트";
                case "pie", "doughnut" -> "구성비 차트";
                case "stacked" -> "누적 차트";
                default -> "막대 차트";
            };
        };
    }

    private static final class Reader {
        private final List<String> problems = new ArrayList<>();

        DocPlan read(JsonNode root) {
            String title = text(root, "title", MAX_TITLE, true, "보고서 제목");
            String subtitle = text(root, "subtitle", 200, false, "부제목");
            List<Query> queries = new ArrayList<>();
            Set<String> ids = new HashSet<>();
            for (JsonNode n : list(root, "queries", 1, MAX_QUERIES)) {
                Query q = query(n);
                if (!ids.add(q.id())) problems.add("조회 id 가 겹칩니다: " + q.id());
                queries.add(q);
            }
            Map<String, Query> byId = new LinkedHashMap<>();
            for (Query q : queries) byId.put(q.id(), q);
            List<Page> pages = new ArrayList<>();
            for (JsonNode n : list(root, "pages", 1, MAX_PAGES)) {
                String pageTitle = text(n, "title", MAX_TITLE, true, "쪽 제목");
                List<Block> blocks = new ArrayList<>();
                for (JsonNode b : list(n, "blocks", 1, MAX_BLOCKS)) blocks.add(block(b, pageTitle, byId));
                pages.add(new Page(pageTitle, text(n, "lead", MAX_TEXT, false, pageTitle + "의 lead"), blocks));
            }
            List<String> notes = texts(root.path("notes"), "notes", 0);
            if (!problems.isEmpty()) throw new Invalid(problems);
            return new DocPlan(title, subtitle, List.copyOf(queries), List.copyOf(pages), notes);
        }

        private Query query(JsonNode n) {
            String id = n.path("id").asText("");
            if (!ID.matcher(id).matches()) problems.add("조회 id 는 영문으로 시작하는 영문·숫자·_ 입니다: " + cut(id));
            if (n.has("sql")) problems.add(id + " 에 조회문(sql)을 쓸 수 없습니다. source 로 준 자료를 고르세요");
            String source = n.path("source").asText("").strip();
            if (!SOURCE.matcher(source).matches()) problems.add(id + " 의 source 가 없거나 잘못되었습니다: " + cut(source));
            Map<String, List<String>> params = new LinkedHashMap<>();
            for (Map.Entry<String, JsonNode> e : n.path("params").properties()) params.put(e.getKey(), values(e.getValue(), id + " 의 params"));
            List<Column> columns = new ArrayList<>();
            Set<String> keys = new HashSet<>();
            for (JsonNode c : list(n, "columns", 1, MAX_COLUMNS)) {
                Column column = column(c, id);
                if (!keys.add(column.key())) problems.add(id + " 의 열 key 가 겹칩니다: " + column.key());
                columns.add(column);
            }
            for (Column c : columns) if (c.derived()) compared(c, columns, id);
            Sort sort = null;
            if (n.path("sort").isObject()) {
                String by = upper(n.path("sort").path("by"));
                if (!keys.contains(by)) problems.add(id + " 의 sort.by 가 columns 에 없는 key 입니다: " + cut(by));
                sort = new Sort(by, n.path("sort").has("desc") ? n.path("sort").path("desc").asBoolean() : "desc".equalsIgnoreCase(n.path("sort").path("dir").asText("")));
            }
            Integer limit = n.path("limit").canConvertToInt() && n.path("limit").asInt() > 0 ? Integer.valueOf(n.path("limit").asInt()) : null;
            String title = text(n, "title", 60, false, id + " 의 title");
            return new Query(id, title == null ? id : title, source, Collections.unmodifiableMap(params), conds(n, id), List.copyOf(columns), sort, limit, n.path("rest").asBoolean(false));
        }

        private Column column(JsonNode c, String id) {
            String key = upper(c.path("key"));
            if (!ID.matcher(key).matches()) problems.add(id + " 의 열 key 는 영문 이름이어야 합니다: " + cut(key));
            String name = id + "." + key;
            String agg = c.path("agg").asText("").strip();
            agg = agg.isEmpty() || "null".equals(agg) ? null : agg;
            boolean derived = agg != null && DERIVED.contains(agg);
            if (agg != null && !derived && !AGGS.contains(agg)) problems.add(name + " 의 agg 가 잘못되었습니다: " + cut(agg));
            String of = agg == null ? null : blankToNull(upper(c.path("of")));
            if (agg != null && of == null && !"count".equals(agg)) problems.add(name + " 에 세는 열(of)이 없습니다");
            String from = agg != null ? null : c.path("from").asText("").isBlank() ? key : upper(c.path("from"));
            String unit = agg != null ? null : blankToNull(c.path("unit").asText(""));
            if (unit != null && !UNITS.contains(unit)) problems.add(name + " 의 unit 은 day, week, month, year 입니다: " + cut(unit));
            String fmt = c.path("fmt").asText(agg == null ? "text" : Set.of("share", "cumshare", "ratio").contains(agg) ? "pct" : "int");
            if (!FORMATS.contains(fmt)) problems.add(name + " 의 fmt 가 잘못되었습니다: " + cut(fmt));
            String label = text(c, "label", 60, false, name + " 의 label");
            return new Column(key, label == null ? key : label, fmt, from, unit, agg, of, derived ? blankToNull(upper(c.path("by"))) : null, derived ? List.of() : conds(c, name));
        }

        /** 비율·차이가 이 조회에서 센 열을 가리키는가. */
        private void compared(Column c, List<Column> columns, String id) {
            boolean two = Set.of("ratio", "diff").contains(c.agg());
            for (String key : two ? java.util.Arrays.asList(c.of(), c.by()) : java.util.Arrays.asList(c.of())) {
                if (columns.stream().noneMatch(o -> o.key().equals(key) && o.agg() != null && !o.derived())) problems.add(id + "." + c.key() + " 은(는) 같은 조회에서 센 열의 key 를 가리켜야 합니다: " + key);
            }
            // 평균·최대의 합은 전체가 아니므로 비중을 낼 수 없다.
            if (!two && columns.stream().anyMatch(o -> o.key().equals(c.of()) && !Set.of("count", "sum").contains(String.valueOf(o.agg())))) problems.add(id + "." + c.key() + " 의 비중은 count 나 sum 으로 센 열로만 낼 수 있습니다: " + c.of());
        }

        private List<Cond> conds(JsonNode n, String name) {
            List<Cond> out = new ArrayList<>();
            for (JsonNode w : n.path("where")) {
                String op = w.path("op").asText("in");
                op = "eq".equals(op) ? "in" : "ne".equals(op) ? "notIn" : op;
                if (!OPS.contains(op)) problems.add(name + " 의 where op 가 잘못되었습니다: " + cut(op));
                String col = upper(w.path("col"));
                if (col.isEmpty()) problems.add(name + " 의 where 에 col 이 없습니다");
                List<String> values = values(w.has("values") ? w.get("values") : w.path("value"), name + " 의 where");
                if (values.isEmpty() && !Set.of("empty", "notEmpty").contains(op)) problems.add(name + " 의 where 에 value 가 없습니다: " + cut(col));
                out.add(new Cond(col, op, values));
            }
            if (out.size() > MAX_CONDS) problems.add(name + " 의 where 는 " + MAX_CONDS + "개까지입니다");
            return List.copyOf(out);
        }

        private List<String> values(JsonNode v, String name) {
            List<String> out = new ArrayList<>();
            if (v.isArray()) v.forEach(x -> out.add(x.asText("").strip()));
            else if (v.isValueNode() && !v.isNull()) out.add(v.asText().strip());
            if (out.size() > MAX_VALUES || out.stream().anyMatch(x -> x.length() > 200)) problems.add(name + " 의 값이 너무 많거나 깁니다");
            return List.copyOf(out);
        }

        private static String upper(JsonNode n) {
            return n.asText("").strip().toUpperCase(Locale.ROOT);
        }

        private static String blankToNull(String s) {
            return s == null || s.isBlank() || "NULL".equalsIgnoreCase(s) ? null : s;
        }

        private Block block(JsonNode n, String page, Map<String, Query> queries) {
            String type = n.path("type").asText("");
            String title = text(n, "title", MAX_TITLE, false, page + " 의 블록 제목");
            Integer maxRows = n.path("maxRows").canConvertToInt() ? Integer.valueOf(Math.max(1, Math.min(200, n.path("maxRows").asInt()))) : null;
            switch (type) {
                case "text" -> {
                    return new Block(type, title, texts(n.path("items"), page + " 의 글", 1), List.of(), null, null, null, List.of(), List.of(), null);
                }
                case "kpi" -> {
                    List<Kpi> kpis = new ArrayList<>();
                    for (JsonNode k : list(n, "items", 1, MAX_KPI)) {
                        kpis.add(new Kpi(text(k, "label", 40, true, page + " 의 kpi label"), text(k, "value", 80, true, page + " 의 kpi value"),
                                text(k, "unit", 10, false, "kpi unit"), text(k, "note", 120, false, "kpi note")));
                    }
                    return new Block(type, title, List.of(), List.copyOf(kpis), null, null, null, List.of(), List.of(), null);
                }
                case "chart", "table" -> {
                    boolean chart = "chart".equals(type);
                    String kind = chart ? n.path("chart").asText("") : null;
                    if (chart && !CHARTS.contains(kind)) problems.add(page + " 의 차트 종류가 잘못되었습니다: " + cut(kind));
                    String id = n.path("query").asText("");
                    Query q = queries.get(id);
                    if (q == null) {
                        problems.add(page + " 의 " + (chart ? "차트" : "표") + "가 없는 조회를 가리킵니다: " + cut(id));
                        return new Block(type, title, List.of(), List.of(), kind, id, null, List.of(), List.of(), maxRows);
                    }
                    String x = chart ? key(n.path("x").asText(""), q, page) : null;
                    List<String> series = chart ? keys(n.path("series"), q, page, true) : List.of();
                    List<String> columns = chart ? List.of() : keys(n.path("columns"), q, page, false);
                    if (chart && series.isEmpty()) problems.add(page + " 의 차트에 series 가 없습니다");
                    return new Block(type, title == null ? q.title() : title, List.of(), List.of(), kind, id, x, series,
                            chart || !columns.isEmpty() ? columns : q.columns().stream().map(Column::key).toList(), maxRows);
                }
                default -> {
                    problems.add(page + " 의 블록 종류가 잘못되었습니다: " + cut(type));
                    return new Block(type, title, List.of(), List.of(), null, null, null, List.of(), List.of(), null);
                }
            }
        }

        private String key(String said, Query q, String page) {
            Column c = q.column(said);
            if (c == null) problems.add(page + " 이 " + q.id() + " 에 없는 열을 씁니다: " + cut(said));
            return c == null ? said : c.key();
        }

        private List<String> keys(JsonNode n, Query q, String page, boolean numeric) {
            List<String> out = new ArrayList<>();
            for (JsonNode k : n) {
                String key = key(k.asText(""), q, page);
                Column c = q.column(key);
                if (numeric && c != null && !c.numeric()) problems.add(page + " 의 차트 series 는 숫자 열이어야 합니다: " + key);
                if (!out.contains(key)) out.add(key);
            }
            return List.copyOf(out);
        }

        private List<String> texts(JsonNode n, String name, int min) {
            List<String> out = new ArrayList<>();
            for (JsonNode t : n) {
                String s = t.asText("").strip();
                if (s.isEmpty()) continue;
                if (s.length() > MAX_TEXT) problems.add(name + " 의 문장이 " + MAX_TEXT + "자를 넘습니다");
                out.add(s);
            }
            if (out.size() < min) problems.add(name + " 이(가) 비어 있습니다");
            if (out.size() > MAX_TEXTS) problems.add(name + " 은(는) " + MAX_TEXTS + "문장까지입니다");
            return List.copyOf(out);
        }

        private List<JsonNode> list(JsonNode n, String field, int min, int max) {
            JsonNode a = n.path(field);
            if (!a.isArray() || a.size() < min) {
                problems.add(field + " 이(가) 없습니다");
                return List.of();
            }
            if (a.size() > max) problems.add(field + " 은(는) " + max + "개까지입니다");
            List<JsonNode> out = new ArrayList<>();
            for (JsonNode x : a) if (out.size() < max) out.add(x);
            return out;
        }

        private String text(JsonNode n, String field, int max, boolean required, String name) {
            String s = n.path(field).isValueNode() && !n.path(field).isNull() ? n.path(field).asText().strip() : "";
            if (s.isEmpty()) {
                if (required) problems.add(name + " 이(가) 없습니다");
                return required ? "" : null;
            }
            if (s.length() > max) problems.add(name + " 은(는) " + max + "자까지입니다");
            return s;
        }

        private static String cut(String s) {
            return s.length() <= 40 ? s : s.substring(0, 40) + "…";
        }
    }
}
